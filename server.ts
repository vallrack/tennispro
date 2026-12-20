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
  CATEGORIES,
  ORDER_STATUSES,
  type AdminUser,
  type Order,
  type Product,
  type StoreSettings,
} from './src/types/store.ts';
import {
  UPLOADS_DIR,
  createOrderAtomic,
  createProduct,
  deleteProduct,
  getAdminAuthStatus,
  getBackendMeta,
  getSettings,
  initializeStorage,
  listOrders,
  listProducts,
  saveUploadedImage,
  setupFirstAdmin,
  updateOrderStatus,
  updateProduct,
  updateSettings,
  validateCartItems,
  verifyAdminCredentials,
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// ---------- Session Store (in-memory opaque bearer tokens) ----------
interface SessionRecord {
  user: AdminUser;
  expiresAt: number;
}
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const sessions = new Map<string, SessionRecord>();

function createSession(user: AdminUser): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function getSessionFromToken(token?: string | null): AdminUser | null {
  if (!token) return null;
  const record = sessions.get(token);
  if (!record) return null;
  if (Date.now() > record.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return record.user;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

interface AuthenticatedRequest extends Request {
  adminUser?: AdminUser;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = getSessionFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesión requerida o expirada.' });
    return;
  }
  req.adminUser = user;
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
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(1500).default(''),
  price: z.number().finite().min(1000).max(100000000),
  compareAtPrice: z.number().finite().min(1000).max(100000000).nullable().optional().default(null),
  images: z.array(productImageSchema).max(10).default([]),
  sizes: z.array(productSizeSchema).min(1).max(20),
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
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(7).max(25),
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

const settingsSchema = z.object({
  storeName: z.string().trim().min(2).max(80).optional(),
  whatsappNumber: z.string().trim().min(8).max(20).optional(),
  shippingFee: z.number().finite().min(0).max(500000).optional(),
  freeShippingThreshold: z.number().finite().min(0).max(50000000).optional(),
});

const authCredentialsSchema = z.object({
  email: z.string().trim().email('Ingresa un correo válido.').max(160),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(128),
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

  app.get('/api/products', async (_req, res) => {
    try {
      const products = await listProducts(false);
      res.json({ products, meta: getBackendMeta() });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo cargar el catálogo.' });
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
      res.status(400).json({ error: 'Por favor revisa todos los campos del pedido.' });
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
      const result = await setupFirstAdmin(parsed.data.email, parsed.data.password);
      if (!result.ok || !result.email) {
        res.status(409).json({ error: result.error || 'No se pudo configurar la cuenta.' });
        return;
      }
      const user: AdminUser = { email: result.email, source: getBackendMeta().storageMode === 'supabase' ? 'supabase' : 'local' };
      const token = createSession(user);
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
        res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
        return;
      }
      const user: AdminUser = { email: verified.email, source: verified.source || 'local' };
      const token = createSession(user);
      res.json({ token, user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo iniciar sesión.' });
    }
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/me', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.adminUser, meta: getBackendMeta() });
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

  app.post('/api/admin/products', requireAdmin, async (req, res) => {
    const parsed = productCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica los datos del producto y las tallas.' });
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
        images: parsed.data.images,
        sizes: parsed.data.sizes,
        active: parsed.data.active,
      });
      await emitProductChange('product:created', product);
      res.status(201).json({ product });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo crear el producto.' });
    }
  });

  app.patch('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const parsed = productUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de actualización inválidos.' });
      return;
    }
    try {
      const product = await updateProduct(req.params.id, parsed.data);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      await emitProductChange('product:updated', product);
      res.json({ product });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar el producto.' });
    }
  });

  app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    try {
      const deleted = await deleteProduct(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      broadcastPublic('product:deleted', { id: req.params.id });
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo eliminar el producto.' });
    }
  });

  app.post('/api/admin/upload', requireAdmin, async (req, res) => {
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

  app.patch('/api/admin/orders/:id/status', requireAdmin, async (req, res) => {
    const parsed = orderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Estado de pedido inválido.' });
      return;
    }
    try {
      const order: Order | null = await updateOrderStatus(req.params.id, parsed.data.status);
      if (!order) {
        res.status(404).json({ error: 'Pedido no encontrado.' });
        return;
      }
      broadcastAdmin('order:updated', order);
      res.json({ order });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar el pedido.' });
    }
  });

  app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de configuración inválidos.' });
      return;
    }
    try {
      const settings: StoreSettings = await updateSettings(parsed.data);
      broadcastPublic('settings:updated', settings);
      res.json({ settings });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'No se pudo actualizar la configuración.' });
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
      const [products, settings] = await Promise.all([listProducts(false), getSettings()]);
      sendJson(ws, {
        event: 'init',
        data: { products, settings, meta: getBackendMeta() },
      });
    } catch {
      // Ignore transient snapshot error
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth') {
          const user = getSessionFromToken(msg.token);
          if (user) {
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
      `[Vértice Tenis] Servidor activo en http://localhost:${PORT} · Modo: ${meta.storageMode} (Supabase: ${meta.supabaseProjectRef})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Error iniciando servidor:', err);
  process.exit(1);
});
