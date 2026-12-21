import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  ClipboardList,
  Coins,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Tag,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  BRAND_LOGO_URL,
  ORDER_STATUSES,
  PAYMENT_METHOD_LABELS,
  ROLE_LABELS,
  buildCustomerWhatsAppUrl,
  formatCOP,
  formatDateTimeCO,
  getPrimaryImage,
  getTotalAvailableStock,
  hasPermission,
  type AdminUser,
  type AuditLogEntry,
  type BackendMeta,
  type CashExpense,
  type CashShift,
  type Category,
  type CreditAccount,
  type CreditTransaction,
  type Order,
  type OrderStatus,
  type PermissionKey,
  type Product,
  type ResetModuleKey,
  type StaffUser,
  type StoreSettings,
  type StoreZone,
} from '../types/store';
import { InvoiceModal } from './InvoiceModal';
import { ProductEditorModal } from './ProductEditorModal';
import { SafeImage } from './SafeImage';
import { CashControlView } from './admin/CashControlView';
import { CreditAccountsView } from './admin/CreditAccountsView';
import { PosView } from './admin/PosView';
import { ReceiptsQrView } from './admin/ReceiptsQrView';
import { ReportsView } from './admin/ReportsView';
import { SettingsPermissionsView } from './admin/SettingsPermissionsView';
import { UsersView } from './admin/UsersView';
import { ZonesView } from './admin/ZonesView';

type AdminTab =
  | 'pos'
  | 'orders'
  | 'inventory'
  | 'users'
  | 'zones'
  | 'cash'
  | 'credit'
  | 'reports'
  | 'receipts'
  | 'settings';

interface AdminDashboardProps {
  token: string;
  user: AdminUser;
  meta: BackendMeta;
  categories: Category[];
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  unreadOrdersCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onClearUnreadOrders: () => void;
  onCategoriesChange: (next: Category[]) => void;
  onProductsChange: (next: Product[]) => void;
  onOrdersChange: (next: Order[]) => void;
  onSettingsChange: (next: StoreSettings) => void;
  onUserChange: (next: AdminUser) => void;
  onGoStore: () => void;
  onLogout: () => void;
  onSessionExpired: () => void;
  onNotify: (message: string) => void;
}

const MENU_ITEMS: {
  id: AdminTab;
  label: string;
  icon: typeof ShoppingCart;
  iconColor: string;
  perm?: PermissionKey;
}[] = [
  { id: 'pos', label: 'Caja POS', icon: ShoppingCart, iconColor: 'text-[#E5B865]', perm: 'pos' },
  { id: 'orders', label: 'Pedidos', icon: ClipboardList, iconColor: 'text-sky-400', perm: 'orders' },
  { id: 'inventory', label: 'Inventario', icon: Package, iconColor: 'text-emerald-400', perm: 'inventory' },
  { id: 'users', label: 'Usuarios', icon: Users, iconColor: 'text-violet-400', perm: 'users' },
  { id: 'zones', label: 'Sedes / Zonas', icon: LayoutGrid, iconColor: 'text-teal-400', perm: 'zones' },
  { id: 'cash', label: 'Control Caja', icon: Coins, iconColor: 'text-orange-400', perm: 'cash' },
  { id: 'credit', label: 'Fiados', icon: CreditCard, iconColor: 'text-rose-400', perm: 'credit' },
  { id: 'reports', label: 'Reportes', icon: BarChart3, iconColor: 'text-[#F0CA7D]', perm: 'reports' },
  { id: 'receipts', label: 'Recibos / QR', icon: Receipt, iconColor: 'text-cyan-400', perm: 'receipts' },
  { id: 'settings', label: 'Configuración', icon: SlidersHorizontal, iconColor: 'text-[#E5B865]' },
];

const STATUS_BADGE: Record<OrderStatus, string> = {
  Pendiente: 'text-[#F0CA7D] border-[#D4A24C]/45 bg-[#D4A24C]/12',
  Confirmado: 'text-sky-300 border-sky-500/40 bg-sky-500/10',
  'En camino': 'text-violet-300 border-violet-500/40 bg-violet-500/10',
  Entregado: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
  Cancelado: 'text-rose-300 border-rose-500/40 bg-rose-500/10',
};

