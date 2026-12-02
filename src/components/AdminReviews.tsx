import React, { useEffect, useState } from 'react';
import { AdminTabSkeleton } from './AdminTabSkeleton.tsx';
import { Check, ImagePlus, LoaderCircle, Star, Trash2, Upload, X, EyeOff } from 'lucide-react';
import type { Product, ProductReview, ProductReviewStatus } from '../types/store.ts';

interface AdminReviewsProps {
  token: string;
}

const MAX_IMAGES = 6;
const STATUS_LABELS: Record<ProductReviewStatus, string> = {
  pending: 'بانتظار الموافقة',
  approved: 'منشور',
  rejected: 'مرفوض',
};

async function readApiResponse(response: Response): Promise<any> {
  const body = await response.text();
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    const message = response.status === 404
      ? 'مسار نشر التقييم غير موجود على الخادم (404).'
      : `استجابة الخادم غير صالحة (HTTP ${response.status}).`;
    throw new Error(message);
  }
}

export const AdminReviews: React.FC<AdminReviewsProps> = ({ token }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [productId, setProductId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [customerConsent, setCustomerConsent] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const headers = () => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const responses = await Promise.all([
        fetch('/api/reviews', { headers: headers(), cache: 'no-store' }),
        fetch('/api/products?includeInactive=true', { headers: headers(), cache: 'no-store' }),
      ]);
      if (responses[0].status === 401 || responses[1].status === 401) throw new Error('انتهت جلسة الأدمن. يرجى تسجيل الدخول مجددًا.');
      if (!responses[0].ok || !responses[1].ok) throw new Error('تعذر تحميل بيانات التقييمات.');
      const data = await Promise.all([responses[0].json(), responses[1].json()]);
      setReviews(Array.isArray(data[0]) ? data[0] : []);
      setProducts(Array.isArray(data[1]) ? data[1] : []);
      if (!productId && Array.isArray(data[1]) && data[1][0]) setProductId(data[1][0].id);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل التقييمات.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadData(); }, [token]);

  const uploadImage = async (file: File): Promise<string> => {
    let uploadBlob: Blob = file;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      throw new Error('اختر صورة بصيغة JPG أو PNG أو WEBP أو GIF.');
    }
    if ((file.type === 'image/jpeg' || file.type === 'image/png') && typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d', { alpha: true });
        if (!context) throw new Error('تعذر تجهيز الصورة.');
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const optimized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
        if (optimized && optimized.type === 'image/webp' && optimized.size < file.size) uploadBlob = optimized;
      } catch (optimizationError) {
        console.warn('Review image optimization skipped.', optimizationError);
      }
    }
    if (uploadBlob.size > 8 * 1024 * 1024) throw new Error('حجم الصورة يتجاوز 8 ميجابايت بعد الضغط.');
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تعذرت قراءة الصورة.'));
      reader.onerror = () => reject(new Error('تعذرت قراءة الصورة.'));
      reader.readAsDataURL(uploadBlob);
    });
    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ base64Data, filename: file.name }),
    });
    const data = await response.json();
    if (!response.ok || !data.url) throw new Error(data.error || 'فشل رفع الصورة.');
    return data.url as string;
  };

  const handleImageSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if (images.length + files.length > MAX_IMAGES) {
      setError('يمكن إرفاق 6 صور كحد أقصى لكل تقييم.');
      return;
    }
    setError('');
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) uploaded.push(await uploadImage(file));
      setImages((current) => current.concat(uploaded));
      setNotice('تم رفع الصور بنجاح.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الصور.');
    } finally {
      setUploading(false);
    }
  };

  const addReview = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!productId || !customerName.trim()) {
      setError('اختر المنتج واكتب اسم العميل.');
      return;
    }
    if (!customerConsent) {
      setError('يرجى تأكيد موافقة العميل على نشر اسمه وصور التقييم.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/reviews/admin', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ productId, customerName: customerName.trim(), rating, comment: comment.trim(), images, customerConsent: true }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error || 'تعذرت إضافة التقييم.');
      setCustomerName('');
      setRating(5);
      setComment('');
      setImages([]);
      setCustomerConsent(false);
      setNotice('تمت إضافة التقييم ونشره في صفحة المنتج.');
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذرت إضافة التقييم.');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (review: ProductReview, status: ProductReviewStatus) => {
    setBusyReviewId(review.id);
    setError('');
    try {
      const response = await fetch('/api/reviews/' + encodeURIComponent(review.id) + '/status', {
        method: 'PATCH', headers: headers(), body: JSON.stringify({ status }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error || 'تعذر تحديث حالة التقييم.');
      setReviews((current) => current.map((item) => item.id === review.id ? data : item));
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'تعذر تحديث حالة التقييم.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const deleteReview = async (review: ProductReview) => {
    if (!window.confirm('هل تريد حذف هذا التقييم نهائيًا؟')) return;
    setBusyReviewId(review.id);
    setError('');
    try {
      const response = await fetch('/api/reviews/' + encodeURIComponent(review.id), { method: 'DELETE', headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر حذف التقييم.');
      setReviews((current) => current.filter((item) => item.id !== review.id));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'تعذر حذف التقييم.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const productName = (id: string) => products.find((product) => product.id === id)?.name || 'منتج غير معروف';
  const statusStyle: Record<ProductReviewStatus, string> = {
    pending: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    approved: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    rejected: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  };

  if (loading) return <AdminTabSkeleton variant="reviews" />;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#1F2421] dark:text-white">تقييمات المنتجات</h3>
          <p className="text-xs text-[#7E8580] dark:text-[#9AA39C] mt-1">إدارة تقييمات العملاء وإضافة صور المحادثات بعد أخذ موافقتهم.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E5DDD4] dark:border-[#354139] px-3 py-2.5 text-xs font-bold text-[#555C57] dark:text-[#D1D8D3] disabled:opacity-50">
          <LoaderCircle className={'w-4 h-4 ' + (loading ? 'animate-spin' : '')} /> تحديث
        </button>
      </div>

      <form onSubmit={addReview} className="rounded-2xl border border-[#EFE9E2] dark:border-[#2D3830] bg-white dark:bg-[#191D1A] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2"><ImagePlus className="w-5 h-5 text-[#C74169]" /><h4 className="font-bold text-sm text-[#1F2421] dark:text-white">إضافة تقييم من محادثة عميل</h4></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[#555C57] dark:text-[#B8C0BA]">المنتج</label>
            <select value={productId} onChange={(event) => setProductId(event.target.value)} required
              className="w-full min-w-0 rounded-xl border border-[#E5DDD4] dark:border-[#354139] bg-white dark:bg-[#161917] px-3 py-3 text-sm text-[#1F2421] dark:text-white">
              <option value="">اختر المنتج</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[#555C57] dark:text-[#B8C0BA]">اسم العميل</label>
            <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required maxLength={60} placeholder="اسم العميل كما وافق على نشره"
              className="w-full min-w-0 rounded-xl border border-[#E5DDD4] dark:border-[#354139] bg-white dark:bg-[#161917] px-3 py-3 text-sm text-[#1F2421] dark:text-white" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-2 text-[#555C57] dark:text-[#B8C0BA]">التقييم</label>
          <div className="flex items-center gap-1" dir="ltr">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" onClick={() => setRating(star)} aria-label={star + ' stars'} className="p-1 rounded-lg">
                <Star className={'w-7 h-7 ' + (star <= rating ? 'fill-[#D69A28] text-[#D69A28]' : 'text-[#C9C2B8]')} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-[#555C57] dark:text-[#B8C0BA]">رأي العميل</label>
          <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1200} rows={3}
            placeholder="اكتب تعليق العميل أو انقله من محادثة واتساب..."
            className="w-full min-w-0 resize-y rounded-xl border border-[#E5DDD4] dark:border-[#354139] bg-white dark:bg-[#161917] px-3 py-3 text-sm text-[#1F2421] dark:text-white" />
        </div>
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#555C57] dark:text-[#B8C0BA]">صور التقييم (حتى 6 صور)</label>
              <p className="text-[10px] text-[#8C938E] mt-1">تُضغط الصور عند الحاجة وتُرفع إلى مخزن الصور الحالي في المتجر.</p>
            </div>
            <label className={'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ' + (uploading || images.length >= MAX_IMAGES ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-[#FAF0F3] text-[#A92F53] dark:bg-[#2A161E] dark:text-[#F29AB2] cursor-pointer')}>
              {uploading ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'جارٍ رفع الصور...' : 'اختيار صور'}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple disabled={uploading || images.length >= MAX_IMAGES}
                onChange={handleImageSelection} className="sr-only" />
            </label>
          </div>
          {images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {images.map((image, index) => (
                <div key={image} className="relative aspect-square rounded-xl overflow-hidden border border-[#EFE9E2] dark:border-[#354139]">
                  <img src={image} alt={'Review upload ' + (index + 1)} className="w-full h-full object-cover" />
                  <button type="button" onClick={() => setImages((current) => current.filter((item) => item !== image))}
                    aria-label="Remove image" className="absolute top-1 end-1 rounded-full p-1.5 bg-black/65 text-white"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}
          <p className="text-[10px] text-[#8C938E]">الحد الأقصى لكل صورة 8 ميجابايت بعد الضغط.</p>
        </div>
        <label className="flex items-start gap-2.5 text-xs text-[#555C57] dark:text-[#B8C0BA] leading-6">
          <input type="checkbox" checked={customerConsent} onChange={(event) => setCustomerConsent(event.target.checked)} className="mt-1 accent-[#C74169]" />
          <span>أؤكد أن العميل وافق على نشر اسمه ومحتوى التقييم والصور المرفقة، وأنني أخفيت رقم الهاتف وأي بيانات خاصة من لقطات الشاشة.</span>
        </label>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        {notice && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{notice}</p>}
        <button type="submit" disabled={saving || uploading || !customerConsent}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C74169] hover:bg-[#A92F53] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">
          {saving ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} إضافة ونشر التقييم
        </button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-sm text-[#1F2421] dark:text-white">جميع التقييمات ({reviews.length})</h4>
          <span className="text-[10px] text-[#8C938E]">تقييمات العملاء وتقييمات الأدمن</span>
        </div>
        {loading ? (
          <div className="flex justify-center py-8"><LoaderCircle className="w-5 h-5 animate-spin text-[#C74169]" /></div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl bg-[#FAF7F3] dark:bg-[#202522] p-6 text-center text-sm text-[#7E8580]">لا توجد تقييمات حتى الآن.</div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {reviews.map((review) => (
              <article key={review.id} className="min-w-0 rounded-2xl border border-[#EFE9E2] dark:border-[#2D3830] bg-white dark:bg-[#191D1A] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h5 className="font-bold text-sm text-[#1F2421] dark:text-white truncate">{review.customerName}</h5>
                    <p className="text-[10px] text-[#8C938E] mt-1">{productName(review.productId)} · {review.source === 'admin' ? 'أضافه الأدمن' : 'أرسله العميل'}</p>
                  </div>
                  <span className={'shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ' + statusStyle[review.status]}>{STATUS_LABELS[review.status]}</span>
                </div>
                <div className="flex items-center gap-1 text-[#D69A28]">
                  {[1, 2, 3, 4, 5].map((star) => <Star key={star} className={'w-3.5 h-3.5 ' + (star <= review.rating ? 'fill-current' : '')} />)}
                </div>
                {review.comment && <p className="text-xs leading-6 text-[#555C57] dark:text-[#B8C0BA] whitespace-pre-wrap break-words">{review.comment}</p>}
                {review.images && review.images.length > 0 && (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {review.images.map((image) => (
                      <button key={image} type="button" onClick={() => setSelectedImage(image)} className="aspect-square rounded-lg overflow-hidden border border-[#EFE9E2] dark:border-[#354139]">
                        <img src={image} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-[#F0EBE6] dark:border-[#2D3830] pt-3">
                  {review.status !== 'approved' && (
                    <button type="button" disabled={busyReviewId === review.id} onClick={() => void updateStatus(review, 'approved')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-3 py-2 text-[10px] font-bold disabled:opacity-50"><Check className="w-3.5 h-3.5" /> موافقة ونشر</button>
                  )}
                  {review.status !== 'rejected' && (
                    <button type="button" disabled={busyReviewId === review.id} onClick={() => void updateStatus(review, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-3 py-2 text-[10px] font-bold disabled:opacity-50"><EyeOff className="w-3.5 h-3.5" /> إخفاء</button>
                  )}
                  <button type="button" disabled={busyReviewId === review.id} onClick={() => void deleteReview(review)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 px-3 py-2 text-[10px] font-bold disabled:opacity-50"><Trash2 className="w-3.5 h-3.5" /> حذف</button>
                  {busyReviewId === review.id && <LoaderCircle className="w-4 h-4 animate-spin text-[#C74169]" />}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {selectedImage && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] bg-black/85 flex items-center justify-center p-4" onClick={() => setSelectedImage(null)}>
          <button type="button" aria-label="إغلاق الصورة" onClick={() => setSelectedImage(null)} className="absolute top-4 end-4 rounded-full bg-white/15 text-white p-2"><X className="w-6 h-6" /></button>
          <img src={selectedImage} alt="" onClick={(event) => event.stopPropagation()} className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};
