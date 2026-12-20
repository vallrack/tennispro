import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  MessageCircle,
  Package,
  Pencil,
  Percent,
  Plus,
  Search,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ORDER_STATUSES,
  buildCustomerWhatsAppUrl,
  formatCOP,
  formatDateTimeCO,
  getPrimaryImage,
  getTotalAvailableStock,
  type AdminUser,
  type BackendMeta,
  type Order,
  type OrderStatus,
  type Product,
  type StoreSettings,
} from '../types/store';
import { BRAND_LOGO_URL } from './Header';
import { ProductEditorModal } from './ProductEditorModal';
import { SafeImage } from './SafeImage';

type AdminTab = 'orders' | 'inventory' | 'promotions' | 'settings';

interface AdminDashboardProps {
  token: string;
  user: AdminUser;
  meta: BackendMeta;
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  unreadOrdersCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onClearUnreadOrders: () => void;
  onProductsChange: (next: Product[]) => void;
  onOrdersChange: (next: Order[]) => void;
  onSettingsChange: (next: StoreSettings) => void;
  onLogout: () => void;
  onNotify: (message: string) => void;
}

const STATUS_TEXT_CLASS: Record<OrderStatus, string> = {
  Pendiente: 'text-[#E5B865]',
  Confirmado: 'text-[#7AB3FF]',
  'En camino': 'text-[#C4A6FF]',
  Entregado: 'text-[#6CC48E]',
  Cancelado: 'text-[#E07A70]',
};

