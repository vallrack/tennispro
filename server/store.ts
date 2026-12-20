import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BackendMeta,
  CartValidationIssue,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  ProductCategory,
  StoreSettings,
} from '../src/types/store.ts';

const SUPABASE_PROJECT_REF = 'rdtmdrpfeqyszitegtrp';
const DEFAULT_SUPABASE_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co`;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const SEED_PRODUCTS: Product[] = [
  {
    id: '11111111-1111-4111-8111-111111111001',
    name: 'AeroStride Carbon Silver',
    brand: 'Terliches',
    category: 'Running',
    description:
      'Silueta técnica de alto retorno con malla transpirable de doble densidad, refuerzos plateados termofusionados y suela anatómica pensada para largas jornadas urbanas o entrenamiento diario.',
    price: 389900,
    compareAtPrice: 449900,
    images: [
      { url: '/src/assets/images/hero_sneaker_editorial_1797797472840.jpg', isPrimary: true },
      { url: '/src/assets/images/sneaker_apex_runner_1797797472836.jpg', isPrimary: false },
    ],
    sizes: [
      { size: '37', stock: 2, active: true },
      { size: '38', stock: 4, active: true },
      { size: '39', stock: 3, active: true },
      { size: '40', stock: 5, active: true },
      { size: '41', stock: 1, active: true },
      { size: '42', stock: 0, active: true },
      { size: '43', stock: 2, active: false },
    ],
    active: true,
    createdAt: '2026-12-10T14:00:00.000Z',
    updatedAt: '2026-12-18T11:30:00.000Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111002',
    name: 'Apex Knit Graphite',
    brand: 'Kinetix',
    category: 'Running',
    description:
      'Construcción superior en tejido knit sin costuras en tono hueso con estabilizador trasero en grafito mate y cápsula de amortiguación translúcida de respuesta progresiva.',
    price: 359900,
    compareAtPrice: null,
    images: [
      { url: '/src/assets/images/sneaker_apex_runner_1797797472836.jpg', isPrimary: true },
    ],
    sizes: [
      { size: '37', stock: 0, active: true },
      { size: '38', stock: 3, active: true },
      { size: '39', stock: 4, active: true },
      { size: '40', stock: 6, active: true },
      { size: '41', stock: 3, active: true },
      { size: '42', stock: 2, active: true },
    ],
    active: true,
    createdAt: '2026-12-11T10:15:00.000Z',
    updatedAt: '2026-12-18T12:00:00.000Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111003',
    name: 'Court Atelier Pine',
    brand: 'Monza',
    category: 'Casuales',
    description:
      'Clásico bajo de corte limpio elaborado en cuero flor blanco tiza, talonera en gamuza verde pino y suela cupsole cosida color crema para un estilo versátil y sobrio.',
    price: 299900,
    compareAtPrice: 349900,
    images: [
      { url: '/src/assets/images/sneaker_court_classic_1797797473354.jpg', isPrimary: true },
    ],
    sizes: [
      { size: '36', stock: 2, active: true },
      { size: '37', stock: 3, active: true },
      { size: '38', stock: 2, active: true },
      { size: '39', stock: 0, active: true },
      { size: '40', stock: 1, active: true },
      { size: '41', stock: 0, active: false },
      { size: '42', stock: 1, active: true },
    ],
    active: true,
    createdAt: '2026-12-12T09:00:00.000Z',
    updatedAt: '2026-12-19T08:45:00.000Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111004',
    name: 'Monolith Obsidian',
    brand: 'Kinetix',
    category: 'Deportivos',
    description:
      'Diseño urbano de volumen arquitectónico confeccionado en malla balística negra, paneles de gamuza grafito y entresuela esculpida con tracción multidireccional.',
    price: 419900,
    compareAtPrice: null,
    images: [
      { url: '/src/assets/images/sneaker_urban_obsidian_1797797473545.jpg', isPrimary: true },
    ],
    sizes: [
      { size: '38', stock: 1, active: true },
      { size: '39', stock: 2, active: true },
      { size: '40', stock: 1, active: true },
      { size: '41', stock: 0, active: true },
      { size: '42', stock: 0, active: true },
    ],
    active: true,
    createdAt: '2026-12-13T16:20:00.000Z',
    updatedAt: '2026-12-19T14:10:00.000Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111005',
    name: 'Ridge Terra Ripstop',
    brand: 'Sierra Tech',
    category: 'Trail',
    description:
      'Preparado para terrenos mixtos y ciudad: capellada ripstop arena resistente al desgaste, guardabarros en gamuza oliva y suela dentada de agarre agresivo en caucho oscuro.',
    price: 399900,
    compareAtPrice: 459900,
    images: [
      { url: '/src/assets/images/sneaker_trail_sand_1797797474488.jpg', isPrimary: true },
    ],
    sizes: [
      { size: '38', stock: 2, active: true },
      { size: '39', stock: 3, active: true },
      { size: '40', stock: 4, active: true },
      { size: '41', stock: 3, active: true },
      { size: '42', stock: 2, active: true },
      { size: '43', stock: 1, active: true },
    ],
    active: true,
    createdAt: '2026-12-14T11:40:00.000Z',
    updatedAt: '2026-12-19T17:00:00.000Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111006',
    name: 'Heritage 84 Cobalt',
    brand: 'Monza',
    category: 'Retro',
    description:
      'Inspiración atlética de los años ochenta actualizada con cuero alabastro flexible, puntera y talonera en gamuza azul cobalto y clásica suela de goma color miel.',
    price: 319900,
    compareAtPrice: null,
    images: [
      { url: '/src/assets/images/sneaker_retro_cobalt_1797797475564.jpg', isPrimary: true },
    ],
    sizes: [
      { size: '36', stock: 0, active: true },
      { size: '37', stock: 0, active: true },
      { size: '38', stock: 0, active: true },
      { size: '39', stock: 0, active: true },
      { size: '40', stock: 0, active: true },
      { size: '41', stock: 0, active: true },
    ],
    active: true,
    createdAt: '2026-12-15T13:05:00.000Z',
    updatedAt: '2026-12-20T09:15:00.000Z',
  },
];

const SEED_ORDERS: Order[] = [
  {
    id: '22222222-2222-4222-8222-222222221023',
    orderNumber: '#ORD-1023',
    customerName: 'Laura Méndez',
    customerPhone: '3104829104',
    deliveryType: 'domicilio',
    city: 'Medellín',
    address: 'Cra 43A #14-109, Apto 702',
    paymentMethod: 'transferencia',
    notes: 'Por favor entregar en portería después de las 2 pm.',
    items: [
      {
        productId: '11111111-1111-4111-8111-111111111003',
        name: 'Court Atelier Pine',
        brand: 'Monza',
        size: '38',
        quantity: 1,
        unitPrice: 299900,
        image: '/src/assets/images/sneaker_court_classic_1797797473354.jpg',
      },
    ],
    subtotal: 299900,
    shippingCost: 15000,
    total: 314900,
    status: 'Confirmado',
    createdAt: '2026-12-20T09:42:00.000Z',
    updatedAt: '2026-12-20T10:05:00.000Z',
  },
  {
    id: '22222222-2222-4222-8222-222222221024',
    orderNumber: '#ORD-1024',
    customerName: 'Mateo Restrepo',
    customerPhone: '3207451822',
    deliveryType: 'domicilio',
    city: 'Bogotá',
    address: 'Calle 93 #11A-28, Of. 401',
    paymentMethod: 'contraentrega',
    notes: '',
    items: [
      {
        productId: '11111111-1111-4111-8111-111111111001',
        name: 'AeroStride Carbon Silver',
        brand: 'Terliches',
        size: '40',
        quantity: 1,
        unitPrice: 389900,
        image: '/src/assets/images/hero_sneaker_editorial_1797797472840.jpg',
      },
    ],
    subtotal: 389900,
    shippingCost: 0,
    total: 389900,
    status: 'Pendiente',
    createdAt: '2026-12-20T11:28:00.000Z',
    updatedAt: '2026-12-20T11:28:00.000Z',
  },
];

interface LocalAdminRecord {
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface LocalDatabase {
  nextOrderSeq: number;
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  admin: LocalAdminRecord | null;
}

function getDefaultSettings(): StoreSettings {
  return {
    storeName: 'TerlichesOnlineStore',
    whatsappNumber: process.env.STORE_WHATSAPP_NUMBER?.replace(/\D/g, '') || '573001234567',
    shippingFee: 15000,
    freeShippingThreshold: 350000,
    currency: 'COP',
  };
}

const IS_VERCEL = Boolean(process.env.VERCEL);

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
  images: Product['images'];
  sizes: Product['sizes'];
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface DbOrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_type: 'domicilio' | 'recoger';
  city: string;
  address: string;
  payment_method: 'transferencia' | 'contraentrega';
  notes: string;
  items: OrderItem[];
  subtotal: number;
  shipping_cost: number;
  total: number;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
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
    images: Array.isArray(row.images) ? row.images : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrderFromDb(row: DbOrderRow): Order {
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    deliveryType: row.delivery_type,
    city: row.city || '',
    address: row.address || '',
    paymentMethod: row.payment_method,
    notes: row.notes || '',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal),
    shippingCost: Number(row.shipping_cost),
    total: Number(row.total),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------- Local Store Persistence ----------
let localDb: LocalDatabase = loadLocalDb();

function loadLocalDb(): LocalDatabase {
  if (!IS_VERCEL) {
    ensureDirectories();
    if (fs.existsSync(STORE_FILE)) {
      try {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
        return {
          nextOrderSeq: typeof parsed.nextOrderSeq === 'number' ? parsed.nextOrderSeq : 1025,
          products: Array.isArray(parsed.products) ? parsed.products : SEED_PRODUCTS,
          orders: Array.isArray(parsed.orders) ? parsed.orders : SEED_ORDERS,
          settings: parsed.settings ? { ...getDefaultSettings(), ...parsed.settings } : getDefaultSettings(),
          admin: parsed.admin ?? null,
        };
      } catch {
        // Corrupt file falls back cleanly to initial seed
      }
    }
  }
  const initial: LocalDatabase = {
    nextOrderSeq: 1025,
    products: SEED_PRODUCTS,
    orders: SEED_ORDERS,
    settings: getDefaultSettings(),
    admin: null,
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

let initPromise: Promise<void> | null = null;

export function initializeStorage(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    ensureDirectories();
    if (!supabaseAdmin) {
      useSupabase = false;
      return;
    }
    try {
      const { data, error } = await supabaseAdmin.from('products').select('id').limit(1);
      if (error) {
        console.warn(
          '[Supabase] No se encontraron tablas o falló la consulta inicial; usando respaldo local hasta ejecutar supabase/schema.sql:',
          error.message
        );
        useSupabase = false;
        return;
      }
      useSupabase = true;
      if (!data || data.length === 0) {
        const rows = SEED_PRODUCTS.map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brand,
          category: p.category,
          description: p.description,
          price: p.price,
          compare_at_price: p.compareAtPrice,
          images: p.images,
          sizes: p.sizes,
          active: p.active,
        }));
        await supabaseAdmin.from('products').insert(rows);
      }
    } catch (err) {
      console.warn(
        '[Supabase] Error conectando, usando respaldo local:',
        err instanceof Error ? err.message : err
      );
      useSupabase = false;
    }
  })();
  return initPromise;
}

export function getBackendMeta(): BackendMeta {
  return {
    storageMode: useSupabase ? 'supabase' : 'local',
    supabaseProjectRef: SUPABASE_PROJECT_REF,
    realtimeEnabled: true,
    realtimeTransport: IS_VERCEL ? 'supabase' : 'websocket',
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
  images: Product['images'];
  sizes: Product['sizes'];
  active: boolean;
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const now = new Date().toISOString();
  const normalizedImages =
    input.images.length > 0 && !input.images.some((i) => i.isPrimary)
      ? input.images.map((img, idx) => ({ ...img, isPrimary: idx === 0 }))
      : input.images;

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('products')
      .insert({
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
      })
      .select()
      .single();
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
    if (normalizedImages !== undefined) patch.images = normalizedImages;
    if (input.sizes !== undefined) patch.sizes = input.sizes;
    if (input.active !== undefined) patch.active = input.active;

    const { data, error } = await supabaseAdmin
      .from('products')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();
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

// ---------- Settings ----------
export async function getSettings(): Promise<StoreSettings> {
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data) {
      return {
        storeName: data.store_name,
        whatsappNumber: data.whatsapp_number,
        shippingFee: Number(data.shipping_fee),
        freeShippingThreshold: Number(data.free_shipping_threshold),
        currency: data.currency || 'COP',
      };
    }
  }
  return { ...localDb.settings };
}

export async function updateSettings(patch: Partial<StoreSettings>): Promise<StoreSettings> {
  const current = await getSettings();
  const next: StoreSettings = {
    storeName: patch.storeName?.trim() || current.storeName,
    whatsappNumber: patch.whatsappNumber?.replace(/\D/g, '') || current.whatsappNumber,
    shippingFee:
      patch.shippingFee !== undefined ? Math.max(0, Math.round(patch.shippingFee)) : current.shippingFee,
    freeShippingThreshold:
      patch.freeShippingThreshold !== undefined
        ? Math.max(0, Math.round(patch.freeShippingThreshold))
        : current.freeShippingThreshold,
    currency: 'COP',
  };

  if (useSupabase && supabaseAdmin) {
    const { error } = await supabaseAdmin.from('store_settings').upsert({
      id: 1,
      store_name: next.storeName,
      whatsapp_number: next.whatsappNumber,
      shipping_fee: next.shippingFee,
      free_shipping_threshold: next.freeShippingThreshold,
      currency: next.currency,
    });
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

  for (const item of items) {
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

    const qty = Math.max(1, Math.floor(item.quantity));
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

    if (Math.round(item.unitPrice) !== product.price) {
      issues.push({
        productId: product.id,
        size: item.size,
        name: product.name,
        type: 'price_changed',
        previousPrice: Math.round(item.unitPrice),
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
      quantity: clampedQty,
      unitPrice: product.price,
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

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .insert({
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
      })
      .select()
      .single();
    if (error) throw new Error(`Error registrando pedido: ${error.message}`);
    return { order: mapOrderFromDb(data as DbOrderRow), updatedProducts };
  }

  const now = new Date().toISOString();
  const orderNumber = `#ORD-${localDb.nextOrderSeq}`;
  localDb.nextOrderSeq += 1;

  const order: Order = {
    id: crypto.randomUUID(),
    orderNumber,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    deliveryType: input.deliveryType,
    city: input.deliveryType === 'recoger' ? 'Tienda física' : input.city,
    address: input.deliveryType === 'recoger' ? 'Recoger en tienda' : input.address,
    paymentMethod: input.paymentMethod,
    notes: input.notes,
    items: validation.normalizedItems,
    subtotal,
    shippingCost,
    total,
    status: 'Pendiente',
    createdAt: now,
    updatedAt: now,
  };
  localDb.orders.unshift(order);
  saveLocalDb(localDb);
  return { order, updatedProducts };
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<Order | null> {
  const now = new Date().toISOString();
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .update({ status, updated_at: now })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw new Error(`Error actualizando estado del pedido: ${error.message}`);
    return data ? mapOrderFromDb(data as DbOrderRow) : null;
  }
  const index = localDb.orders.findIndex((o) => o.id === id);
  if (index === -1) return null;
  const updated: Order = { ...localDb.orders[index], status, updatedAt: now };
  localDb.orders[index] = updated;
  saveLocalDb(localDb);
  return updated;
}

