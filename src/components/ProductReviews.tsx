import React, { useEffect, useMemo, useState } from 'react';
import { Star, X, MessageSquareText, LoaderCircle } from 'lucide-react';
import type { ProductReview } from '../types/store.ts';
import type { Language } from '../utils/i18n.ts';

interface ProductReviewsProps {
  productId: string;
  language: Language;
}

const ProductReviews: React.FC<ProductReviewsProps> = ({ productId, language }) => {
  const isArabic = language === 'ar';
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch('/api/reviews/product/' + encodeURIComponent(productId), {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('تعذر تحميل التقييمات.');
        return response.json();
      })
      .then((data) => setReviews(Array.isArray(data) ? data : []))
      .catch((fetchError) => {
        if (fetchError?.name !== 'AbortError') setError(isArabic ? 'تعذر تحميل التقييمات حاليًا.' : 'Reviews could not be loaded.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [productId, isArabic]);

  const average = useMemo(() => reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : 0, [reviews]);

  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!name.trim()) {
      setError(isArabic ? 'يرجى كتابة اسمك.' : 'Please enter your name.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, customerName: name.trim(), rating, comment: comment.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر إرسال التقييم.');
      setName('');
      setComment('');
      setRating(5);
      setMessage(data.message || (isArabic ? 'شكرًا لك! تقييمك بانتظار موافقة الإدارة.' : 'Thank you! Your review is awaiting approval.'));
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'تعذر إرسال التقييم.');
    } finally {
      setSubmitting(false);
    }
  };

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(isArabic ? 'ar-YE' : 'en-US');
  };

  return (
    <section className="border-t border-[#F0EBE6] dark:border-[#262C28] p-3 sm:p-7 md:p-8 space-y-3 sm:space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-[#1F2421] dark:text-white">{isArabic ? 'تقييمات وآراء العملاء' : 'Customer Reviews'}</h3>
          <p className="text-xs text-[#7E8580] dark:text-[#9AA39C] mt-1">{isArabic ? 'آراء العملاء حول هذا المنتج' : 'Customer feedback about this product'}</p>
        </div>
        <div className="flex items-center gap-2 rounded-2xl bg-[#FAF7F3] dark:bg-[#202522] px-4 py-3 self-start">
          <span className="text-2xl font-black text-[#1F2421] dark:text-white tabular-nums">{reviews.length ? average.toFixed(1) : '—'}</span>
          <div>
            <div className="flex items-center gap-0.5 text-[#D69A28]" aria-label={average.toFixed(1) + ' / 5'}>
              {[1, 2, 3, 4, 5].map((star) => <Star key={star} className={'w-3.5 h-3.5 ' + (star <= Math.round(average) ? 'fill-current' : '')} />)}
            </div>
            <span className="text-[10px] text-[#7E8580] dark:text-[#9AA39C]">{reviews.length} {isArabic ? 'تقييم' : 'reviews'}</span>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6 text-[#8C938E]"><LoaderCircle className="w-5 h-5 animate-spin" /></div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl bg-[#FAF7F3] dark:bg-[#202522] p-5 text-center">
          <MessageSquareText className="w-7 h-7 mx-auto text-[#B9AFA5] mb-2" />
          <p className="text-sm font-semibold text-[#555C57] dark:text-[#B8C0BA]">{isArabic ? 'لا توجد تقييمات منشورة لهذا المنتج بعد.' : 'No published reviews for this product yet.'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {reviews.map((review) => (
            <article key={review.id} className="min-w-0 rounded-2xl border border-[#EFE9E2] dark:border-[#2D3830] bg-white dark:bg-[#191D1A] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-[#1F2421] dark:text-white truncate">{review.customerName}</h4>
                  <span className="text-[10px] text-[#8C938E] dark:text-[#8D9690]">{dateLabel(review.createdAt)}</span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 text-[#D69A28]" aria-label={review.rating + ' / 5'}>
                  {[1, 2, 3, 4, 5].map((star) => <Star key={star} className={'w-3.5 h-3.5 ' + (star <= review.rating ? 'fill-current' : '')} />)}
                </div>
              </div>
              {review.comment && <p className="text-sm leading-7 text-[#555C57] dark:text-[#B8C0BA] whitespace-pre-wrap break-words">{review.comment}</p>}
              {review.images && review.images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {review.images.map((image, index) => (
                    <button key={review.id + '-' + index} type="button" onClick={() => setSelectedImage(image)}
                      className="aspect-square overflow-hidden rounded-xl border border-[#EFE9E2] dark:border-[#2D3830] bg-[#FAF7F3] dark:bg-[#202522] focus-visible:ring-2 focus-visible:ring-[#C74169]">
                      <img src={image} alt={isArabic ? 'صورة من تقييم ' + review.customerName : 'Review image from ' + review.customerName}
                        loading="lazy" className="w-full h-full object-cover hover:scale-105 transition-transform" />
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <form onSubmit={submitReview} className="rounded-xl bg-[#FAF7F3] dark:bg-[#202522] border border-[#EFE9E2] dark:border-[#2D3830] p-3 sm:rounded-2xl sm:p-5 space-y-2 sm:space-y-3">
        <div>
          <h4 className="font-bold text-sm text-[#1F2421] dark:text-white">{isArabic ? 'أضف تقييمك' : 'Write a review'}</h4>
          <p className="text-[11px] text-[#7E8580] dark:text-[#9AA39C] mt-1">{isArabic ? 'لا تحتاج إلى إنشاء حساب أو تسجيل الدخول.' : 'No account or sign-in required.'}</p>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#555C57] dark:text-[#B8C0BA] mb-2">{isArabic ? 'تقييمك' : 'Your rating'}</label>
          <div className="flex items-center gap-1" dir="ltr">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" onClick={() => setRating(star)} aria-label={star + ' stars'} className="p-1 rounded-lg">
                <Star className={'w-5 h-5 sm:w-7 sm:h-7 transition-colors ' + (star <= rating ? 'fill-[#D69A28] text-[#D69A28]' : 'text-[#C9C2B8]')} />
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="review-customer-name" className="block text-xs font-semibold text-[#555C57] dark:text-[#B8C0BA] mb-1.5">{isArabic ? 'اسمك' : 'Your name'}</label>
            <input id="review-customer-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required autoComplete="name"
              placeholder={isArabic ? 'اكتب اسمك' : 'Enter your name'}
              className="w-full min-w-0 rounded-lg border border-[#E5DDD4] dark:border-[#354139] bg-white dark:bg-[#161917] px-2.5 py-2 text-xs text-[#1F2421] dark:text-white outline-none focus:border-[#C74169] sm:rounded-xl sm:px-3 sm:py-2.5 sm:text-sm" />
          </div>
          <div>
            <label htmlFor="review-comment" className="block text-xs font-semibold text-[#555C57] dark:text-[#B8C0BA] mb-1.5">{isArabic ? 'تعليقك (اختياري)' : 'Comment (optional)'}</label>
            <textarea id="review-comment" value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1200} rows={2}
              placeholder={isArabic ? 'شاركنا تجربتك مع المنتج...' : 'Share your experience...'}
              className="w-full min-w-0 resize-y rounded-lg border border-[#E5DDD4] dark:border-[#354139] bg-white dark:bg-[#161917] px-2.5 py-2 text-xs text-[#1F2421] dark:text-white outline-none focus:border-[#C74169] sm:rounded-xl sm:px-3 sm:py-2.5 sm:text-sm" />
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        {message && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{message}</p>}
        <button type="submit" disabled={submitting} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#1F2421] dark:bg-[#C74169] text-white px-4 py-2 text-[11px] font-bold disabled:opacity-60 hover:bg-[#C74169] dark:hover:bg-[#A92F53] transition-colors sm:min-h-11 sm:rounded-xl sm:px-5 sm:py-3 sm:text-xs">
          {submitting && <LoaderCircle className="w-4 h-4 animate-spin" />}{isArabic ? 'إرسال التقييم' : 'Submit review'}
        </button>
        <p className="text-[10px] text-[#8C938E] dark:text-[#8D9690]">{isArabic ? 'سيظهر تقييمك بعد مراجعته والموافقة عليه من إدارة المتجر.' : 'Your review will appear after store-admin approval.'}</p>
      </form>

      {selectedImage && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] bg-black/85 flex items-center justify-center p-4" onClick={() => setSelectedImage(null)}>
          <button type="button" aria-label="Close image" onClick={() => setSelectedImage(null)} className="absolute top-4 end-4 rounded-full bg-white/15 text-white p-2"><X className="w-6 h-6" /></button>
          <img src={selectedImage} alt="" onClick={(event) => event.stopPropagation()} className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl" />
        </div>
      )}
    </section>
  );
};

export default ProductReviews;