export function AdminDashboard({
  token,
  user,
  meta,
  categories,
  products,
  orders,
  settings,
  unreadOrdersCount,
  soundEnabled,
  onToggleSound,
  onClearUnreadOrders,
  onCategoriesChange,
  onProductsChange,
  onOrdersChange,
  onSettingsChange,
  onUserChange,
  onGoStore,
  onLogout,
  onSessionExpired,
  onNotify,
}: AdminDashboardProps) {
  const allowedMenu = useMemo(
    () =>
      MENU_ITEMS.filter((item) =>
        !item.perm ? true : hasPermission(user.role, settings.permissions, item.perm)
      ),
    [user.role, settings.permissions]
  );

  const [tab, setTab] = useState<AdminTab>(() => {
    const firstAllowed = allowedMenu[0]?.id;
    return firstAllowed || 'settings';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Module data fetched from backend
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [zones, setZones] = useState<StoreZone[]>([]);
  const [shifts, setShifts] = useState<CashShift[]>([]);
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [expenses, setExpenses] = useState<CashExpense[]>([]);
  const [creditAccounts, setCreditAccounts] = useState<CreditAccount[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<CreditTransaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Orders & Inventory local UI state
  const [orderStatusFilter, setOrderStatusFilter] = useState<'Todos' | OrderStatus>('Todos');
  const [inventorySubTab, setInventorySubTab] = useState<'products' | 'categories'>('products');
  const [inventorySearch, setInventorySearch] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Invoice & Void modals
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoiceAutoTrigger, setInvoiceAutoTrigger] = useState(false);
  const [invoiceInitialMode, setInvoiceInitialMode] = useState<'standard' | 'thermal'>('standard');
  const [voidTarget, setVoidTarget] = useState<Order | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidRestoreStock, setVoidRestoreStock] = useState(true);
  const [voiding, setVoiding] = useState(false);
  const voidBackdropMouseDownRef = useRef(false);

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadModuleData = useCallback(async () => {
    try {
      const requests: Promise<void>[] = [];

      requests.push(
        fetch('/api/admin/zones', { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => { if (d?.zones) setZones(d.zones as StoreZone[]); })
      );
      requests.push(
        fetch('/api/admin/cash', { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.shifts) setShifts(d.shifts as CashShift[]);
            if (d?.expenses) setExpenses(d.expenses as CashExpense[]);
            setActiveShift((d?.activeShift as CashShift) ?? null);
          })
      );
      requests.push(
        fetch('/api/admin/credit', { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.accounts) setCreditAccounts(d.accounts as CreditAccount[]);
            if (d?.transactions) setCreditTransactions(d.transactions as CreditTransaction[]);
          })
      );
      if (hasPermission(user.role, settings.permissions, 'users')) {
        requests.push(
          fetch('/api/admin/users', { headers: authHeaders })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { if (d?.users) setStaffUsers(d.users as StaffUser[]); })
        );
      }
      if (hasPermission(user.role, settings.permissions, 'reports')) {
        requests.push(
          fetch('/api/admin/audit', { headers: authHeaders })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { if (d?.logs) setAuditLogs(d.logs as AuditLogEntry[]); })
        );
      }
      requests.push(
        fetch('/api/admin/products', { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => { if (d?.products) onProductsChange(d.products as Product[]); })
      );
      requests.push(
        fetch('/api/admin/orders', { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => { if (d?.orders) onOrdersChange(d.orders as Order[]); })
      );

      await Promise.all(requests);
    } catch {
      // Transient fetch ignored
    }
  }, [authHeaders, user.role, settings.permissions, onProductsChange, onOrdersChange]);

  useEffect(() => {
    void loadModuleData();
  }, [loadModuleData]);

  useEffect(() => {
    if (tab === 'orders' && unreadOrdersCount > 0) {
      onClearUnreadOrders();
    }
  }, [tab, unreadOrdersCount, onClearUnreadOrders]);

  useEffect(() => {
    if (!allowedMenu.some((m) => m.id === tab)) {
      setTab(allowedMenu[0]?.id || 'settings');
    }
  }, [allowedMenu, tab]);

  const filteredOrders = useMemo(
    () => (orderStatusFilter === 'Todos' ? orders : orders.filter((o) => o.status === orderStatusFilter)),
    [orders, orderStatusFilter]
  );

  const filteredProducts = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.colors || []).some((c) => c.toLowerCase().includes(q))
    );
  }, [products, inventorySearch]);

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    if (nextStatus === 'Cancelado') {
      const target = orders.find((o) => o.id === orderId);
      if (target) {
        setVoidTarget(target);
        setVoidReason('');
        setVoidRestoreStock(true);
      }
      return;
    }
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.order) {
        onNotify(data.error || 'No se pudo actualizar el pedido.');
        return;
      }
      const updatedOrder = data.order as Order;
      onOrdersChange(orders.map((o) => (o.id === orderId ? updatedOrder : o)));
      if (nextStatus === 'Entregado' && updatedOrder.invoiceNumber) {
        setInvoiceOrder(updatedOrder);
        setInvoiceInitialMode('standard');
        setInvoiceAutoTrigger(Boolean(settings.autoSendInvoice));
        onNotify(`Pedido completado. Factura ${updatedOrder.invoiceNumber} lista.`);
      } else {
        onNotify(`Pedido ${updatedOrder.orderNumber} → ${nextStatus}.`);
      }
      void loadModuleData();
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleConfirmVoid = async (e: FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setVoiding(true);
    try {
      const res = await fetch(`/api/admin/orders/${voidTarget.id}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ reason: voidReason.trim(), restoreStock: voidRestoreStock }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.order) {
        onNotify(data.error || 'No se pudo anular el pedido.');
        return;
      }
      onOrdersChange(orders.map((o) => (o.id === voidTarget.id ? (data.order as Order) : o)));
      setVoidTarget(null);
      setVoidReason('');
      onNotify(`Pedido ${data.order.orderNumber} anulado.`);
      void loadModuleData();
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setVoiding(false);
    }
  };

  const handleOpenOrGenerateInvoice = async (
    order: Order,
    mode: 'standard' | 'thermal' = 'standard',
    autoTrigger = false
  ) => {
    if (order.invoiceNumber && order.invoiceToken) {
      setInvoiceOrder(order);
      setInvoiceInitialMode(mode);
      setInvoiceAutoTrigger(autoTrigger);
      return;
    }
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/invoice`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.order) {
        onNotify(data.error || 'No se pudo generar la factura.');
        return;
      }
      const updated = data.order as Order;
      onOrdersChange(orders.map((o) => (o.id === updated.id ? updated : o)));
      setInvoiceOrder(updated);
      setInvoiceInitialMode(mode);
      setInvoiceAutoTrigger(autoTrigger);
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCategoryError('');
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.category) {
        setCategoryError(data.error || 'No se pudo crear la categoría.');
        return;
      }
      const created = data.category as Category;
      onCategoriesChange([...categories, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setNewCategoryName('');
      onNotify(`Categoría "${created.name}" creada.`);
    } catch {
      setCategoryError('Error de conexión.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCategoryError(data.error || 'No se pudo eliminar.');
        return;
      }
      onCategoriesChange(categories.filter((c) => c.id !== id));
      onNotify('Categoría eliminada.');
    } catch {
      setCategoryError('Error de conexión.');
    }
  };

  const handleToggleProductActive = async (product: Product) => {
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ active: !product.active }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (res.ok && data.product) {
        onProductsChange(products.map((p) => (p.id === product.id ? (data.product as Product) : p)));
      }
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401) { onSessionExpired(); return; }
      if (res.ok) {
        onProductsChange(products.filter((p) => p.id !== id));
        setConfirmDeleteId(null);
        onNotify('Producto eliminado.');
      }
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleDatabaseReset = (cleared: ResetModuleKey[]) => {
    if (cleared.includes('orders')) onOrdersChange([]);
    if (cleared.includes('products')) onProductsChange([]);
    if (cleared.includes('categories')) onCategoriesChange([]);
    if (cleared.includes('zones')) setZones([]);
    if (cleared.includes('cash_shifts')) { setShifts([]); setActiveShift(null); }
    if (cleared.includes('expenses')) setExpenses([]);
    if (cleared.includes('credit_accounts')) { setCreditAccounts([]); setCreditTransactions([]); }
    if (cleared.includes('audit_logs')) setAuditLogs([]);
    void loadModuleData();
  };

  const handleSelectTab = (next: AdminTab) => {
    setTab(next);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0D0C0A] text-[#F5EFE4] border-r border-[#2A241A]">
      {/* Brand header with official Terliches Online Store logo */}
      <div className="px-4 py-5 flex items-center gap-3 border-b border-[#2A241A]">
        <img
          src={BRAND_LOGO_URL}
          alt={settings.storeName}
          className="w-11 h-11 rounded-lg object-cover border border-[#D4A24C]/55 shadow-[0_0_20px_rgba(212,162,76,0.2)] shrink-0"
        />
        <div className="min-w-0">
          <p
            className="text-sm font-bold text-[#E5B865] truncate leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {settings.storeName}
          </p>
          <p className="text-[11px] text-[#B0A695] leading-tight mt-0.5">Sistema POS</p>
        </div>
      </div>

      {/* Menu items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {allowedMenu.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer border ${
                active
                  ? 'bg-gradient-to-r from-[#D4A24C]/22 to-[#D4A24C]/5 border-[#D4A24C]/45 text-[#F0CA7D] shadow-sm'
                  : 'border-transparent text-[#C8BFA9] hover:bg-[#1C1914] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E5B865]' : item.iconColor}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'orders' && unreadOrdersCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono tabular-nums">
                  {unreadOrdersCount}
                </span>
              ) : active ? (
                <ChevronRight className="w-4 h-4 text-[#E5B865] shrink-0" />
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom utilities & user card */}
      <div className="p-3 border-t border-[#2A241A] space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onGoStore}
            className="flex-1 h-8 px-2.5 rounded-lg bg-[#1A1712] hover:bg-[#2A241A] text-[11px] font-medium text-[#C8BFA9] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
            <span>Ver tienda</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Silenciar alertas' : 'Activar alertas sonoras'}
            className="h-8 w-8 rounded-lg bg-[#1A1712] hover:bg-[#2A241A] text-[#C8BFA9] inline-flex items-center justify-center cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>

        <button
          type="button"
          onClick={() => handleSelectTab('settings')}
          className="w-full text-left p-3 rounded-xl bg-[#12110F]/95 border border-[#2A241A] hover:border-[#3A3122] transition-colors cursor-pointer"
        >
          <p className="text-xs font-bold text-[#F5EFE4] truncate">{user.name || user.email}</p>
          <p className="text-[11px] text-[#B0A695]">{ROLE_LABELS[user.role]}</p>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full h-9 px-3 rounded-lg text-xs font-medium text-[#C8BFA9] hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-[#090908] text-[#F5EFE4]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block w-60 shrink-0 sticky top-0 h-dvh">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex bg-black/60"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="w-64 h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile topbar */}
        <div className="no-print lg:hidden h-14 px-4 bg-[#0E0D0B] border-b border-[#2A241A] flex items-center justify-between sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 text-[#EAE1D2] cursor-pointer"
            aria-label="Abrir menú"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold text-[#E5B865] truncate">{settings.storeName}</span>
          <button
            type="button"
            onClick={onGoStore}
            className="text-xs text-[#C8BFA9] cursor-pointer"
          >
            Tienda
          </button>
        </div>

        <div className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          {tab === 'pos' && (
            <PosView
              token={token}
              products={products}
              categories={categories}
              zones={zones}
              creditAccounts={creditAccounts}
              activeShift={activeShift}
              onSaleCompleted={(order, updatedAcc, creditTx) => {
                onOrdersChange([order, ...orders]);
                if (updatedAcc) {
                  setCreditAccounts((prev) =>
                    prev.map((a) => (a.id === updatedAcc.id ? updatedAcc : a))
                  );
                }
                if (creditTx) {
                  setCreditTransactions((prev) => [creditTx, ...prev]);
                }
                setInvoiceOrder(order);
                setInvoiceInitialMode('thermal');
                setInvoiceAutoTrigger(false);
                onNotify(`Venta POS ${order.invoiceNumber || order.orderNumber} registrada.`);
                void loadModuleData();
              }}
              onOpenCashTab={() => setTab('cash')}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-[#E5B865]">Bandeja de Pedidos</h2>
                  <p className="text-xs text-[#B0A695]">
                    Pedidos online (WhatsApp) y ventas POS — al marcar como Entregado se emite factura automática
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto max-w-full">
                  {(['Todos', ...ORDER_STATUSES] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        orderStatusFilter === st
                          ? 'bg-[#D4A24C] text-[#090908]'
                          : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="bg-[#12110F] border border-[#2A241A] rounded-xl py-16 text-center text-sm text-[#B0A695]">
                  No hay pedidos en esta vista.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0 flex-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-[#B0A695]">
                          <span className="font-mono font-bold text-[#F5EFE4]">{order.orderNumber}</span>
                          {order.invoiceNumber && (
                            <span className="font-mono font-semibold text-[#E5B865]">{order.invoiceNumber}</span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-[#181612] text-[10px] uppercase">
                            {order.source === 'pos' ? 'Caja POS' : 'Online'}
                          </span>
                          <span>{formatDateTimeCO(order.createdAt)}</span>
                          <span>{PAYMENT_METHOD_LABELS[order.paymentMethod]}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#F5EFE4]">
                          {order.customerName}{' '}
                          <span className="font-normal font-mono text-[#B0A695] text-xs">{order.customerPhone}</span>
                        </p>
                        <p className="text-[#B0A695]">
                          {order.items.map((i) => `${i.quantity}× ${i.name} (T${i.size})`).join(' · ')}
                        </p>
                        {order.voidReason && (
                          <p className="text-rose-400 font-medium">Anulado: {order.voidReason}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <span className="text-base font-bold font-mono text-[#E5B865] tabular-nums mr-1">
                          {formatCOP(order.total)}
                        </span>

                        <select
                          value={order.status}
                          disabled={order.status === 'Cancelado'}
                          onChange={(e) => void handleStatusChange(order.id, e.target.value as OrderStatus)}
                          className={`h-9 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-60 ${STATUS_BADGE[order.status]}`}
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-[#0D0C0A] text-[#F5EFE4]">
                              {st}
                            </option>
                          ))}
                        </select>

                        {order.status !== 'Cancelado' && (
                          <button
                            type="button"
                            onClick={() => void handleOpenOrGenerateInvoice(order, order.source === 'pos' ? 'thermal' : 'standard')}
                            className="h-9 px-3 rounded-lg border border-[#3A3122] bg-[#0D0C0A] hover:border-[#D4A24C] text-[#F0CA7D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{order.invoiceNumber ? 'Factura' : 'Facturar'}</span>
                          </button>
                        )}

                        {order.status !== 'Cancelado' && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(order);
                              setVoidReason('');
                              setVoidRestoreStock(true);
                            }}
                            className="h-9 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Anular</span>
                          </button>
                        )}

                        {order.customerPhone && (
                          <a
                            href={buildCustomerWhatsAppUrl(order, settings.storeName)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WA</span>
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-[#E5B865]">Inventario y Categorías</h2>
                  <p className="text-xs text-[#B0A695]">
                    Gestiona productos, precios de costo, stock mínimo por talla y categorías dinámicas
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setInventorySubTab('products')}
                      className={`px-3 py-1.5 rounded font-semibold cursor-pointer ${
                        inventorySubTab === 'products' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#C8BFA9]'
                      }`}
                    >
                      Productos ({products.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInventorySubTab('categories')}
                      className={`px-3 py-1.5 rounded font-semibold cursor-pointer ${
                        inventorySubTab === 'categories' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#C8BFA9]'
                      }`}
                    >
                      Categorías ({categories.length})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setEditingProduct(null); setEditorOpen(true); }}
                    className="h-9 px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nuevo par</span>
                  </button>
                </div>
              </div>

              {inventorySubTab === 'products' ? (
                <>
                  <div className="relative max-w-sm">
                    <Search className="w-4 h-4 text-[#B0A695] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inventorySearch}
                      onChange={(e) => setInventorySearch(e.target.value)}
                      placeholder="Buscar modelo, marca o categoría..."
                      className="w-full h-10 pl-9 pr-3 text-sm bg-[#12110F] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                    />
                  </div>

                  <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[740px] text-xs">
                      <thead>
                        <tr className="border-b border-[#2A241A] text-[11px] uppercase tracking-wide text-[#B0A695]">
                          <th className="py-3 px-4">Producto</th>
                          <th className="py-3 px-4 text-right">Costo</th>
                          <th className="py-3 px-4 text-right">Venta</th>
                          <th className="py-3 px-4 text-center">Stock / Mín.</th>
                          <th className="py-3 px-4">Visible</th>
                          <th className="py-3 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2A241A]">
                        {filteredProducts.length === 0 ? (
                          <tr><td colSpan={6} className="py-12 text-center text-[#8A7F6E]">Sin productos cargados.</td></tr>
                        ) : (
                          filteredProducts.map((p) => {
                            const total = getTotalAvailableStock(p);
                            const isLow = total <= (p.minStock ?? 2);
                            return (
                              <tr key={p.id} className="hover:bg-[#181612]/80">
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-12 h-10 rounded-lg overflow-hidden bg-[#181612] shrink-0">
                                      <SafeImage src={getPrimaryImage(p)} alt={p.name} className="w-full h-full object-cover" containerClassName="w-full h-full" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[#F5EFE4] truncate">{p.name}</p>
                                      <p className="text-[11px] text-[#B0A695]">
                                        {p.brand} · {p.category}
                                        {p.colors && p.colors.length > 0 ? ` · ${p.colors.join(', ')}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-[#B0A695] tabular-nums">{formatCOP(p.costPrice || 0)}</td>
                                <td className="py-3 px-4 text-right font-mono font-bold text-[#E5B865] tabular-nums">{formatCOP(p.price)}</td>
                                <td className="py-3 px-4 text-center font-mono tabular-nums">
                                  <span className={isLow ? 'text-rose-400 font-bold' : 'text-emerald-400'}>{total}</span>
                                  <span className="text-[#8A7F6E]"> / {p.minStock ?? 2}</span>
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleProductActive(p)}
                                    className={`inline-flex items-center gap-1 cursor-pointer ${p.active ? 'text-emerald-400' : 'text-[#8A7F6E]'}`}
                                  >
                                    {p.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                    <span>{p.active ? 'Visible' : 'Oculto'}</span>
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                                  <button
                                    type="button"
                                    onClick={() => { setEditingProduct(p); setEditorOpen(true); }}
                                    className="px-2.5 py-1 rounded border border-[#3A3122] hover:border-[#D4A24C] text-[#EAE1D2] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" /> Editar
                                  </button>
                                  {confirmDeleteId === p.id ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteProduct(p.id)}
                                      className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                    >
                                      Confirmar
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(p.id)}
                                      className="p-1.5 text-[#8A7F6E] hover:text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4 inline" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <form onSubmit={handleCreateCategory} className="lg:col-span-5 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-3 h-fit">
                    <h3 className="text-sm font-semibold text-[#F5EFE4]">Nueva categoría</h3>
                    <input
                      type="text"
                      required
                      value={newCategoryName}
                      onChange={(e) => { setNewCategoryName(e.target.value); setCategoryError(''); }}
                      placeholder="Ej. Deportivos, Urbanos, Damas..."
                      className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                    />
                    {categoryError && <p className="text-xs text-rose-300">{categoryError}</p>}
                    <button type="submit" className="h-10 px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-xs cursor-pointer">
                      + Crear categoría
                    </button>
                  </form>
                  <div className="lg:col-span-7 bg-[#12110F] border border-[#2A241A] rounded-xl divide-y divide-[#2A241A]">
                    {categories.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[#8A7F6E]">
                        <Tag className="w-6 h-6 mx-auto mb-2 opacity-50" />
                        Aún no hay categorías creadas.
                      </div>
                    ) : (
                      categories.map((c) => (
                        <div key={c.id} className="px-5 py-3.5 flex items-center justify-between text-sm">
                          <div>
                            <p className="font-semibold text-[#F5EFE4]">{c.name}</p>
                            <p className="text-xs text-[#B0A695]">
                              {products.filter((p) => p.category === c.name).length} productos
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCategory(c.id)}
                            className="p-1.5 text-[#8A7F6E] hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <UsersView
              token={token}
              users={staffUsers}
              onUsersChange={setStaffUsers}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'zones' && (
            <ZonesView
              token={token}
              zones={zones}
              orders={orders}
              onZonesChange={setZones}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'cash' && (
            <CashControlView
              token={token}
              shifts={shifts}
              expenses={expenses}
              activeShift={activeShift}
              orders={orders}
              onCashUpdated={(nextShifts, nextExpenses) => {
                setShifts(nextShifts);
                setExpenses(nextExpenses);
                setActiveShift(nextShifts.find((s) => s.status === 'abierto') ?? null);
              }}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'credit' && (
            <CreditAccountsView
              token={token}
              accounts={creditAccounts}
              transactions={creditTransactions}
              onCreditUpdated={(acc, txs) => {
                setCreditAccounts(acc);
                setCreditTransactions(txs);
              }}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'reports' && (
            <ReportsView
              orders={orders}
              products={products}
              shifts={shifts}
              activeShift={activeShift}
              expenses={expenses}
              auditLogs={auditLogs}
              settings={settings}
              canViewSellers={hasPermission(user.role, settings.permissions, 'sellers_report')}
              onOpenInvoice={(order, mode) => {
                setInvoiceOrder(order);
                setInvoiceInitialMode(mode || 'standard');
                setInvoiceAutoTrigger(false);
              }}
              onOpenReceiptsTab={() => setTab('receipts')}
              onRefresh={() => void loadModuleData()}
            />
          )}

          {tab === 'receipts' && (
            <ReceiptsQrView
              token={token}
              settings={settings}
              onSettingsChange={onSettingsChange}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}

          {tab === 'settings' && (
            <SettingsPermissionsView
              token={token}
              user={user}
              meta={meta}
              settings={settings}
              onSettingsChange={onSettingsChange}
              onUserChange={onUserChange}
              onDatabaseReset={handleDatabaseReset}
              onSessionExpired={onSessionExpired}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>

      {/* Product Editor Modal */}
      {editorOpen && (
        <ProductEditorModal
          product={editingProduct}
          categories={categories}
          token={token}
          onCategoryCreated={(cat) =>
            onCategoriesChange([...categories, cat].sort((a, b) => a.name.localeCompare(b.name, 'es')))
          }
          onClose={() => { setEditorOpen(false); setEditingProduct(null); }}
          onSaved={(saved, isNew) => {
            onProductsChange(
              isNew ? [saved, ...products] : products.map((p) => (p.id === saved.id ? saved : p))
            );
            setEditorOpen(false);
            setEditingProduct(null);
            onNotify(isNew ? `Producto publicado: ${saved.name}` : `Actualizado: ${saved.name}`);
          }}
          onSessionExpired={onSessionExpired}
        />
      )}

      {/* Invoice / Thermal Receipt Modal */}
      {invoiceOrder && (
        <InvoiceModal
          order={invoiceOrder}
          settings={settings}
          autoTriggerWhatsApp={invoiceAutoTrigger}
          initialMode={invoiceInitialMode}
          onClose={() => { setInvoiceOrder(null); setInvoiceAutoTrigger(false); }}
        />
      )}

      {/* Void Order Modal */}
      {voidTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(e) => {
            voidBackdropMouseDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (voidBackdropMouseDownRef.current && e.target === e.currentTarget) {
              setVoidTarget(null);
            }
            voidBackdropMouseDownRef.current = false;
          }}
        >
          <form
            onSubmit={handleConfirmVoid}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12110F] border border-[#3A3122] rounded-xl p-6 space-y-4 text-[#F5EFE4]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-rose-400">
                Anular {voidTarget.invoiceNumber || voidTarget.orderNumber}
              </h3>
              <button type="button" onClick={() => setVoidTarget(null)} className="text-[#B0A695] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#B0A695]">
              Esta acción marcará la factura como <strong className="text-rose-300">ANULADA</strong> en el QR público y quedará registrada en auditoría.
            </p>
            <textarea
              required
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Indica el motivo de anulación..."
              className="w-full p-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] resize-none"
            />
            <label className="inline-flex items-center gap-2 text-xs text-[#C8BFA9] cursor-pointer">
              <input
                type="checkbox"
                checked={voidRestoreStock}
                onChange={(e) => setVoidRestoreStock(e.target.checked)}
                className="accent-[#D4A24C]"
              />
              <span>Devolver las tallas vendidas al inventario</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="h-9 px-4 rounded-lg border border-[#3A3122] text-xs text-[#C8BFA9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={voiding}
                className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                {voiding ? 'Anulando...' : 'Confirmar anulación'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
