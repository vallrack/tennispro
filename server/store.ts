import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_STORE_NAME,
  getDefaultPermissions,
  getDefaultReceiptSettings,
  slugifyCategory,
  type AdminUser,
  type AuditLogEntry,
  type BackendMeta,
  type CartValidationIssue,
  type CashExpense,
  type CashShift,
  type Category,
  type CreditAccount,
  type CreditTransaction,
  type Order,
  type OrderItem,
  type OrderStatus,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type PublicInvoice,
  type ReceiptSettings,
  type ResetModuleKey,
  type RolePermissionsMatrix,
  type StaffRole,
  type StaffUser,
  type StoreSettings,
  type StoreZone,
} from '../src/types/store.ts';

const SUPABASE_PROJECT_REF = 'rdtmdrpfeqyszitegtrp';
const DEFAULT_SUPABASE_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co`;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const IS_VERCEL = Boolean(process.env.VERCEL);

interface LocalAdminRecord {
  id?: string;
  name?: string;
  email: string;
  phone: string;
  role?: StaffRole;
  passwordHash: string;
  createdAt: string;
  updatedAt?: string;
}

interface LocalStaffRecord extends StaffUser {
  passwordHash: string;
}

export interface PersistedAdminSession {
  tokenHash: string;
  user: AdminUser;
  authOrigin: AdminAuthOrigin;
  authUserId?: string;
  expiresAt: number;
}

interface LocalDatabase {
  nextOrderSeq: number;
  nextInvoiceSeq: number;
  categories: Category[];
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  admin: LocalAdminRecord | null;
  staffUsers: LocalStaffRecord[];
  zones: StoreZone[];
  cashShifts: CashShift[];
  cashExpenses: CashExpense[];
  creditAccounts: CreditAccount[];
  creditTransactions: CreditTransaction[];
  auditLogs: AuditLogEntry[];
  sessions: PersistedAdminSession[];
}

function getDefaultSettings(): StoreSettings {
  return {
    storeName: DEFAULT_STORE_NAME,
    whatsappNumber: process.env.STORE_WHATSAPP_NUMBER?.replace(/\D/g, '') || '',
    shippingFee: 15000,
    freeShippingThreshold: 350000,
    autoSendInvoice: true,
    currency: 'COP',
    receipt: getDefaultReceiptSettings(DEFAULT_STORE_NAME),
    permissions: getDefaultPermissions(),
  };
}

function normalizePermissions(raw: unknown): RolePermissionsMatrix {
  const defaults = getDefaultPermissions();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<Record<keyof RolePermissionsMatrix, Record<string, unknown>>>;
  (['admin', 'cajero', 'toma_pedidos'] as const).forEach((role) => {
    const incoming = obj[role];
    if (incoming && typeof incoming === 'object') {
      (Object.keys(defaults[role]) as (keyof RolePermissionsMatrix['admin'])[]).forEach((key) => {
        if (typeof incoming[key] === 'boolean') {
          defaults[role][key] = incoming[key] as boolean;
        }
      });
    }
  });
  return defaults;
}

function normalizeReceipt(raw: unknown, storeName: string): ReceiptSettings {
  const defaults = getDefaultReceiptSettings(storeName);
  if (!raw || typeof raw !== 'object') return defaults;
  const r = raw as Partial<ReceiptSettings>;
  return {
    logoUrl: typeof r.logoUrl === 'string' ? r.logoUrl : defaults.logoUrl,
    businessName: typeof r.businessName === 'string' && r.businessName.trim() ? r.businessName.trim() : defaults.businessName,
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : defaults.subtitle,
    taxId: typeof r.taxId === 'string' ? r.taxId : defaults.taxId,
    phones: typeof r.phones === 'string' ? r.phones : defaults.phones,
    address: typeof r.address === 'string' ? r.address : defaults.address,
    farewellMessage: typeof r.farewellMessage === 'string' ? r.farewellMessage : defaults.farewellMessage,
    legalNote: typeof r.legalNote === 'string' ? r.legalNote : defaults.legalNote,
    includeQr: typeof r.includeQr === 'boolean' ? r.includeQr : defaults.includeQr,
    qrBaseUrl: typeof r.qrBaseUrl === 'string' ? r.qrBaseUrl : defaults.qrBaseUrl,
    printerWidth: r.printerWidth === '80mm' ? '80mm' : '58mm',
  };
}

function ensureDirectories(): void {
  if (IS_VERCEL) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// ---------- Supabase Client Setup ----------
const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

let supabaseAdmin: SupabaseClient | null = null;
let supabaseAuthClient: SupabaseClient | null = null;

if (supabaseUrl && supabaseServiceKey) {
  supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
if (supabaseUrl && (supabaseAnonKey || supabaseServiceKey)) {
  supabaseAuthClient = createClient(supabaseUrl, supabaseAnonKey || supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let useSupabase = Boolean(supabaseAdmin);

// Helper mappers for snake_case <-> camelCase
interface DbProductRow {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  description: string;
  price: number;
  compare_at_price: number | null;
  cost_price?: number | null;
  min_stock?: number | null;
  colors?: string[] | null;
  images: Product['images'];
  sizes: Product['sizes'];
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface DbCategoryRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

interface DbOrderRow {
  id: string;
  order_number: string;
  invoice_number?: string | null;
  invoice_token?: string | null;
  invoiced_at?: string | null;
  source?: 'online' | 'pos';
  zone_id?: string | null;
  zone_name?: string | null;
  seller_id?: string | null;
  seller_name?: string | null;
  shift_id?: string | null;
  customer_name: string;
  customer_phone: string;
  delivery_type: 'domicilio' | 'recoger';
  city: string;
  address: string;
  payment_method: PaymentMethod;
  payment_status?: 'pagada' | 'pendiente' | 'anulada';
  amount_received?: number | null;
  change_amount?: number | null;
  credit_account_id?: string | null;
  notes: string;
  items: OrderItem[];
  subtotal: number;
  shipping_cost: number;
  cost_total?: number | null;
  total: number;
  status: OrderStatus;
  void_reason?: string | null;
  voided_at?: string | null;
  voided_by?: string | null;
  created_at: string;
  updated_at: string;
}

function mapCategoryFromDb(row: DbCategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
  };
}

function normalizeColors(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= 12) break;
  }
  return result;
}

function mapProductFromDb(row: DbProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    description: row.description || '',
    price: Number(row.price),
    compareAtPrice: row.compare_at_price !== null ? Number(row.compare_at_price) : null,
    costPrice: row.cost_price !== undefined && row.cost_price !== null ? Number(row.cost_price) : 0,
    minStock: row.min_stock !== undefined && row.min_stock !== null ? Number(row.min_stock) : 2,
    colors: normalizeColors(row.colors),
    images: Array.isArray(row.images) ? row.images : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function derivePaymentStatus(
  status: OrderStatus,
  paymentMethod: PaymentMethod,
  explicit?: string | null
): 'pagada' | 'pendiente' | 'anulada' {
  if (status === 'Cancelado' || explicit === 'anulada') return 'anulada';
  if (explicit === 'pagada' || explicit === 'pendiente') return explicit;
  if (paymentMethod === 'fiado') return 'pendiente';
  if (status === 'Entregado') return 'pagada';
  return 'pendiente';
}

function mapOrderFromDb(row: DbOrderRow): Order {
  const paymentMethod = row.payment_method || 'contraentrega';
  return {
    id: row.id,
    orderNumber: row.order_number,
    invoiceNumber: row.invoice_number ?? null,
    invoiceToken: row.invoice_token ?? null,
    invoicedAt: row.invoiced_at ?? null,
    source: row.source === 'pos' ? 'pos' : 'online',
    zoneId: row.zone_id ?? null,
    zoneName: row.zone_name || '',
    sellerId: row.seller_id ?? null,
    sellerName: row.seller_name || '',
    shiftId: row.shift_id ?? null,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    deliveryType: row.delivery_type,
    city: row.city || '',
    address: row.address || '',
    paymentMethod,
    paymentStatus: derivePaymentStatus(row.status, paymentMethod, row.payment_status),
    amountReceived: row.amount_received !== undefined && row.amount_received !== null ? Number(row.amount_received) : null,
    changeAmount: row.change_amount !== undefined && row.change_amount !== null ? Number(row.change_amount) : null,
    creditAccountId: row.credit_account_id ?? null,
    notes: row.notes || '',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal),
    shippingCost: Number(row.shipping_cost),
    costTotal: row.cost_total !== undefined && row.cost_total !== null ? Number(row.cost_total) : 0,
    total: Number(row.total),
    status: row.status,
    voidReason: row.void_reason || '',
    voidedAt: row.voided_at ?? null,
    voidedBy: row.voided_by || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------- Local Store Persistence ----------
let localDb: LocalDatabase = loadLocalDb();

function loadLocalDb(): LocalDatabase {
  if (!IS_VERCEL) {
    ensureDirectories();
  }
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
      const rawOrders = Array.isArray(parsed.orders) ? parsed.orders : [];
      const rawProducts = Array.isArray(parsed.products) ? parsed.products : [];
      const defaults = getDefaultSettings();
      const mergedSettings: StoreSettings = parsed.settings
        ? {
            ...defaults,
            ...parsed.settings,
            autoSendInvoice:
              typeof parsed.settings.autoSendInvoice === 'boolean'
                ? parsed.settings.autoSendInvoice
                : true,
            receipt: normalizeReceipt(
              parsed.settings.receipt,
              parsed.settings.storeName || defaults.storeName
            ),
            permissions: normalizePermissions(parsed.settings.permissions),
          }
        : defaults;

      return {
        nextOrderSeq: typeof parsed.nextOrderSeq === 'number' ? parsed.nextOrderSeq : 1001,
        nextInvoiceSeq: typeof parsed.nextInvoiceSeq === 'number' ? parsed.nextInvoiceSeq : 1001,
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        products: rawProducts.map((p) => ({
          ...p,
          costPrice: typeof p.costPrice === 'number' ? p.costPrice : 0,
          minStock: typeof p.minStock === 'number' ? p.minStock : 2,
        })),
        orders: rawOrders.map((o) => ({
          ...o,
          invoiceNumber: o.invoiceNumber ?? null,
          invoiceToken: o.invoiceToken ?? null,
          invoicedAt: o.invoicedAt ?? null,
          source: o.source === 'pos' ? 'pos' : 'online',
          zoneId: o.zoneId ?? null,
          zoneName: o.zoneName || '',
          sellerId: o.sellerId ?? null,
          sellerName: o.sellerName || '',
          shiftId: o.shiftId ?? null,
          costTotal: typeof o.costTotal === 'number' ? o.costTotal : 0,
          paymentStatus: derivePaymentStatus(o.status, o.paymentMethod, o.paymentStatus),
          voidReason: o.voidReason || '',
          voidedAt: o.voidedAt ?? null,
          voidedBy: o.voidedBy || '',
        })),
        settings: mergedSettings,
        admin: parsed.admin
          ? {
              ...parsed.admin,
              id: parsed.admin.id || 'root-admin',
              name: parsed.admin.name || 'Super Admin',
              role: parsed.admin.role || 'super_admin',
              phone: typeof parsed.admin.phone === 'string' ? parsed.admin.phone : '',
            }
          : null,
        staffUsers: Array.isArray(parsed.staffUsers) ? parsed.staffUsers : [],
        zones: Array.isArray(parsed.zones) ? parsed.zones : [],
        cashShifts: Array.isArray(parsed.cashShifts) ? parsed.cashShifts : [],
        cashExpenses: Array.isArray(parsed.cashExpenses) ? parsed.cashExpenses : [],
        creditAccounts: Array.isArray(parsed.creditAccounts) ? parsed.creditAccounts : [],
        creditTransactions: Array.isArray(parsed.creditTransactions) ? parsed.creditTransactions : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        sessions: Array.isArray(parsed.sessions)
          ? parsed.sessions
              .filter((s) => s && s.expiresAt > Date.now())
              .map((s) => ({
                ...s,
                user: {
                  ...s.user,
                  id: s.user.id || 'root-admin',
                  name: s.user.name || s.user.email,
                  role: s.user.role || 'super_admin',
                },
              }))
          : [],
      };
    } catch {
      // Corrupt file falls back cleanly to an empty store
    }
  }
  const initial: LocalDatabase = {
    nextOrderSeq: 1001,
    nextInvoiceSeq: 1001,
    categories: [],
    products: [],
    orders: [],
    settings: getDefaultSettings(),
    admin: null,
    staffUsers: [],
    zones: [],
    cashShifts: [],
    cashExpenses: [],
    creditAccounts: [],
    creditTransactions: [],
    auditLogs: [],
    sessions: [],
  };
  saveLocalDb(initial);
  return initial;
}

function saveLocalDb(db: LocalDatabase): void {
  if (IS_VERCEL) return;
  ensureDirectories();
  const tmpFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STORE_FILE);
}

export async function initializeStorage(): Promise<void> {
  ensureDirectories();
  if (!supabaseAdmin) {
    useSupabase = false;
    return;
  }
  try {
    // Check if the Supabase schema has been applied
    const { error } = await supabaseAdmin.from('products').select('id').limit(1);
    if (error) {
      console.warn(
        '[Supabase] No se encontraron tablas o falló la consulta inicial; usando respaldo local hasta ejecutar supabase/schema.sql:',
        error.message
      );
      useSupabase = false;
      return;
    }
    useSupabase = true;
  } catch (err) {
    console.warn('[Supabase] Error conectando, usando respaldo local:', err instanceof Error ? err.message : err);
    useSupabase = false;
  }
}

export function getBackendMeta(): BackendMeta {
  return {
    storageMode: useSupabase ? 'supabase' : 'local',
    supabaseProjectRef: SUPABASE_PROJECT_REF,
    realtimeEnabled: true,
  };
}

export function getSupabaseClient(): SupabaseClient | null {
  return useSupabase ? supabaseAdmin : null;
}

// ---------- Products ----------
export async function listProducts(includeInactive = false): Promise<Product[]> {
  if (useSupabase && supabaseAdmin) {
    let query = supabaseAdmin.from('products').select('*').order('created_at', { ascending: false });
    if (!includeInactive) {
      query = query.eq('active', true);
    }
    const { data, error } = await query;
    if (error) throw new Error(`Error leyendo productos: ${error.message}`);
    return (data as DbProductRow[]).map(mapProductFromDb);
  }
  const items = includeInactive
    ? [...localDb.products]
    : localDb.products.filter((p) => p.active);
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getProductById(id: string): Promise<Product | null> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin.from('products').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`Error leyendo producto: ${error.message}`);
    return data ? mapProductFromDb(data as DbProductRow) : null;
  }
  return localDb.products.find((p) => p.id === id) ?? null;
}

export interface ProductInput {
  name: string;
  brand: string;
  category: ProductCategory;
  description: string;
  price: number;
  compareAtPrice: number | null;
  costPrice?: number;
  minStock?: number;
  colors?: string[];
  images: Product['images'];
  sizes: Product['sizes'];
  active: boolean;
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const now = new Date().toISOString();
  const costPrice = Math.max(0, Math.round(input.costPrice ?? 0));
  const minStock = Math.max(0, Math.round(input.minStock ?? 2));
  const colors = normalizeColors(input.colors);
  const normalizedImages =
    input.images.length > 0 && !input.images.some((i) => i.isPrimary)
      ? input.images.map((img, idx) => ({ ...img, isPrimary: idx === 0 }))
      : input.images;

  if (useSupabase && supabaseAdmin) {
    const baseRow = {
      name: input.name,
      brand: input.brand,
      category: input.category,
      description: input.description,
      price: Math.round(input.price),
      compare_at_price:
        input.compareAtPrice !== null ? Math.round(input.compareAtPrice) : null,
      images: normalizedImages,
      sizes: input.sizes,
      active: input.active,
    };
    const extendedRow: Record<string, unknown> = {
      ...baseRow,
      cost_price: costPrice,
      min_stock: minStock,
      colors,
    };
    let { data, error } = await supabaseAdmin
      .from('products')
      .insert(extendedRow)
      .select()
      .single();
    if (
      error &&
      (isMissingRelationOrColumn(error.message, 'cost_price') ||
        isMissingRelationOrColumn(error.message, 'min_stock') ||
        isMissingRelationOrColumn(error.message, 'colors'))
    ) {
      if (isMissingRelationOrColumn(error.message, 'colors')) {
        delete extendedRow.colors;
      }
      if (
        isMissingRelationOrColumn(error.message, 'cost_price') ||
        isMissingRelationOrColumn(error.message, 'min_stock')
      ) {
        delete extendedRow.cost_price;
        delete extendedRow.min_stock;
      }
      ({ data, error } = await supabaseAdmin.from('products').insert(extendedRow).select().single());
      if (error) {
        ({ data, error } = await supabaseAdmin.from('products').insert(baseRow).select().single());
      }
    }
    if (error) throw new Error(`Error creando producto: ${error.message}`);
    return mapProductFromDb(data as DbProductRow);
  }

  const product: Product = {
    id: crypto.randomUUID(),
    name: input.name,
    brand: input.brand,
    category: input.category,
    description: input.description,
    price: Math.round(input.price),
    compareAtPrice:
      input.compareAtPrice !== null ? Math.round(input.compareAtPrice) : null,
    costPrice,
    minStock,
    colors,
    images: normalizedImages,
    sizes: input.sizes,
    active: input.active,
    createdAt: now,
    updatedAt: now,
  };
  localDb.products.unshift(product);
  saveLocalDb(localDb);
  return product;
}

export async function updateProduct(
  id: string,
  input: Partial<ProductInput>
): Promise<Product | null> {
  const now = new Date().toISOString();
  const normalizedImages =
    input.images && input.images.length > 0 && !input.images.some((i) => i.isPrimary)
      ? input.images.map((img, idx) => ({ ...img, isPrimary: idx === 0 }))
      : input.images;

  if (useSupabase && supabaseAdmin) {
    const patch: Record<string, unknown> = { updated_at: now };
    if (input.name !== undefined) patch.name = input.name;
    if (input.brand !== undefined) patch.brand = input.brand;
    if (input.category !== undefined) patch.category = input.category;
    if (input.description !== undefined) patch.description = input.description;
    if (input.price !== undefined) patch.price = Math.round(input.price);
    if (input.compareAtPrice !== undefined) {
      patch.compare_at_price =
        input.compareAtPrice !== null ? Math.round(input.compareAtPrice) : null;
    }
    if (input.costPrice !== undefined) patch.cost_price = Math.max(0, Math.round(input.costPrice));
    if (input.minStock !== undefined) patch.min_stock = Math.max(0, Math.round(input.minStock));
    if (input.colors !== undefined) patch.colors = normalizeColors(input.colors);
    if (normalizedImages !== undefined) patch.images = normalizedImages;
    if (input.sizes !== undefined) patch.sizes = input.sizes;
    if (input.active !== undefined) patch.active = input.active;

    let { data, error } = await supabaseAdmin
      .from('products')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (
      error &&
      (isMissingRelationOrColumn(error.message, 'cost_price') ||
        isMissingRelationOrColumn(error.message, 'min_stock') ||
        isMissingRelationOrColumn(error.message, 'colors'))
    ) {
      delete patch.cost_price;
      delete patch.min_stock;
      delete patch.colors;
      ({ data, error } = await supabaseAdmin.from('products').update(patch).eq('id', id).select().maybeSingle());
    }
    if (error) throw new Error(`Error actualizando producto: ${error.message}`);
    return data ? mapProductFromDb(data as DbProductRow) : null;
  }

  const index = localDb.products.findIndex((p) => p.id === id);
  if (index === -1) return null;
  const current = localDb.products[index];
  const updated: Product = {
    ...current,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.brand !== undefined ? { brand: input.brand } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.price !== undefined ? { price: Math.round(input.price) } : {}),
    ...(input.compareAtPrice !== undefined
      ? {
          compareAtPrice:
            input.compareAtPrice !== null ? Math.round(input.compareAtPrice) : null,
        }
      : {}),
    ...(input.costPrice !== undefined ? { costPrice: Math.max(0, Math.round(input.costPrice)) } : {}),
    ...(input.minStock !== undefined ? { minStock: Math.max(0, Math.round(input.minStock)) } : {}),
    ...(input.colors !== undefined ? { colors: normalizeColors(input.colors) } : {}),
    ...(normalizedImages !== undefined ? { images: normalizedImages } : {}),
    ...(input.sizes !== undefined ? { sizes: input.sizes } : {}),
    ...(input.active !== undefined ? { active: input.active } : {}),
    updatedAt: now,
  };
  localDb.products[index] = updated;
  saveLocalDb(localDb);
  return updated;
}

export async function deleteProduct(id: string): Promise<boolean> {
  if (useSupabase && supabaseAdmin) {
    const { error, count } = await supabaseAdmin
      .from('products')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(`Error eliminando producto: ${error.message}`);
    return (count ?? 0) > 0;
  }
  const before = localDb.products.length;
  localDb.products = localDb.products.filter((p) => p.id !== id);
  if (localDb.products.length === before) return false;
  saveLocalDb(localDb);
  return true;
}

// ---------- Categories ----------
export async function listCategories(): Promise<Category[]> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('categories')
      .select('*')
      .order('name', { ascending: true });
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'categories')) {
        return [];
      }
      throw new Error(`Error leyendo categorías: ${error.message}`);
    }
    return (data as DbCategoryRow[]).map(mapCategoryFromDb);
  }
  return [...localDb.categories].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export async function createCategory(name: string): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  category?: Category;
}> {
  const cleanName = name.trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2 || cleanName.length > 60) {
    return {
      ok: false,
      status: 400,
      error: 'El nombre de la categoría debe tener entre 2 y 60 caracteres.',
    };
  }
  const slug = slugifyCategory(cleanName);
  if (!slug) {
    return { ok: false, status: 400, error: 'Nombre de categoría inválido.' };
  }

  if (useSupabase && supabaseAdmin) {
    const { data: existing } = await supabaseAdmin
      .from('categories')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (existing) {
      return { ok: false, status: 409, error: `La categoría "${cleanName}" ya existe.` };
    }
    const { data, error } = await supabaseAdmin
      .from('categories')
      .insert({ name: cleanName, slug })
      .select()
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'categories')) {
        return {
          ok: false,
          status: 400,
          error:
            'La tabla "categories" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado en el SQL Editor.',
        };
      }
      if (error.message.toLowerCase().includes('duplicate')) {
        return { ok: false, status: 409, error: `La categoría "${cleanName}" ya existe.` };
      }
      return { ok: false, status: 500, error: 'No se pudo crear la categoría.' };
    }
    return { ok: true, category: mapCategoryFromDb(data as DbCategoryRow) };
  }

  if (localDb.categories.some((c) => c.slug === slug)) {
    return { ok: false, status: 409, error: `La categoría "${cleanName}" ya existe.` };
  }
  const category: Category = {
    id: crypto.randomUUID(),
    name: cleanName,
    slug,
    createdAt: new Date().toISOString(),
  };
  localDb.categories.push(category);
  saveLocalDb(localDb);
  return { ok: true, category };
}

export async function deleteCategory(id: string): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
}> {
  if (useSupabase && supabaseAdmin) {
    const { data: cat, error: fetchErr } = await supabaseAdmin
      .from('categories')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr) {
      if (isMissingRelationOrColumn(fetchErr.message, 'categories')) {
        return {
          ok: false,
          status: 400,
          error:
            'La tabla "categories" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado en el SQL Editor.',
        };
      }
      return { ok: false, status: 500, error: 'No se pudo verificar la categoría.' };
    }
    if (!cat) {
      return { ok: false, status: 404, error: 'Categoría no encontrada.' };
    }
    const { count } = await supabaseAdmin
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category', (cat as DbCategoryRow).name);
    if ((count ?? 0) > 0) {
      return {
        ok: false,
        status: 409,
        error: `No puedes eliminar "${(cat as DbCategoryRow).name}" porque tiene ${count} ${count === 1 ? 'producto asignado' : 'productos asignados'}.`,
      };
    }
    const { error: delErr } = await supabaseAdmin.from('categories').delete().eq('id', id);
    if (delErr) {
      return { ok: false, status: 500, error: 'No se pudo eliminar la categoría.' };
    }
    return { ok: true };
  }

  const found = localDb.categories.find((c) => c.id === id);
  if (!found) {
    return { ok: false, status: 404, error: 'Categoría no encontrada.' };
  }
  const usedCount = localDb.products.filter((p) => p.category === found.name).length;
  if (usedCount > 0) {
    return {
      ok: false,
      status: 409,
      error: `No puedes eliminar "${found.name}" porque tiene ${usedCount} ${usedCount === 1 ? 'producto asignado' : 'productos asignados'}.`,
    };
  }
  localDb.categories = localDb.categories.filter((c) => c.id !== id);
  saveLocalDb(localDb);
  return { ok: true };
}

function isMissingRelationOrColumn(message: string | undefined, keyword: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes(keyword.toLowerCase()) &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('could not find'))
  );
}

// ---------- Persistent Admin Sessions (SHA-256 hashed tokens) ----------
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const memorySessionFallback = new Map<string, PersistedAdminSession>();

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createAdminSession(
  user: AdminUser,
  authOrigin: AdminAuthOrigin,
  authUserId?: string
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const record: PersistedAdminSession = {
    tokenHash,
    user,
    authOrigin,
    authUserId,
    expiresAt,
  };

  if (useSupabase && supabaseAdmin) {
    const baseSession = {
      token_hash: tokenHash,
      email: user.email,
      phone: user.phone || '',
      source: user.source,
      auth_origin: authOrigin,
      auth_user_id: authUserId ?? null,
      expires_at: new Date(expiresAt).toISOString(),
    };
    let { error } = await supabaseAdmin.from('admin_sessions').insert({
      ...baseSession,
      user_id: user.id || '',
      name: user.name || user.email,
      role: user.role || 'super_admin',
    });
    if (error && (isMissingRelationOrColumn(error.message, 'user_id') || isMissingRelationOrColumn(error.message, 'role'))) {
      ({ error } = await supabaseAdmin.from('admin_sessions').insert(baseSession));
    }
    if (!error) {
      return rawToken;
    }
    memorySessionFallback.set(tokenHash, record);
    return rawToken;
  }

  localDb.sessions = localDb.sessions.filter((s) => s.expiresAt > Date.now());
  localDb.sessions.push(record);
  saveLocalDb(localDb);
  return rawToken;
}

export async function getAdminSession(rawToken?: string | null): Promise<PersistedAdminSession | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('admin_sessions')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (!error && data) {
      const expiresAt = new Date(data.expires_at as string).getTime();
      if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
        await supabaseAdmin.from('admin_sessions').delete().eq('token_hash', tokenHash);
        return null;
      }
      return {
        tokenHash,
        user: {
          id: String(data.user_id || data.auth_user_id || 'root-admin'),
          name: String(data.name || data.email),
          email: String(data.email),
          phone: normalizePhoneDigits(String(data.phone || '')),
          role: (data.role as StaffRole) || 'super_admin',
          source: (data.source as AdminUser['source']) || 'supabase',
        },
        authOrigin: (data.auth_origin as AdminAuthOrigin) || 'admin_credentials',
        authUserId: data.auth_user_id ? String(data.auth_user_id) : undefined,
        expiresAt,
      };
    }
    const mem = memorySessionFallback.get(tokenHash);
    if (!mem) return null;
    if (Date.now() > mem.expiresAt) {
      memorySessionFallback.delete(tokenHash);
      return null;
    }
    return mem;
  }

  const found = localDb.sessions.find((s) => s.tokenHash === tokenHash);
  if (!found) return null;
  if (Date.now() > found.expiresAt) {
    localDb.sessions = localDb.sessions.filter((s) => s.tokenHash !== tokenHash);
    saveLocalDb(localDb);
    return null;
  }
  return found;
}

export async function deleteAdminSession(rawToken?: string | null): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);

  if (useSupabase && supabaseAdmin) {
    await supabaseAdmin.from('admin_sessions').delete().eq('token_hash', tokenHash);
    memorySessionFallback.delete(tokenHash);
    return;
  }

  const before = localDb.sessions.length;
  localDb.sessions = localDb.sessions.filter((s) => s.tokenHash !== tokenHash);
  if (localDb.sessions.length !== before) {
    saveLocalDb(localDb);
  }
}

export async function updateAdminSession(
  currentRawToken: string,
  user: AdminUser,
  authOrigin: AdminAuthOrigin,
  authUserId: string | undefined,
  revokeOthers: boolean
): Promise<void> {
  const tokenHash = hashSessionToken(currentRawToken);

  if (useSupabase && supabaseAdmin) {
    if (revokeOthers) {
      await supabaseAdmin.from('admin_sessions').delete().neq('token_hash', tokenHash);
      for (const key of Array.from(memorySessionFallback.keys())) {
        if (key !== tokenHash) memorySessionFallback.delete(key);
      }
    }
    await supabaseAdmin
      .from('admin_sessions')
      .update({
        user_id: user.id || '',
        name: user.name || user.email,
        role: user.role || 'super_admin',
        email: user.email,
        phone: user.phone || '',
        source: user.source,
        auth_origin: authOrigin,
        auth_user_id: authUserId ?? null,
      })
      .eq('token_hash', tokenHash);

    const existingMem = memorySessionFallback.get(tokenHash);
    if (existingMem) {
      memorySessionFallback.set(tokenHash, { ...existingMem, user, authOrigin, authUserId });
    }
    return;
  }

  localDb.sessions = localDb.sessions
    .filter((s) => s.expiresAt > Date.now() && (!revokeOthers || s.tokenHash === tokenHash))
    .map((s) => (s.tokenHash === tokenHash ? { ...s, user, authOrigin, authUserId } : s));
  saveLocalDb(localDb);
}

// ---------- Settings ----------
export async function getSettings(): Promise<StoreSettings> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data) {
      const storeName = data.store_name || DEFAULT_STORE_NAME;
      return {
        storeName,
        whatsappNumber: data.whatsapp_number || '',
        shippingFee: Number(data.shipping_fee),
        freeShippingThreshold: Number(data.free_shipping_threshold),
        autoSendInvoice:
          typeof data.auto_send_invoice === 'boolean' ? data.auto_send_invoice : true,
        currency: data.currency || 'COP',
        heroImageUrl: typeof data.hero_image_url === 'string' ? data.hero_image_url : '',
        heroBadgeLabel:
          typeof data.hero_badge_label === 'string' && data.hero_badge_label.trim()
            ? data.hero_badge_label.trim()
            : 'Edición Oficial',
        receipt: normalizeReceipt(data.receipt_settings, storeName),
        permissions: normalizePermissions(data.role_permissions),
      };
    }
  }
  return {
    ...localDb.settings,
    heroImageUrl: localDb.settings.heroImageUrl || '',
    heroBadgeLabel: localDb.settings.heroBadgeLabel || 'Edición Oficial',
    receipt: normalizeReceipt(localDb.settings.receipt, localDb.settings.storeName),
    permissions: normalizePermissions(localDb.settings.permissions),
  };
}

export async function updateSettings(patch: Partial<StoreSettings>): Promise<StoreSettings> {
  const current = await getSettings();
  let nextWhatsApp = current.whatsappNumber;
  if (patch.whatsappNumber !== undefined) {
    const digits = patch.whatsappNumber.replace(/\D/g, '');
    if (digits !== '' && (digits.length < 8 || digits.length > 15)) {
      throw new Error('Ingresa un número de WhatsApp válido (8 a 15 dígitos, con código de país).');
    }
    nextWhatsApp = digits;
  }

  const nextStoreName = patch.storeName?.trim() || current.storeName;
  const next: StoreSettings = {
    storeName: nextStoreName,
    whatsappNumber: nextWhatsApp,
    shippingFee:
      patch.shippingFee !== undefined ? Math.max(0, Math.round(patch.shippingFee)) : current.shippingFee,
    freeShippingThreshold:
      patch.freeShippingThreshold !== undefined
        ? Math.max(0, Math.round(patch.freeShippingThreshold))
        : current.freeShippingThreshold,
    autoSendInvoice:
      patch.autoSendInvoice !== undefined ? Boolean(patch.autoSendInvoice) : current.autoSendInvoice,
    currency: 'COP',
    heroImageUrl:
      patch.heroImageUrl !== undefined
        ? patch.heroImageUrl.trim()
        : (current.heroImageUrl || ''),
    heroBadgeLabel:
      patch.heroBadgeLabel !== undefined
        ? (patch.heroBadgeLabel.trim() || 'Edición Oficial')
        : (current.heroBadgeLabel || 'Edición Oficial'),
    receipt: patch.receipt
      ? normalizeReceipt({ ...current.receipt, ...patch.receipt }, nextStoreName)
      : current.receipt,
    permissions: patch.permissions
      ? normalizePermissions(patch.permissions)
      : current.permissions,
  };

  if (useSupabase && supabaseAdmin) {
    const payload = {
      id: 1,
      store_name: next.storeName,
      whatsapp_number: next.whatsappNumber,
      shipping_fee: next.shippingFee,
      free_shipping_threshold: next.freeShippingThreshold,
      auto_send_invoice: next.autoSendInvoice,
      currency: next.currency,
      hero_image_url: next.heroImageUrl || '',
      hero_badge_label: next.heroBadgeLabel || 'Edición Oficial',
      receipt_settings: next.receipt,
      role_permissions: next.permissions,
    };
    const { error } = await supabaseAdmin.from('store_settings').upsert(payload);
    if (
      error &&
      (isMissingRelationOrColumn(error.message, 'auto_send_invoice') ||
        isMissingRelationOrColumn(error.message, 'hero_image_url') ||
        isMissingRelationOrColumn(error.message, 'hero_badge_label') ||
        isMissingRelationOrColumn(error.message, 'receipt_settings') ||
        isMissingRelationOrColumn(error.message, 'role_permissions'))
    ) {
      const { error: retryErr } = await supabaseAdmin.from('store_settings').upsert({
        id: 1,
        store_name: next.storeName,
        whatsapp_number: next.whatsappNumber,
        shipping_fee: next.shippingFee,
        free_shipping_threshold: next.freeShippingThreshold,
        auto_send_invoice: next.autoSendInvoice,
        currency: next.currency,
        receipt_settings: next.receipt,
        role_permissions: next.permissions,
      });
      if (retryErr) {
        const { error: minimalErr } = await supabaseAdmin.from('store_settings').upsert({
          id: 1,
          store_name: next.storeName,
          whatsapp_number: next.whatsappNumber,
          shipping_fee: next.shippingFee,
          free_shipping_threshold: next.freeShippingThreshold,
          currency: next.currency,
        });
        if (minimalErr) throw new Error(`Error guardando configuración: ${minimalErr.message}`);
      }
      return next;
    }
    if (error) throw new Error(`Error guardando configuración: ${error.message}`);
    return next;
  }

  localDb.settings = next;
  saveLocalDb(localDb);
  return next;
}

// ---------- Cart Validation (RF-18) ----------
export interface CartCheckInput {
  productId: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
}

export async function validateCartItems(items: CartCheckInput[]): Promise<{
  ok: boolean;
  issues: CartValidationIssue[];
  normalizedItems: OrderItem[];
  subtotal: number;
}> {
  const issues: CartValidationIssue[] = [];
  const normalizedItems: OrderItem[] = [];
  let subtotal = 0;

  // Merge duplicate (productId, size, color) entries before validating stock
  const groupedItems = new Map<
    string,
    { productId: string; size: string; color?: string; quantity: number; unitPrices: Set<number> }
  >();
  for (const item of items) {
    const cleanColor = item.color?.trim() || undefined;
    const key = `${item.productId}::${item.size}::${(cleanColor || '').toLowerCase()}`;
    const qty = Math.max(1, Math.floor(item.quantity));
    const existing = groupedItems.get(key);
    if (existing) {
      existing.quantity += qty;
      existing.unitPrices.add(Math.round(item.unitPrice));
    } else {
      groupedItems.set(key, {
        productId: item.productId,
        size: item.size,
        color: cleanColor,
        quantity: qty,
        unitPrices: new Set([Math.round(item.unitPrice)]),
      });
    }
  }

  for (const item of groupedItems.values()) {
    const product = await getProductById(item.productId);
    if (!product || !product.active) {
      issues.push({
        productId: item.productId,
        size: item.size,
        name: product?.name || 'Referencia',
        type: 'product_unavailable',
        message: `El modelo "${product?.name || 'seleccionado'}" ya no está disponible en el catálogo.`,
      });
      continue;
    }

    const sizeObj = product.sizes.find((s) => s.size === item.size);
    if (!sizeObj || !sizeObj.active || sizeObj.stock <= 0) {
      issues.push({
        productId: product.id,
        size: item.size,
        name: product.name,
        type: 'out_of_stock',
        availableStock: 0,
        message: `${product.name} (Talla ${item.size}) se agotó o fue desactivada.`,
      });
      continue;
    }

    const qty = item.quantity;
    if (qty > sizeObj.stock) {
      issues.push({
        productId: product.id,
        size: item.size,
        name: product.name,
        type: 'insufficient_stock',
        availableStock: sizeObj.stock,
        message: `Solo quedan ${sizeObj.stock} ${
          sizeObj.stock === 1 ? 'par disponible' : 'pares disponibles'
        } de ${product.name} en talla ${item.size}.`,
      });
    }

    const mismatchedPrice = Array.from(item.unitPrices).find((p) => p !== product.price);
    if (mismatchedPrice !== undefined) {
      issues.push({
        productId: product.id,
        size: item.size,
        name: product.name,
        type: 'price_changed',
        previousPrice: mismatchedPrice,
        currentPrice: product.price,
        message: `El precio de ${product.name} cambió mientras estaba en tu carrito.`,
      });
    }

    const primaryImage =
      product.images.find((i) => i.isPrimary)?.url || product.images[0]?.url || '';
    const clampedQty = Math.min(qty, sizeObj.stock);
    normalizedItems.push({
      productId: product.id,
      name: product.name,
      brand: product.brand,
      size: item.size,
      ...(item.color ? { color: item.color } : {}),
      quantity: clampedQty,
      unitPrice: product.price,
      unitCost: product.costPrice || 0,
      image: primaryImage,
    });
    subtotal += product.price * clampedQty;
  }

  return {
    ok: issues.length === 0,
    issues,
    normalizedItems,
    subtotal,
  };
}

// ---------- Orders ----------
export async function listOrders(): Promise<Order[]> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(`Error leyendo pedidos: ${error.message}`);
    return (data as DbOrderRow[]).map(mapOrderFromDb);
  }
  return [...localDb.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface CreateOrderInput {
  customerName: string;
  customerPhone: string;
  deliveryType: 'domicilio' | 'recoger';
  city: string;
  address: string;
  paymentMethod: 'transferencia' | 'contraentrega';
  notes: string;
  items: CartCheckInput[];
}

export async function createOrderAtomic(input: CreateOrderInput): Promise<{
  order?: Order;
  updatedProducts?: Product[];
  issues?: CartValidationIssue[];
}> {
  const validation = await validateCartItems(input.items);
  if (!validation.ok) {
    return { issues: validation.issues };
  }

  const settings = await getSettings();
  const subtotal = validation.subtotal;
  const shippingCost =
    input.deliveryType === 'recoger' || subtotal >= settings.freeShippingThreshold
      ? 0
      : settings.shippingFee;
  const total = subtotal + shippingCost;

  // Deduct stock per product/size
  const updatedProducts: Product[] = [];
  const qtyByProduct = new Map<string, Map<string, number>>();
  for (const item of validation.normalizedItems) {
    const map = qtyByProduct.get(item.productId) ?? new Map<string, number>();
    map.set(item.size, (map.get(item.size) ?? 0) + item.quantity);
    qtyByProduct.set(item.productId, map);
  }

  for (const [productId, sizeCounts] of qtyByProduct.entries()) {
    const product = await getProductById(productId);
    if (!product) continue;
    const nextSizes = product.sizes.map((s) => {
      const deduct = sizeCounts.get(s.size) ?? 0;
      if (!deduct) return s;
      return { ...s, stock: Math.max(0, s.stock - deduct) };
    });
    const updated = await updateProduct(productId, { sizes: nextSizes });
    if (updated) updatedProducts.push(updated);
  }

  const costTotal = validation.normalizedItems.reduce(
    (sum, item) => sum + (item.unitCost ?? 0) * item.quantity,
    0
  );

  if (useSupabase && supabaseAdmin) {
    const baseRow = {
      customer_name: input.customerName,
      customer_phone: input.customerPhone,
      delivery_type: input.deliveryType,
      city: input.deliveryType === 'recoger' ? 'Tienda física' : input.city,
      address: input.deliveryType === 'recoger' ? 'Recoger en tienda' : input.address,
      payment_method: input.paymentMethod,
      notes: input.notes,
      items: validation.normalizedItems,
      subtotal,
      shipping_cost: shippingCost,
      total,
      status: 'Pendiente',
    };
    let { data, error } = await supabaseAdmin
      .from('orders')
      .insert({
        ...baseRow,
        source: 'online',
        payment_status: 'pendiente',
        cost_total: costTotal,
      })
      .select()
      .single();
    if (error && (isMissingRelationOrColumn(error.message, 'cost_total') || isMissingRelationOrColumn(error.message, 'payment_status'))) {
      ({ data, error } = await supabaseAdmin.from('orders').insert(baseRow).select().single());
    }
    if (error) throw new Error(`Error registrando pedido: ${error.message}`);
    return { order: mapOrderFromDb(data as DbOrderRow), updatedProducts };
  }

  const now = new Date().toISOString();
  const orderNumber = `#ORD-${localDb.nextOrderSeq}`;
  localDb.nextOrderSeq += 1;

  const order: Order = {
    id: crypto.randomUUID(),
    orderNumber,
    invoiceNumber: null,
    invoiceToken: null,
    invoicedAt: null,
    source: 'online',
    zoneId: null,
    zoneName: '',
    sellerId: null,
    sellerName: 'Tienda Online',
    shiftId: null,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    deliveryType: input.deliveryType,
    city: input.deliveryType === 'recoger' ? 'Tienda física' : input.city,
    address: input.deliveryType === 'recoger' ? 'Recoger en tienda' : input.address,
    paymentMethod: input.paymentMethod,
    paymentStatus: 'pendiente',
    amountReceived: null,
    changeAmount: null,
    creditAccountId: null,
    notes: input.notes,
    items: validation.normalizedItems,
    subtotal,
    shippingCost,
    costTotal,
    total,
    status: 'Pendiente',
    voidReason: '',
    voidedAt: null,
    voidedBy: '',
    createdAt: now,
    updatedAt: now,
  };
  localDb.orders.unshift(order);
  saveLocalDb(localDb);
  return { order, updatedProducts };
}

