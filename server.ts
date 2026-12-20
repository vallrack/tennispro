import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  RESET_MODULES,
  STAFF_ROLES,
  hasPermission,
  type AdminUser,
  type PermissionKey,
  type Product,
  type StoreSettings,
} from './src/types/store.ts';
import {
  UPLOADS_DIR,
  appendAuditLog,
  closeCashShift,
  createAdminSession,
  createCashExpense,
  createCategory,
  createCreditAccount,
  createOrderAtomic,
  createPosSale,
  createProduct,
  createStaffUser,
  createZone,
  deleteAdminSession,
  deleteCashExpense,
  deleteCategory,
  deleteCreditAccount,
  deleteProduct,
  deleteStaffUser,
  deleteZone,
  getAdminAuthStatus,
  getAdminSession,
  getBackendMeta,
  getProductById,
  getPublicInvoiceByToken,
  getSettings,
  initializeStorage,
  issueInvoiceForOrder,
  listAuditLogs,
  listCashState,
  listCategories,
  listCreditState,
  listOrders,
  listProducts,
  listStaffUsers,
  listZones,
  openCashShift,
  registerCreditPayment,
  resetDatabaseModules,
  saveUploadedImage,
  setupFirstAdmin,
  updateAdminProfile,
  updateAdminSession,
  updateCreditAccount,
  updateOrderStatus,
  updateProduct,
  updateSettings,
  updateStaffUser,
  updateZone,
  validateCartItems,
  verifyActorPassword,
  verifyAdminCredentials,
  voidOrder,
  type AdminAuthOrigin,
  type PersistedAdminSession,
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// ---------- Persistent Session Auth Helpers ----------
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

interface AuthenticatedRequest extends Request {
  adminUser?: AdminUser;
  adminToken?: string;
  adminSession?: PersistedAdminSession;
}

async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    const record = await getAdminSession(token);
    if (!record || !token) {
      res.status(401).json({ error: 'Sesión requerida o expirada.' });
      return;
    }
    req.adminUser = record.user;
    req.adminToken = token;
    req.adminSession = record;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error verificando la sesión.' });
  }
}

function requirePermission(perm: PermissionKey) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.adminUser;
    if (!user) {
      res.status(401).json({ error: 'Sesión requerida o expirada.' });
      return;
    }
    if (user.role === 'super_admin') {
      next();
      return;
    }
    try {
      const settings = await getSettings();
      if (!hasPermission(user.role, settings.permissions, perm)) {
        res.status(403).json({ error: 'No tienes permiso para acceder a esta función.' });
        return;
      }
      next();
    } catch {
      res.status(500).json({ error: 'No se pudo verificar permisos.' });
    }
  };
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.adminUser || req.adminUser.role !== 'super_admin') {
    res.status(403).json({ error: 'Solo el Super Admin puede realizar esta acción.' });
    return;
  }
  next();
}

// ---------- Validation Schemas ----------
const productImageSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .refine(
      (val) => val.startsWith('/') || val.startsWith('https://') || val.startsWith('http://'),
      'URL de imagen inválida.'
    ),
  isPrimary: z.boolean(),
});

const productSizeSchema = z.object({
  size: z.string().trim().min(1).max(10),
  stock: z.number().int().min(0).max(9999),
  active: z.boolean(),
});

const productCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  brand: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1, 'Selecciona o crea una categoría.').max(60),
  description: z.string().trim().max(1500).default(''),
  price: z.number().finite().min(1000).max(100000000),
  compareAtPrice: z.number().finite().min(1000).max(100000000).nullable().optional().default(null),
  costPrice: z.number().finite().min(0).max(100000000).optional().default(0),
  minStock: z.number().int().min(0).max(9999).optional().default(2),
  images: z.array(productImageSchema).max(10).default([]),
  sizes: z
    .array(productSizeSchema)
    .min(1, 'Activa al menos una talla.')
    .max(20)
    .refine(
      (sizes) => new Set(sizes.map((s) => s.size)).size === sizes.length,
      'No puede haber tallas duplicadas.'
    ),
  active: z.boolean().default(true),
});

const productUpdateSchema = productCreateSchema.partial();

const cartCheckItemSchema = z.object({
  productId: z.string().trim().min(1),
  size: z.string().trim().min(1).max(10),
  quantity: z.number().int().min(1).max(99),
  unitPrice: z.number().finite().min(0),
});

const orderCreateSchema = z.object({
  customerName: z.string().trim().min(2, 'Ingresa tu nombre completo.').max(120),
  customerPhone: z
    .string()
    .trim()
    .max(25)
    .refine((val) => val.replace(/\D/g, '').length >= 7, 'Ingresa un número de celular válido.'),
  deliveryType: z.enum(['domicilio', 'recoger']),
  city: z.string().trim().max(80).default(''),
  address: z.string().trim().max(240).default(''),
  paymentMethod: z.enum(['transferencia', 'contraentrega']),
  notes: z.string().trim().max(500).default(''),
  items: z.array(cartCheckItemSchema).min(1).max(50),
});

const orderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

const receiptSettingsSchema = z
  .object({
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine(
        (v) => v === '' || v.startsWith('/') || v.startsWith('https://') || v.startsWith('http://'),
        'URL de logo inválida.'
      )
      .optional(),
    businessName: z.string().trim().min(2).max(100).optional(),
    subtitle: z.string().trim().max(120).optional(),
    taxId: z.string().trim().max(60).optional(),
    phones: z.string().trim().max(100).optional(),
    address: z.string().trim().max(160).optional(),
    farewellMessage: z.string().trim().max(160).optional(),
    legalNote: z.string().trim().max(320).optional(),
    includeQr: z.boolean().optional(),
    qrBaseUrl: z
      .string()
      .trim()
      .max(240)
      .refine((v) => v === '' || v.startsWith('https://') || v.startsWith('http://'), 'El dominio base del QR debe iniciar por https:// o http://')
      .optional(),
    printerWidth: z.enum(['58mm', '80mm']).optional(),
  })
  .optional();

