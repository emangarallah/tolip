import app, { initializeApp } from '../../server.ts';

// Route dynamic offer IDs through the same Express application as the
// collection endpoint. Vercel does not route /api/offers/:id to the root
// catch-all when a concrete api/offers directory already exists.
export default async function handler(req: any, res: any) {
  try {
    await initializeApp();
    return app(req, res);
  } catch (error) {
    console.error('Tolip dynamic-offer API initialization failed:', error);
    if (!res.headersSent) {
      res.status(503).json({ error: 'الخدمة غير جاهزة حاليًا. يرجى المحاولة لاحقًا.' });
    }
  }
}