export async function issueInvoiceForOrder(orderId: string): Promise<{
  order: Order | null;
  generated: boolean;
  error?: string;
}> {
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data: existingData, error: findErr } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();
    if (findErr) {
      return { order: null, generated: false, error: `Error leyendo pedido: ${findErr.message}` };
    }
    if (!existingData) {
      return { order: null, generated: false };
    }
    const existing = mapOrderFromDb(existingData as DbOrderRow);
    if (existing.invoiceNumber && existing.invoiceToken) {
      return { order: existing, generated: false };
    }

    // Prefer atomic Postgres RPC using invoice_number_seq
    const { data: rpcData, error: rpcErr } = await supabaseAdmin.rpc('issue_order_invoice', {
      p_order_id: orderId,
    });
    if (!rpcErr && rpcData) {
      return { order: mapOrderFromDb(rpcData as DbOrderRow), generated: true };
    }

    // Fallback direct update if RPC wasn't applied yet
    const numericPart = existing.orderNumber.replace(/\D/g, '') || Date.now().toString().slice(-6);
    const invoiceNumber = existing.invoiceNumber || `FAC-${numericPart}`;
    const invoiceToken = existing.invoiceToken || crypto.randomBytes(16).toString('hex');
    const invoicedAt = existing.invoicedAt || now;

    const { data: updData, error: updErr } = await supabaseAdmin
      .from('orders')
      .update({
        invoice_number: invoiceNumber,
        invoice_token: invoiceToken,
        invoiced_at: invoicedAt,
        updated_at: now,
      })
      .eq('id', orderId)
      .select()
      .maybeSingle();
    if (updErr) {
      if (isMissingRelationOrColumn(updErr.message, 'invoice_')) {
        return {
          order: existing,
          generated: false,
          error:
            'Las columnas de facturación aún no existen en Supabase. Ejecuta supabase/schema.sql actualizado en el SQL Editor.',
        };
      }
      return { order: existing, generated: false, error: `Error generando factura: ${updErr.message}` };
    }
    return { order: updData ? mapOrderFromDb(updData as DbOrderRow) : existing, generated: true };
  }

  const index = localDb.orders.findIndex((o) => o.id === orderId);
  if (index === -1) return { order: null, generated: false };
  const current = localDb.orders[index];
  if (current.invoiceNumber && current.invoiceToken) {
    return { order: current, generated: false };
  }
  const invoiceNumber = `FAC-${localDb.nextInvoiceSeq}`;
  localDb.nextInvoiceSeq += 1;
  const updated: Order = {
    ...current,
    invoiceNumber,
    invoiceToken: crypto.randomBytes(16).toString('hex'),
    invoicedAt: now,
    updatedAt: now,
  };
  localDb.orders[index] = updated;
  saveLocalDb(localDb);
  return { order: updated, generated: true };
}