const permissionMapSchema = z.object({
  pos: z.boolean(),
  orders: z.boolean(),
  inventory: z.boolean(),
  zones: z.boolean(),
  cash: z.boolean(),
  credit: z.boolean(),
  reports: z.boolean(),
  users: z.boolean(),
  sellers_report: z.boolean(),
  receipts: z.boolean(),
});

const settingsSchema = z.object({
  storeName: z
    .string()
    .trim()
    .min(2, 'El nombre comercial debe tener al menos 2 caracteres.')
    .max(80)
    .optional(),
  whatsappNumber: z
    .string()
    .transform((val) => val.replace(/\D/g, ''))
    .refine(
      (digits) => digits === '' || (digits.length >= 8 && digits.length <= 15),
      'Ingresa un número de WhatsApp válido (8 a 15 dígitos, con código de país).'
    )
    .optional(),
  shippingFee: z.number().finite().min(0).max(500000).optional(),
  freeShippingThreshold: z.number().finite().min(0).max(50000000).optional(),
  autoSendInvoice: z.boolean().optional(),
  receipt: receiptSettingsSchema,
  permissions: z
    .object({
      admin: permissionMapSchema,
      cajero: permissionMapSchema,
      toma_pedidos: permissionMapSchema,
    })
    .optional(),
});

const posSaleSchema = z.object({
  customerName: z.string().trim().max(120).optional().default('Cliente Mostrador'),
  customerPhone: z.string().trim().max(25).optional().default(''),
  zoneId: z.string().trim().nullable().optional().default(null),
  paymentMethod: z.enum(PAYMENT_METHODS),
  amountReceived: z.number().finite().min(0).nullable().optional().default(null),
  creditAccountId: z.string().trim().nullable().optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
  items: z.array(cartCheckItemSchema).min(1, 'Agrega al menos un producto a la venta.').max(60),
});

const voidOrderSchema = z.object({
  reason: z.string().trim().min(3, 'Indica el motivo de anulación.').max(300),
  restoreStock: z.boolean().optional().default(true),
});

const staffCreateSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre del empleado.').max(100),
  email: z.string().trim().email('Ingresa un correo válido.').max(160),
  phone: z.string().trim().max(25).optional().default(''),
  role: z.enum(STAFF_ROLES),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.').max(128),
  active: z.boolean().optional().default(true),
});

const staffUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(160).optional(),
  phone: z.string().trim().max(25).optional(),
  role: z.enum(STAFF_ROLES).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).max(128).optional().or(z.literal('')),
});

const zoneSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa un nombre para la sede/zona.').max(80),
  description: z.string().trim().max(240).optional().default(''),
  active: z.boolean().optional().default(true),
});

const cashOpenSchema = z.object({
  openingAmount: z.number().finite().min(0).max(100000000),
  notes: z.string().trim().max(300).optional().default(''),
});

const cashCloseSchema = z.object({
  countedAmount: z.number().finite().min(0).max(100000000),
  notes: z.string().trim().max(300).optional().default(''),
});

const expenseCreateSchema = z.object({
  amount: z.number().finite().min(1, 'El monto debe ser mayor a cero.').max(100000000),
  category: z.string().trim().min(1).max(60).optional().default('General'),
  description: z.string().trim().min(2, 'Describe brevemente el gasto.').max(240),
});

const creditAccountCreateSchema = z.object({
  customerName: z.string().trim().min(2, 'Ingresa el nombre del cliente.').max(120),
  customerPhone: z.string().trim().max(25).optional().default(''),
  documentId: z.string().trim().max(40).optional().default(''),
  creditLimit: z.number().finite().min(0).max(100000000).optional().default(0),
  notes: z.string().trim().max(300).optional().default(''),
});

const creditPaymentSchema = z.object({
  amount: z.number().finite().min(1, 'El abono debe ser mayor a cero.').max(100000000),
  paymentMethod: z.string().trim().min(1).max(40).optional().default('efectivo'),
  note: z.string().trim().max(240).optional().default(''),
});

const resetDbSchema = z.object({
  modules: z.array(z.enum(RESET_MODULES)).min(1, 'Selecciona al menos un módulo para reiniciar.'),
  currentPassword: z.string().min(1, 'Ingresa tu contraseña actual para confirmar.'),
  confirmText: z.string().trim(),
});

const categoryCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la categoría debe tener al menos 2 caracteres.')
    .max(60, 'Máximo 60 caracteres.'),
});

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(25)
  .transform((val) => val.replace(/\D/g, ''))
  .refine(
    (digits) => digits === '' || (digits.length >= 7 && digits.length <= 15),
    'Ingresa un número de celular válido (7 a 15 dígitos) o déjalo vacío.'
  );

const authCredentialsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional().default('Super Admin'),
  email: z.string().trim().email('Ingresa un correo válido.').max(160),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(128),
  phone: optionalPhoneSchema.optional().default(''),
});

const adminProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email('Ingresa un correo válido.').max(160),
  phone: optionalPhoneSchema.optional().default(''),
  currentPassword: z.string().min(1, 'Ingresa tu contraseña actual para confirmar los cambios.').max(128),
  newPassword: z
    .string()
    .max(128)
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.length >= 8,
      'La nueva contraseña debe tener al menos 8 caracteres.'
    ),
  syncWhatsApp: z.boolean().optional().default(false),
});