// ---------- Admin Auth (env > Supabase Auth > first-run local claim) ----------
export async function getAdminAuthStatus(): Promise<{
  needsSetup: boolean;
  mode: 'env' | 'supabase' | 'local';
}> {
  const envEmail = process.env.ADMIN_EMAIL?.trim();
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envEmail && envPass) {
    return { needsSetup: false, mode: 'env' };
  }

  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('admin_credentials')
      .select('email')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data?.email) {
      return { needsSetup: false, mode: 'supabase' };
    }
    // Check if there is an existing local fallback or Supabase auth users
    const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
    if (usersList && usersList.users && usersList.users.length > 0) {
      return { needsSetup: false, mode: 'supabase' };
    }
    return { needsSetup: true, mode: 'supabase' };
  }

  return { needsSetup: !localDb.admin, mode: 'local' };
}

export async function setupFirstAdmin(email: string, password: string): Promise<{
  ok: boolean;
  error?: string;
  email?: string;
}> {
  const status = await getAdminAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: 'El administrador ya fue configurado.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);

  if (useSupabase && supabaseAdmin) {
    const { error } = await supabaseAdmin.from('admin_credentials').insert({
      id: 1,
      email: cleanEmail,
      password_hash: passwordHash,
    });
    if (error) {
      return { ok: false, error: 'No se pudo completar la configuración inicial.' };
    }
    return { ok: true, email: cleanEmail };
  }

  localDb.admin = {
    email: cleanEmail,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  saveLocalDb(localDb);
  return { ok: true, email: cleanEmail };
}

export async function verifyAdminCredentials(email: string, password: string): Promise<{
  ok: boolean;
  email?: string;
  source?: 'env' | 'supabase' | 'local';
}> {
  const cleanEmail = email.trim().toLowerCase();

  // 1. Environment credentials always take highest priority
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPass = process.env.ADMIN_PASSWORD;
  if (envEmail && envPass) {
    const emailMatch = cleanEmail === envEmail;
    const passBuf = Buffer.from(password, 'utf-8');
    const envBuf = Buffer.from(envPass, 'utf-8');
    const passMatch = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
    if (emailMatch && passMatch) {
      return { ok: true, email: envEmail, source: 'env' };
    }
    return { ok: false };
  }

  // 2. Supabase Auth (if configured)
  if (useSupabase && supabaseAuthClient) {
    const { data: authData, error: authErr } = await supabaseAuthClient.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (!authErr && authData.user?.email) {
      return { ok: true, email: authData.user.email, source: 'supabase' };
    }
  }

  // 3. Supabase admin_credentials table
  if (useSupabase && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('admin_credentials')
      .select('email, password_hash')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data && data.email === cleanEmail && verifyPasswordHash(password, data.password_hash)) {
      return { ok: true, email: data.email, source: 'supabase' };
    }
    return { ok: false };
  }

  // 4. Local claimed admin credential
  if (localDb.admin && localDb.admin.email === cleanEmail) {
    if (verifyPasswordHash(password, localDb.admin.passwordHash)) {
      return { ok: true, email: localDb.admin.email, source: 'local' };
    }
  }
  return { ok: false };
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