export function AdminDashboard({
  token,
  user,
  meta,
  products,
  orders,
  settings,
  unreadOrdersCount,
  soundEnabled,
  onToggleSound,
  onClearUnreadOrders,
  onProductsChange,
  onOrdersChange,
  onSettingsChange,
  onLogout,
  onNotify,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('orders');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'Todos' | OrderStatus>('Todos');
  const [inventorySearch, setInventorySearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [promoPriceInputs, setPromoPriceInputs] = useState<Record<string, string>>({});
  const [promoBaseInputs, setPromoBaseInputs] = useState<Record<string, string>>({});
  const [savingPromoId, setSavingPromoId] = useState<string | null>(null);

  const [storeName, setStoreName] = useState(settings.storeName);
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [shippingFee, setShippingFee] = useState(String(settings.shippingFee));
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(
    String(settings.freeShippingThreshold)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  useEffect(() => {
    setStoreName(settings.storeName);
    setWhatsappNumber(settings.whatsappNumber);
    setShippingFee(String(settings.shippingFee));
    setFreeShippingThreshold(String(settings.freeShippingThreshold));
  }, [settings]);

  useEffect(() => {
    if (tab === 'orders' && unreadOrdersCount > 0) {
      onClearUnreadOrders();
    }
  }, [tab, unreadOrdersCount, onClearUnreadOrders]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'Todos') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  const filteredProducts = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, inventorySearch]);

  const totalPendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'Pendiente').length,
    [orders]
  );

  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelado')
        .reduce((sum, o) => sum + o.total, 0),
    [orders]
  );

  const totalPairsInStock = useMemo(
    () => products.reduce((sum, p) => sum + getTotalAvailableStock(p), 0),
    [products]
  );

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.order) {
        onNotify(data.error || 'No se pudo actualizar el estado del pedido.');
        return;
      }
      onOrdersChange(
        orders.map((o) => (o.id === orderId ? (data.order as Order) : o))
      );
      onNotify(`Pedido ${data.order.orderNumber} actualizado a ${nextStatus}.`);
    } catch {
      onNotify('Error de conexión al actualizar el pedido.');
    }
  };

  const handleToggleProductActive = async (product: Product) => {
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !product.active }),
      });
      const data = await res.json();
      if (!res.ok || !data.product) {
        onNotify(data.error || 'No se pudo actualizar la visibilidad.');
        return;
      }
      const updated = data.product as Product;
      onProductsChange(products.map((p) => (p.id === updated.id ? updated : p)));
      onNotify(
        updated.active
          ? `${updated.name} ahora es visible en la tienda.`
          : `${updated.name} fue ocultado del catálogo.`
      );
    } catch {
      onNotify('Error de conexión al actualizar visibilidad.');
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      const res = await fetch(`/api/admin/products/${productId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify(data.error || 'No se pudo eliminar el producto.');
        return;
      }
      onProductsChange(products.filter((p) => p.id !== productId));
      setConfirmDeleteId(null);
      onNotify('Producto eliminado definitivamente.');
    } catch {
      onNotify('Error de conexión al eliminar.');
    }
  };

  const handleProductSaved = (saved: Product, isNew: boolean) => {
    if (isNew) {
      const exists = products.some((p) => p.id === saved.id);
      onProductsChange(
        exists ? products.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...products]
      );
      onNotify(`Nuevo modelo publicado: ${saved.name}.`);
    } else {
      onProductsChange(products.map((p) => (p.id === saved.id ? saved : p)));
      onNotify(`Cambios guardados en ${saved.name}.`);
    }
    setEditorOpen(false);
    setEditingProduct(null);
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storeName: storeName.trim(),
          whatsappNumber: whatsappNumber.replace(/\D/g, ''),
          shippingFee: Math.max(0, Number(shippingFee) || 0),
          freeShippingThreshold: Math.max(0, Number(freeShippingThreshold) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.settings) {
        onNotify(data.error || 'No se pudo guardar la configuración.');
        return;
      }
      onSettingsChange(data.settings as StoreSettings);
      setSettingsSavedMsg('Configuración guardada y sincronizada en tiempo real.');
    } catch {
      onNotify('Error de conexión al guardar la configuración.');
    } finally {
      setSavingSettings(false);
    }
  };

  const activePromotionsCount = useMemo(
    () =>
      products.filter(
        (p) => p.compareAtPrice !== null && p.compareAtPrice > p.price
      ).length,
    [products]
  );

  const handleApplyPromoPercent = async (product: Product, percentOff: number) => {
    const basePrice =
      product.compareAtPrice && product.compareAtPrice > product.price
        ? product.compareAtPrice
        : product.price;
    const discountedPrice = Math.max(
      1000,
      Math.round((basePrice * (1 - percentOff / 100)) / 100) * 100
    );
    await handleSavePromotion(product, discountedPrice, basePrice);
  };

  const handleSavePromotion = async (
    product: Product,
    newPrice: number,
    compareAtPrice: number | null
  ) => {
    if (!Number.isFinite(newPrice) || newPrice < 1000) {
      onNotify('Ingresa un precio promocional válido (mínimo $1.000).');
      return;
    }
    if (compareAtPrice !== null && compareAtPrice <= newPrice) {
      onNotify('El precio original tachado debe ser mayor al precio de oferta.');
      return;
    }
    setSavingPromoId(product.id);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          price: Math.round(newPrice),
          compareAtPrice: compareAtPrice !== null ? Math.round(compareAtPrice) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.product) {
        onNotify(data.error || 'No se pudo actualizar la promoción.');
        return;
      }
      const updated = data.product as Product;
      onProductsChange(products.map((p) => (p.id === updated.id ? updated : p)));
      setPromoPriceInputs((prev) => ({ ...prev, [product.id]: '' }));
      setPromoBaseInputs((prev) => ({ ...prev, [product.id]: '' }));
      onNotify(
        compareAtPrice
          ? `Promoción aplicada en ${updated.name}: ${formatCOP(updated.price)}.`
          : `Promoción removida en ${updated.name}.`
      );
    } catch {
      onNotify('Error de conexión al guardar la promoción.');
    } finally {
      setSavingPromoId(null);
    }
  };

  const previewCleanPhone = whatsappNumber.replace(/\D/g, '') || '573001234567';
  const previewWhatsAppMessage = [
    `Hola *${storeName.trim() || settings.storeName}*, acabo de registrar mi pedido *#ORD-1025*.`,
    ``,
    `*Cliente:* Camila Herrera`,
    `*Celular:* 300 456 7890`,
    `*Entrega:* Medellín — Cra 43A #14-109`,
    `*Método de pago:* Contraentrega`,
    ``,
    `*Detalle del pedido:*`,
    `• AeroStride Carbon Silver (Talla 40) x1 — $389.900`,
    ``,
    `*Envío:* Gratis`,
    `*Total a pagar:* $389.900`,
  ].join('\n');
  const previewWhatsAppUrl = `https://wa.me/${previewCleanPhone}?text=${encodeURIComponent(
    previewWhatsAppMessage
  )}`;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-60 shrink-0 flex flex-col gap-6">
          <div className="pb-5 border-b border-[#2A241A] flex items-center gap-3">
            <img
              src={BRAND_LOGO_URL}
              alt={settings.storeName}
              className="w-10 h-10 rounded-md object-cover border border-[#D4A24C]/45 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-[#F5EFE4] truncate">
                Administración
              </h1>
              <p className="text-xs text-[#B0A695] truncate">{user.email}</p>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`inline-flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'orders'
                  ? 'gold-action font-semibold'
                  : 'text-[#B0A695] hover:bg-[#181612] hover:text-[#F5EFE4]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <ClipboardList className="w-4 h-4" />
                <span>Pedidos</span>
              </span>
              {unreadOrdersCount > 0 ? (
                <span className="font-mono text-xs tabular-nums">({unreadOrdersCount})</span>
              ) : (
                <span className="font-mono text-xs opacity-75 tabular-nums">
                  {orders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('inventory')}
              className={`inline-flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'inventory'
                  ? 'gold-action font-semibold'
                  : 'text-[#B0A695] hover:bg-[#181612] hover:text-[#F5EFE4]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Package className="w-4 h-4" />
                <span>Inventario</span>
              </span>
              <span className="font-mono text-xs opacity-75 tabular-nums">
                {products.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('promotions')}
              className={`inline-flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'promotions'
                  ? 'gold-action font-semibold'
                  : 'text-[#B0A695] hover:bg-[#181612] hover:text-[#F5EFE4]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Percent className="w-4 h-4" />
                <span>Promociones</span>
              </span>
              <span className="font-mono text-xs opacity-75 tabular-nums">
                {activePromotionsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'settings'
                  ? 'gold-action font-semibold'
                  : 'text-[#B0A695] hover:bg-[#181612] hover:text-[#F5EFE4]'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>WhatsApp y tienda</span>
            </button>
          </nav>

          <div className="pt-4 border-t border-[#2A241A] flex lg:flex-col gap-2">
            <button
              type="button"
              onClick={onToggleSound}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#B0A695] hover:text-[#E5B865] hover:bg-[#181612] rounded-md transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#D4A24C]" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span>{soundEnabled ? 'Alerta sonora activa' : 'Sonido silenciado'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#E07A70] hover:bg-[#2A1412] rounded-md transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <section className="flex-1 min-w-0 space-y-6">
          {/* Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#2A241A] divide-y lg:divide-y-0 lg:divide-x divide-[#2A241A]">
            <div className="py-4 pr-4">
              <p className="text-xs text-[#B0A695]">Pedidos pendientes</p>
              <p className="mt-1 text-2xl font-semibold text-[#E5B865] tabular-nums">
                {totalPendingOrders}
              </p>
            </div>
            <div className="py-4 pl-4 lg:px-6">
              <p className="text-xs text-[#B0A695]">Ventas acumuladas</p>
              <p className="mt-1 text-2xl font-semibold text-[#F5EFE4] tabular-nums">
                {formatCOP(totalRevenue)}
              </p>
            </div>
            <div className="py-4 pr-4 lg:px-6">
              <p className="text-xs text-[#B0A695]">Referencias</p>
              <p className="mt-1 text-2xl font-semibold text-[#F5EFE4] tabular-nums">
                {products.length}
              </p>
            </div>
            <div className="py-4 pl-4">
              <p className="text-xs text-[#B0A695]">Pares en stock</p>
              <p className="mt-1 text-2xl font-semibold text-[#F5EFE4] tabular-nums">
                {totalPairsInStock}
              </p>
            </div>
          </div>

          {/* ORDERS TAB */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#F5EFE4]">Bandeja de pedidos</h2>
                <div className="flex items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-md overflow-x-auto max-w-full">
                  {(['Todos', ...ORDER_STATUSES] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        orderStatusFilter === st
                          ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                          : 'text-[#B0A695] hover:text-[#F5EFE4]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-16 text-center border border-[#2A241A] rounded-lg bg-[#12110F]">
                  <Bell className="w-8 h-8 text-[#5D5445] mx-auto stroke-[1.5]" />
                  <p className="mt-3 text-sm font-medium text-[#F5EFE4]">
                    No hay pedidos en esta vista
                  </p>
                  <p className="mt-1 text-xs text-[#B0A695]">
                    Los nuevos pedidos de la tienda aparecerán aquí al instante.
                  </p>
                </div>
              ) : (
                <div className="bg-[#12110F] border border-[#2A241A] rounded-lg overflow-hidden divide-y divide-[#2A241A]">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-[#181612] transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#B0A695]">
                          <span className="font-mono font-medium text-[#E5B865]">
                            {order.orderNumber}
                          </span>
                          <span className="text-[#5D5445]" aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDateTimeCO(order.createdAt)}
                          </span>
                          <span className="text-[#5D5445]" aria-hidden="true">·</span>
                          <span className="capitalize">{order.paymentMethod}</span>
                        </div>

                        <div className="text-sm font-semibold text-[#F5EFE4]">
                          {order.customerName}
                          <span className="font-normal text-[#B0A695] ml-2 tabular-nums">
                            {order.customerPhone}
                          </span>
                        </div>

                        <p className="text-xs text-[#B0A695]">
                          {order.deliveryType === 'recoger'
                            ? 'Recoger en tienda'
                            : `${order.city} — ${order.address}`}
                        </p>

                        <ul className="pt-1 space-y-0.5 text-xs text-[#D6CEBF]">
                          {order.items.map((item, idx) => (
                            <li key={`${item.productId}-${item.size}-${idx}`}>
                              {item.quantity}× {item.name} — Talla {item.size}{' '}
                              <span className="text-[#B0A695] tabular-nums">
                                ({formatCOP(item.unitPrice * item.quantity)})
                              </span>
                            </li>
                          ))}
                        </ul>

                        {order.notes && (
                          <p className="text-xs text-[#B0A695] italic pt-0.5">
                            Nota: {order.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                        <div className="text-left sm:text-right mr-2">
                          <p className="text-xs text-[#B0A695]">Total</p>
                          <p className="text-base font-semibold text-[#E5B865] tabular-nums">
                            {formatCOP(order.total)}
                          </p>
                        </div>

                        <select
                          aria-label={`Estado de ${order.orderNumber}`}
                          value={order.status}
                          onChange={(e) =>
                            handleStatusChange(order.id, e.target.value as OrderStatus)
                          }
                          className={`h-9 px-2.5 text-xs font-semibold bg-[#090908] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C] cursor-pointer ${
                            STATUS_TEXT_CLASS[order.status]
                          }`}
                        >
                          {ORDER_STATUSES.map((status) => (
                            <option
                              key={status}
                              value={status}
                              className="bg-[#12110F] text-[#F5EFE4]"
                            >
                              {status}
                            </option>
                          ))}
                        </select>

                        <a
                          href={buildCustomerWhatsAppUrl(order)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1B7A43] hover:bg-[#166537] rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* INVENTORY TAB */}
          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-[#8E8474] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Buscar por modelo, marca o categoría..."
                    className="w-full h-10 pl-9 pr-3 text-sm text-[#F5EFE4] placeholder-[#6B6152] bg-[#12110F] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setEditorOpen(true);
                  }}
                  className="gold-action h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo par de tenis</span>
                </button>
              </div>

              <div className="bg-[#12110F] border border-[#2A241A] rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="border-b border-[#2A241A] text-xs font-medium text-[#B0A695]">
                      <th className="py-3 px-4">Producto</th>
                      <th className="py-3 px-4 text-right">Precio</th>
                      <th className="py-3 px-4 text-right">Stock total</th>
                      <th className="py-3 px-4">Visibilidad</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A241A] text-sm">
                    {filteredProducts.map((product) => {
                      const stockTotal = getTotalAvailableStock(product);
                      const hasOffer =
                        product.compareAtPrice !== null &&
                        product.compareAtPrice > product.price;
                      return (
                        <tr
                          key={product.id}
                          className="hover:bg-[#181612] transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-14 h-11 rounded bg-[#EAEAE6] overflow-hidden shrink-0 border border-[#2A241A]">
                                <SafeImage
                                  src={getPrimaryImage(product)}
                                  alt={product.name}
                                  className="w-full h-full object-cover"
                                  containerClassName="w-full h-full"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#F5EFE4] truncate">
                                  {product.name}
                                </p>
                                <p className="text-xs text-[#B0A695]">
                                  {product.brand} · {product.category}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-[#E5B865]">
                              {formatCOP(product.price)}
                            </span>
                            {hasOffer && product.compareAtPrice && (
                              <span className="block text-xs text-[#8E8474] line-through">
                                {formatCOP(product.compareAtPrice)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <span
                              className={
                                stockTotal === 0
                                  ? 'text-[#E07A70] font-medium'
                                  : stockTotal <= 5
                                    ? 'text-[#E5B865] font-medium'
                                    : 'text-[#F5EFE4]'
                              }
                            >
                              {stockTotal} pares
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleProductActive(product)}
                              className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline ${
                                product.active ? 'text-[#6CC48E]' : 'text-[#8E8474]'
                              }`}
                            >
                              {product.active ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                              <span>{product.active ? 'Visible' : 'Oculto'}</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProduct(product);
                                  setEditorOpen(true);
                                }}
                                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#F5EFE4] border border-[#332B1E] rounded hover:border-[#D4A24C] hover:text-[#E5B865] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>

                              {confirmDeleteId === product.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProduct(product.id)}
                                    className="h-8 px-2 text-xs font-semibold bg-[#8C2D25] text-white rounded cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="h-8 px-2 text-xs text-[#B0A695] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(product.id)}
                                  aria-label={`Eliminar ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center text-[#8E8474] hover:text-[#E07A70] rounded cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PROMOTIONS TAB (RF-13) */}
          {tab === 'promotions' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#F5EFE4]">
                    Promociones y descuentos
                  </h2>
                  <p className="mt-1 text-xs text-[#B0A695]">
                    Todo cambio se refleja al instante en el catálogo de tus clientes y
                    actualiza los precios en los carritos activos.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#E5B865] tabular-nums">
                  {activePromotionsCount} ofertas activas
                </span>
              </div>

              <div className="bg-[#12110F] border border-[#2A241A] rounded-lg divide-y divide-[#2A241A]">
                {products.map((product) => {
                  const hasOffer =
                    product.compareAtPrice !== null &&
                    product.compareAtPrice > product.price;
                  const discountPct =
                    hasOffer && product.compareAtPrice
                      ? Math.round(
                          ((product.compareAtPrice - product.price) /
                            product.compareAtPrice) *
                            100
                        )
                      : 0;
                  const baseVal =
                    promoBaseInputs[product.id] ??
                    String(
                      hasOffer && product.compareAtPrice
                        ? product.compareAtPrice
                        : product.price
                    );
                  const saleVal = promoPriceInputs[product.id] ?? String(product.price);
                  const isBusy = savingPromoId === product.id;

                  return (
                    <div
                      key={product.id}
                      className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-[#181612] transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-16 h-12 rounded bg-[#EAEAE6] overflow-hidden shrink-0 border border-[#2A241A]">
                          <SafeImage
                            src={getPrimaryImage(product)}
                            alt={product.name}
                            className="w-full h-full object-cover"
                            containerClassName="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F5EFE4] truncate">
                            {product.name}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                            <span className="text-[#E5B865] font-semibold">
                              {formatCOP(product.price)}
                            </span>
                            {hasOffer && product.compareAtPrice ? (
                              <>
                                <span className="text-[#8E8474] line-through">
                                  {formatCOP(product.compareAtPrice)}
                                </span>
                                <span className="text-[#6CC48E] font-medium">
                                  −{discountPct}%
                                </span>
                              </>
                            ) : (
                              <span className="text-[#8E8474]">Sin promoción</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1">
                          {[10, 15, 20, 30].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApplyPromoPercent(product, pct)}
                              className="h-8 px-2 text-xs font-medium text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded hover:border-[#D4A24C] hover:text-[#E5B865] disabled:opacity-50 cursor-pointer tabular-nums"
                            >
                              −{pct}%
                            </button>
                          ))}
                        </div>

                        <input
                          type="number"
                          min={1000}
                          step={100}
                          aria-label={`Precio normal de ${product.name}`}
                          value={baseVal}
                          onChange={(e) =>
                            setPromoBaseInputs((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          placeholder="Normal"
                          className="w-28 h-8 px-2 text-xs font-mono tabular-nums text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded focus:outline-none focus:border-[#D4A24C]"
                        />

                        <input
                          type="number"
                          min={1000}
                          step={100}
                          aria-label={`Precio oferta de ${product.name}`}
                          value={saleVal}
                          onChange={(e) =>
                            setPromoPriceInputs((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          placeholder="Oferta"
                          className="w-28 h-8 px-2 text-xs font-mono tabular-nums text-[#E5B865] bg-[#090908] border border-[#332B1E] rounded focus:outline-none focus:border-[#D4A24C]"
                        />

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleSavePromotion(
                              product,
                              Number(saleVal),
                              Number(baseVal) > Number(saleVal) ? Number(baseVal) : null
                            )
                          }
                          className="gold-action h-8 px-3 text-xs font-semibold rounded disabled:opacity-50 cursor-pointer"
                        >
                          Aplicar
                        </button>

                        {hasOffer && product.compareAtPrice && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleSavePromotion(product, product.compareAtPrice!, null)
                            }
                            className="h-8 px-2.5 text-xs font-medium text-[#E07A70] border border-[#5B2924] rounded hover:bg-[#2A1412] disabled:opacity-50 cursor-pointer"
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SETTINGS & WHATSAPP TAB */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-6 bg-[#12110F] border border-[#2A241A] rounded-lg p-6 space-y-4"
              >
                <h2 className="text-lg font-semibold text-[#F5EFE4]">
                  Configuración de WhatsApp y tienda
                </h2>

                <div>
                  <label className="block text-xs font-medium text-[#D6CEBF] mb-1.5">
                    Nombre comercial
                  </label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full h-10 px-3 text-sm text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D6CEBF] mb-1.5">
                    Número de WhatsApp donde llegarán los pedidos
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="573001234567"
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                  />
                  <p className="mt-1 text-xs text-[#8E8474]">
                    Escribe código de país + número sin espacios ni signo +. Ej: 573001234567.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#D6CEBF] mb-1.5">
                      Costo de envío (COP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={shippingFee}
                      onChange={(e) => setShippingFee(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D6CEBF] mb-1.5">
                      Envío gratis desde (COP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={freeShippingThreshold}
                      onChange={(e) => setFreeShippingThreshold(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums text-[#F5EFE4] bg-[#090908] border border-[#332B1E] rounded-md focus:outline-none focus:border-[#D4A24C]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="gold-action h-10 px-5 text-xs font-semibold rounded-md disabled:opacity-60 cursor-pointer"
                  >
                    {savingSettings ? 'Guardando...' : 'Guardar configuración'}
                  </button>
                  <a
                    href={previewWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1B7A43] hover:bg-[#166537] rounded-md transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Probar WhatsApp</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                </div>
                {settingsSavedMsg && (
                  <p className="inline-flex items-center gap-1 text-xs font-medium text-[#6CC48E]">
                    <Check className="w-3.5 h-3.5" />
                    {settingsSavedMsg}
                  </p>
                )}

                <div className="pt-4 mt-2 border-t border-[#2A241A] space-y-2 text-xs text-[#B0A695]">
                  <p>
                    Supabase vinculado:{' '}
                    <span className="font-mono text-[#E5B865]">
                      {meta.supabaseProjectRef}
                    </span>{' '}
                    · Modo:{' '}
                    <span className="text-[#F5EFE4] font-medium">
                      {meta.storageMode === 'supabase' ? 'Supabase activo' : 'Respaldo local'}
                    </span>
                  </p>
                </div>
              </form>

              <div className="lg:col-span-6 bg-[#12110F] border border-[#2A241A] rounded-lg p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#F5EFE4]">
                    Así llega cada pedido a tu WhatsApp
                  </h2>
                  <p className="mt-1 text-xs text-[#B0A695]">
                    Tus clientes no necesitan registrarse: arman su carrito, llenan sus
                    datos y el pedido queda guardado aquí antes de abrir tu chat.
                  </p>
                </div>

                <pre className="p-4 rounded-lg bg-[#090908] border border-[#2A241A] text-xs leading-relaxed text-[#E5DFD3] whitespace-pre-wrap font-sans">
                  {previewWhatsAppMessage}
                </pre>

                <p className="text-xs text-[#8E8474]">
                  Destino actual:{' '}
                  <span className="font-mono text-[#E5B865]">
                    wa.me/{previewCleanPhone}
                  </span>
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {editorOpen && (
        <ProductEditorModal
          product={editingProduct}
          token={token}
          onClose={() => {
            setEditorOpen(false);
            setEditingProduct(null);
          }}
          onSaved={handleProductSaved}
        />
      )}
    </div>
  );
}