export async function getPublicInvoiceByToken(token: string): Promise<PublicInvoice | null> {
  const settings = await getSettings();
  let order: Order | null = null;

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('invoice_token', token)
      .maybeSingle();
    if (error || !data) return null;
    order = mapOrderFromDb(data as DbOrderRow);
  } else {
    order = localDb.orders.find((o) => o.invoiceToken === token) ?? null;
  }

  if (!order || !order.invoiceNumber) return null;
  return {
    invoiceNumber: order.invoiceNumber,
    orderNumber: order.orderNumber,
    issuedAt: order.invoicedAt || order.updatedAt || order.createdAt,
    status: order.status,
    paymentStatus: order.paymentStatus,
    voidReason: order.voidReason || '',
    source: order.source,
    sellerName: order.sellerName || '',
    zoneName: order.zoneName || '',
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryType: order.deliveryType,
    city: order.city,
    address: order.address,
    paymentMethod: order.paymentMethod,
    items: order.items,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    total: order.total,
    storeName: settings.storeName,
    storeWhatsAppNumber: settings.whatsappNumber,
    receipt: settings.receipt,
  };
}

export async function updateOrderStatus(
  id: string,
  status: OrderStatus
): Promise<{ order: Order | null; invoiceGenerated: boolean; invoiceError?: string }> {
  const now = new Date().toISOString();
  let updated: Order | null = null;

  if (useSupabase && supabaseAdmin) {
    const patch: Record<string, unknown> = { status, updated_at: now };
    if (status === 'Entregado') patch.payment_status = 'pagada';
    if (status === 'Cancelado') patch.payment_status = 'anulada';

    let { data, error } = await supabaseAdmin
      .from('orders')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error && isMissingRelationOrColumn(error.message, 'payment_status')) {
      delete patch.payment_status;
      ({ data, error } = await supabaseAdmin.from('orders').update(patch).eq('id', id).select().maybeSingle());
    }
    if (error) throw new Error(`Error actualizando estado del pedido: ${error.message}`);
    updated = data ? mapOrderFromDb(data as DbOrderRow) : null;
  } else {
    const index = localDb.orders.findIndex((o) => o.id === id);
    if (index === -1) return { order: null, invoiceGenerated: false };
    const existing = localDb.orders[index];
    updated = {
      ...existing,
      status,
      paymentStatus:
        status === 'Cancelado'
          ? 'anulada'
          : status === 'Entregado' && existing.paymentMethod !== 'fiado'
            ? 'pagada'
            : existing.paymentStatus,
      updatedAt: now,
    };
    localDb.orders[index] = updated;
    saveLocalDb(localDb);
  }

  if (!updated) return { order: null, invoiceGenerated: false };

  if (status === 'Entregado' && (!updated.invoiceNumber || !updated.invoiceToken)) {
    const invoiceResult = await issueInvoiceForOrder(id);
    if (invoiceResult.order) {
      return {
        order: invoiceResult.order,
        invoiceGenerated: invoiceResult.generated,
        ...(invoiceResult.error ? { invoiceError: invoiceResult.error } : {}),
      };
    }
  }

  return { order: updated, invoiceGenerated: false };
}

