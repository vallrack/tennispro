export const CATEGORIES = ['Running', 'Casuales', 'Deportivos', 'Trail', 'Retro'] as const;
export type ProductCategory = (typeof CATEGORIES)[number];

export const ORDER_STATUSES = [
  'Pendiente',
  'Confirmado',
  'En camino',
  'Entregado',
  'Cancelado',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STANDARD_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44'] as const;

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
  quantity: number;
  unitPrice: number;
  image: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  brand: string;
  size: string;
  quantity: number;
  unitPrice: number;
  image: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'domicilio' | 'recoger';
  city: string;
  address: string;
  paymentMethod: 'transferencia' | 'contraentrega';
  notes: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StoreSettings {
  storeName: string;
  whatsappNumber: string;
  shippingFee: number;
  freeShippingThreshold: number;
  currency: string;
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
  email: string;
  source: 'supabase' | 'env' | 'local';
}

export interface BackendMeta {
  storageMode: 'supabase' | 'local';
  supabaseProjectRef: string;
  realtimeEnabled: boolean;
  realtimeTransport?: 'websocket' | 'supabase';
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

export function buildStoreWhatsAppUrl(order: Order, storeWhatsAppNumber: string): string {
  const target = sanitizePhoneDigits(storeWhatsAppNumber) || '573001234567';
  const lines = [
    `Hola *TerlichesOnlineStore*, acabo de registrar mi pedido *${order.orderNumber}*.`,
    ``,
    `*Cliente:* ${order.customerName}`,
    `*Celular:* ${order.customerPhone}`,
    `*Entrega:* ${
      order.deliveryType === 'recoger'
        ? 'Recoger en tienda'
        : `${order.city}${order.address ? ` — ${order.address}` : ''}`
    }`,
    `*Método de pago:* ${
      order.paymentMethod === 'contraentrega' ? 'Contraentrega' : 'Transferencia bancaria'
    }`,
    ``,
    `*Detalle del pedido:*`,
    ...order.items.map(
      (item) =>
        `• ${item.name} (Talla ${item.size}) x${item.quantity} — ${formatCOP(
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

  return `https://wa.me/${target}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildCustomerWhatsAppUrl(order: Order): string {
  let digits = sanitizePhoneDigits(order.customerPhone);
  if (digits.length === 10 && digits.startsWith('3')) {
    digits = `57${digits}`;
  }
  const message = [
    `Hola ${order.customerName}, te escribimos de *TerlichesOnlineStore* respecto a tu pedido *${order.orderNumber}*.`,
    `Estado actual: *${order.status}*`,
    `Total: *${formatCOP(order.total)}*`,
  ].join('\n');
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
