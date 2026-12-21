export type ProductCategory = string;

export interface Category {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export function slugifyCategory(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const ORDER_STATUSES = [
  'Pendiente',
  'Confirmado',
  'En camino',
  'Entregado',
  'Cancelado',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = [
  'efectivo',
  'nequi',
  'transferencia',
  'contraentrega',
  'fiado',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  nequi: 'Nequi',
  transferencia: 'Transferencia',
  contraentrega: 'Contraentrega',
  fiado: 'Fiado',
};

export const PAYMENT_STATUS_LABELS: Record<'pagada' | 'pendiente' | 'anulada', string> = {
  pagada: 'Pagada',
  pendiente: 'Pendiente',
  anulada: 'Anulada',
};

export const STAFF_ROLES = ['super_admin', 'admin', 'cajero', 'toma_pedidos'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Administrador',
  cajero: 'Cajero',
  toma_pedidos: 'Toma Pedidos',
};

export const PERMISSION_KEYS = [
  'pos',
  'orders',
  'inventory',
  'zones',
  'cash',
  'credit',
  'reports',
  'users',
  'sellers_report',
  'receipts',
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
}

export const PERMISSION_DEFINITIONS: PermissionMeta[] = [
  { key: 'pos', label: 'Caja POS (Facturar)', description: 'Cobrar ventas rápidas, seleccionar tallas e imprimir tirillas.' },
  { key: 'orders', label: 'Tomar / Gestionar Pedidos', description: 'Ver pedidos online y POS, actualizar estados y emitir facturas.' },
  { key: 'inventory', label: 'Gestionar Inventario', description: 'Crear/editar productos, categorías, precios de costo y stock mínimo.' },
  { key: 'zones', label: 'Gestionar Sedes / Zonas', description: 'Crear, editar, activar o eliminar sedes, vitrinas o bodegas.' },
  { key: 'cash', label: 'Control de Caja', description: 'Abrir/cerrar turnos, registrar gastos/egresos y ver arqueos.' },
  { key: 'credit', label: 'Gestionar Fiados', description: 'Crear cuentas corrientes, fiar ventas y registrar abonos.' },
  { key: 'reports', label: 'Ver Reportes', description: 'Consultar ventas del periodo, gráficas, facturas, anulaciones y auditoría.' },
  { key: 'users', label: 'Gestionar Usuarios', description: 'Crear, editar o desactivar cuentas de empleados.' },
  { key: 'sellers_report', label: 'Ver Ventas de Tomadores', description: 'Ver cuánto vendió cada vendedor/cajero por turno.' },
  { key: 'receipts', label: 'Recibos / QR', description: 'Personalizar logo, NIT, ancho térmico y código QR de validación.' },
];

export type ConfigurableRole = 'admin' | 'cajero' | 'toma_pedidos';
export type RolePermissionsMatrix = Record<ConfigurableRole, Record<PermissionKey, boolean>>;

export function getDefaultPermissions(): RolePermissionsMatrix {
  return {
    admin: {
      pos: true,
      orders: true,
      inventory: true,
      zones: true,
      cash: true,
      credit: true,
      reports: true,
      users: true,
      sellers_report: true,
      receipts: true,
    },
    cajero: {
      pos: true,
      orders: true,
      inventory: true,
      zones: true,
      cash: true,
      credit: true,
      reports: true,
      users: false,
      sellers_report: true,
      receipts: false,
    },
    toma_pedidos: {
      pos: false,
      orders: true,
      inventory: false,
      zones: false,
      cash: false,
      credit: false,
      reports: false,
      users: false,
      sellers_report: false,
      receipts: false,
    },
  };
}

export function hasPermission(
  role: StaffRole | undefined,
  permissions: RolePermissionsMatrix | undefined,
  key: PermissionKey
): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  const matrix = permissions || getDefaultPermissions();
  return Boolean(matrix[role]?.[key]);
}

export const RESET_MODULES = [
  'orders',
  'cash_shifts',
  'expenses',
  'credit_accounts',
  'products',
  'categories',
  'zones',
  'audit_logs',
] as const;
export type ResetModuleKey = (typeof RESET_MODULES)[number];

export const STANDARD_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44'] as const;

export const STANDARD_COLORS = [
  { name: 'Negro', hex: '#141414' },
  { name: 'Blanco', hex: '#F5F5F0' },
  { name: 'Dorado', hex: '#D4A24C' },
  { name: 'Gris', hex: '#7A7A76' },
  { name: 'Beige', hex: '#D6C6A8' },
  { name: 'Café', hex: '#6B4423' },
  { name: 'Azul', hex: '#2563EB' },
  { name: 'Azul Oscuro', hex: '#1E3A5F' },
  { name: 'Rojo', hex: '#DC2626' },
  { name: 'Vinotinto', hex: '#7F1D1D' },
  { name: 'Verde', hex: '#16A34A' },
  { name: 'Rosa', hex: '#EC4899' },
  { name: 'Naranja', hex: '#EA580C' },
  { name: 'Morado', hex: '#7C3AED' },
  { name: 'Multicolor', hex: 'linear-gradient(135deg,#D4A24C,#EC4899,#2563EB,#16A34A)' },
] as const;

export function getColorSwatch(colorName: string): string {
  const normalized = colorName.trim().toLowerCase();
  const match = STANDARD_COLORS.find((c) => c.name.toLowerCase() === normalized);
  return match ? match.hex : '#B0A695';
}

export interface ProductImage {
  url: string;
  isPrimary: boolean;
}

export interface ProductSize {
  size: string;
  stock: number;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  description: string;
  price: number;
  compareAtPrice: number | null;
  costPrice: number;
  minStock: number;
  colors?: string[];
  images: ProductImage[];
  sizes: ProductSize[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  name: string;
  brand: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
  image: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  brand: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  image: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber: string | null;
  invoiceToken: string | null;
  invoicedAt: string | null;
  source: 'online' | 'pos';
  zoneId: string | null;
  zoneName: string;
  sellerId: string | null;
  sellerName: string;
  shiftId: string | null;
  customerName: string;
  customerPhone: string;
  deliveryType: 'domicilio' | 'recoger';
  city: string;
  address: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'pagada' | 'pendiente' | 'anulada';
  amountReceived?: number | null;
  changeAmount?: number | null;
  creditAccountId?: string | null;
  notes: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  costTotal: number;
  total: number;
  status: OrderStatus;
  voidReason?: string;
  voidedAt?: string | null;
  voidedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptSettings {
  logoUrl: string;
  businessName: string;
  subtitle: string;
  taxId: string;
  phones: string;
  address: string;
  farewellMessage: string;
  legalNote: string;
  includeQr: boolean;
  qrBaseUrl: string;
  printerWidth: '58mm' | '80mm';
}

export const BRAND_LOGO_URL = '/assets/aistudio/TER_5b3284e9.jpg';
export const DEFAULT_STORE_NAME = 'Terliches Online Store';

export function getDefaultReceiptSettings(storeName = DEFAULT_STORE_NAME): ReceiptSettings {
  return {
    logoUrl: BRAND_LOGO_URL,
    businessName: storeName,
    subtitle: 'Tienda de Tenis — Sistema POS',
    taxId: '',
    phones: '',
    address: '',
    farewellMessage: '¡Gracias por su compra!',
    legalNote: 'Cambios dentro de los 8 días siguientes presentando este comprobante.',
    includeQr: true,
    qrBaseUrl: '',
    printerWidth: '58mm',
  };
}

export interface PublicInvoice {
  invoiceNumber: string;
  orderNumber: string;
  issuedAt: string;
  status: OrderStatus;
  paymentStatus: 'pagada' | 'pendiente' | 'anulada';
  voidReason?: string;
  source: 'online' | 'pos';
  sellerName?: string;
  zoneName?: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'domicilio' | 'recoger';
  city: string;
  address: string;
  paymentMethod: PaymentMethod;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  storeName: string;
  storeWhatsAppNumber: string;
  receipt: ReceiptSettings;
}

export interface StoreSettings {
  storeName: string;
  whatsappNumber: string;
  shippingFee: number;
  freeShippingThreshold: number;
  autoSendInvoice: boolean;
  currency: string;
  heroImageUrl?: string;
  heroBadgeLabel?: string;
  receipt: ReceiptSettings;
  permissions: RolePermissionsMatrix;
}

export interface StoreZone {
  id: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
}

export interface CashShift {
  id: string;
  openedById: string;
  openedByName: string;
  openedAt: string;
  closedById: string | null;
  closedByName: string;
  closedAt: string | null;
  openingAmount: number;
  closingCountedAmount: number | null;
  expectedCash: number | null;
  difference: number | null;
  notes: string;
  status: 'abierto' | 'cerrado';
}

export interface CashExpense {
  id: string;
  shiftId: string | null;
  amount: number;
  category: string;
  description: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
}

export interface CreditAccount {
  id: string;
  customerName: string;
  customerPhone: string;
  documentId: string;
  creditLimit: number;
  balance: number;
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreditTransaction {
  id: string;
  accountId: string;
  type: 'cargo' | 'abono';
  amount: number;
  paymentMethod: string;
  orderId: string | null;
  orderNumber: string;
  note: string;
  createdByName: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  actorName: string;
  actorRole: string;
  actorEmail: string;
  createdAt: string;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockLabel = 'Disponible' | 'Pocas unidades' | 'Agotado';

export interface CartValidationIssue {
  productId: string;
  size: string;
  name: string;
  type: 'price_changed' | 'out_of_stock' | 'insufficient_stock' | 'product_unavailable';
  message: string;
  previousPrice?: number;
  currentPrice?: number;
  availableStock?: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  source: 'supabase' | 'env' | 'local';
}

export interface BackendMeta {
  storageMode: 'supabase' | 'local';
  supabaseProjectRef: string;
  realtimeEnabled: boolean;
}

export function getPrimaryImage(product: Product): string {
  if (!product.images || product.images.length === 0) return '';
  const primary = product.images.find((img) => img.isPrimary);
  return primary ? primary.url : product.images[0].url;
}

export function getTotalAvailableStock(product: Product): number {
  return product.sizes.reduce((sum, s) => sum + (s.active && s.stock > 0 ? s.stock : 0), 0);
}

export function getProductStockLabel(product: Product): StockLabel {
  const total = getTotalAvailableStock(product);
  if (total <= 0) return 'Agotado';
  if (total <= 5) return 'Pocas unidades';
  return 'Disponible';
}

export function formatCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function sanitizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function isValidWhatsAppNumber(phone: string): boolean {
  const digits = sanitizePhoneDigits(phone);
  return digits.length >= 8 && digits.length <= 15;
}

export function formatWhatsAppDisplay(phone: string): string {
  const digits = sanitizePhoneDigits(phone);
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('57')) {
    return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return `+${digits}`;
}

export function buildOrderWhatsAppMessage(order: Order, storeName = DEFAULT_STORE_NAME): string {
  const lines = [
    `Hola *${storeName}*, acabo de registrar mi pedido *${order.orderNumber}*.`,
    ``,
    `*Cliente:* ${order.customerName}`,
    `*Celular:* ${order.customerPhone}`,
    `*Entrega:* ${
      order.deliveryType === 'recoger'
        ? 'Recoger en tienda'
        : `${order.city}${order.address ? ` — ${order.address}` : ''}`
    }`,
    `*Método de pago:* ${PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}`,
    ``,
    `*Detalle del pedido:*`,
    ...order.items.map(
      (item) =>
        `• ${item.name} (Talla ${item.size}${item.color ? ` · ${item.color}` : ''}) x${item.quantity} — ${formatCOP(
          item.unitPrice * item.quantity
        )}`
    ),
    ``,
    order.shippingCost > 0
      ? `*Envío:* ${formatCOP(order.shippingCost)}`
      : `*Envío:* Gratis`,
    `*Total a pagar:* ${formatCOP(order.total)}`,
    order.notes ? `*Notas:* ${order.notes}` : '',
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  return lines.join('\n');
}

export function buildStoreWhatsAppUrl(
  order: Order,
  storeWhatsAppNumber: string,
  storeName = DEFAULT_STORE_NAME
): string {
  const target = sanitizePhoneDigits(storeWhatsAppNumber);
  if (!isValidWhatsAppNumber(target)) return '';
  const message = buildOrderWhatsAppMessage(order, storeName);
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

export function buildStoreContactWhatsAppUrl(
  storeWhatsAppNumber: string,
  storeName = DEFAULT_STORE_NAME,
  customMessage?: string
): string {
  const target = sanitizePhoneDigits(storeWhatsAppNumber);
  if (!isValidWhatsAppNumber(target)) return '';
  const text = customMessage || `Hola *${storeName}*, quiero consultar sobre el catálogo disponible.`;
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
}

export function buildCustomerWhatsAppUrl(order: Order, storeName = DEFAULT_STORE_NAME): string {
  let digits = sanitizePhoneDigits(order.customerPhone);
  if (digits.length === 10 && digits.startsWith('3')) {
    digits = `57${digits}`;
  }
  const message = [
    `Hola ${order.customerName}, te escribimos de *${storeName}* respecto a tu pedido *${order.orderNumber}*.`,
    `Estado actual: *${order.status}*`,
    `Total: *${formatCOP(order.total)}*`,
  ].join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function normalizeWhatsAppDigitsForCustomer(phone: string): string {
  let digits = sanitizePhoneDigits(phone);
  if (digits.length === 10 && digits.startsWith('3')) {
    digits = `57${digits}`;
  }
  return digits;
}

export function buildInvoiceUrl(
  invoiceToken: string,
  origin?: string
): string {
  if (!invoiceToken) return '';
  const cleanOrigin = (origin || '').trim().replace(/\/+$/, '');
  const base =
    cleanOrigin || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/factura/${invoiceToken}`;
}

export function buildInvoiceWhatsAppMessage(
  order: Order,
  storeName = DEFAULT_STORE_NAME,
  invoiceUrl = ''
): string {
  const lines = [
    `Hola *${order.customerName}*, gracias por tu compra en *${storeName}*.`,
    `Adjuntamos el detalle de tu factura *${order.invoiceNumber || order.orderNumber}* (Pedido *${order.orderNumber}*):`,
    ``,
    ...order.items.map(
      (item) =>
        `• ${item.name} (Talla ${item.size}${item.color ? ` · ${item.color}` : ''}) x${item.quantity} — ${formatCOP(
          item.unitPrice * item.quantity
        )}`
    ),
    ``,
    order.shippingCost > 0
      ? `*Envío:* ${formatCOP(order.shippingCost)}`
      : `*Envío:* Gratis`,
    `*Total:* ${formatCOP(order.total)}`,
    `*Método de pago:* ${PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}`,
    `*Estado pago:* ${PAYMENT_STATUS_LABELS[order.paymentStatus] || order.status}`,
  ];
  if (invoiceUrl) {
    lines.push('', `*Ver / validar factura y PDF:* ${invoiceUrl}`);
  }
  return lines.join('\n');
}

export function buildCustomerInvoiceWhatsAppUrl(
  order: Order,
  storeName = DEFAULT_STORE_NAME,
  invoiceUrl = ''
): string {
  const digits = normalizeWhatsAppDigitsForCustomer(order.customerPhone);
  if (!digits) return '';
  const message = buildInvoiceWhatsAppMessage(order, storeName, invoiceUrl);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatDateTimeCO(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