// ---------- Admin Auth & Profile (DB/local profile > Supabase Auth > env bootstrap) ----------
export type AdminAuthOrigin = 'supabase_auth' | 'admin_credentials' | 'staff_users' | 'env' | 'local';

function isMissingPhoneColumnError(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return lower.includes('phone') && (lower.includes('does not exist') || lower.includes('schema cache'));
}

function normalizePhoneDigits(phone?: string): string {
  return (phone || '').replace(/\D/g, '');
}

export async function getAdminAuthStatus(): Promise<{
  needsSetup: boolean;
  mode: 'env' | 'supabase' | 'local';
}> {
  const envEmail = process.env.ADMIN_EMAIL?.trim();
  const envPass = process.env.ADMIN_PASSWORD?.trim();

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('admin_credentials')
      .select('email')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data?.email) {
      return { needsSetup: false, mode: 'supabase' };
    }
    const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
    if (usersList && usersList.users && usersList.users.length > 0) {
      return { needsSetup: false, mode: 'supabase' };
    }
    if (envEmail && envPass) {
      return { needsSetup: false, mode: 'env' };
    }
    return { needsSetup: true, mode: 'supabase' };
  }

  if (localDb.admin) {
    return { needsSetup: false, mode: 'local' };
  }
  if (envEmail && envPass) {
    return { needsSetup: false, mode: 'env' };
  }
  return { needsSetup: true, mode: 'local' };
}

