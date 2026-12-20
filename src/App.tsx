import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { AdminAuthView } from './components/AdminAuthView';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import { Header, type AppView } from './components/Header';
import { InvoicePage } from './components/InvoicePage';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SafeImage } from './components/SafeImage';
import { playNewOrderChime } from './lib/sound';
import { supabaseBrowserClient } from './lib/supabaseClient';
import {
  DEFAULT_STORE_NAME,
  STANDARD_SIZES,
  formatCOP,
  getDefaultPermissions,
  getDefaultReceiptSettings,
  getPrimaryImage,
  type AdminUser,
  type BackendMeta,
  type CartItem,
  type CartValidationIssue,
  type Category,
  type Order,
  type Product,
  type StoreSettings,
} from './types/store';

const CART_STORAGE_KEY = 'terliches_online_store_cart_v1';
const ADMIN_TOKEN_STORAGE_KEY = 'terliches_admin_session_v1';
const HERO_IMAGE = '/src/assets/images/hero_sneaker_editorial_1797797472840.jpg';

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: DEFAULT_STORE_NAME,
  whatsappNumber: '',
  shippingFee: 15000,
  freeShippingThreshold: 350000,
  autoSendInvoice: true,
  currency: 'COP',
  receipt: getDefaultReceiptSettings(DEFAULT_STORE_NAME),
  permissions: getDefaultPermissions(),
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

function loadSavedAdminToken(): string | null {
  try {
    const token = window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

function saveAdminToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Storage quota ignored
  }
}

function getInvoiceTokenFromPath(pathname = window.location.pathname): string | null {
  const match = pathname.match(/^\/factura\/([a-f0-9]{24,64})$/i);
  return match ? match[1] : null;
}

function getInitialView(): AppView {
  const path = window.location.pathname;
  if (getInvoiceTokenFromPath(path)) return 'invoice';
  return path === '/admin' || path.startsWith('/admin/') ? 'admin' : 'store';
}

