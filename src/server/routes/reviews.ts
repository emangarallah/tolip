import { Router, type Request, type Response } from 'express';
import { db } from '../db.ts';
import { requireAdmin } from '../middleware/admin-auth.ts';
import { isSafeAssetReference } from '../validation/product.ts';

const router = Router();
const REVIEW_IMAGE_LIMIT = 6;

function rejectUnknownFields(body: any, allowed: string[]): boolean {
  return !body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key));
}

function validateReviewText(body: any): { customerName: string; comment: string; rating: number } | null {
  if (typeof body.customerName !== 'string') return null;
  const customerName = body.customerName.trim();
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
  if (!customerName || customerName.length > 60 || comment.length > 1200) return null;
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return null;
  return { customerName, comment, rating: body.rating };
}

router.get('/api/reviews/product/:productId', async (req: Request, res: Response) => {
  try {
    const productId = String(req.params.productId || '').trim();
    if (!productId || productId.length > 128) {
      res.status(400).json({ error: 'معرّف المنتج غير صحيح.' });
      return;
    }
    const product = db.getProductById(productId);
    if (!product || !product.isActive) {
      res.status(404).json({ error: 'المنتج غير موجود.' });
      return;
    }
    const reviews = await db.getProductReviews(product.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json(reviews);
  } catch (error) {
    console.error('Public product reviews query failed:', error);
    res.status(500).json({ error: 'تعذر تحميل تقييمات المنتج.' });
  }
});

router.get('/api/reviews', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const reviews = await db.getAdminProductReviews();
    res.setHeader('Cache-Control', 'no-store');
    res.json(reviews);
  } catch (error) {
    console.error('Admin product reviews query failed:', error);
    res.status(500).json({ error: 'تعذر تحميل تقييمات المنتجات.' });
  }
});

// Guest customers can submit a rating without creating an account.
// Customer-submitted reviews are always pending and cannot attach images.
router.post('/api/reviews', async (req: Request, res: Response) => {
  try {
    if (rejectUnknownFields(req.body, ['productId', 'customerName', 'rating', 'comment'])) {
      res.status(400).json({ error: 'بيانات التقييم غير صحيحة.' });
      return;
    }
    const productId = typeof req.body.productId === 'string' ? req.body.productId.trim() : '';
    const text = validateReviewText(req.body);
    if (!productId || productId.length > 128 || !text) {
      res.status(400).json({ error: 'يرجى إدخال اسم صحيح وتقييم من نجمة إلى خمس نجوم.' });
      return;
    }
    const product = db.getProductById(productId);
    if (!product || !product.isActive) {
      res.status(404).json({ error: 'المنتج غير متاح للتقييم.' });
      return;
    }

    const review = await db.createProductReview({
      productId: product.id,
      customerName: text.customerName,
      rating: text.rating,
      comment: text.comment,
      images: [],
      status: 'pending',
      source: 'customer',
    });
    res.status(201).json({
      success: true,
      message: 'شكرًا لك! تم إرسال تقييمك وهو بانتظار مراجعة إدارة المتجر.',
      reviewId: review.id,
    });
  } catch (error) {
    console.error('Customer product review submission failed:', error);
    res.status(500).json({ error: 'تعذر إرسال التقييم حاليًا.' });
  }
});

// Admin-imported WhatsApp feedback is published after the admin submits it.
router.post('/api/reviews/admin', requireAdmin, async (req: Request, res: Response) => {
  try {
    if (rejectUnknownFields(req.body, ['productId', 'customerName', 'rating', 'comment', 'images', 'customerConsent']) || req.body.customerConsent !== true) {
      res.status(400).json({ error: 'بيانات التقييم غير صحيحة.' });
      return;
    }
    const productId = typeof req.body.productId === 'string' ? req.body.productId.trim() : '';
    const text = validateReviewText(req.body);
    const images = req.body.images;
    if (!productId || productId.length > 128 || !text ||
        !Array.isArray(images) || images.length > REVIEW_IMAGE_LIMIT ||
        images.some((image: unknown) => !isSafeAssetReference(image) || !image)) {
      res.status(400).json({ error: 'تحقق من بيانات التقييم والصور (حتى 6 صور).' });
      return;
    }
    const product = db.getProductById(productId);
    if (!product) {
      res.status(404).json({ error: 'المنتج غير موجود.' });
      return;
    }

    const review = await db.createProductReview({
      productId: product.id,
      customerName: text.customerName,
      rating: text.rating,
      comment: text.comment,
      images: images as string[],
      status: 'approved',
      source: 'admin',
    });
    res.status(201).json(review);
  } catch (error) {
    console.error('Admin product review creation failed:', error);
    res.status(500).json({ error: 'تعذر إضافة تقييم العميل.' });
  }
});

router.patch('/api/reviews/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    if (rejectUnknownFields(req.body, ['status']) ||
        !['pending', 'approved', 'rejected'].includes(req.body.status)) {
      res.status(400).json({ error: 'حالة التقييم غير صحيحة.' });
      return;
    }
    const review = await db.setProductReviewStatus(
      String(req.params.id),
      req.body.status as 'pending' | 'approved' | 'rejected'
    );
    if (!review) {
      res.status(404).json({ error: 'التقييم غير موجود.' });
      return;
    }
    res.json(review);
  } catch (error) {
    console.error('Product review status update failed:', error);
    res.status(500).json({ error: 'تعذر تحديث حالة التقييم.' });
  }
});

router.delete('/api/reviews/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const deleted = await db.deleteProductReview(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'التقييم غير موجود.' });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Product review deletion failed:', error);
    res.status(500).json({ error: 'تعذر حذف التقييم.' });
  }
});

export default router;
