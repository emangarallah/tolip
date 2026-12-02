import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import settingsRouter from './src/server/routes/settings.ts';
import categoriesRouter from './src/server/routes/categories.ts';
import offersRouter from './src/server/routes/offers.ts';
import productsRouter from './src/server/routes/products.ts';
import seoRouter from './src/server/routes/seo.ts';
import reviewsRouter from './src/server/routes/reviews.ts';
import ordersRouter from './src/server/routes/orders.ts';
import adminRouter from './src/server/routes/admin.ts';
import uploadRouter from './src/server/routes/upload.ts';
import { UPLOADS_DIR } from './src/server/storage/uploads.ts';
import { db, verifyToken } from './src/server/db.ts';
import { isReadOnlyStoreRequest } from './src/server/request-mode.ts';
import { getRequiredStoreDataSections } from './src/server/request-scope.ts';
import { createRetryableInitializer } from './src/server/retryable-initialization.ts';
import { applySecurityHeaders, createRateLimit, validateOrderPayload } from './src/server/middleware/security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Vercel terminates TLS and forwards the original client IP in the first trusted hop.
if (process.env.VERCEL) app.set('trust proxy', 1);
app.use(applySecurityHeaders);

// Parse JSON and URL-encoded bodies (allowing up to 15MB for custom image uploads)
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Baseline per-instance API throttle. Sensitive endpoints also have narrower
// limits; login additionally uses the shared Neon-backed limiter.
app.use('/api/', createRateLimit({
  keyPrefix: 'api-global',
  windowMs: 60 * 1000,
  max: 180,
  message: 'تم تجاوز عدد طلبات API. يرجى المحاولة بعد دقيقة.',
}));

// Per-instance emergency throttles for public checkout and order tracking.
// Vercel Firewall remains the edge-level control for distributed abuse.
app.post('/api/orders', createRateLimit({
  keyPrefix: 'create-order', windowMs: 10 * 60 * 1000, max: 12,
  message: 'تم تجاوز عدد الطلبات من هذا الاتصال. يرجى المحاولة بعد قليل.',
}));
app.post('/api/orders/track', createRateLimit({
  keyPrefix: 'track-order', windowMs: 10 * 60 * 1000, max: 30,
  message: 'تم تجاوز عدد محاولات تتبع الطلب. يرجى المحاولة بعد قليل.',
}));
app.post('/api/reviews', createRateLimit({
  keyPrefix: 'create-review', windowMs: 15 * 60 * 1000, max: 4,
  message: 'تم تجاوز عدد محاولات إرسال التقييم. يرجى المحاولة لاحقًا.',
}));
app.post('/api/orders', validateOrderPayload);

const isProductionRuntime = process.env.NODE_ENV === 'production';
const distPath = path.resolve(__dirname, 'dist');
// Defensive deny rules: private database/seed paths must never be served as assets.
app.use(['/data', '/.private-data'], (_req: Request, res: Response) => {
  res.status(404).end();
});
if (isProductionRuntime) app.use(express.static(distPath));

// Transaction-scoped shared locks permit concurrent reads. Mutations use an
// exclusive lock and update only the affected normalized relational records.
app.get('/api/health', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await db.checkHealth();
    res.status(200).json({ status: 'ok' });
  } catch (error) {
    console.error('Store health check failed:', error);
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use(async (req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  const readOnly = isReadOnlyStoreRequest(req.method, req.path);
  let requestContext;

  try {
    let adminCandidate = null;
    const authorization = req.headers.authorization || '';
    if (authorization.startsWith('Bearer ')) {
      try {
        adminCandidate = verifyToken(authorization.slice('Bearer '.length).trim());
      } catch {
        adminCandidate = null;
      }
    }

    const loginEmail = req.method === 'POST' && req.path === '/api/admin/login' &&
      typeof req.body?.email === 'string' && req.body.email.length <= 254
      ? req.body.email
      : undefined;
    const trackingOrderNumber = req.method === 'POST' && req.path === '/api/orders/track' &&
      typeof req.body?.orderNumber === 'string' && req.body.orderNumber.length <= 64
      ? req.body.orderNumber
      : undefined;
    const trackingPhone = req.method === 'POST' && req.path === '/api/orders/track' &&
      typeof req.body?.phone === 'string' && req.body.phone.length <= 32
      ? req.body.phone
      : undefined;

    requestContext = await db.beginRequest(
      readOnly,
      getRequiredStoreDataSections(req.method, req.path, req.query as Record<string, unknown>),
      { adminCandidate, loginEmail, trackingOrderNumber, trackingPhone }
    );
  } catch (error) {
    console.error('Failed to initialize Neon store request:', error);
    res.setHeader('Retry-After', '2');
    res.status(503).json({ error: 'المتجر مشغول مؤقتًا. يرجى إعادة المحاولة بعد قليل.' });
    return;
  }

  let settled = false;
  const release = async () => {
    if (settled) return;
    settled = true;
    await db.endRequest(requestContext);
  };

  const originalJson = res.json.bind(res);
  (res as any).json = (body: any) => {
    if (settled) return originalJson(body);

    release()
      .then(() => originalJson(body))
      .catch((error: any) => {
        console.error('Neon request finalization failed:', error);
        if (!res.headersSent) {
          res.statusCode = 503;
          res.setHeader('Retry-After', '2');
          originalJson({
            error: readOnly
              ? 'تعذر إكمال الطلب حاليًا. يرجى إعادة المحاولة.'
              : 'تعذر حفظ بيانات المتجر. يرجى إعادة المحاولة.',
          });
        }
      });
    return res;
  };

  const releaseOnResponseEnd = () => {
    if (!settled) {
      release().catch((error) => console.error('Neon transaction release failed:', error));
    }
  };
  res.once('finish', releaseOnResponseEnd);
  res.once('close', releaseOnResponseEnd);
  db.runInRequest(requestContext, () => next());
});
if (process.env.NODE_ENV !== 'production') app.use('/uploads', express.static(UPLOADS_DIR));

// Store Settings API are handled by a dedicated route module.
// API route modules, mounted in the same order as the original endpoints.
app.use(settingsRouter);
app.use(categoriesRouter);
app.use(offersRouter);
// SEO routes must precede the generic /api/products/:id route.
app.use(seoRouter);
app.use(productsRouter);
app.use(reviewsRouter);
app.use(ordersRouter);
app.use(adminRouter);
app.use(uploadRouter);

// Do not fall through to the SPA for unknown API paths, and never let Express
// serialize stack traces or low-level error details to clients.
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'مسار API غير موجود.' });
});
app.use((error: any, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  console.error('Unhandled server error:', error);
  const status = Number(error?.status);
  if (status === 413) {
    res.status(413).json({ error: 'حجم البيانات المرسلة أكبر من الحد المسموح.' });
    return;
  }
  if (status === 400) {
    res.status(400).json({ error: 'صيغة الطلب غير صحيحة.' });
    return;
  }
  res.status(500).json({ error: 'حدث خطأ داخلي. يرجى المحاولة لاحقًا.' });
});

// 7. Vite Integration (SPA & Static Serving)
// ==========================================
export const initializeApp = createRetryableInitializer(() => db.initializePersistentStore());

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) {
  app.get('*', (req: Request, res: Response) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

async function startServer() {
  if (isProduction) await initializeApp();
  else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🌸 متجر توليب للعناية الطبيعية شغال على http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