export default function App() {
  const [view, setView] = useState<AppView>(getInitialView);
  const [invoiceRouteToken, setInvoiceRouteToken] = useState<string | null>(() =>
    getInvoiceTokenFromPath()
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const navigate = useCallback((nextView: AppView) => {
    setView(nextView);
    if (nextView !== 'invoice') {
      setInvoiceRouteToken(null);
    }
    const targetPath = nextView === 'admin' ? '/admin' : '/';
    if (nextView !== 'invoice' && window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setView(getInitialView());
      setInvoiceRouteToken(getInvoiceTokenFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Server-synced state
  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [meta, setMeta] = useState<BackendMeta>({
    storageMode: 'local',
    supabaseProjectRef: 'rdtmdrpfeqyszitegtrp',
    realtimeEnabled: true,
  });

  // Admin auth (persisted in localStorage and verified server-side so refreshes keep the session)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [restoringAdmin, setRestoringAdmin] = useState<boolean>(() => Boolean(loadSavedAdminToken()));
  const [unreadOrdersCount, setUnreadOrdersCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Refs for WebSocket handler closure safety
  const adminTokenRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(true);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Customer cart (persisted in localStorage per RF-06)
  const [cart, setCart] = useState<CartItem[]>(loadSavedCart);
  const cartRef = useRef<CartItem[]>(cart);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotices, setCartNotices] = useState<string[]>([]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  // Filters (RF-02)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [selectedBrand, setSelectedBrand] = useState('Todas');
  const [selectedSizeFilter, setSelectedSizeFilter] = useState('Todas');
  const [priceRangeId, setPriceRangeId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'price-asc' | 'price-desc'>('recent');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  // Persist cart
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage quota ignored
    }
  }, [cart]);

  // Real-time cart reconciliation against updated catalog (RF-18)
  const reconcileCartWithProducts = useCallback((latestProducts: Product[]) => {
    const prevCart = cartRef.current;
    if (prevCart.length === 0) return;

    const byId = new Map(latestProducts.map((p) => [p.id, p]));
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

    if (changed) {
      cartRef.current = nextCart;
      setCart(nextCart);
    }
    if (newNotices.length > 0) {
      setCartNotices((old) => [...newNotices, ...old].slice(0, 6));
    }
  }, []);

  // Fetch initial catalog, categories & settings
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/products').then((r) => r.json()),
      fetch('/api/settings').then((r) => r.json()),
      fetch('/api/categories').then((r) => r.json()),
    ])
      .then(([prodData, settData, catData]) => {
        if (!active) return;
        const list = Array.isArray(prodData.products) ? (prodData.products as Product[]) : [];
        setPublicProducts(list);
        reconcileCartWithProducts(list);
        if (settData.settings) setSettings(settData.settings as StoreSettings);
        if (Array.isArray(catData.categories)) setCategories(catData.categories as Category[]);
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
  }, [reconcileCartWithProducts]);

  // Keep document title synchronized with store name
  useEffect(() => {
    document.title = `${settings.storeName} — Catálogo y Pedidos en Tiempo Real`;
  }, [settings.storeName]);

  // Restore saved admin session across page refreshes
  useEffect(() => {
    const savedToken = loadSavedAdminToken();
    if (!savedToken) {
      setRestoringAdmin(false);
      return;
    }

    let active = true;
    fetch('/api/admin/me', {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          saveAdminToken(null);
          return;
        }
        if (!res.ok) return;
        const meData = await res.json();
        if (!meData.user) {
          saveAdminToken(null);
          return;
        }
        setAdminToken(savedToken);
        setAdminUser(meData.user as AdminUser);
        if (meData.meta) setMeta(meData.meta as BackendMeta);

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'auth', token: savedToken }));
        }

        const [prodRes, ordRes] = await Promise.all([
          fetch('/api/admin/products', { headers: { Authorization: `Bearer ${savedToken}` } }),
          fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${savedToken}` } }),
        ]);
        if (!active) return;
        if (prodRes.ok) {
          const prodData = await prodRes.json();
          if (Array.isArray(prodData.products)) setAdminProducts(prodData.products as Product[]);
        }
        if (ordRes.ok) {
          const ordData = await ordRes.json();
          if (Array.isArray(ordData.orders)) setOrders(ordData.orders as Order[]);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setRestoringAdmin(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Keep cart synced in real time whenever publicProducts updates (RF-18)
  useEffect(() => {
    if (!loading) {
      reconcileCartWithProducts(publicProducts);
    }
  }, [publicProducts, loading, reconcileCartWithProducts]);

  // Real-time WebSocket connection with auto-reconnect (RF-17, RF-18, RF-19)
  useEffect(() => {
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
              categories?: Category[];
              meta?: BackendMeta;
            };
            if (Array.isArray(payload.products)) {
              setPublicProducts(payload.products);
            }
            if (Array.isArray(payload.categories)) {
              setCategories(payload.categories);
            }
            if (payload.settings) setSettings(payload.settings);
            if (payload.meta) setMeta(payload.meta);
          } else if (msg.event === 'category:created') {
            const created = msg.data as Category;
            setCategories((prev) => {
              if (prev.some((c) => c.id === created.id)) return prev;
              return [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es'));
            });
          } else if (msg.event === 'category:deleted') {
            const { id } = msg.data as { id: string };
            setCategories((prev) => prev.filter((c) => c.id !== id));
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
            if (adminTokenRef.current) {
              setAdminProducts((prev) => {
                const exists = prev.some((p) => p.id === updated.id);
                return exists
                  ? prev.map((p) => (p.id === updated.id ? updated : p))
                  : [updated, ...prev];
              });
            }
          } else if (msg.event === 'product:deleted') {
            const { id } = msg.data as { id: string };
            setPublicProducts((prev) => prev.filter((p) => p.id !== id));
          } else if (msg.event === 'admin:product:deleted') {
            const { id } = msg.data as { id: string };
            setAdminProducts((prev) => prev.filter((p) => p.id !== id));
          } else if (msg.event === 'settings:updated') {
            setSettings(msg.data as StoreSettings);
          } else if (msg.event === 'order:created') {
            const newOrder = msg.data as Order;
            setOrders((prev) => {
              if (prev.some((o) => o.id === newOrder.id)) return prev;
              return [newOrder, ...prev];
            });
            setUnreadOrdersCount((c) => c + 1);
            if (soundEnabledRef.current) {
              playNewOrderChime();
            }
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
  }, [reconcileCartWithProducts, showToast]);

  // Optional direct Supabase Realtime subscription if VITE_SUPABASE_ANON_KEY is provided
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
                reconcileCartWithProducts(data.products);
              }
            })
            .catch(() => undefined);
        }
      )
      .subscribe();

    return () => {
      void supabaseBrowserClient?.removeChannel(channel);
    };
  }, [reconcileCartWithProducts]);

  // Derived filter options & filtered catalog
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

  // Cart handlers (RF-04, RF-05)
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
    const maxStock =
      product?.sizes.find((s) => s.size === size && s.active)?.stock ?? 0;

    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId || item.size !== size) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (delta > 0 && maxStock <= 0) {
            showToast(`La talla ${size} ya no tiene stock disponible.`);
            return item;
          }
          if (delta > 0 && nextQty > maxStock) {
            showToast(`Solo hay ${maxStock} disponibles en talla ${size}.`);
            return { ...item, quantity: maxStock };
          }
          return { ...item, quantity: Math.min(nextQty, maxStock > 0 ? maxStock : item.quantity) };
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
          reconcileCartWithProducts(data.products);
        }
      })
      .catch(() => undefined);
  };

  // Admin authentication callbacks
  const handleAdminAuthenticated = async (
    token: string,
    user: AdminUser,
    backendMeta: BackendMeta
  ) => {
    saveAdminToken(token);
    setAdminToken(token);
    setAdminUser(user);
    setMeta(backendMeta);
    setRestoringAdmin(false);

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

  const clearAdminSession = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'logout' }));
    }
    saveAdminToken(null);
    setAdminToken(null);
    setAdminUser(null);
    setAdminProducts([]);
    setOrders([]);
    setUnreadOrdersCount(0);
  }, []);

  const handleAdminLogout = () => {
    if (adminToken) {
      void fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    }
    clearAdminSession();
    navigate('store');
  };

  const handleSessionExpired = useCallback(() => {
    clearAdminSession();
    navigate('admin');
    showToast('Tu sesión expiró. Inicia sesión nuevamente.');
  }, [clearAdminSession, navigate, showToast]);

  const isFullscreenAdmin = view === 'admin' && Boolean(adminToken && adminUser && !restoringAdmin);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F6] text-[#141414]">
      {!isFullscreenAdmin && (
        <Header
          view={view}
          cartCount={cartCount}
          storeName={settings.storeName}
          categories={categories}
          onNavigate={navigate}
          onSelectCategory={setSelectedCategory}
          onOpenCart={() => setCartOpen(true)}
        />
      )}

      <main className="flex-1">
        {view === 'invoice' && invoiceRouteToken ? (
          <InvoicePage token={invoiceRouteToken} onGoHome={() => navigate('store')} />
        ) : view === 'admin' ? (
          restoringAdmin ? (
            <div className="max-w-md mx-auto py-24 px-6 text-center text-sm text-[#61615C]">
              Restaurando sesión segura...
            </div>
          ) : adminToken && adminUser ? (
            <AdminDashboard
              token={adminToken}
              user={adminUser}
              meta={meta}
              categories={categories}
              products={adminProducts}
              orders={orders}
              settings={settings}
              unreadOrdersCount={unreadOrdersCount}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onClearUnreadOrders={() => setUnreadOrdersCount(0)}
              onCategoriesChange={setCategories}
              onProductsChange={setAdminProducts}
              onOrdersChange={setOrders}
              onSettingsChange={setSettings}
              onUserChange={setAdminUser}
              onGoStore={() => navigate('store')}
              onLogout={handleAdminLogout}
              onSessionExpired={handleSessionExpired}
              onNotify={showToast}
            />
          ) : (
            <AdminAuthView onAuthenticated={handleAdminAuthenticated} />
          )
        ) : (
          <>
            {/* Editorial Storefront Hero */}
            <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 lg:pt-10 lg:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-between py-2 lg:py-6">
                  <div>
                    <p className="text-xs font-medium text-[#61615C]">
                      Colección vigente · Stock por talla en vivo
                    </p>
                    <h1
                      className="mt-4 text-[clamp(2.35rem,4.1vw,3.5rem)] leading-[1.06] tracking-[-0.025em] font-semibold text-[#141414]"
                    >
                      Tenis diseñados para el ritmo urbano.
                    </h1>
                    <p className="mt-5 text-[15px] leading-relaxed text-[#52524E] max-w-md">
                      Elige tu talla con disponibilidad confirmada al instante y finaliza tu
                      pedido directo por WhatsApp con pago contraentrega o transferencia.
                    </p>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <a
                      href="#catalogo"
                      className="inline-flex items-center gap-2 h-11 px-6 bg-[#141414] text-white text-sm font-semibold rounded-md hover:bg-[#2A2A28] transition-colors whitespace-nowrap"
                    >
                      <span>Explorar catálogo</span>
                      <ArrowDownRight className="w-4 h-4" />
                    </a>
                    <span className="text-xs text-[#61615C] tabular-nums">
                      Envío gratis desde {formatCOP(settings.freeShippingThreshold)}
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <div className="w-full h-full min-h-[300px] lg:min-h-[430px] rounded-xl overflow-hidden bg-[#EFEFED]">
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

            {/* Catalog Section (RF-01, RF-02, RF-04) */}
            <section
              id="catalogo"
              className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pb-20 scroll-mt-20"
            >
              <div className="border-t border-[#E5E5E1] pt-10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#141414]">
                      Catálogo disponible
                    </h2>
                    <p className="mt-1 text-sm text-[#61615C] tabular-nums">
                      {filteredProducts.length}{' '}
                      {filteredProducts.length === 1 ? 'referencia' : 'referencias'}
                      {activeFiltersCount > 0 ? ' encontradas' : ' en tienda'}
                    </p>
                  </div>

                  {/* Category Segmented Tabs (dynamic from admin categories) */}
                  {categories.length > 0 && (
                    <div className="flex items-center gap-1 p-1 bg-[#EAEAE5] rounded-md overflow-x-auto max-w-full">
                      {['Todas', ...categories.map((c) => c.name)].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            selectedCategory === cat
                              ? 'bg-white text-[#141414] shadow-xs'
                              : 'text-[#52524E] hover:text-[#141414]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Search & Filters Toolbar */}
                <div className="mb-8 space-y-3">
                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#7A7A75] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar por modelo, marca o estilo..."
                        className="w-full h-10 pl-10 pr-4 text-sm bg-white border border-[#D8D8D3] rounded-md focus:outline-none focus:border-[#141414]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowFiltersMobile((s) => !s)}
                      className="md:hidden h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold bg-white border border-[#D8D8D3] rounded-md"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}</span>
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
                        className="h-10 px-3 text-xs font-medium bg-white border border-[#D8D8D3] rounded-md focus:outline-none focus:border-[#141414] cursor-pointer"
                      >
                        {availableBrands.map((brand) => (
                          <option key={brand} value={brand}>
                            {brand === 'Todas' ? 'Marca: Todas' : brand}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filtrar por talla disponible"
                        value={selectedSizeFilter}
                        onChange={(e) => setSelectedSizeFilter(e.target.value)}
                        className="h-10 px-3 text-xs font-medium bg-white border border-[#D8D8D3] rounded-md focus:outline-none focus:border-[#141414] cursor-pointer tabular-nums"
                      >
                        <option value="Todas">Talla: Todas</option>
                        {STANDARD_SIZES.map((sz) => (
                          <option key={sz} value={sz}>
                            Talla {sz}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filtrar por rango de precio"
                        value={priceRangeId}
                        onChange={(e) => setPriceRangeId(e.target.value)}
                        className="h-10 px-3 text-xs font-medium bg-white border border-[#D8D8D3] rounded-md focus:outline-none focus:border-[#141414] cursor-pointer"
                      >
                        {PRICE_RANGES.map((r) => (
                          <option key={r.id} value={r.id}>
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
                        className="h-10 px-3 text-xs font-medium bg-white border border-[#D8D8D3] rounded-md focus:outline-none focus:border-[#141414] cursor-pointer"
                      >
                        <option value="recent">Más recientes</option>
                        <option value="price-asc">Menor precio</option>
                        <option value="price-desc">Mayor precio</option>
                      </select>
                    </div>
                  </div>

                  {activeFiltersCount > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52524E] hover:text-[#141414] cursor-pointer"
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
                        <div className="aspect-[4/3] bg-[#E8E8E4] rounded-lg" />
                        <div className="h-3 w-28 bg-[#E8E8E4] rounded" />
                        <div className="h-5 w-48 bg-[#E8E8E4] rounded" />
                        <div className="h-4 w-24 bg-[#E8E8E4] rounded" />
                      </div>
                    ))}
                  </div>
                ) : loadError ? (
                  <div className="py-16 text-center text-sm text-[#8C2D25]">
                    {loadError}
                  </div>
                ) : publicProducts.length === 0 ? (
                  <div className="py-20 text-center border border-[#E5E5E1] rounded-xl bg-white">
                    <p className="text-base font-semibold text-[#141414]">
                      Aún no hay modelos publicados
                    </p>
                    <p className="mt-1 text-sm text-[#61615C]">
                      Agrega tus primeros tenis desde el panel de administración para mostrarlos aquí.
                    </p>
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="py-20 text-center border border-[#E5E5E1] rounded-xl bg-white">
                    <p className="text-base font-semibold text-[#141414]">
                      No encontramos tenis con esos filtros
                    </p>
                    <p className="mt-1 text-sm text-[#61615C]">
                      Prueba otra talla, rango de precio o limpia tu búsqueda.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-5 h-10 px-5 text-xs font-semibold bg-[#141414] text-white rounded-md hover:bg-[#2A2A28] cursor-pointer"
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

      {/* Clean Minimal Footer */}
      {!isFullscreenAdmin && (
        <footer className="no-print border-t border-[#E5E5E1] bg-white">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#61615C]">
            <div>
              <span className="font-semibold text-[#141414]">{settings.storeName}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>Pedidos por WhatsApp y pago contraentrega o transferencia</span>
            </div>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => {
                  navigate('store');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-[#141414] cursor-pointer"
              >
                Tienda
              </button>
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="hover:text-[#141414] cursor-pointer"
              >
                Panel Admin
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Product Detail Modal (RF-03) */}
      <ProductDetailModal
        product={detailProduct}
        onClose={() => setDetailProductId(null)}
        onAddToCart={handleAddToCart}
      />

      {/* Cart & WhatsApp Checkout Drawer (RF-05..RF-09, RF-18) */}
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

      {/* Live Toast Notification (customer feedback & admin RF-19 alerts) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-rise fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 max-w-sm bg-[#141414] text-white px-4 py-3 rounded-lg shadow-xl text-xs font-medium flex items-center gap-3"
        >
          <span className="leading-snug">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Cerrar aviso"
            className="text-white/70 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
