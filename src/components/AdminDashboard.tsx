import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ClipboardList,
  Eye,
  EyeOff,
  LogOut,
  MessageCircle,
  Package,
  Pencil,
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
import { ProductEditorModal } from './ProductEditorModal';
import { SafeImage } from './SafeImage';

type AdminTab = 'orders' | 'inventory' | 'settings';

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
  Pendiente: 'text-[#A65F00]',
  Confirmado: 'text-[#1D4ED8]',
  'En camino': 'text-[#6D28D9]',
  Entregado: 'text-[#15693A]',
  Cancelado: 'text-[#8C2D25]',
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

  // Settings form state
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
      onProductsChange(exists ? products.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...products]);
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
      setSettingsSavedMsg('Configuración guardada y sincronizada.');
    } catch {
      onNotify('Error de conexión al guardar la configuración.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-60 shrink-0 flex flex-col gap-6">
          <div className="pb-5 border-b border-[#E5E5E1]">
            <h1 className="text-xl font-semibold text-[#141414]">Administración</h1>
            <p className="mt-1 text-xs text-[#61615C] truncate">{user.email}</p>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`inline-flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'orders'
                  ? 'bg-[#141414] text-white'
                  : 'text-[#52524E] hover:bg-[#ECECE8] hover:text-[#141414]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <ClipboardList className="w-4 h-4" />
                <span>Pedidos</span>
              </span>
              {unreadOrdersCount > 0 ? (
                <span className="font-mono text-xs tabular-nums">({unreadOrdersCount})</span>
              ) : (
                <span className="font-mono text-xs opacity-70 tabular-nums">
                  {orders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('inventory')}
              className={`inline-flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'inventory'
                  ? 'bg-[#141414] text-white'
                  : 'text-[#52524E] hover:bg-[#ECECE8] hover:text-[#141414]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Package className="w-4 h-4" />
                <span>Inventario</span>
              </span>
              <span className="font-mono text-xs opacity-70 tabular-nums">
                {products.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'settings'
                  ? 'bg-[#141414] text-white'
                  : 'text-[#52524E] hover:bg-[#ECECE8] hover:text-[#141414]'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Configuración</span>
            </button>
          </nav>

          <div className="pt-4 border-t border-[#E5E5E1] flex lg:flex-col gap-2">
            <button
              type="button"
              onClick={onToggleSound}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#52524E] hover:text-[#141414] hover:bg-[#ECECE8] rounded-md transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span>{soundEnabled ? 'Alerta sonora activa' : 'Sonido silenciado'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#8C2D25] hover:bg-[#FDECEA] rounded-md transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <section className="flex-1 min-w-0 space-y-6">
          {/* Clean Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#E5E5E1] divide-y lg:divide-y-0 lg:divide-x divide-[#E5E5E1]">
            <div className="py-4 pr-4">
              <p className="text-xs text-[#61615C]">Pedidos pendientes</p>
              <p className="mt-1 text-2xl font-semibold text-[#141414] tabular-nums">
                {totalPendingOrders}
              </p>
            </div>
            <div className="py-4 pl-4 lg:px-6">
              <p className="text-xs text-[#61615C]">Ventas acumuladas</p>
              <p className="mt-1 text-2xl font-semibold text-[#141414] tabular-nums">
                {formatCOP(totalRevenue)}
              </p>
            </div>
            <div className="py-4 pr-4 lg:px-6">
              <p className="text-xs text-[#61615C]">Referencias</p>
              <p className="mt-1 text-2xl font-semibold text-[#141414] tabular-nums">
                {products.length}
              </p>
            </div>
            <div className="py-4 pl-4">
              <p className="text-xs text-[#61615C]">Pares en stock</p>
              <p className="mt-1 text-2xl font-semibold text-[#141414] tabular-nums">
                {totalPairsInStock}
              </p>
            </div>
          </div>

          {/* ORDERS TAB (RF-15, RF-16, RF-19) */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#141414]">Bandeja de pedidos</h2>
                <div className="flex items-center gap-1 p-1 bg-[#EAEAE5] rounded-md overflow-x-auto max-w-full">
                  {(['Todos', ...ORDER_STATUSES] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        orderStatusFilter === st
                          ? 'bg-white text-[#141414] shadow-xs'
                          : 'text-[#52524E] hover:text-[#141414]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-16 text-center border border-[#E5E5E1] rounded-lg bg-white">
                  <Bell className="w-8 h-8 text-[#B5B5AE] mx-auto stroke-[1.5]" />
                  <p className="mt-3 text-sm font-medium text-[#141414]">
                    No hay pedidos en esta vista
                  </p>
                  <p className="mt-1 text-xs text-[#61615C]">
                    Los nuevos pedidos de la tienda aparecerán aquí al instante.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-[#E5E5E1] rounded-lg overflow-hidden divide-y divide-[#E5E5E1]">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#61615C]">
                          <span className="font-mono font-medium text-[#141414]">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDateTimeCO(order.createdAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{order.paymentMethod}</span>
                        </div>

                        <div className="text-sm font-semibold text-[#141414]">
                          {order.customerName}
                          <span className="font-normal text-[#61615C] ml-2 tabular-nums">
                            {order.customerPhone}
                          </span>
                        </div>

                        <p className="text-xs text-[#52524E]">
                          {order.deliveryType === 'recoger'
                            ? 'Recoger en tienda'
                            : `${order.city} — ${order.address}`}
                        </p>

                        <ul className="pt-1 space-y-0.5 text-xs text-[#3A3A36]">
                          {order.items.map((item, idx) => (
                            <li key={`${item.productId}-${item.size}-${idx}`}>
                              {item.quantity}× {item.name} — Talla {item.size}{' '}
                              <span className="text-[#61615C] tabular-nums">
                                ({formatCOP(item.unitPrice * item.quantity)})
                              </span>
                            </li>
                          ))}
                        </ul>

                        {order.notes && (
                          <p className="text-xs text-[#61615C] italic pt-0.5">
                            Nota: {order.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                        <div className="text-left sm:text-right mr-2">
                          <p className="text-xs text-[#61615C]">Total</p>
                          <p className="text-base font-semibold text-[#141414] tabular-nums">
                            {formatCOP(order.total)}
                          </p>
                        </div>

                        <select
                          aria-label={`Estado de ${order.orderNumber}`}
                          value={order.status}
                          onChange={(e) =>
                            handleStatusChange(order.id, e.target.value as OrderStatus)
                          }
                          className={`h-9 px-2.5 text-xs font-semibold bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141414] cursor-pointer ${
                            STATUS_TEXT_CLASS[order.status]
                          }`}
                        >
                          {ORDER_STATUSES.map((status) => (
                            <option key={status} value={status} className="text-[#141414]">
                              {status}
                            </option>
                          ))}
                        </select>

                        <a
                          href={buildCustomerWhatsAppUrl(order)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15693A] hover:bg-[#11552F] rounded-md transition-colors whitespace-nowrap shrink-0"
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

          {/* INVENTORY TAB (RF-11, RF-12, RF-13, RF-14) */}
          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-[#7A7A75] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Buscar por modelo, marca o categoría..."
                    className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141414]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setEditorOpen(true);
                  }}
                  className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-[#141414] text-white rounded-md hover:bg-[#2A2A28] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo par de tenis</span>
                </button>
              </div>

              <div className="bg-white border border-[#E5E5E1] rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="border-b border-[#E5E5E1] text-xs font-medium text-[#61615C]">
                      <th className="py-3 px-4">Producto</th>
                      <th className="py-3 px-4 text-right">Precio</th>
                      <th className="py-3 px-4 text-right">Stock total</th>
                      <th className="py-3 px-4">Visibilidad</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E1] text-sm">
                    {filteredProducts.map((product) => {
                      const stockTotal = getTotalAvailableStock(product);
                      const hasOffer =
                        product.compareAtPrice !== null &&
                        product.compareAtPrice > product.price;
                      return (
                        <tr
                          key={product.id}
                          className="hover:bg-[#FAF9F6] transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-14 h-11 rounded bg-[#EFEFED] overflow-hidden shrink-0">
                                <SafeImage
                                  src={getPrimaryImage(product)}
                                  alt={product.name}
                                  className="w-full h-full object-cover"
                                  containerClassName="w-full h-full"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#141414] truncate">
                                  {product.name}
                                </p>
                                <p className="text-xs text-[#61615C]">
                                  {product.brand} · {product.category}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-[#141414]">
                              {formatCOP(product.price)}
                            </span>
                            {hasOffer && product.compareAtPrice && (
                              <span className="block text-xs text-[#7A7A75] line-through">
                                {formatCOP(product.compareAtPrice)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <span
                              className={
                                stockTotal === 0
                                  ? 'text-[#8C2D25] font-medium'
                                  : stockTotal <= 5
                                    ? 'text-[#A65F00] font-medium'
                                    : 'text-[#141414]'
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
                                product.active ? 'text-[#15693A]' : 'text-[#7A7A75]'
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
                                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium border border-[#D4D4CE] rounded hover:border-[#141414] cursor-pointer"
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
                                    className="h-8 px-2 text-xs text-[#61615C] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(product.id)}
                                  aria-label={`Eliminar ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center text-[#7A7A75] hover:text-[#8C2D25] rounded cursor-pointer"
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

          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 bg-white border border-[#E5E5E1] rounded-lg p-6 space-y-4"
              >
                <h2 className="text-lg font-semibold text-[#141414]">
                  Configuración de la tienda
                </h2>

                <div>
                  <label className="block text-xs font-medium text-[#3A3A36] mb-1.5">
                    Nombre comercial
                  </label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3A3A36] mb-1.5">
                    Número de WhatsApp de pedidos (con código de país)
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="573001234567"
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
                  />
                  <p className="mt-1 text-xs text-[#61615C]">
                    Solo dígitos, sin el signo +. Ejemplo Colombia: 573001234567.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#3A3A36] mb-1.5">
                      Costo de envío (COP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={shippingFee}
                      onChange={(e) => setShippingFee(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3A3A36] mb-1.5">
                      Envío gratis desde (COP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={freeShippingThreshold}
                      onChange={(e) => setFreeShippingThreshold(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="h-10 px-5 text-xs font-semibold bg-[#141414] text-white rounded-md hover:bg-[#2A2A28] disabled:opacity-60 cursor-pointer"
                  >
                    {savingSettings ? 'Guardando...' : 'Guardar configuración'}
                  </button>
                  {settingsSavedMsg && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15693A]">
                      <Check className="w-3.5 h-3.5" />
                      {settingsSavedMsg}
                    </span>
                  )}
                </div>
              </form>

              <div className="lg:col-span-5 bg-white border border-[#E5E5E1] rounded-lg p-6 space-y-4">
                <h2 className="text-lg font-semibold text-[#141414]">
                  Conexión con Supabase
                </h2>
                <div className="space-y-2 text-xs text-[#52524E] leading-relaxed">
                  <p>
                    Proyecto vinculado:{' '}
                    <span className="font-mono text-[#141414]">
                      {meta.supabaseProjectRef}
                    </span>
                  </p>
                  <p>
                    Modo actual:{' '}
                    <span className="font-semibold text-[#141414]">
                      {meta.storageMode === 'supabase'
                        ? 'Supabase PostgreSQL activo'
                        : 'Almacenamiento local temporal (pendiente de llaves Supabase)'}
                    </span>
                  </p>
                </div>
                <ol className="text-xs text-[#52524E] space-y-2 list-decimal pl-4 leading-relaxed">
                  <li>
                    Abre el SQL Editor de tu proyecto Supabase y ejecuta el script{' '}
                    <span className="font-mono text-[#141414]">supabase/schema.sql</span>.
                  </li>
                  <li>
                    Configura <span className="font-mono text-[#141414]">SUPABASE_URL</span>,{' '}
                    <span className="font-mono text-[#141414]">SUPABASE_ANON_KEY</span> y{' '}
                    <span className="font-mono text-[#141414]">
                      SUPABASE_SERVICE_ROLE_KEY
                    </span>{' '}
                    en las variables secretas del servidor.
                  </li>
                  <li>
                    Reinicia la aplicación para activar las tablas, el bucket de imágenes y
                    Supabase Realtime.
                  </li>
                </ol>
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