export async function setupFirstAdmin(
  email: string,
  password: string,
  phone = '',
  name = 'Super Admin'
): Promise<{
  ok: boolean;
  error?: string;
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: StaffRole;
  source?: 'supabase' | 'local';
  authOrigin?: AdminAuthOrigin;
}> {
  const status = await getAdminAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: 'El administrador ya fue configurado.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = normalizePhoneDigits(phone);
  const cleanName = name.trim() || 'Super Admin';
  const passwordHash = hashPassword(password);

  if (useSupabase && supabaseAdmin) {
    const { error } = await supabaseAdmin.from('admin_credentials').insert({
      id: 1,
      email: cleanEmail,
      phone: cleanPhone,
      password_hash: passwordHash,
    });
    if (error) {
      if (isMissingPhoneColumnError(error.message)) {
        return {
          ok: false,
          error:
            'La columna "phone" aún no existe en public.admin_credentials. Ejecuta supabase/schema.sql actualizado en el SQL Editor de Supabase.',
        };
      }
      return { ok: false, error: 'No se pudo completar la configuración inicial.' };
    }
    return {
      ok: true,
      id: 'root-admin',
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: 'super_admin',
      source: 'supabase',
      authOrigin: 'admin_credentials',
    };
  }

  const now = new Date().toISOString();
  localDb.admin = {
    id: 'root-admin',
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    role: 'super_admin',
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  saveLocalDb(localDb);
  return {
    ok: true,
    id: 'root-admin',
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    role: 'super_admin',
    source: 'local',
    authOrigin: 'local',
  };
}

export async function verifyAdminCredentials(email: string, password: string): Promise<{
  ok: boolean;
  error?: string;
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: StaffRole;
  source?: 'env' | 'supabase' | 'local';
  authOrigin?: AdminAuthOrigin;
  authUserId?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();

  // 1. Check staff_users table first (multi-user RBAC accounts)
  if (useSupabase && supabaseAdmin) {
    const { data: staffRow, error: staffErr } = await supabaseAdmin
      .from('staff_users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (!staffErr && staffRow) {
      if (!staffRow.active) {
        return { ok: false, error: 'Esta cuenta de usuario está desactivada.' };
      }
      if (verifyPasswordHash(password, String(staffRow.password_hash))) {
        return {
          ok: true,
          id: String(staffRow.id),
          name: String(staffRow.name),
          email: String(staffRow.email),
          phone: normalizePhoneDigits(String(staffRow.phone || '')),
          role: (staffRow.role as StaffRole) || 'cajero',
          source: 'supabase',
          authOrigin: 'staff_users',
        };
      }
      return { ok: false };
    }
  } else {
    const staff = localDb.staffUsers.find((u) => u.email === cleanEmail);
    if (staff) {
      if (!staff.active) {
        return { ok: false, error: 'Esta cuenta de usuario está desactivada.' };
      }
      if (verifyPasswordHash(password, staff.passwordHash)) {
        return {
          ok: true,
          id: staff.id,
          name: staff.name,
          email: staff.email,
          phone: normalizePhoneDigits(staff.phone),
          role: staff.role,
          source: 'local',
          authOrigin: 'staff_users',
        };
      }
      return { ok: false };
    }
  }

  // 2. Saved Supabase admin_credentials row takes priority once configured
  if (useSupabase && supabaseAdmin) {
    let row: { email: string; phone?: string | null; password_hash: string } | null = null;
    const { data, error } = await supabaseAdmin
      .from('admin_credentials')
      .select('email, phone, password_hash')
      .eq('id', 1)
      .maybeSingle();

    if (error && isMissingPhoneColumnError(error.message)) {
      const fallback = await supabaseAdmin
        .from('admin_credentials')
        .select('email, password_hash')
        .eq('id', 1)
        .maybeSingle();
      if (!fallback.error && fallback.data) {
        row = { ...fallback.data, phone: '' };
      }
    } else if (!error && data) {
      row = data as { email: string; phone?: string | null; password_hash: string };
    }

    if (row) {
      if (row.email === cleanEmail && verifyPasswordHash(password, row.password_hash)) {
        return {
          ok: true,
          id: 'root-admin',
          name: 'Super Admin',
          email: row.email,
          phone: normalizePhoneDigits(row.phone || ''),
          role: 'super_admin',
          source: 'supabase',
          authOrigin: 'admin_credentials',
        };
      }
      return { ok: false };
    }
  }

  // 3. Saved local admin record takes priority in local mode
  if (!useSupabase && localDb.admin) {
    if (
      localDb.admin.email === cleanEmail &&
      verifyPasswordHash(password, localDb.admin.passwordHash)
    ) {
      return {
        ok: true,
        id: localDb.admin.id || 'root-admin',
        name: localDb.admin.name || 'Super Admin',
        email: localDb.admin.email,
        phone: normalizePhoneDigits(localDb.admin.phone || ''),
        role: localDb.admin.role || 'super_admin',
        source: 'local',
        authOrigin: 'local',
      };
    }
    return { ok: false };
  }

  // 4. Supabase Auth (if configured and no admin_credentials row overrides it)
  if (useSupabase && supabaseAuthClient) {
    const { data: authData, error: authErr } = await supabaseAuthClient.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (!authErr && authData.user?.email) {
      const metaPhone =
        typeof authData.user.user_metadata?.phone === 'string'
          ? authData.user.user_metadata.phone
          : authData.user.phone || '';
      const metaName =
        typeof authData.user.user_metadata?.name === 'string'
          ? authData.user.user_metadata.name
          : authData.user.email.split('@')[0];
      return {
        ok: true,
        id: authData.user.id,
        name: metaName,
        email: authData.user.email,
        phone: normalizePhoneDigits(metaPhone),
        role: 'super_admin',
        source: 'supabase',
        authOrigin: 'supabase_auth',
        authUserId: authData.user.id,
      };
    }
  }

  // 5. Environment bootstrap credentials (used until customized in admin profile)
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPass = process.env.ADMIN_PASSWORD;
  if (envEmail && envPass) {
    const emailMatch = cleanEmail === envEmail;
    const passBuf = Buffer.from(password, 'utf-8');
    const envBuf = Buffer.from(envPass, 'utf-8');
    const passMatch = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
    if (emailMatch && passMatch) {
      return {
        ok: true,
        id: 'root-admin',
        name: 'Super Admin',
        email: envEmail,
        phone: '',
        role: 'super_admin',
        source: 'env',
        authOrigin: 'env',
      };
    }
  }

  return { ok: false };
}

export interface UpdateAdminProfileInput {
  userId?: string;
  currentEmail: string;
  authOrigin: AdminAuthOrigin;
  authUserId?: string;
  currentPassword: string;
  name?: string;
  email: string;
  phone: string;
  newPassword?: string;
}

export interface UpdateAdminProfileResult {
  ok: boolean;
  status?: number;
  error?: string;
  name?: string;
  email?: string;
  phone?: string;
  source?: 'env' | 'supabase' | 'local';
  authOrigin?: AdminAuthOrigin;
  authUserId?: string;
  credentialsChanged?: boolean;
}

export async function updateAdminProfile(
  input: UpdateAdminProfileInput
): Promise<UpdateAdminProfileResult> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanPhone = normalizePhoneDigits(input.phone);
  const nextPassword = input.newPassword || '';
  const now = new Date().toISOString();

  if (cleanPhone && (cleanPhone.length < 7 || cleanPhone.length > 15)) {
    return {
      ok: false,
      status: 400,
      error: 'Ingresa un número de celular válido (7 a 15 dígitos) o déjalo vacío.',
    };
  }

  // Case 0: staff_users account
  if (input.authOrigin === 'staff_users') {
    const cleanName = input.name?.trim();
    if (useSupabase && supabaseAdmin) {
      const query = supabaseAdmin.from('staff_users').select('*');
      const { data: row, error } = input.userId
        ? await query.eq('id', input.userId).maybeSingle()
        : await query.eq('email', input.currentEmail.trim().toLowerCase()).maybeSingle();
      if (error || !row) {
        return { ok: false, status: 404, error: 'No se encontró tu cuenta de usuario.' };
      }
      if (!verifyPasswordHash(input.currentPassword, String(row.password_hash))) {
        return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
      }
      const emailChanged = cleanEmail !== String(row.email).toLowerCase();
      const patch: Record<string, unknown> = {
        email: cleanEmail,
        phone: cleanPhone,
        updated_at: now,
      };
      if (cleanName) patch.name = cleanName;
      if (nextPassword) patch.password_hash = hashPassword(nextPassword);
      const { data: upd, error: updErr } = await supabaseAdmin
        .from('staff_users')
        .update(patch)
        .eq('id', row.id)
        .select()
        .single();
      if (updErr) {
        return { ok: false, status: 400, error: updErr.message || 'No se pudo actualizar tu perfil.' };
      }
      return {
        ok: true,
        name: String(upd.name),
        email: String(upd.email),
        phone: normalizePhoneDigits(String(upd.phone || '')),
        source: 'supabase',
        authOrigin: 'staff_users',
        credentialsChanged: emailChanged || Boolean(nextPassword),
      };
    }

    const idx = localDb.staffUsers.findIndex(
      (u) => (input.userId ? u.id === input.userId : u.email === input.currentEmail.trim().toLowerCase())
    );
    if (idx === -1) return { ok: false, status: 404, error: 'No se encontró tu cuenta de usuario.' };
    const staff = localDb.staffUsers[idx];
    if (!verifyPasswordHash(input.currentPassword, staff.passwordHash)) {
      return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
    }
    const emailChanged = cleanEmail !== staff.email;
    const updated: LocalStaffRecord = {
      ...staff,
      name: cleanName || staff.name,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash: nextPassword ? hashPassword(nextPassword) : staff.passwordHash,
      updatedAt: now,
    };
    localDb.staffUsers[idx] = updated;
    saveLocalDb(localDb);
    return {
      ok: true,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
      source: 'local',
      authOrigin: 'staff_users',
      credentialsChanged: emailChanged || Boolean(nextPassword),
    };
  }

  // Case 1: Supabase Auth user
  if (input.authOrigin === 'supabase_auth' && useSupabase && supabaseAdmin && supabaseAuthClient) {
    if (!input.authUserId) {
      return { ok: false, status: 400, error: 'No se pudo identificar la cuenta de Supabase Auth.' };
    }
    const { error: verifyErr } = await supabaseAuthClient.auth.signInWithPassword({
      email: input.currentEmail.trim().toLowerCase(),
      password: input.currentPassword,
    });
    if (verifyErr) {
      return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
    }

    const { data: existingUserData, error: getUserErr } = await supabaseAdmin.auth.admin.getUserById(
      input.authUserId
    );
    if (getUserErr || !existingUserData.user) {
      return { ok: false, status: 404, error: 'No se encontró la cuenta administradora en Supabase.' };
    }

    const emailChanged = cleanEmail !== input.currentEmail.trim().toLowerCase();
    const updatePayload: {
      email?: string;
      email_confirm?: boolean;
      password?: string;
      user_metadata: Record<string, unknown>;
    } = {
      user_metadata: {
        ...(existingUserData.user.user_metadata || {}),
        phone: cleanPhone,
      },
    };
    if (emailChanged) {
      updatePayload.email = cleanEmail;
      updatePayload.email_confirm = true;
    }
    if (nextPassword) {
      updatePayload.password = nextPassword;
    }

    const { data: updatedData, error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
      input.authUserId,
      updatePayload
    );
    if (updateErr || !updatedData.user?.email) {
      return {
        ok: false,
        status: 400,
        error: updateErr?.message || 'No se pudo actualizar tu perfil en Supabase Auth.',
      };
    }

    return {
      ok: true,
      email: updatedData.user.email,
      phone: cleanPhone,
      source: 'supabase',
      authOrigin: 'supabase_auth',
      authUserId: updatedData.user.id,
      credentialsChanged: emailChanged || Boolean(nextPassword),
    };
  }

  // Case 2: Bootstrap credentials from environment -> persist into DB or local store
  if (input.authOrigin === 'env') {
    const envPass = process.env.ADMIN_PASSWORD || '';
    const passBuf = Buffer.from(input.currentPassword, 'utf-8');
    const envBuf = Buffer.from(envPass, 'utf-8');
    const passMatch =
      envPass.length > 0 && passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
    if (!passMatch) {
      return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
    }

    const passwordHash = hashPassword(nextPassword || input.currentPassword);
    if (useSupabase && supabaseAdmin) {
      const { error } = await supabaseAdmin.from('admin_credentials').upsert({
        id: 1,
        email: cleanEmail,
        phone: cleanPhone,
        password_hash: passwordHash,
        updated_at: now,
      });
      if (error) {
        if (isMissingPhoneColumnError(error.message)) {
          return {
            ok: false,
            status: 400,
            error:
              'La columna "phone" aún no existe en public.admin_credentials. Ejecuta supabase/schema.sql actualizado en el SQL Editor de Supabase.',
          };
        }
        return { ok: false, status: 500, error: 'No se pudo guardar el perfil en Supabase.' };
      }
      return {
        ok: true,
        email: cleanEmail,
        phone: cleanPhone,
        source: 'supabase',
        authOrigin: 'admin_credentials',
        credentialsChanged:
          cleanEmail !== input.currentEmail.trim().toLowerCase() || Boolean(nextPassword),
      };
    }

    localDb.admin = {
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    };
    saveLocalDb(localDb);
    return {
      ok: true,
      email: cleanEmail,
      phone: cleanPhone,
      source: 'local',
      authOrigin: 'local',
      credentialsChanged:
        cleanEmail !== input.currentEmail.trim().toLowerCase() || Boolean(nextPassword),
    };
  }

  // Case 3: Supabase admin_credentials table
  if (useSupabase && supabaseAdmin) {
    let row: { email: string; password_hash: string } | null = null;
    const { data, error } = await supabaseAdmin
      .from('admin_credentials')
      .select('email, password_hash')
      .eq('id', 1)
      .maybeSingle();
    if (error || !data) {
      return { ok: false, status: 404, error: 'No se encontró la cuenta administradora.' };
    }
    row = data as { email: string; password_hash: string };

    if (!verifyPasswordHash(input.currentPassword, row.password_hash)) {
      return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
    }

    const emailChanged = cleanEmail !== row.email.trim().toLowerCase();
    const patch: Record<string, unknown> = {
      email: cleanEmail,
      phone: cleanPhone,
      updated_at: now,
    };
    if (nextPassword) {
      patch.password_hash = hashPassword(nextPassword);
    }

    const { error: updateErr } = await supabaseAdmin
      .from('admin_credentials')
      .update(patch)
      .eq('id', 1);
    if (updateErr) {
      if (isMissingPhoneColumnError(updateErr.message)) {
        return {
          ok: false,
          status: 400,
          error:
            'La columna "phone" aún no existe en public.admin_credentials. Ejecuta supabase/schema.sql actualizado en el SQL Editor de Supabase.',
        };
      }
      return { ok: false, status: 500, error: 'No se pudo actualizar el perfil en Supabase.' };
    }

    return {
      ok: true,
      email: cleanEmail,
      phone: cleanPhone,
      source: 'supabase',
      authOrigin: 'admin_credentials',
      credentialsChanged: emailChanged || Boolean(nextPassword),
    };
  }

  // Case 4: Local admin record
  if (!localDb.admin) {
    return { ok: false, status: 404, error: 'No se encontró la cuenta administradora.' };
  }
  if (!verifyPasswordHash(input.currentPassword, localDb.admin.passwordHash)) {
    return { ok: false, status: 403, error: 'La contraseña actual no es correcta.' };
  }

  const emailChanged = cleanEmail !== localDb.admin.email.trim().toLowerCase();
  localDb.admin = {
    ...localDb.admin,
    name: input.name?.trim() || localDb.admin.name || 'Super Admin',
    email: cleanEmail,
    phone: cleanPhone,
    passwordHash: nextPassword ? hashPassword(nextPassword) : localDb.admin.passwordHash,
    updatedAt: now,
  };
  saveLocalDb(localDb);

  return {
    ok: true,
    name: localDb.admin.name,
    email: cleanEmail,
    phone: cleanPhone,
    source: 'local',
    authOrigin: 'local',
    credentialsChanged: emailChanged || Boolean(nextPassword),
  };
}

// ============================================================
// POS, RBAC, ZONES, CASH CONTROL, CREDIT (FIADOS), AUDIT & RESET
// ============================================================

// ---------- Audit Logs ----------
export async function appendAuditLog(entry: {
  action: string;
  entity: string;
  entityId?: string;
  summary: string;
  actor: AdminUser;
}): Promise<AuditLogEntry> {
  const now = new Date().toISOString();
  const record: AuditLogEntry = {
    id: crypto.randomUUID(),
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId || '',
    summary: entry.summary,
    actorName: entry.actor.name || entry.actor.email,
    actorRole: entry.actor.role,
    actorEmail: entry.actor.email,
    createdAt: now,
  };

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .insert({
        action: record.action,
        entity: record.entity,
        entity_id: record.entityId,
        summary: record.summary,
        actor_name: record.actorName,
        actor_role: record.actorRole,
        actor_email: record.actorEmail,
      })
      .select()
      .single();
    if (!error && data) {
      return {
        id: String(data.id),
        action: String(data.action),
        entity: String(data.entity),
        entityId: String(data.entity_id || ''),
        summary: String(data.summary),
        actorName: String(data.actor_name || ''),
        actorRole: String(data.actor_role || ''),
        actorEmail: String(data.actor_email || ''),
        createdAt: String(data.created_at),
      };
    }
    return record;
  }

  localDb.auditLogs.unshift(record);
  if (localDb.auditLogs.length > 1000) {
    localDb.auditLogs = localDb.auditLogs.slice(0, 1000);
  }
  saveLocalDb(localDb);
  return record;
}

export async function listAuditLogs(limit = 300): Promise<AuditLogEntry[]> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'audit_logs')) return [];
      throw new Error(`Error leyendo auditoría: ${error.message}`);
    }
    return (data || []).map((row) => ({
      id: String(row.id),
      action: String(row.action),
      entity: String(row.entity),
      entityId: String(row.entity_id || ''),
      summary: String(row.summary),
      actorName: String(row.actor_name || ''),
      actorRole: String(row.actor_role || ''),
      actorEmail: String(row.actor_email || ''),
      createdAt: String(row.created_at),
    }));
  }
  return localDb.auditLogs.slice(0, limit);
}

// ---------- Staff Users (RBAC) ----------
function mapStaffFromDb(row: Record<string, unknown>): StaffUser {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: normalizePhoneDigits(String(row.phone || '')),
    role: (row.role as StaffRole) || 'cajero',
    active: Boolean(row.active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
  };
}

