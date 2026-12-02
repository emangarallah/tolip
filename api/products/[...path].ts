import app, { initializeApp } from '../../server.ts';

function routeProductSeoRequest(req: any) {
  if (req.method !== 'GET') return;

  const incomingUrl = new URL(req.url || req.originalUrl || '/', 'http://localhost');
  if (incomingUrl.searchParams.get('__seo') !== 'product') return;

  const slug = incomingUrl.pathname.split('/').filter(Boolean).pop();
  if (slug) req.url = `/api/products/seo/products/${slug}`;
}

export default async function handler(req: any, res: any) {
  try {
    await initializeApp();
    routeProductSeoRequest(req);
    return app(req, res);
  } catch (error) {
    console.error('Tolip API initialization failed:', error);
    if (!res.headersSent) res.status(503).json({ error: 'الخدمة غير جاهزة حاليًا. يرجى المحاولة لاحقًا.' });
  }
}
