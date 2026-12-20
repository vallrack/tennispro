import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type { Order, Product } from './src/types/store.ts';
import { createApiApp } from './server/app.ts';
import {
  getAdminSession,
  getBackendMeta,
  getSettings,
  initializeStorage,
  listCategories,
  listOrders,
  listProducts,
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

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

function emitProductChange(event: 'product:created' | 'product:updated', product: Product) {
  if (product.active) {
    broadcastPublic(event, product);
  } else {
    broadcastPublic('product:deleted', { id: product.id });
    broadcastAdmin(event, product);
  }
}

async function bootstrap() {
  await initializeStorage();

  const app = createApiApp({
    onProductChanged: (event, product) => emitProductChange(event, product),
    onProductDeleted: (id) => broadcastPublic('product:deleted', { id }),
    onAdminProductDeleted: (id) => broadcastAdmin('admin:product:deleted', { id }),
    onCategoryCreated: (category) => broadcastPublic('category:created', category),
    onCategoryDeleted: (id) => broadcastPublic('category:deleted', { id }),
    onSettingsUpdated: (settings) => broadcastPublic('settings:updated', settings),
    onOrderCreated: (order: Order) => broadcastAdmin('order:created', order),
    onOrderUpdated: (order: Order) => broadcastAdmin('order:updated', order),
    onCreditUpdated: (payload) => broadcastAdmin('credit:updated', payload),
    onInitBroadcast: (payload) => broadcastPublic('init', payload),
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
      `[Terliches Online Store] Servidor activo en http://localhost:${PORT} · Modo: ${meta.storageMode} (Supabase: ${meta.supabaseProjectRef})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Error iniciando servidor:', err);
  process.exit(1);
});