export async function listStaffUsers(): Promise<StaffUser[]> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('staff_users')
      .select('id, name, email, phone, role, active, created_at, updated_at')
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'staff_users')) return [];
      throw new Error(`Error leyendo usuarios: ${error.message}`);
    }
    return (data || []).map((r) => mapStaffFromDb(r as Record<string, unknown>));
  }
  return localDb.staffUsers
    .map(({ passwordHash: _ignored, ...rest }) => rest)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createStaffUser(input: {
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  password: string;
  active: boolean;
}): Promise<{ ok: boolean; status?: number; error?: string; user?: StaffUser }> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanPhone = normalizePhoneDigits(input.phone);
  const passwordHash = hashPassword(input.password);
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('staff_users')
      .insert({
        name: input.name.trim(),
        email: cleanEmail,
        phone: cleanPhone,
        role: input.role,
        password_hash: passwordHash,
        active: input.active,
      })
      .select('id, name, email, phone, role, active, created_at, updated_at')
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'staff_users')) {
        return {
          ok: false,
          status: 400,
          error: 'La tabla "staff_users" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado.',
        };
      }
      if (error.message.toLowerCase().includes('duplicate')) {
        return { ok: false, status: 409, error: `Ya existe un usuario con el correo ${cleanEmail}.` };
      }
      return { ok: false, status: 500, error: 'No se pudo crear el usuario.' };
    }
    return { ok: true, user: mapStaffFromDb(data as Record<string, unknown>) };
  }

  if (
    localDb.staffUsers.some((u) => u.email === cleanEmail) ||
    localDb.admin?.email === cleanEmail
  ) {
    return { ok: false, status: 409, error: `Ya existe un usuario con el correo ${cleanEmail}.` };
  }
  const record: LocalStaffRecord = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    email: cleanEmail,
    phone: cleanPhone,
    role: input.role,
    active: input.active,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  localDb.staffUsers.unshift(record);
  saveLocalDb(localDb);
  const { passwordHash: _ignored, ...safe } = record;
  return { ok: true, user: safe };
}

export async function updateStaffUser(
  id: string,
  patch: {
    name?: string;
    email?: string;
    phone?: string;
    role?: StaffRole;
    active?: boolean;
    password?: string;
  }
): Promise<{ ok: boolean; status?: number; error?: string; user?: StaffUser }> {
  const now = new Date().toISOString();
  if (useSupabase && supabaseAdmin) {
    const dbPatch: Record<string, unknown> = { updated_at: now };
    if (patch.name !== undefined) dbPatch.name = patch.name.trim();
    if (patch.email !== undefined) dbPatch.email = patch.email.trim().toLowerCase();
    if (patch.phone !== undefined) dbPatch.phone = normalizePhoneDigits(patch.phone);
    if (patch.role !== undefined) dbPatch.role = patch.role;
    if (patch.active !== undefined) dbPatch.active = patch.active;
    if (patch.password) dbPatch.password_hash = hashPassword(patch.password);

    const { data, error } = await supabaseAdmin
      .from('staff_users')
      .update(dbPatch)
      .eq('id', id)
      .select('id, name, email, phone, role, active, created_at, updated_at')
      .maybeSingle();
    if (error) {
      if (error.message.toLowerCase().includes('duplicate')) {
        return { ok: false, status: 409, error: 'Ya existe otro usuario con ese correo.' };
      }
      return { ok: false, status: 500, error: 'No se pudo actualizar el usuario.' };
    }
    if (!data) return { ok: false, status: 404, error: 'Usuario no encontrado.' };
    return { ok: true, user: mapStaffFromDb(data as Record<string, unknown>) };
  }

  const idx = localDb.staffUsers.findIndex((u) => u.id === id);
  if (idx === -1) return { ok: false, status: 404, error: 'Usuario no encontrado.' };
  const current = localDb.staffUsers[idx];
  const nextEmail = patch.email !== undefined ? patch.email.trim().toLowerCase() : current.email;
  if (localDb.staffUsers.some((u) => u.id !== id && u.email === nextEmail)) {
    return { ok: false, status: 409, error: 'Ya existe otro usuario con ese correo.' };
  }
  const updated: LocalStaffRecord = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    email: nextEmail,
    ...(patch.phone !== undefined ? { phone: normalizePhoneDigits(patch.phone) } : {}),
    ...(patch.role !== undefined ? { role: patch.role } : {}),
    ...(patch.active !== undefined ? { active: patch.active } : {}),
    ...(patch.password ? { passwordHash: hashPassword(patch.password) } : {}),
    updatedAt: now,
  };
  localDb.staffUsers[idx] = updated;
  saveLocalDb(localDb);
  const { passwordHash: _ignored, ...safe } = updated;
  return { ok: true, user: safe };
}

export async function deleteStaffUser(id: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (useSupabase && supabaseAdmin) {
    const { error, count } = await supabaseAdmin
      .from('staff_users')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) return { ok: false, status: 500, error: 'No se pudo eliminar el usuario.' };
    if ((count ?? 0) === 0) return { ok: false, status: 404, error: 'Usuario no encontrado.' };
    return { ok: true };
  }
  const before = localDb.staffUsers.length;
  localDb.staffUsers = localDb.staffUsers.filter((u) => u.id !== id);
  if (localDb.staffUsers.length === before) {
    return { ok: false, status: 404, error: 'Usuario no encontrado.' };
  }
  saveLocalDb(localDb);
  return { ok: true };
}

// ---------- Store Zones / Sedes ----------
export async function listZones(): Promise<StoreZone[]> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('store_zones')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'store_zones')) return [];
      throw new Error(`Error leyendo sedes/zonas: ${error.message}`);
    }
    return (data || []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ''),
      active: Boolean(r.active),
      createdAt: String(r.created_at),
    }));
  }
  return [...localDb.zones];
}

export async function createZone(input: { name: string; description: string; active: boolean }): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  zone?: StoreZone;
}> {
  const cleanName = input.name.trim();
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('store_zones')
      .insert({ name: cleanName, description: input.description.trim(), active: input.active })
      .select()
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'store_zones')) {
        return {
          ok: false,
          status: 400,
          error: 'La tabla "store_zones" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado.',
        };
      }
      if (error.message.toLowerCase().includes('duplicate')) {
        return { ok: false, status: 409, error: `La sede/zona "${cleanName}" ya existe.` };
      }
      return { ok: false, status: 500, error: 'No se pudo crear la sede/zona.' };
    }
    return {
      ok: true,
      zone: {
        id: String(data.id),
        name: String(data.name),
        description: String(data.description || ''),
        active: Boolean(data.active),
        createdAt: String(data.created_at),
      },
    };
  }
  if (localDb.zones.some((z) => z.name.toLowerCase() === cleanName.toLowerCase())) {
    return { ok: false, status: 409, error: `La sede/zona "${cleanName}" ya existe.` };
  }
  const zone: StoreZone = {
    id: crypto.randomUUID(),
    name: cleanName,
    description: input.description.trim(),
    active: input.active,
    createdAt: new Date().toISOString(),
  };
  localDb.zones.push(zone);
  saveLocalDb(localDb);
  return { ok: true, zone };
}

export async function updateZone(
  id: string,
  patch: { name?: string; description?: string; active?: boolean }
): Promise<{ ok: boolean; status?: number; error?: string; zone?: StoreZone }> {
  if (useSupabase && supabaseAdmin) {
    const dbPatch: Record<string, unknown> = {};
    if (patch.name !== undefined) dbPatch.name = patch.name.trim();
    if (patch.description !== undefined) dbPatch.description = patch.description.trim();
    if (patch.active !== undefined) dbPatch.active = patch.active;
    const { data, error } = await supabaseAdmin
      .from('store_zones')
      .update(dbPatch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, status: 500, error: 'No se pudo actualizar la sede/zona.' };
    if (!data) return { ok: false, status: 404, error: 'Sede/zona no encontrada.' };
    return {
      ok: true,
      zone: {
        id: String(data.id),
        name: String(data.name),
        description: String(data.description || ''),
        active: Boolean(data.active),
        createdAt: String(data.created_at),
      },
    };
  }
  const idx = localDb.zones.findIndex((z) => z.id === id);
  if (idx === -1) return { ok: false, status: 404, error: 'Sede/zona no encontrada.' };
  const updated: StoreZone = {
    ...localDb.zones[idx],
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.active !== undefined ? { active: patch.active } : {}),
  };
  localDb.zones[idx] = updated;
  saveLocalDb(localDb);
  return { ok: true, zone: updated };
}

export async function deleteZone(id: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (useSupabase && supabaseAdmin) {
    const { error, count } = await supabaseAdmin
      .from('store_zones')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) return { ok: false, status: 500, error: 'No se pudo eliminar la sede/zona.' };
    if ((count ?? 0) === 0) return { ok: false, status: 404, error: 'Sede/zona no encontrada.' };
    return { ok: true };
  }
  const before = localDb.zones.length;
  localDb.zones = localDb.zones.filter((z) => z.id !== id);
  if (localDb.zones.length === before) return { ok: false, status: 404, error: 'Sede/zona no encontrada.' };
  saveLocalDb(localDb);
  return { ok: true };
}

// ---------- Cash Shifts & Expenses (Control de Caja) ----------
function mapShiftFromDb(r: Record<string, unknown>): CashShift {
  return {
    id: String(r.id),
    openedById: String(r.opened_by_id || ''),
    openedByName: String(r.opened_by_name || ''),
    openedAt: String(r.opened_at),
    closedById: r.closed_by_id ? String(r.closed_by_id) : null,
    closedByName: String(r.closed_by_name || ''),
    closedAt: r.closed_at ? String(r.closed_at) : null,
    openingAmount: Number(r.opening_amount || 0),
    closingCountedAmount:
      r.closing_counted_amount !== null && r.closing_counted_amount !== undefined
        ? Number(r.closing_counted_amount)
        : null,
    expectedCash:
      r.expected_cash !== null && r.expected_cash !== undefined ? Number(r.expected_cash) : null,
    difference: r.difference !== null && r.difference !== undefined ? Number(r.difference) : null,
    notes: String(r.notes || ''),
    status: r.status === 'cerrado' ? 'cerrado' : 'abierto',
  };
}

function mapExpenseFromDb(r: Record<string, unknown>): CashExpense {
  return {
    id: String(r.id),
    shiftId: r.shift_id ? String(r.shift_id) : null,
    amount: Number(r.amount || 0),
    category: String(r.category || 'General'),
    description: String(r.description || ''),
    createdById: String(r.created_by_id || ''),
    createdByName: String(r.created_by_name || ''),
    createdAt: String(r.created_at),
  };
}

export async function listCashState(): Promise<{
  shifts: CashShift[];
  expenses: CashExpense[];
  activeShift: CashShift | null;
}> {
  if (useSupabase && supabaseAdmin) {
    const [shiftsRes, expRes] = await Promise.all([
      supabaseAdmin.from('cash_shifts').select('*').order('opened_at', { ascending: false }),
      supabaseAdmin.from('cash_expenses').select('*').order('created_at', { ascending: false }),
    ]);
    const shifts =
      !shiftsRes.error && shiftsRes.data
        ? shiftsRes.data.map((r) => mapShiftFromDb(r as Record<string, unknown>))
        : [];
    const expenses =
      !expRes.error && expRes.data
        ? expRes.data.map((r) => mapExpenseFromDb(r as Record<string, unknown>))
        : [];
    return {
      shifts,
      expenses,
      activeShift: shifts.find((s) => s.status === 'abierto') ?? null,
    };
  }
  const shifts = [...localDb.cashShifts].sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const expenses = [...localDb.cashExpenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    shifts,
    expenses,
    activeShift: shifts.find((s) => s.status === 'abierto') ?? null,
  };
}

export async function openCashShift(input: {
  openingAmount: number;
  notes: string;
  actor: AdminUser;
}): Promise<{ ok: boolean; status?: number; error?: string; shift?: CashShift }> {
  const { activeShift } = await listCashState();
  if (activeShift) {
    return { ok: false, status: 409, error: 'Ya hay un turno de caja abierto. Ciérralo antes de abrir uno nuevo.' };
  }
  const amount = Math.max(0, Math.round(input.openingAmount));
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('cash_shifts')
      .insert({
        opened_by_id: input.actor.id || '',
        opened_by_name: input.actor.name || input.actor.email,
        opening_amount: amount,
        notes: input.notes.trim(),
        status: 'abierto',
      })
      .select()
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'cash_shifts')) {
        return {
          ok: false,
          status: 400,
          error: 'La tabla "cash_shifts" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado.',
        };
      }
      return { ok: false, status: 500, error: 'No se pudo abrir el turno de caja.' };
    }
    return { ok: true, shift: mapShiftFromDb(data as Record<string, unknown>) };
  }

  const shift: CashShift = {
    id: crypto.randomUUID(),
    openedById: input.actor.id || '',
    openedByName: input.actor.name || input.actor.email,
    openedAt: now,
    closedById: null,
    closedByName: '',
    closedAt: null,
    openingAmount: amount,
    closingCountedAmount: null,
    expectedCash: null,
    difference: null,
    notes: input.notes.trim(),
    status: 'abierto',
  };
  localDb.cashShifts.unshift(shift);
  saveLocalDb(localDb);
  return { ok: true, shift };
}

export async function closeCashShift(input: {
  countedAmount: number;
  notes: string;
  actor: AdminUser;
}): Promise<{ ok: boolean; status?: number; error?: string; shift?: CashShift }> {
  const { activeShift, expenses } = await listCashState();
  if (!activeShift) {
    return { ok: false, status: 404, error: 'No hay ningún turno abierto para cerrar.' };
  }
  const orders = await listOrders();
  const shiftStartMs = new Date(activeShift.openedAt).getTime();
  const cashSales = orders
    .filter((o) => {
      if (o.status === 'Cancelado') return false;
      if (o.paymentMethod !== 'efectivo' && o.paymentMethod !== 'contraentrega') return false;
      if (o.paymentMethod === 'contraentrega' && o.status !== 'Entregado') return false;
      if (o.shiftId === activeShift.id) return true;
      return new Date(o.createdAt).getTime() >= shiftStartMs;
    })
    .reduce((sum, o) => sum + o.total, 0);

  const shiftExpenses = expenses
    .filter((e) => e.shiftId === activeShift.id || new Date(e.createdAt).getTime() >= shiftStartMs)
    .reduce((sum, e) => sum + e.amount, 0);

  const expectedCash = Math.max(0, activeShift.openingAmount + cashSales - shiftExpenses);
  const counted = Math.max(0, Math.round(input.countedAmount));
  const difference = counted - expectedCash;
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('cash_shifts')
      .update({
        closed_by_id: input.actor.id || '',
        closed_by_name: input.actor.name || input.actor.email,
        closed_at: now,
        closing_counted_amount: counted,
        expected_cash: expectedCash,
        difference,
        notes: input.notes.trim() || activeShift.notes,
        status: 'cerrado',
      })
      .eq('id', activeShift.id)
      .select()
      .single();
    if (error) return { ok: false, status: 500, error: 'No se pudo cerrar el turno de caja.' };
    return { ok: true, shift: mapShiftFromDb(data as Record<string, unknown>) };
  }

  const idx = localDb.cashShifts.findIndex((s) => s.id === activeShift.id);
  if (idx === -1) return { ok: false, status: 404, error: 'Turno no encontrado.' };
  const updated: CashShift = {
    ...localDb.cashShifts[idx],
    closedById: input.actor.id || '',
    closedByName: input.actor.name || input.actor.email,
    closedAt: now,
    closingCountedAmount: counted,
    expectedCash,
    difference,
    notes: input.notes.trim() || localDb.cashShifts[idx].notes,
    status: 'cerrado',
  };
  localDb.cashShifts[idx] = updated;
  saveLocalDb(localDb);
  return { ok: true, shift: updated };
}

