import app, { initializeApp } from '../server.ts';

export default async function handler(req: any, res: any) {
  try {
    await initializeApp();

    // Vercel rewrites preserve the public sitemap path in some runtime contexts.
    // Normalize the explicit sitemap rewrite before passing it to Express.
    const incomingUrl = new URL(req.url || '/', 'http://localhost');
    if (incomingUrl.searchParams.get('__seo') === 'sitemap') {
      req.url = '/api/seo-sitemap';
    }

    return app(req, res);
  } catch (error) {
    console.error('Tolip API initialization failed:', error);
    if (!res.headersSent) {
      res.status(503).json({ error: 'الخدمة غير جاهزة حاليًا. يرجى المحاولة بعد قليل.' });
    }
  }
}
