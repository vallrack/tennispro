import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { AdminAuthView } from './components/AdminAuthView';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import { BRAND_LOGO_URL, Header, type AppView } from './components/Header';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SafeImage } from './components/SafeImage';
import { playNewOrderChime } from './lib/sound';
import { supabaseBrowserClient } from './lib/supabaseClient';
import {
  CATEGORIES,
  STANDARD_SIZES,
  formatCOP,
  getPrimaryImage,
  type AdminUser,
  type BackendMeta,
  type CartItem,
  type CartValidationIssue,
  type Order,
  type Product,
  type StoreSettings,
} from './types/store';

const CART_STORAGE_KEY = 'terliches_cart_v1';
const HERO_IMAGE = '/src/assets/images/hero_sneaker_editorial_1797797472840.jpg';

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'TerlichesOnlineStore',
  whatsappNumber: '573001234567',
  shippingFee: 15000,
  freeShippingThreshold: 350000,
  currency: 'COP',
};

const PRICE_RANGES = [
  { id: 'all', label: 'Todos los precios', min: 0, max: Infinity },
  { id: 'under-320', label: 'Hasta $320.000', min: 0, max: 320000 },
  { id: '320-400', label: '$320.000 – $400.000', min: 320000, max: 400000 },
  { id: 'over-400', label: 'Más de $400.000', min: 400000, max: Infinity },
] as const;

function loadSavedCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [view, setView] = useState<AppView>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
      ? 'admin'
      : 'store'
  );
  const navigateTo = useCallback((nextView: AppView) => {
    setView(nextView);
    const targetPath = nextView === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setView(window.location.pathname.startsWith('/admin') ? 'admin' : 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [meta, setMeta] = useState<BackendMeta>({
    storageMode: 'local',
    supabaseProjectRef: 'rdtmdrpfeqyszitegtrp',
    realtimeEnabled: true,
  });

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [unreadOrdersCount, setUnreadOrdersCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const adminTokenRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(true);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const [cart, setCart] = useState<CartItem[]>(loadSavedCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotices, setCartNotices] = useState<string[]>([]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [selectedBrand, setSelectedBrand] = useState('Todas');
  const [selectedSizeFilter, setSelectedSizeFilter] = useState('Todas');
  const [priceRangeId, setPriceRangeId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'price-asc' | 'price-desc'>('recent');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage quota ignored
    }
  }, [cart]);

  const reconcileCartWithProducts = useCallback((latestProducts: Product[]) => {
    const byId = new Map(latestProducts.map((p) => [p.id, p]));
    setCart((prevCart) => {
      if (prevCart.length === 0) return prevCart;
      let changed = false;
      const newNotices: string[] = [];
      const nextCart: CartItem[] = [];

      for (const item of prevCart) {
        const product = byId.get(item.productId);
        if (!product || !product.active) {
          changed = true;
          newNotices.push(`"${item.name}" fue retirado del catálogo y se quitó de tu bolsa.`);
          continue;
        }
        const sizeObj = product.sizes.find((s) => s.size === item.size);
        if (!sizeObj || !sizeObj.active || sizeObj.stock <= 0) {
          changed = true;
          newNotices.push(
            `${product.name} (talla ${item.size}) ya no tiene stock disponible y se retiró de tu bolsa.`
          );
          continue;
        }
        let nextQty = item.quantity;
        if (nextQty > sizeObj.stock) {
          changed = true;
          nextQty = sizeObj.stock;
          newNotices.push(
            `Ajustamos ${product.name} (talla ${item.size}) a ${sizeObj.stock} ${
              sizeObj.stock === 1 ? 'par disponible' : 'pares disponibles'
            }.`
          );
        }
        let nextPrice = item.unitPrice;
        if (nextPrice !== product.price) {
          changed = true;
          nextPrice = product.price;
          newNotices.push(
            `El precio de ${product.name} se actualizó de ${formatCOP(
              item.unitPrice
            )} a ${formatCOP(product.price)}.`
          );
        }
        nextCart.push({
          ...item,
          name: product.name,
          brand: product.brand,
          image: getPrimaryImage(product),
          quantity: nextQty,
          unitPrice: nextPrice,
        });
      }

      if (newNotices.length > 0) {
        setCartNotices((old) => [...newNotices, ...old].slice(0, 6));
      }
      return changed ? nextCart : prevCart;
    });
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/products').then((r) => r.json()),
      fetch('/api/settings').then((r) => r.json()),
    ])
      .then(([prodData, settData]) => {
        if (!active) return;
        const list = Array.isArray(prodData.products) ? (prodData.products as Product[]) : [];
        setPublicProducts(list);
        if (settData.settings) setSettings(settData.settings as StoreSettings);
        if (prodData.meta) setMeta(prodData.meta as BackendMeta);
      })
      .catch(() => {
        if (!active) return;
        setLoadError('No se pudo cargar el catálogo. Intenta recargar la página.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      reconcileCartWithProducts(publicProducts);
    }
  }, [publicProducts, loading, reconcileCartWithProducts]);

  useEffect(() => {
    if (loading || meta.realtimeTransport === 'supabase') return;
    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (adminTokenRef.current) {
          socket.send(JSON.stringify({ type: 'auth', token: adminTokenRef.current }));
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            event: string;
            data: unknown;
          };

          if (msg.event === 'init') {
            const payload = msg.data as {
              products?: Product[];
              settings?: StoreSettings;
              meta?: BackendMeta;
            };
            if (Array.isArray(payload.products)) setPublicProducts(payload.products);
            if (payload.settings) setSettings(payload.settings);
            if (payload.meta) setMeta(payload.meta);
          } else if (msg.event === 'admin:init') {
            const payload = msg.data as { products?: Product[]; orders?: Order[] };
            if (Array.isArray(payload.products)) setAdminProducts(payload.products);
            if (Array.isArray(payload.orders)) setOrders(payload.orders);
          } else if (msg.event === 'product:created' || msg.event === 'product:updated') {
            const updated = msg.data as Product;
            if (updated.active) {
              setPublicProducts((prev) => {
                const exists = prev.some((p) => p.id === updated.id);
                return exists
                  ? prev.map((p) => (p.id === updated.id ? updated : p))
                  : [updated, ...prev];
              });
            }
            setAdminProducts((prev) => {
              if (prev.length === 0) return prev;
              const exists = prev.some((p) => p.id === updated.id);
              return exists
                ? prev.map((p) => (p.id === updated.id ? updated : p))
                : [updated, ...prev];
            });
          } else if (msg.event === 'product:deleted') {
            const { id } = msg.data as { id: string };
            setPublicProducts((prev) => prev.filter((p) => p.id !== id));
          } else if (msg.event === 'settings:updated') {
            setSettings(msg.data as StoreSettings);
          } else if (msg.event === 'order:created') {
            const newOrder = msg.data as Order;
            setOrders((prev) => {
              if (prev.some((o) => o.id === newOrder.id)) return prev;
              return [newOrder, ...prev];
            });
            setUnreadOrdersCount((c) => c + 1);
            if (soundEnabledRef.current) playNewOrderChime();
            showToast(
              `Nuevo pedido ${newOrder.orderNumber} de ${newOrder.customerName} (${formatCOP(
                newOrder.total
              )})`
            );
          } else if (msg.event === 'order:updated') {
            const updatedOrder = msg.data as Order;
            setOrders((prev) =>
              prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
            );
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      socket.onclose = () => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [loading, meta.realtimeTransport, showToast]);

  useEffect(() => {
    if (!supabaseBrowserClient) return;
    const channel = supabaseBrowserClient
      .channel('terliches-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        () => {
          fetch('/api/products')
            .then((r) => r.json())
            .then((data) => {
              if (Array.isArray(data.products)) {
                setPublicProducts(data.products);
              }
            })
            .catch(() => undefined);
          if (adminTokenRef.current) {
            fetch('/api/admin/products', {
              headers: { Authorization: `Bearer ${adminTokenRef.current}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                if (data && Array.isArray(data.products)) {
                  setAdminProducts(data.products);
                }
              })
              .catch(() => undefined);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'store_settings' },
        () => {
          fetch('/api/settings')
            .then((r) => r.json())
            .then((data) => {
              if (data.settings) setSettings(data.settings as StoreSettings);
            })
            .catch(() => undefined);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        () => {
          if (!adminTokenRef.current) return;
          fetch('/api/admin/orders', {
            headers: { Authorization: `Bearer ${adminTokenRef.current}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (data && Array.isArray(data.orders)) {
                setOrders(data.orders as Order[]);
                setUnreadOrdersCount((c) => c + 1);
                if (soundEnabledRef.current) playNewOrderChime();
                const latest = data.orders[0] as Order | undefined;
                if (latest) {
                  showToast(
                    `Nuevo pedido ${latest.orderNumber} de ${latest.customerName} (${formatCOP(
                      latest.total
                    )})`
                  );
                }
              }
            })
            .catch(() => undefined);
        }
      )
      .subscribe();

    return () => {
      void supabaseBrowserClient?.removeChannel(channel);
    };
  }, [showToast]);

  const availableBrands = useMemo(() => {
    const brands = Array.from(new Set(publicProducts.map((p) => p.brand))).sort();
    return ['Todas', ...brands];
  }, [publicProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const range = PRICE_RANGES.find((r) => r.id === priceRangeId) ?? PRICE_RANGES[0];

    const list = publicProducts.filter((product) => {
      if (selectedCategory !== 'Todas' && product.category !== selectedCategory) {
        return false;
      }
      if (selectedBrand !== 'Todas' && product.brand !== selectedBrand) {
        return false;
      }
      if (product.price < range.min || product.price > range.max) {
        return false;
      }
      if (selectedSizeFilter !== 'Todas') {
        const sizeObj = product.sizes.find((s) => s.size === selectedSizeFilter);
        if (!sizeObj || !sizeObj.active || sizeObj.stock <= 0) {
          return false;
        }
      }
      if (q) {
        const haystack =
          `${product.name} ${product.brand} ${product.category} ${product.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price-desc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [
    publicProducts,
    searchQuery,
    selectedCategory,
    selectedBrand,
    selectedSizeFilter,
    priceRangeId,
    sortBy,
  ]);

  const detailProduct = useMemo(
    () => publicProducts.find((p) => p.id === detailProductId) ?? null,
    [publicProducts, detailProductId]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== 'Todas') count += 1;
    if (selectedBrand !== 'Todas') count += 1;
    if (selectedSizeFilter !== 'Todas') count += 1;
    if (priceRangeId !== 'all') count += 1;
    if (searchQuery.trim()) count += 1;
    return count;
  }, [selectedCategory, selectedBrand, selectedSizeFilter, priceRangeId, searchQuery]);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('Todas');
    setSelectedBrand('Todas');
    setSelectedSizeFilter('Todas');
    setPriceRangeId('all');
  };

  const handleAddToCart = (product: Product, size: string, qty = 1) => {
    const sizeObj = product.sizes.find((s) => s.size === size);
    if (!sizeObj || !sizeObj.active || sizeObj.stock <= 0) {
      showToast(`La talla ${size} ya no está disponible.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find(
        (item) => item.productId === product.id && item.size === size
      );
      if (existing) {
        const nextQty = Math.min(sizeObj.stock, existing.quantity + qty);
        if (nextQty === existing.quantity) {
          showToast(`Solo hay ${sizeObj.stock} disponibles en talla ${size}.`);
          return prev;
        }
        showToast(`Actualizado en bolsa: ${product.name} (T${size})`);
        return prev.map((item) =>
          item.productId === product.id && item.size === size
            ? { ...item, quantity: nextQty, unitPrice: product.price }
            : item
        );
      }

      const clamped = Math.min(sizeObj.stock, Math.max(1, qty));
      showToast(`Agregado a la bolsa: ${product.name} (T${size})`);
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          brand: product.brand,
          size,
          quantity: clamped,
          unitPrice: product.price,
          image: getPrimaryImage(product),
        },
      ];
    });
  };

  const handleUpdateCartQty = (productId: string, size: string, delta: number) => {
    const product = publicProducts.find((p) => p.id === productId);
    const maxStock = product?.sizes.find((s) => s.size === size && s.active)?.stock ?? 0;

    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId || item.size !== size) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return { ...item, quantity: Math.min(nextQty, maxStock || nextQty) };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleRemoveCartItem = (productId: string, size: string) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.size === size))
    );
  };

  const handleApplyValidationIssues = (issues: CartValidationIssue[]) => {
    setCartNotices(issues.map((i) => i.message));
    fetch('/api/products')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.products)) {
          setPublicProducts(data.products);
        }
      })
      .catch(() => undefined);
  };

  const handleAdminAuthenticated = async (
    token: string,
    user: AdminUser,
    backendMeta: BackendMeta
  ) => {
    setAdminToken(token);
    setAdminUser(user);
    setMeta(backendMeta);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth', token }));
    }

    try {
      const [prodRes, ordRes] = await Promise.all([
        fetch('/api/admin/products', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const prodData = await prodRes.json();
      const ordData = await ordRes.json();
      if (Array.isArray(prodData.products)) setAdminProducts(prodData.products);
      if (Array.isArray(ordData.orders)) setOrders(ordData.orders);
    } catch {
      showToast('No se pudieron cargar los datos de administración.');
    }
  };

  const handleAdminLogout = () => {
    if (adminToken) {
      void fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'logout' }));
    }
    setAdminToken(null);
    setAdminUser(null);
    setAdminProducts([]);
    setOrders([]);
    setUnreadOrdersCount(0);
    setView('store');
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#090908] text-[#F5EFE4]">
      <Header
        view={view}
        cartCount={cartCount}
        storeName={settings.storeName}
        onNavigate={navigateTo}
        onSelectCategory={setSelectedCategory}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1">
        {view === 'admin' ? (
          adminToken && adminUser ? (
            <AdminDashboard
              token={adminToken}
              user={adminUser}
              meta={meta}
              products={adminProducts}
              orders={orders}
              settings={settings}
              unreadOrdersCount={unreadOrdersCount}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onClearUnreadOrders={() => setUnreadOrdersCount(0)}
              onProductsChange={setAdminProducts}
              onOrdersChange={setOrders}
              onSettingsChange={setSettings}
              onLogout={handleAdminLogout}
              onNotify={showToast}
            />
          ) : (
            <AdminAuthView onAuthenticated={handleAdminAuthenticated} />
          )
        ) : (
          <>
            {/* Editorial Luxury Hero */}
            <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 lg:pt-12 lg:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-between py-2 lg:py-4">
                  <div>
                    <img
                      src={BRAND_LOGO_URL}
                      alt={settings.storeName}
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover border border-[#D4A24C]/45 shadow-[0_0_40px_rgba(212,162,76,0.12)] mb-6"
                    />
                    <p className="text-xs font-medium text-[#D4A24C]">
                      Colección vigente · Stock por talla en vivo
                    </p>
                    <h1 className="mt-3 text-[clamp(2.25rem,4vw,3.35rem)] leading-[1.08] tracking-[-0.02em] font-semibold text-[#F5EFE4]">
                      Estilo exclusivo en cada paso.
                    </h1>
                    <p className="mt-5 text-[15px] leading-relaxed text-[#B0A695] max-w-md">
                      Elige tu talla con disponibilidad confirmada al instante y finaliza tu
                      pedido directo por WhatsApp con pago contraentrega o transferencia.
                    </p>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <a
                      href="#catalogo"
                      className="gold-action inline-flex items-center gap-2 h-11 px-6 text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
                    >
                      <span>Explorar catálogo</span>
                      <ArrowDownRight className="w-4 h-4" />
                    </a>
                    <span className="text-xs text-[#B0A695] tabular-nums">
                      Envío gratis desde{' '}
                      <span className="text-[#E5B865] font-medium">
                        {formatCOP(settings.freeShippingThreshold)}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <div className="w-full h-full min-h-[300px] lg:min-h-[440px] rounded-xl overflow-hidden bg-[#EAEAE6] border border-[#2A241A]">
                    <SafeImage
                      src={HERO_IMAGE}
                      alt={`Colección principal ${settings.storeName}`}
                      className="w-full h-full object-cover"
                      containerClassName="w-full h-full"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Catalog Section */}
            <section
              id="catalogo"
              className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pb-20 scroll-mt-20"
            >
              <div className="border-t border-[#2A241A] pt-10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5EFE4]">
                      Catálogo disponible
                    </h2>
                    <p className="mt-1 text-sm text-[#B0A695] tabular-nums">
                      {filteredProducts.length}{' '}
                      {filteredProducts.length === 1 ? 'referencia' : 'referencias'}
                      {activeFiltersCount > 0 ? ' encontradas' : ' en tienda'}
                    </p>
                  </div>

                  {/* Category Segmented Tabs */}
                  <div className="flex items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-md overflow-x-auto max-w-full">
                    {(['Todas', ...CATEGORIES] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                            : 'text-[#B0A695] hover:text-[#F5EFE4]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search & Filters Toolbar */}
                <div className="mb-8 space-y-3">
                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#8E8474] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar por modelo, marca o estilo..."
                        className="w-full h-10 pl-10 pr-4 text-sm text-[#F5EFE4] placeholder-[#6B6152] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowFiltersMobile((s) => !s)}
                      className="md:hidden h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-[#F5EFE4] bg-[#12110F] border border-[#332B1E] rounded-md"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-[#D4A24C]" />
                      <span>
                        Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
                      </span>
                    </button>

                    <div
                      className={`${
                        showFiltersMobile ? 'grid' : 'hidden'
                      } md:flex grid-cols-2 items-center gap-2.5`}
                    >
                      <select
                        aria-label="Filtrar por marca"
                        value={selectedBrand}
                        onChange={(e) => setSelectedBrand(e.target.value)}
                        className="h-10 px-3 text-xs font-medium text-[#F5EFE4] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C] cursor-pointer"
                      >
                        {availableBrands.map((brand) => (
                          <option key={brand} value={brand} className="bg-[#12110F]">
                            {brand === 'Todas' ? 'Marca: Todas' : brand}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filtrar por talla disponible"
                        value={selectedSizeFilter}
                        onChange={(e) => setSelectedSizeFilter(e.target.value)}
                        className="h-10 px-3 text-xs font-medium text-[#F5EFE4] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C] cursor-pointer tabular-nums"
                      >
                        <option value="Todas" className="bg-[#12110F]">
                          Talla: Todas
                        </option>
                        {STANDARD_SIZES.map((sz) => (
                          <option key={sz} value={sz} className="bg-[#12110F]">
                            Talla {sz}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filtrar por rango de precio"
                        value={priceRangeId}
                        onChange={(e) => setPriceRangeId(e.target.value)}
                        className="h-10 px-3 text-xs font-medium text-[#F5EFE4] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C] cursor-pointer"
                      >
                        {PRICE_RANGES.map((r) => (
                          <option key={r.id} value={r.id} className="bg-[#12110F]">
                            {r.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Ordenar productos"
                        value={sortBy}
                        onChange={(e) =>
                          setSortBy(e.target.value as 'recent' | 'price-asc' | 'price-desc')
                        }
                        className="h-10 px-3 text-xs font-medium text-[#F5EFE4] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C] cursor-pointer"
                      >
                        <option value="recent" className="bg-[#12110F]">
                          Más recientes
                        </option>
                        <option value="price-asc" className="bg-[#12110F]">
                          Menor precio
                        </option>
                        <option value="price-desc" className="bg-[#12110F]">
                          Mayor precio
                        </option>
                      </select>
                    </div>
                  </div>

                  {activeFiltersCount > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5B865] hover:underline cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpiar filtros activos</span>
                    </button>
                  )}
                </div>

                {/* Product Grid */}
                {loading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="space-y-3 animate-pulse">
                        <div className="aspect-[4/3] bg-[#181612] rounded-lg border border-[#2A241A]" />
                        <div className="h-3 w-28 bg-[#181612] rounded" />
                        <div className="h-5 w-48 bg-[#181612] rounded" />
                        <div className="h-4 w-24 bg-[#181612] rounded" />
                      </div>
                    ))}
                  </div>
                ) : loadError ? (
                  <div className="py-16 text-center text-sm text-[#E07A70]">
                    {loadError}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="py-20 text-center border border-[#2A241A] rounded-xl bg-[#12110F]">
                    <p className="text-base font-semibold text-[#F5EFE4]">
                      No encontramos tenis con esos filtros
                    </p>
                    <p className="mt-1 text-sm text-[#B0A695]">
                      Prueba otra talla, rango de precio o limpia tu búsqueda.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="gold-action mt-5 h-10 px-5 text-xs font-semibold rounded-md cursor-pointer"
                    >
                      Ver todo el catálogo
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
                    {filteredProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onOpenDetail={(p) => setDetailProductId(p.id)}
                        onAddToCart={(p, sz) => handleAddToCart(p, sz, 1)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#2A241A] bg-[#0D0C0A]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#B0A695]">
          <div className="flex items-center gap-3">
            <img
              src={BRAND_LOGO_URL}
              alt={settings.storeName}
              className="w-8 h-8 rounded object-cover border border-[#D4A24C]/40 shrink-0"
            />
            <div>
              <span className="font-semibold text-[#E5B865]">{settings.storeName}</span>
              <span className="mx-2 text-[#5D5445]" aria-hidden="true">·</span>
              <span>Pedidos por WhatsApp y pago contraentrega o transferencia</span>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => {
                navigateTo('store');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="hover:text-[#E5B865] cursor-pointer"
            >
              Tienda
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className="hover:text-[#E5B865] cursor-pointer"
            >
              Panel Admin
            </button>
          </div>
        </div>
      </footer>

      <ProductDetailModal
        product={detailProduct}
        onClose={() => setDetailProductId(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        products={publicProducts}
        settings={settings}
        notices={cartNotices}
        onDismissNotices={() => setCartNotices([])}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCart([])}
        onApplyValidationIssues={handleApplyValidationIssues}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-rise fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 max-w-sm bg-[#181612] border border-[#D4A24C]/55 text-[#F5EFE4] px-4 py-3 rounded-lg shadow-2xl text-xs font-medium flex items-center gap-3"
        >
          <span className="leading-snug">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Cerrar aviso"
            className="text-[#B0A695] hover:text-[#E5B865] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