export async function createCashExpense(input: {
  amount: number;
  category: string;
  description: string;
  actor: AdminUser;
}): Promise<{ ok: boolean; status?: number; error?: string; expense?: CashExpense }> {
  const { activeShift } = await listCashState();
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, status: 400, error: 'Ingresa un monto mayor a cero.' };
  }
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('cash_expenses')
      .insert({
        shift_id: activeShift?.id ?? null,
        amount,
        category: input.category.trim() || 'General',
        description: input.description.trim(),
        created_by_id: input.actor.id || '',
        created_by_name: input.actor.name || input.actor.email,
      })
      .select()
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'cash_expenses')) {
        return {
          ok: false,
          status: 400,
          error: 'La tabla "cash_expenses" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado.',
        };
      }
      return { ok: false, status: 500, error: 'No se pudo registrar el gasto.' };
    }
    return { ok: true, expense: mapExpenseFromDb(data as Record<string, unknown>) };
  }

  const expense: CashExpense = {
    id: crypto.randomUUID(),
    shiftId: activeShift?.id ?? null,
    amount,
    category: input.category.trim() || 'General',
    description: input.description.trim(),
    createdById: input.actor.id || '',
    createdByName: input.actor.name || input.actor.email,
    createdAt: now,
  };
  localDb.cashExpenses.unshift(expense);
  saveLocalDb(localDb);
  return { ok: true, expense };
}

export async function deleteCashExpense(id: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (useSupabase && supabaseAdmin) {
    const { error, count } = await supabaseAdmin
      .from('cash_expenses')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) return { ok: false, status: 500, error: 'No se pudo eliminar el gasto.' };
    if ((count ?? 0) === 0) return { ok: false, status: 404, error: 'Gasto no encontrado.' };
    return { ok: true };
  }
  const before = localDb.cashExpenses.length;
  localDb.cashExpenses = localDb.cashExpenses.filter((e) => e.id !== id);
  if (localDb.cashExpenses.length === before) return { ok: false, status: 404, error: 'Gasto no encontrado.' };
  saveLocalDb(localDb);
  return { ok: true };
}

// ---------- Credit Accounts / Fiados ----------
function mapCreditAccountFromDb(r: Record<string, unknown>): CreditAccount {
  return {
    id: String(r.id),
    customerName: String(r.customer_name),
    customerPhone: String(r.customer_phone || ''),
    documentId: String(r.document_id || ''),
    creditLimit: Number(r.credit_limit || 0),
    balance: Number(r.balance || 0),
    notes: String(r.notes || ''),
    active: Boolean(r.active),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at || r.created_at),
  };
}

function mapCreditTxFromDb(r: Record<string, unknown>): CreditTransaction {
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    type: r.type === 'abono' ? 'abono' : 'cargo',
    amount: Number(r.amount || 0),
    paymentMethod: String(r.payment_method || ''),
    orderId: r.order_id ? String(r.order_id) : null,
    orderNumber: String(r.order_number || ''),
    note: String(r.note || ''),
    createdByName: String(r.created_by_name || ''),
    createdAt: String(r.created_at),
  };
}