const loginSchema = z.object({
  email: z.string().trim().email('Ingresa un correo válido.').max(160),
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128),
});

// ---------- WebSocket Real-Time Hub ----------
interface TrackedSocket extends WebSocket {
  isAdmin: boolean;
  isAlive: boolean;
}

const clients = new Set<TrackedSocket>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastPublic(event: string, data: unknown): void {
  const payload = JSON.stringify({ event, data });
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastAdmin(event: string, data: unknown): void {
  const payload = JSON.stringify({ event, data });
  for (const ws of clients) {
    if (ws.isAdmin && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

async function emitProductChange(event: 'product:created' | 'product:updated', product: Product) {
  if (product.active) {
    broadcastPublic(event, product);
  } else {
    // Public clients must remove hidden/inactive products immediately
    broadcastPublic('product:deleted', { id: product.id });
    broadcastAdmin(event, product);
  }
}

async function bootstrap() {
  await initializeStorage();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // ---------- Safe Uploaded Files Serving ----------
  const SAFE_UPLOAD_REGEX = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
  app.get('/api/uploads/:filename', (req, res) => {
    const { filename } = req.params;
    if (!SAFE_UPLOAD_REGEX.test(filename)) {
      res.status(400).json({ error: 'Archivo no válido.' });
      return;
    }
    const target = path.resolve(UPLOADS_DIR, filename);
    if (!target.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Imagen no encontrada.' });
      return;
    }
    res.sendFile(target);
  });

  // ---------- Public Storefront API ----------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, ...getBackendMeta() });
  });

  app.get('/api/settings', async (_req, res) => {
    try {
      const settings = await getSettings();
      res.json({ settings, meta: getBackendMeta() });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar la configuración.' });
    }
  });

  app.get('/api/categories', async (_req, res) => {
    try {
      const categories = await listCategories();
      res.json({ categories });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar las categorías.' });
    }
  });

  app.get('/api/products', async (_req, res) => {
    try {
      const products = await listProducts(false);
      res.json({ products, meta: getBackendMeta() });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar el catálogo.' });
    }
  });

  const SAFE_INVOICE_TOKEN_REGEX = /^[a-f0-9]{24,64}$/;
  app.get('/api/invoices/:token', async (req, res) => {
    const { token } = req.params;
    if (!SAFE_INVOICE_TOKEN_REGEX.test(token)) {
      res.status(400).json({ error: 'Enlace de factura no válido.' });
      return;
    }
    try {
      const invoice = await getPublicInvoiceByToken(token);
      if (!invoice) {
        res.status(404).json({ error: 'Factura no encontrada.' });
        return;
      }
      res.json({ invoice });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar la factura.' });
    }
  });

  app.post('/api/cart/validate', async (req, res) => {
    const parsed = z.object({ items: z.array(cartCheckItemSchema).max(50) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de carrito inválidos.' });
      return;
    }
    try {
      const result = await validateCartItems(parsed.data.items);
      res.json(result);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo validar el carrito.' });
    }
  });

  app.post('/api/orders', async (req, res) => {
    const parsed = orderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Por favor revisa todos los campos del pedido.',
      });
      return;
    }
    if (
      parsed.data.deliveryType === 'domicilio' &&
      (!parsed.data.city.trim() || !parsed.data.address.trim())
    ) {
      res.status(400).json({ error: 'Indica ciudad y dirección de entrega.' });
      return;
    }
    try {
      const result = await createOrderAtomic(parsed.data);
      if (result.issues && result.issues.length > 0) {
        res.status(409).json({
          error: 'Algunos productos de tu carrito tuvieron cambios de precio o disponibilidad.',
          issues: result.issues,
        });
        return;
      }
      if (!result.order) {
        res.status(500).json({ error: 'No se pudo registrar el pedido.' });
        return;
      }

      const settings = await getSettings();
      // Real-time broadcasts (RF-17 & RF-19)
      if (result.updatedProducts) {
        for (const p of result.updatedProducts) {
          await emitProductChange('product:updated', p);
        }
      }
      broadcastAdmin('order:created', result.order);

      res.status(201).json({
        order: result.order,
        storeWhatsAppNumber: settings.whatsappNumber,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error registrando el pedido.' });
    }
  });

  // ---------- Admin Auth Routes (RF-10) ----------
  app.get('/api/admin/auth-status', async (_req, res) => {
    try {
      const status = await getAdminAuthStatus();
      res.json({ ...status, meta: getBackendMeta() });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo verificar el estado de acceso.' });
    }
  });

  app.post('/api/admin/setup', async (req, res) => {
    const parsed = authCredentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await setupFirstAdmin(
        parsed.data.email,
        parsed.data.password,
        parsed.data.phone,
        parsed.data.name
      );
      if (!result.ok || !result.email) {
        res.status(409).json({ error: result.error || 'No se pudo configurar la cuenta.' });
        return;
      }
      const user: AdminUser = {
        id: result.id || 'root-admin',
        name: result.name || parsed.data.name || 'Super Admin',
        email: result.email,
        phone: result.phone || '',
        role: result.role || 'super_admin',
        source: result.source || (getBackendMeta().storageMode === 'supabase' ? 'supabase' : 'local'),
      };
      const authOrigin: AdminAuthOrigin =
        result.authOrigin || (user.source === 'supabase' ? 'admin_credentials' : 'local');
      const token = await createAdminSession(user, authOrigin);
      await appendAuditLog({
        action: 'setup',
        entity: 'auth',
        summary: `Cuenta principal configurada: ${user.email}`,
        actor: user,
      });
      res.status(201).json({ token, user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error en la configuración inicial.' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credenciales inválidas.' });
      return;
    }
    try {
      const verified = await verifyAdminCredentials(parsed.data.email, parsed.data.password);
      if (!verified.ok || !verified.email) {
        res.status(401).json({ error: verified.error || 'Correo o contraseña incorrectos.' });
        return;
      }
      const user: AdminUser = {
        id: verified.id || 'root-admin',
        name: verified.name || verified.email,
        email: verified.email,
        phone: verified.phone || '',
        role: verified.role || 'super_admin',
        source: verified.source || 'local',
      };
      const authOrigin: AdminAuthOrigin =
        verified.authOrigin || (user.source === 'env' ? 'env' : user.source === 'supabase' ? 'admin_credentials' : 'local');
      const token = await createAdminSession(user, authOrigin, verified.authUserId);
      await appendAuditLog({
        action: 'login',
        entity: 'auth',
        summary: `Inicio de sesión (${user.role})`,
        actor: user,
      });
      res.json({ token, user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo iniciar sesión.' });
    }
  });

  app.post('/api/admin/logout', async (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      await deleteAdminSession(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/me', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.adminUser, meta: getBackendMeta() });
  });

  app.patch('/api/admin/profile', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const parsed = adminProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Verifica los datos de tu perfil.',
      });
      return;
    }

    if (
      parsed.data.syncWhatsApp &&
      parsed.data.phone &&
      (parsed.data.phone.length < 8 || parsed.data.phone.length > 15)
    ) {
      res.status(400).json({
        error:
          'Para usarlo también como WhatsApp de pedidos, incluye el código de país (8 a 15 dígitos, ej. 573001234567).',
      });
      return;
    }

    const session = req.adminSession;
    const token = req.adminToken;
    if (!session || !token) {
      res.status(401).json({ error: 'Sesión requerida o expirada.' });
      return;
    }

    try {
      const result = await updateAdminProfile({
        userId: session.user.id,
        currentEmail: session.user.email,
        authOrigin: session.authOrigin,
        authUserId: session.authUserId,
        currentPassword: parsed.data.currentPassword,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        newPassword: parsed.data.newPassword,
      });

      if (!result.ok || !result.email) {
        res.status(result.status || 400).json({
          error: result.error || 'No se pudo actualizar tu perfil.',
        });
        return;
      }

      const nextUser: AdminUser = {
        id: session.user.id,
        name: result.name || parsed.data.name || session.user.name,
        email: result.email,
        phone: result.phone || '',
        role: session.user.role,
        source: result.source || session.user.source,
      };
      const nextOrigin: AdminAuthOrigin = result.authOrigin || session.authOrigin;
      await updateAdminSession(
        token,
        nextUser,
        nextOrigin,
        result.authUserId ?? session.authUserId,
        Boolean(result.credentialsChanged)
      );
      await appendAuditLog({
        action: 'update',
        entity: 'profile',
        summary: `Actualizó su perfil (${nextUser.email})`,
        actor: nextUser,
      });

      let updatedSettings: StoreSettings | undefined;
      if (parsed.data.syncWhatsApp && nextUser.phone) {
        updatedSettings = await updateSettings({ whatsappNumber: nextUser.phone });
        broadcastPublic('settings:updated', updatedSettings);
      }

      res.json({
        user: nextUser,
        ...(updatedSettings ? { settings: updatedSettings } : {}),
        passwordChanged: Boolean(parsed.data.newPassword),
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error actualizando el perfil del administrador.' });
    }
  });

  // ---------- Protected Admin CRUD API ----------
  app.get('/api/admin/products', requireAdmin, async (_req, res) => {
    try {
      const products = await listProducts(true);
      res.json({ products });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar los productos.' });
    }
  });

  app.post('/api/admin/products', requireAdmin, requirePermission('inventory'), async (req: AuthenticatedRequest, res) => {
    const parsed = productCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Verifica los datos del producto y las tallas.',
      });
      return;
    }
    if (parsed.data.compareAtPrice !== null && parsed.data.compareAtPrice <= parsed.data.price) {
      res.status(400).json({
        error: 'El precio tachado de oferta debe ser mayor al precio actual.',
      });
      return;
    }
    try {
      const product = await createProduct({
        name: parsed.data.name,
        brand: parsed.data.brand,
        category: parsed.data.category,
        description: parsed.data.description,
        price: parsed.data.price,
        compareAtPrice: parsed.data.compareAtPrice ?? null,
        costPrice: parsed.data.costPrice ?? 0,
        minStock: parsed.data.minStock ?? 2,
        images: parsed.data.images,
        sizes: parsed.data.sizes,
        active: parsed.data.active,
      });
      await emitProductChange('product:created', product);
      if (req.adminUser) {
        await appendAuditLog({
          action: 'create',
          entity: 'product',
          entityId: product.id,
          summary: `Creó producto "${product.name}" (${product.category})`,
          actor: req.adminUser,
        });
      }
      res.status(201).json({ product });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo crear el producto.' });
    }
  });

  app.patch('/api/admin/products/:id', requireAdmin, requirePermission('inventory'), async (req: AuthenticatedRequest, res) => {
    const parsed = productUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos de actualización inválidos.',
      });
      return;
    }
    try {
      if (parsed.data.price !== undefined || parsed.data.compareAtPrice !== undefined) {
        const existing = await getProductById(req.params.id);
        if (!existing) {
          res.status(404).json({ error: 'Producto no encontrado.' });
          return;
        }
        const nextPrice = parsed.data.price ?? existing.price;
        const nextCompare =
          parsed.data.compareAtPrice !== undefined
            ? parsed.data.compareAtPrice
            : existing.compareAtPrice;
        if (nextCompare !== null && nextCompare <= nextPrice) {
          res.status(400).json({
            error: 'El precio tachado de oferta debe ser mayor al precio actual.',
          });
          return;
        }
      }
      const product = await updateProduct(req.params.id, parsed.data);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      await emitProductChange('product:updated', product);
      if (req.adminUser) {
        await appendAuditLog({
          action: 'update',
          entity: 'product',
          entityId: product.id,
          summary: `Actualizó producto "${product.name}"`,
          actor: req.adminUser,
        });
      }
      res.json({ product });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar el producto.' });
    }
  });

  app.delete('/api/admin/products/:id', requireAdmin, requirePermission('inventory'), async (req: AuthenticatedRequest, res) => {
    try {
      const existing = await getProductById(req.params.id);
      const deleted = await deleteProduct(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      broadcastPublic('product:deleted', { id: req.params.id });
      broadcastAdmin('admin:product:deleted', { id: req.params.id });
      if (req.adminUser) {
        await appendAuditLog({
          action: 'delete',
          entity: 'product',
          entityId: req.params.id,
          summary: `Eliminó producto "${existing?.name || req.params.id}"`,
          actor: req.adminUser,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo eliminar el producto.' });
    }
  });

  app.post('/api/admin/upload', requireAdmin, async (req: AuthenticatedRequest, res) => {
    if (req.adminUser && req.adminUser.role !== 'super_admin') {
      const settings = await getSettings();
      const canUpload =
        hasPermission(req.adminUser.role, settings.permissions, 'inventory') ||
        hasPermission(req.adminUser.role, settings.permissions, 'receipts');
      if (!canUpload) {
        res.status(403).json({ error: 'No tienes permiso para subir imágenes.' });
        return;
      }
    }
    const parsed = z.object({ dataUrl: z.string().min(20) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Imagen no válida.' });
      return;
    }
    try {
      const result = await saveUploadedImage(parsed.data.dataUrl);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo subir la imagen.',
      });
    }
  });

  app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
    try {
      const orders = await listOrders();
      res.json({ orders });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar los pedidos.' });
    }
  });

  // ---------- Protected Admin Categories CRUD ----------
  app.post('/api/admin/categories', requireAdmin, requirePermission('inventory'), async (req: AuthenticatedRequest, res) => {
    const parsed = categoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Nombre de categoría inválido.',
      });
      return;
    }
    try {
      const result = await createCategory(parsed.data.name);
      if (!result.ok || !result.category) {
        res.status(result.status || 400).json({
          error: result.error || 'No se pudo crear la categoría.',
        });
        return;
      }
      broadcastPublic('category:created', result.category);
      if (req.adminUser) {
        await appendAuditLog({
          action: 'create',
          entity: 'category',
          entityId: result.category.id,
          summary: `Creó categoría "${result.category.name}"`,
          actor: req.adminUser,
        });
      }
      res.status(201).json({ category: result.category });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo crear la categoría.' });
    }
  });

  app.delete('/api/admin/categories/:id', requireAdmin, requirePermission('inventory'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await deleteCategory(req.params.id);
      if (!result.ok) {
        res.status(result.status || 400).json({
          error: result.error || 'No se pudo eliminar la categoría.',
        });
        return;
      }
      broadcastPublic('category:deleted', { id: req.params.id });
      if (req.adminUser) {
        await appendAuditLog({
          action: 'delete',
          entity: 'category',
          entityId: req.params.id,
          summary: `Eliminó categoría ${req.params.id}`,
          actor: req.adminUser,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo eliminar la categoría.' });
    }
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, requirePermission('orders'), async (req: AuthenticatedRequest, res) => {
    const parsed = orderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Estado de pedido inválido.' });
      return;
    }
    try {
      const result = await updateOrderStatus(req.params.id, parsed.data.status);
      if (!result.order) {
        res.status(404).json({ error: 'Pedido no encontrado.' });
        return;
      }
      broadcastAdmin('order:updated', result.order);
      if (req.adminUser) {
        await appendAuditLog({
          action: 'status_change',
          entity: 'order',
          entityId: result.order.id,
          summary: `Pedido ${result.order.orderNumber} → ${parsed.data.status}${result.invoiceGenerated && result.order.invoiceNumber ? ` (Factura ${result.order.invoiceNumber})` : ''}`,
          actor: req.adminUser,
        });
      }
      res.json({
        order: result.order,
        invoiceGenerated: result.invoiceGenerated,
        ...(result.invoiceError ? { invoiceError: result.invoiceError } : {}),
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar el pedido.' });
    }
  });

  app.post('/api/admin/orders/:id/invoice', requireAdmin, requirePermission('orders'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await issueInvoiceForOrder(req.params.id);
      if (!result.order) {
        res.status(404).json({ error: 'Pedido no encontrado.' });
        return;
      }
      if (result.error) {
        res.status(400).json({ error: result.error });
        return;
      }
      broadcastAdmin('order:updated', result.order);
      if (req.adminUser && result.generated) {
        await appendAuditLog({
          action: 'issue_invoice',
          entity: 'order',
          entityId: result.order.id,
          summary: `Emitió factura ${result.order.invoiceNumber || ''} para ${result.order.orderNumber}`,
          actor: req.adminUser,
        });
      }
      res.json({ order: result.order, generated: result.generated });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo generar la factura.' });
    }
  });

  app.patch('/api/admin/settings', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos de configuración inválidos.',
      });
      return;
    }
    if (parsed.data.permissions && req.adminUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Solo el Super Admin puede modificar la matriz de permisos.' });
      return;
    }
    if (req.adminUser && req.adminUser.role !== 'super_admin') {
      const currentSettings = await getSettings();
      const touchingStoreConfig =
        parsed.data.storeName !== undefined ||
        parsed.data.whatsappNumber !== undefined ||
        parsed.data.shippingFee !== undefined ||
        parsed.data.freeShippingThreshold !== undefined ||
        parsed.data.autoSendInvoice !== undefined;
      if (touchingStoreConfig && req.adminUser.role !== 'admin') {
        res.status(403).json({ error: 'Solo Administradores pueden modificar los ajustes de la tienda.' });
        return;
      }
      if (parsed.data.receipt && !hasPermission(req.adminUser.role, currentSettings.permissions, 'receipts')) {
        res.status(403).json({ error: 'No tienes permiso para modificar recibos o QR.' });
        return;
      }
    }
    try {
      const settings: StoreSettings = await updateSettings(parsed.data);
      broadcastPublic('settings:updated', settings);
      if (req.adminUser) {
        await appendAuditLog({
          action: 'update',
          entity: 'settings',
          summary: parsed.data.permissions
            ? 'Actualizó permisos por rol'
            : parsed.data.receipt
              ? 'Actualizó diseño de recibos / QR'
              : 'Actualizó configuración de la tienda',
          actor: req.adminUser,
        });
      }
      res.json({ settings });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar la configuración.' });
    }
  });

  // ---------- POS Sales & Order Voiding ----------
  app.post('/api/admin/pos/sale', requireAdmin, requirePermission('pos'), async (req: AuthenticatedRequest, res) => {
    const parsed = posSaleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de venta inválidos.' });
      return;
    }
    if (!req.adminUser) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    try {
      const result = await createPosSale({ ...parsed.data, actor: req.adminUser });
      if (!result.ok || !result.order) {
        res.status(result.status || 400).json({
          error: result.error || 'No se pudo registrar la venta.',
          ...(result.issues ? { issues: result.issues } : {}),
        });
        return;
      }
      if (result.updatedProducts) {
        for (const p of result.updatedProducts) {
          await emitProductChange('product:updated', p);
        }
      }
      broadcastAdmin('order:created', result.order);
      if (result.updatedCreditAccount) {
        broadcastAdmin('credit:updated', {
          account: result.updatedCreditAccount,
          transaction: result.creditTransaction,
        });
      }
      await appendAuditLog({
        action: 'pos_sale',
        entity: 'order',
        entityId: result.order.id,
        summary: `Venta POS ${result.order.invoiceNumber || result.order.orderNumber} por $${result.order.total} (${result.order.paymentMethod})`,
        actor: req.adminUser,
      });
      res.status(201).json({
        order: result.order,
        updatedCreditAccount: result.updatedCreditAccount,
        creditTransaction: result.creditTransaction,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error registrando venta en Caja POS.' });
    }
  });

  app.post('/api/admin/orders/:id/void', requireAdmin, requirePermission('orders'), async (req: AuthenticatedRequest, res) => {
    const parsed = voidOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    if (!req.adminUser) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    try {
      const result = await voidOrder({
        orderId: req.params.id,
        reason: parsed.data.reason,
        restoreStock: parsed.data.restoreStock,
        actor: req.adminUser,
      });
      if (!result.ok || !result.order) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo anular el pedido.' });
        return;
      }
      if (result.updatedProducts) {
        for (const p of result.updatedProducts) {
          await emitProductChange('product:updated', p);
        }
      }
      broadcastAdmin('order:updated', result.order);
      await appendAuditLog({
        action: 'void',
        entity: 'order',
        entityId: result.order.id,
        summary: `Anuló ${result.order.invoiceNumber || result.order.orderNumber}: ${parsed.data.reason}`,
        actor: req.adminUser,
      });
      res.json({ order: result.order });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error anulando el pedido.' });
    }
  });

  // ---------- Staff Users (RBAC) ----------
  app.get('/api/admin/users', requireAdmin, requirePermission('users'), async (_req, res) => {
    try {
      const users = await listStaffUsers();
      res.json({ users });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar los usuarios.' });
    }
  });

  app.post('/api/admin/users', requireAdmin, requirePermission('users'), async (req: AuthenticatedRequest, res) => {
    const parsed = staffCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de usuario inválidos.' });
      return;
    }
    try {
      const result = await createStaffUser(parsed.data);
      if (!result.ok || !result.user) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo crear el usuario.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'create',
          entity: 'user',
          entityId: result.user.id,
          summary: `Creó usuario "${result.user.name}" (${result.user.role})`,
          actor: req.adminUser,
        });
      }
      res.status(201).json({ user: result.user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error creando usuario.' });
    }
  });

  app.patch('/api/admin/users/:id', requireAdmin, requirePermission('users'), async (req: AuthenticatedRequest, res) => {
    const parsed = staffUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await updateStaffUser(req.params.id, {
        ...parsed.data,
        password: parsed.data.password || undefined,
      });
      if (!result.ok || !result.user) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo actualizar el usuario.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'update',
          entity: 'user',
          entityId: result.user.id,
          summary: `Actualizó usuario "${result.user.name}" (${result.user.role}, ${result.user.active ? 'activo' : 'inactivo'})`,
          actor: req.adminUser,
        });
      }
      res.json({ user: result.user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error actualizando usuario.' });
    }
  });

  app.delete('/api/admin/users/:id', requireAdmin, requirePermission('users'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await deleteStaffUser(req.params.id);
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo eliminar el usuario.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'delete',
          entity: 'user',
          entityId: req.params.id,
          summary: `Eliminó usuario ${req.params.id}`,
          actor: req.adminUser,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error eliminando usuario.' });
    }
  });

  // ---------- Zones / Sedes ----------
  app.get('/api/admin/zones', requireAdmin, async (_req, res) => {
    try {
      const zones = await listZones();
      res.json({ zones });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar las sedes/zonas.' });
    }
  });

  app.post('/api/admin/zones', requireAdmin, requirePermission('zones'), async (req: AuthenticatedRequest, res) => {
    const parsed = zoneSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await createZone(parsed.data);
      if (!result.ok || !result.zone) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo crear la sede/zona.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'create',
          entity: 'zone',
          entityId: result.zone.id,
          summary: `Creó sede/zona "${result.zone.name}"`,
          actor: req.adminUser,
        });
      }
      res.status(201).json({ zone: result.zone });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error creando sede/zona.' });
    }
  });

  app.patch('/api/admin/zones/:id', requireAdmin, requirePermission('zones'), async (req: AuthenticatedRequest, res) => {
    const parsed = zoneSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await updateZone(req.params.id, parsed.data);
      if (!result.ok || !result.zone) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo actualizar la sede/zona.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'update',
          entity: 'zone',
          entityId: result.zone.id,
          summary: `Actualizó sede/zona "${result.zone.name}"`,
          actor: req.adminUser,
        });
      }
      res.json({ zone: result.zone });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error actualizando sede/zona.' });
    }
  });

  app.delete('/api/admin/zones/:id', requireAdmin, requirePermission('zones'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await deleteZone(req.params.id);
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo eliminar la sede/zona.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'delete',
          entity: 'zone',
          entityId: req.params.id,
          summary: `Eliminó sede/zona ${req.params.id}`,
          actor: req.adminUser,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error eliminando sede/zona.' });
    }
  });

  // ---------- Cash Control (Turnos y Gastos) ----------
  app.get('/api/admin/cash', requireAdmin, async (_req, res) => {
    try {
      const state = await listCashState();
      res.json(state);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar el estado de caja.' });
    }
  });

  app.post('/api/admin/cash/open', requireAdmin, requirePermission('cash'), async (req: AuthenticatedRequest, res) => {
    const parsed = cashOpenSchema.safeParse(req.body);
    if (!parsed.success || !req.adminUser) {
      res.status(400).json({ error: parsed.success ? 'Sesión requerida.' : parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await openCashShift({ ...parsed.data, actor: req.adminUser });
      if (!result.ok || !result.shift) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo abrir el turno.' });
        return;
      }
      await appendAuditLog({
        action: 'cash_open',
        entity: 'cash_shift',
        entityId: result.shift.id,
        summary: `Abrió turno de caja con base $${result.shift.openingAmount}`,
        actor: req.adminUser,
      });
      res.status(201).json({ shift: result.shift });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error abriendo turno.' });
    }
  });

  app.post('/api/admin/cash/close', requireAdmin, requirePermission('cash'), async (req: AuthenticatedRequest, res) => {
    const parsed = cashCloseSchema.safeParse(req.body);
    if (!parsed.success || !req.adminUser) {
      res.status(400).json({ error: parsed.success ? 'Sesión requerida.' : parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await closeCashShift({ ...parsed.data, actor: req.adminUser });
      if (!result.ok || !result.shift) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo cerrar el turno.' });
        return;
      }
      await appendAuditLog({
        action: 'cash_close',
        entity: 'cash_shift',
        entityId: result.shift.id,
        summary: `Cerró turno de caja (contado $${result.shift.closingCountedAmount}, esperado $${result.shift.expectedCash})`,
        actor: req.adminUser,
      });
      res.json({ shift: result.shift });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error cerrando turno.' });
    }
  });

  app.post('/api/admin/cash/expenses', requireAdmin, requirePermission('cash'), async (req: AuthenticatedRequest, res) => {
    const parsed = expenseCreateSchema.safeParse(req.body);
    if (!parsed.success || !req.adminUser) {
      res.status(400).json({ error: parsed.success ? 'Sesión requerida.' : parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await createCashExpense({ ...parsed.data, actor: req.adminUser });
      if (!result.ok || !result.expense) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo registrar el gasto.' });
        return;
      }
      await appendAuditLog({
        action: 'create',
        entity: 'expense',
        entityId: result.expense.id,
        summary: `Registró egreso "${result.expense.description}" por $${result.expense.amount}`,
        actor: req.adminUser,
      });
      res.status(201).json({ expense: result.expense });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error registrando gasto.' });
    }
  });

  app.delete('/api/admin/cash/expenses/:id', requireAdmin, requirePermission('cash'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await deleteCashExpense(req.params.id);
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo eliminar el gasto.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'delete',
          entity: 'expense',
          entityId: req.params.id,
          summary: `Eliminó egreso ${req.params.id}`,
          actor: req.adminUser,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error eliminando gasto.' });
    }
  });

  // ---------- Credit Accounts / Fiados ----------
  app.get('/api/admin/credit', requireAdmin, async (_req, res) => {
    try {
      const state = await listCreditState();
      res.json(state);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudieron cargar los fiados.' });
    }
  });

  app.post('/api/admin/credit', requireAdmin, requirePermission('credit'), async (req: AuthenticatedRequest, res) => {
    const parsed = creditAccountCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await createCreditAccount(parsed.data);
      if (!result.ok || !result.account) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo crear la cuenta.' });
        return;
      }
      if (req.adminUser) {
        await appendAuditLog({
          action: 'create',
          entity: 'credit_account',
          entityId: result.account.id,
          summary: `Creó cuenta de fiado para "${result.account.customerName}"`,
          actor: req.adminUser,
        });
      }
      res.status(201).json({ account: result.account });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error creando cuenta de fiado.' });
    }
  });

  app.patch('/api/admin/credit/:id', requireAdmin, requirePermission('credit'), async (req: AuthenticatedRequest, res) => {
    const parsed = creditAccountCreateSchema
      .extend({ active: z.boolean().optional() })
      .partial()
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await updateCreditAccount(req.params.id, parsed.data);
      if (!result.ok || !result.account) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo actualizar la cuenta.' });
        return;
      }
      res.json({ account: result.account });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error actualizando cuenta de fiado.' });
    }
  });

  app.delete('/api/admin/credit/:id', requireAdmin, requirePermission('credit'), async (req: AuthenticatedRequest, res) => {
    try {
      const result = await deleteCreditAccount(req.params.id);
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo eliminar la cuenta.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error eliminando cuenta de fiado.' });
    }
  });

  app.post('/api/admin/credit/:id/payments', requireAdmin, requirePermission('credit'), async (req: AuthenticatedRequest, res) => {
    const parsed = creditPaymentSchema.safeParse(req.body);
    if (!parsed.success || !req.adminUser) {
      res.status(400).json({ error: parsed.success ? 'Sesión requerida.' : parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const result = await registerCreditPayment({
        accountId: req.params.id,
        ...parsed.data,
        actor: req.adminUser,
      });
      if (!result.ok || !result.account) {
        res.status(result.status || 400).json({ error: result.error || 'No se pudo registrar el abono.' });
        return;
      }
      await appendAuditLog({
        action: 'credit_payment',
        entity: 'credit_account',
        entityId: result.account.id,
        summary: `Registró abono de $${parsed.data.amount} a ${result.account.customerName}`,
        actor: req.adminUser,
      });
      res.status(201).json({ account: result.account, transaction: result.transaction });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error registrando abono.' });
    }
  });

  // ---------- Audit Logs ----------
  app.get('/api/admin/audit', requireAdmin, requirePermission('reports'), async (_req, res) => {
    try {
      const logs = await listAuditLogs(300);
      res.json({ logs });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar la auditoría.' });
    }
  });

  // ---------- Super Admin Selective Database Reset ----------
  app.post('/api/admin/system/reset', requireAdmin, requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
    const parsed = resetDbSchema.safeParse(req.body);
    if (!parsed.success || !req.adminSession || !req.adminUser) {
      res.status(400).json({ error: parsed.success ? 'Sesión requerida.' : parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    if (parsed.data.confirmText.toUpperCase() !== 'REINICIAR') {
      res.status(400).json({ error: 'Escribe exactamente REINICIAR para confirmar esta acción irreversible.' });
      return;
    }
    try {
      const validPass = await verifyActorPassword(req.adminSession, parsed.data.currentPassword);
      if (!validPass) {
        res.status(403).json({ error: 'Contraseña incorrecta. Operación cancelada.' });
        return;
      }
      const result = await resetDatabaseModules(parsed.data.modules);
      if (!result.ok) {
        res.status(500).json({ error: result.error || 'No se pudo reiniciar los módulos.' });
        return;
      }
      if (!parsed.data.modules.includes('audit_logs')) {
        await appendAuditLog({
          action: 'system_reset',
          entity: 'system',
          summary: `Reinició tablas: ${result.cleared.join(', ')}`,
          actor: req.adminUser,
        });
      }
      const [products, categories] = await Promise.all([listProducts(false), listCategories()]);
      broadcastPublic('init', {
        products,
        settings: await getSettings(),
        categories,
        meta: getBackendMeta(),
      });
      res.json({ ok: true, cleared: result.cleared });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error ejecutando reinicio selectivo.' });
    }
  });

  // ---------- Vite / Static Serving ----------
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // ---------- HTTP + WebSocket Server ----------
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (socket: WebSocket) => {
    const ws = socket as TrackedSocket;
    ws.isAdmin = false;
    ws.isAlive = true;
    clients.add(ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    // Send initial public snapshot immediately
    try {
      const [products, settings, categories] = await Promise.all([
        listProducts(false),
        getSettings(),
        listCategories(),
      ]);
      sendJson(ws, {
        event: 'init',
        data: { products, settings, categories, meta: getBackendMeta() },
      });
    } catch {
      // Ignore transient snapshot error
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth') {
          const session = await getAdminSession(msg.token);
          if (session) {
            ws.isAdmin = true;
            const [allProducts, orders] = await Promise.all([listProducts(true), listOrders()]);
            sendJson(ws, { event: 'admin:init', data: { products: allProducts, orders } });
          } else {
            ws.isAdmin = false;
          }
        } else if (msg.type === 'logout') {
          ws.isAdmin = false;
        }
      } catch {
        // Ignore malformed client message
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  // Heartbeat to prune dead sockets
  const heartbeat = setInterval(() => {
    for (const ws of clients) {
      if (!ws.isAlive) {
        clients.delete(ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  server.listen(PORT, '0.0.0.0', () => {
    const meta = getBackendMeta();
    console.log(
      `[TerlichesOnlineStore] Servidor activo en http://localhost:${PORT} · Modo: ${meta.storageMode} (Supabase: ${meta.supabaseProjectRef})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Error iniciando servidor:', err);
  process.exit(1);
});