export async function listCreditState(): Promise<{
  accounts: CreditAccount[];
  transactions: CreditTransaction[];
}> {
  if (useSupabase && supabaseAdmin) {
    const [accRes, txRes] = await Promise.all([
      supabaseAdmin.from('credit_accounts').select('*').order('created_at', { ascending: false }),
      supabaseAdmin.from('credit_transactions').select('*').order('created_at', { ascending: false }),
    ]);
    return {
      accounts:
        !accRes.error && accRes.data
          ? accRes.data.map((r) => mapCreditAccountFromDb(r as Record<string, unknown>))
          : [],
      transactions:
        !txRes.error && txRes.data
          ? txRes.data.map((r) => mapCreditTxFromDb(r as Record<string, unknown>))
          : [],
    };
  }
  return {
    accounts: [...localDb.creditAccounts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    transactions: [...localDb.creditTransactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export async function createCreditAccount(input: {
  customerName: string;
  customerPhone: string;
  documentId: string;
  creditLimit: number;
  notes: string;
}): Promise<{ ok: boolean; status?: number; error?: string; account?: CreditAccount }> {
  const now = new Date().toISOString();
  const limit = Math.max(0, Math.round(input.creditLimit));
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('credit_accounts')
      .insert({
        customer_name: input.customerName.trim(),
        customer_phone: input.customerPhone.trim(),
        document_id: input.documentId.trim(),
        credit_limit: limit,
        balance: 0,
        notes: input.notes.trim(),
        active: true,
      })
      .select()
      .single();
    if (error) {
      if (isMissingRelationOrColumn(error.message, 'credit_accounts')) {
        return {
          ok: false,
          status: 400,
          error: 'La tabla "credit_accounts" aún no existe en Supabase. Ejecuta supabase/schema.sql actualizado.',
        };
      }
      return { ok: false, status: 500, error: 'No se pudo crear la cuenta de fiado.' };
    }
    return { ok: true, account: mapCreditAccountFromDb(data as Record<string, unknown>) };
  }
  const account: CreditAccount = {
    id: crypto.randomUUID(),
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    documentId: input.documentId.trim(),
    creditLimit: limit,
    balance: 0,
    notes: input.notes.trim(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  localDb.creditAccounts.unshift(account);
  saveLocalDb(localDb);
  return { ok: true, account };
}

export async function updateCreditAccount(
  id: string,
  patch: {
    customerName?: string;
    customerPhone?: string;
    documentId?: string;
    creditLimit?: number;
    notes?: string;
    active?: boolean;
  }
): Promise<{ ok: boolean; status?: number; error?: string; account?: CreditAccount }> {
  const now = new Date().toISOString();
  if (useSupabase && supabaseAdmin) {
    const dbPatch: Record<string, unknown> = { updated_at: now };
    if (patch.customerName !== undefined) dbPatch.customer_name = patch.customerName.trim();
    if (patch.customerPhone !== undefined) dbPatch.customer_phone = patch.customerPhone.trim();
    if (patch.documentId !== undefined) dbPatch.document_id = patch.documentId.trim();
    if (patch.creditLimit !== undefined) dbPatch.credit_limit = Math.max(0, Math.round(patch.creditLimit));
    if (patch.notes !== undefined) dbPatch.notes = patch.notes.trim();
    if (patch.active !== undefined) dbPatch.active = patch.active;

    const { data, error } = await supabaseAdmin
      .from('credit_accounts')
      .update(dbPatch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, status: 500, error: 'No se pudo actualizar la cuenta.' };
    if (!data) return { ok: false, status: 404, error: 'Cuenta no encontrada.' };
    return { ok: true, account: mapCreditAccountFromDb(data as Record<string, unknown>) };
  }
  const idx = localDb.creditAccounts.findIndex((a) => a.id === id);
  if (idx === -1) return { ok: false, status: 404, error: 'Cuenta no encontrada.' };
  const updated: CreditAccount = {
    ...localDb.creditAccounts[idx],
    ...(patch.customerName !== undefined ? { customerName: patch.customerName.trim() } : {}),
    ...(patch.customerPhone !== undefined ? { customerPhone: patch.customerPhone.trim() } : {}),
    ...(patch.documentId !== undefined ? { documentId: patch.documentId.trim() } : {}),
    ...(patch.creditLimit !== undefined ? { creditLimit: Math.max(0, Math.round(patch.creditLimit)) } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes.trim() } : {}),
    ...(patch.active !== undefined ? { active: patch.active } : {}),
    updatedAt: now,
  };
  localDb.creditAccounts[idx] = updated;
  saveLocalDb(localDb);
  return { ok: true, account: updated };
}

export async function deleteCreditAccount(id: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (useSupabase && supabaseAdmin) {
    const { data: acc } = await supabaseAdmin
      .from('credit_accounts')
      .select('balance')
      .eq('id', id)
      .maybeSingle();
    if (!acc) return { ok: false, status: 404, error: 'Cuenta no encontrada.' };
    if (Number(acc.balance) > 0) {
      return { ok: false, status: 409, error: 'No puedes eliminar una cuenta con saldo pendiente.' };
    }
    const { error } = await supabaseAdmin.from('credit_accounts').delete().eq('id', id);
    if (error) return { ok: false, status: 500, error: 'No se pudo eliminar la cuenta.' };
    return { ok: true };
  }
  const found = localDb.creditAccounts.find((a) => a.id === id);
  if (!found) return { ok: false, status: 404, error: 'Cuenta no encontrada.' };
  if (found.balance > 0) {
    return { ok: false, status: 409, error: 'No puedes eliminar una cuenta con saldo pendiente.' };
  }
  localDb.creditAccounts = localDb.creditAccounts.filter((a) => a.id !== id);
  localDb.creditTransactions = localDb.creditTransactions.filter((t) => t.accountId !== id);
  saveLocalDb(localDb);
  return { ok: true };
}

async function applyCreditTransaction(input: {
  accountId: string;
  type: 'cargo' | 'abono';
  amount: number;
  paymentMethod: string;
  orderId?: string | null;
  orderNumber?: string;
  note: string;
  actorName: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  account?: CreditAccount;
  transaction?: CreditTransaction;
}> {
  const amt = Math.round(input.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, status: 400, error: 'El monto debe ser mayor a cero.' };
  }
  const now = new Date().toISOString();

  if (useSupabase && supabaseAdmin) {
    const { data: accData, error: findErr } = await supabaseAdmin
      .from('credit_accounts')
      .select('*')
      .eq('id', input.accountId)
      .maybeSingle();
    if (findErr || !accData) {
      return { ok: false, status: 404, error: 'Cuenta de fiado no encontrada.' };
    }
    const acc = mapCreditAccountFromDb(accData as Record<string, unknown>);
    const nextBalance = input.type === 'cargo' ? acc.balance + amt : Math.max(0, acc.balance - amt);
    if (input.type === 'cargo' && acc.creditLimit > 0 && nextBalance > acc.creditLimit) {
      return {
        ok: false,
        status: 409,
        error: `El cargo excede el cupo máximo de ${acc.customerName}.`,
      };
    }

    const { data: updAcc, error: updErr } = await supabaseAdmin
      .from('credit_accounts')
      .update({ balance: nextBalance, updated_at: now })
      .eq('id', acc.id)
      .select()
      .single();
    if (updErr) return { ok: false, status: 500, error: 'No se pudo actualizar el saldo.' };

    const { data: txData, error: txErr } = await supabaseAdmin
      .from('credit_transactions')
      .insert({
        account_id: acc.id,
        type: input.type,
        amount: amt,
        payment_method: input.paymentMethod,
        order_id: input.orderId ?? null,
        order_number: input.orderNumber || '',
        note: input.note.trim(),
        created_by_name: input.actorName,
      })
      .select()
      .single();
    if (txErr) return { ok: false, status: 500, error: 'No se pudo registrar el movimiento.' };

    return {
      ok: true,
      account: mapCreditAccountFromDb(updAcc as Record<string, unknown>),
      transaction: mapCreditTxFromDb(txData as Record<string, unknown>),
    };
  }

  const idx = localDb.creditAccounts.findIndex((a) => a.id === input.accountId);
  if (idx === -1) return { ok: false, status: 404, error: 'Cuenta de fiado no encontrada.' };
  const acc = localDb.creditAccounts[idx];
  const nextBalance = input.type === 'cargo' ? acc.balance + amt : Math.max(0, acc.balance - amt);
  if (input.type === 'cargo' && acc.creditLimit > 0 && nextBalance > acc.creditLimit) {
    return { ok: false, status: 409, error: `El cargo excede el cupo máximo de ${acc.customerName}.` };
  }
  const updatedAcc: CreditAccount = { ...acc, balance: nextBalance, updatedAt: now };
  localDb.creditAccounts[idx] = updatedAcc;

  const tx: CreditTransaction = {
    id: crypto.randomUUID(),
    accountId: acc.id,
    type: input.type,
    amount: amt,
    paymentMethod: input.paymentMethod,
    orderId: input.orderId ?? null,
    orderNumber: input.orderNumber || '',
    note: input.note.trim(),
    createdByName: input.actorName,
    createdAt: now,
  };
  localDb.creditTransactions.unshift(tx);
  saveLocalDb(localDb);
  return { ok: true, account: updatedAcc, transaction: tx };
}

export async function registerCreditPayment(input: {
  accountId: string;
  amount: number;
  paymentMethod: string;
  note: string;
  actor: AdminUser;
}) {
  return applyCreditTransaction({
    accountId: input.accountId,
    type: 'abono',
    amount: input.amount,
    paymentMethod: input.paymentMethod,
    note: input.note || 'Abono registrado',
    actorName: input.actor.name || input.actor.email,
  });
}

// ---------- POS Sale Creation ----------
export async function createPosSale(input: {
  customerName: string;
  customerPhone: string;
  zoneId?: string | null;
  paymentMethod: PaymentMethod;
  amountReceived?: number | null;
  creditAccountId?: string | null;
  notes: string;
  items: { productId: string; size: string; quantity: number; unitPrice: number }[];
  actor: AdminUser;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  issues?: CartValidationIssue[];
  order?: Order;
  updatedProducts?: Product[];
  updatedCreditAccount?: CreditAccount;
  creditTransaction?: CreditTransaction;
}> {
  const validation = await validateCartItems(input.items);
  if (!validation.ok) {
    return { ok: false, status: 409, error: 'Revisar disponibilidad o precios de los productos.', issues: validation.issues };
  }

  const subtotal = validation.subtotal;
  const total = subtotal;
  const costTotal = validation.normalizedItems.reduce(
    (sum, item) => sum + (item.unitCost ?? 0) * item.quantity,
    0
  );

  // Resolve credit account before deducting stock
  let customerName = input.customerName.trim() || 'Cliente Mostrador';
  let customerPhone = input.customerPhone.trim();
  if (input.paymentMethod === 'fiado') {
    if (!input.creditAccountId) {
      return { ok: false, status: 400, error: 'Selecciona una cuenta de fiado para registrar la venta a crédito.' };
    }
    const { accounts } = await listCreditState();
    const acc = accounts.find((a) => a.id === input.creditAccountId);
    if (!acc || !acc.active) {
      return { ok: false, status: 404, error: 'La cuenta de fiado seleccionada no existe o está inactiva.' };
    }
    if (acc.creditLimit > 0 && acc.balance + total > acc.creditLimit) {
      return {
        ok: false,
        status: 409,
        error: `La venta supera el cupo disponible de ${acc.customerName}.`,
      };
    }
    customerName = acc.customerName;
    customerPhone = customerPhone || acc.customerPhone;
  }

  let zoneName = '';
  if (input.zoneId) {
    const zones = await listZones();
    zoneName = zones.find((z) => z.id === input.zoneId)?.name || '';
  }

  const { activeShift } = await listCashState();
  const amountReceived =
    input.paymentMethod === 'efectivo' && input.amountReceived !== undefined && input.amountReceived !== null
      ? Math.max(0, Math.round(input.amountReceived))
      : null;
  const changeAmount =
    amountReceived !== null ? Math.max(0, amountReceived - total) : null;

  // Deduct stock
  const updatedProducts: Product[] = [];
  const qtyByProduct = new Map<string, Map<string, number>>();
  for (const item of validation.normalizedItems) {
    const map = qtyByProduct.get(item.productId) ?? new Map<string, number>();
    map.set(item.size, (map.get(item.size) ?? 0) + item.quantity);
    qtyByProduct.set(item.productId, map);
  }
  for (const [productId, sizeCounts] of qtyByProduct.entries()) {
    const product = await getProductById(productId);
    if (!product) continue;
    const nextSizes = product.sizes.map((s) => {
      const deduct = sizeCounts.get(s.size) ?? 0;
      return deduct ? { ...s, stock: Math.max(0, s.stock - deduct) } : s;
    });
    const updated = await updateProduct(productId, { sizes: nextSizes });
    if (updated) updatedProducts.push(updated);
  }

  const now = new Date().toISOString();
  const paymentStatus: 'pagada' | 'pendiente' = input.paymentMethod === 'fiado' ? 'pendiente' : 'pagada';
  let createdOrder: Order;

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .insert({
        source: 'pos',
        zone_id: input.zoneId || null,
        zone_name: zoneName,
        seller_id: input.actor.id || null,
        seller_name: input.actor.name || input.actor.email,
        shift_id: activeShift?.id ?? null,
        customer_name: customerName,
        customer_phone: customerPhone,
        delivery_type: 'recoger',
        city: 'Punto de venta',
        address: zoneName || 'Caja POS',
        payment_method: input.paymentMethod,
        payment_status: paymentStatus,
        amount_received: amountReceived,
        change_amount: changeAmount,
        credit_account_id: input.creditAccountId || null,
        notes: input.notes.trim(),
        items: validation.normalizedItems,
        subtotal,
        shipping_cost: 0,
        cost_total: costTotal,
        total,
        status: 'Entregado',
      })
      .select()
      .single();
    if (error) {
      return { ok: false, status: 500, error: `Error registrando venta POS: ${error.message}` };
    }
    createdOrder = mapOrderFromDb(data as DbOrderRow);
  } else {
    const orderNumber = `#ORD-${localDb.nextOrderSeq}`;
    localDb.nextOrderSeq += 1;
    createdOrder = {
      id: crypto.randomUUID(),
      orderNumber,
      invoiceNumber: null,
      invoiceToken: null,
      invoicedAt: null,
      source: 'pos',
      zoneId: input.zoneId || null,
      zoneName,
      sellerId: input.actor.id || null,
      sellerName: input.actor.name || input.actor.email,
      shiftId: activeShift?.id ?? null,
      customerName,
      customerPhone,
      deliveryType: 'recoger',
      city: 'Punto de venta',
      address: zoneName || 'Caja POS',
      paymentMethod: input.paymentMethod,
      paymentStatus,
      amountReceived,
      changeAmount,
      creditAccountId: input.creditAccountId || null,
      notes: input.notes.trim(),
      items: validation.normalizedItems,
      subtotal,
      shippingCost: 0,
      costTotal,
      total,
      status: 'Entregado',
      voidReason: '',
      voidedAt: null,
      voidedBy: '',
      createdAt: now,
      updatedAt: now,
    };
    localDb.orders.unshift(createdOrder);
    saveLocalDb(localDb);
  }

  // Emit invoice immediately for POS sales
  const invRes = await issueInvoiceForOrder(createdOrder.id);
  if (invRes.order) createdOrder = invRes.order;

  // Record credit charge if fiado
  let updatedCreditAccount: CreditAccount | undefined;
  let creditTransaction: CreditTransaction | undefined;
  if (input.paymentMethod === 'fiado' && input.creditAccountId) {
    const charge = await applyCreditTransaction({
      accountId: input.creditAccountId,
      type: 'cargo',
      amount: total,
      paymentMethod: 'fiado',
      orderId: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      note: `Venta POS ${createdOrder.invoiceNumber || createdOrder.orderNumber}`,
      actorName: input.actor.name || input.actor.email,
    });
    if (charge.ok) {
      updatedCreditAccount = charge.account;
      creditTransaction = charge.transaction;
    }
  }

  return {
    ok: true,
    order: createdOrder,
    updatedProducts,
    updatedCreditAccount,
    creditTransaction,
  };
}

// ---------- Void / Cancel Order with Audit & Stock Restore ----------
export async function voidOrder(input: {
  orderId: string;
  reason: string;
  restoreStock: boolean;
  actor: AdminUser;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  order?: Order;
  updatedProducts?: Product[];
}> {
  const orders = await listOrders();
  const target = orders.find((o) => o.id === input.orderId);
  if (!target) return { ok: false, status: 404, error: 'Pedido no encontrado.' };
  if (target.status === 'Cancelado') {
    return { ok: false, status: 409, error: 'Este pedido ya fue anulado.' };
  }
  const now = new Date().toISOString();
  const actorName = input.actor.name || input.actor.email;
  let updatedOrder: Order | null = null;

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .update({
        status: 'Cancelado',
        payment_status: 'anulada',
        void_reason: input.reason.trim() || 'Anulado por administrador',
        voided_at: now,
        voided_by: actorName,
        updated_at: now,
      })
      .eq('id', input.orderId)
      .select()
      .maybeSingle();
    if (error) return { ok: false, status: 500, error: 'No se pudo anular el pedido.' };
    updatedOrder = data ? mapOrderFromDb(data as DbOrderRow) : null;
  } else {
    const idx = localDb.orders.findIndex((o) => o.id === input.orderId);
    if (idx === -1) return { ok: false, status: 404, error: 'Pedido no encontrado.' };
    updatedOrder = {
      ...localDb.orders[idx],
      status: 'Cancelado',
      paymentStatus: 'anulada',
      voidReason: input.reason.trim() || 'Anulado por administrador',
      voidedAt: now,
      voidedBy: actorName,
      updatedAt: now,
    };
    localDb.orders[idx] = updatedOrder;
    saveLocalDb(localDb);
  }

  const updatedProducts: Product[] = [];
  if (input.restoreStock && updatedOrder) {
    const byProd = new Map<string, Map<string, number>>();
    for (const item of updatedOrder.items) {
      const m = byProd.get(item.productId) ?? new Map<string, number>();
      m.set(item.size, (m.get(item.size) ?? 0) + item.quantity);
      byProd.set(item.productId, m);
    }
    for (const [pid, sizesMap] of byProd.entries()) {
      const p = await getProductById(pid);
      if (!p) continue;
      const nextSizes = p.sizes.map((s) => {
        const restore = sizesMap.get(s.size) ?? 0;
        return restore ? { ...s, stock: s.stock + restore } : s;
      });
      const upd = await updateProduct(pid, { sizes: nextSizes });
      if (upd) updatedProducts.push(upd);
    }
  }

  if (target.paymentMethod === 'fiado' && target.creditAccountId) {
    await applyCreditTransaction({
      accountId: target.creditAccountId,
      type: 'abono',
      amount: target.total,
      paymentMethod: 'anulacion',
      orderId: target.id,
      orderNumber: target.orderNumber,
      note: `Reverso por anulación de ${target.invoiceNumber || target.orderNumber}`,
      actorName,
    });
  }

  return { ok: true, order: updatedOrder ?? undefined, updatedProducts };
}

// ---------- Selective Database Reset (Super Admin only) ----------
export async function resetDatabaseModules(modules: ResetModuleKey[]): Promise<{
  ok: boolean;
  cleared: ResetModuleKey[];
  error?: string;
}> {
  const unique = Array.from(new Set(modules));
  if (useSupabase && supabaseAdmin) {
    const tableMap: Record<ResetModuleKey, string[]> = {
      orders: ['orders'],
      cash_shifts: ['cash_shifts'],
      expenses: ['cash_expenses'],
      credit_accounts: ['credit_transactions', 'credit_accounts'],
      products: ['products'],
      categories: ['categories'],
      zones: ['store_zones'],
      audit_logs: ['audit_logs'],
    };
    for (const mod of unique) {
      for (const table of tableMap[mod]) {
        const { error } = await supabaseAdmin
          .from(table)
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (error && !isMissingRelationOrColumn(error.message, table)) {
          return { ok: false, cleared: [], error: `Error reiniciando ${table}: ${error.message}` };
        }
      }
    }
    return { ok: true, cleared: unique };
  }

  for (const mod of unique) {
    switch (mod) {
      case 'orders':
        localDb.orders = [];
        localDb.nextOrderSeq = 1001;
        localDb.nextInvoiceSeq = 1001;
        break;
      case 'cash_shifts':
        localDb.cashShifts = [];
        break;
      case 'expenses':
        localDb.cashExpenses = [];
        break;
      case 'credit_accounts':
        localDb.creditTransactions = [];
        localDb.creditAccounts = [];
        break;
      case 'products':
        localDb.products = [];
        break;
      case 'categories':
        localDb.categories = [];
        break;
      case 'zones':
        localDb.zones = [];
        break;
      case 'audit_logs':
        localDb.auditLogs = [];
        break;
    }
  }
  saveLocalDb(localDb);
  return { ok: true, cleared: unique };
}

export async function verifyActorPassword(
  session: PersistedAdminSession,
  password: string
): Promise<boolean> {
  if (!password) return false;
  if (session.authOrigin === 'staff_users') {
    if (useSupabase && supabaseAdmin) {
      const { data } = await supabaseAdmin
        .from('staff_users')
        .select('password_hash')
        .eq('email', session.user.email.toLowerCase())
        .maybeSingle();
      return Boolean(data && verifyPasswordHash(password, String(data.password_hash)));
    }
    const u = localDb.staffUsers.find((s) => s.email === session.user.email.toLowerCase());
    return Boolean(u && verifyPasswordHash(password, u.passwordHash));
  }
  if (session.authOrigin === 'env') {
    const envPass = process.env.ADMIN_PASSWORD || '';
    const a = Buffer.from(password, 'utf-8');
    const b = Buffer.from(envPass, 'utf-8');
    return envPass.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (useSupabase && supabaseAdmin) {
    const { data } = await supabaseAdmin
      .from('admin_credentials')
      .select('password_hash')
      .eq('id', 1)
      .maybeSingle();
    return Boolean(data && verifyPasswordHash(password, String(data.password_hash)));
  }
  return Boolean(localDb.admin && verifyPasswordHash(password, localDb.admin.passwordHash));
}

// ---------- Image Uploads (RF-12) ----------
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function saveUploadedImage(dataUrl: string): Promise<{ url: string }> {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Formato de imagen inválido. Usa JPG, PNG o WEBP.');
  }
  const mimeType = match[1];
  const ext = ALLOWED_MIME_EXT[mimeType];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    throw new Error('La imagen debe pesar máximo 4 MB.');
  }

  const filename = `${crypto.randomUUID()}.${ext}`;

  if (useSupabase && supabaseAdmin) {
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'sneaker-images';
    const { error } = await supabaseAdmin.storage.from(bucket).upload(filename, buffer, {
      contentType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      upsert: false,
    });
    if (!error) {
      const { data: pub } = supabaseAdmin.storage.from(bucket).getPublicUrl(filename);
      if (pub?.publicUrl) {
        return { url: pub.publicUrl };
      }
    }
  }

  if (IS_VERCEL) {
    throw new Error(
      'En Vercel debes configurar Supabase Storage (SUPABASE_SERVICE_ROLE_KEY y bucket "sneaker-images") para subir fotos.'
    );
  }

  ensureDirectories();
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Ruta de archivo no permitida.');
  }
  fs.writeFileSync(target, buffer);
  return { url: `/api/uploads/${filename}` };
}
