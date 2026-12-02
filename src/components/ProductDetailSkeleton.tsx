import React from 'react';
import type { Language } from '../utils/i18n.ts';

interface ProductDetailSkeletonProps {
  language: Language;
}

const Placeholder: React.FC<{ className: string }> = ({ className }) => (
  <span aria-hidden="true" className={`block animate-pulse rounded-full bg-[#EEE5E1] dark:bg-[#2D352F] ${className}`} />
);

export const ProductDetailSkeleton: React.FC<ProductDetailSkeletonProps> = ({ language }) => {
  const isArabic = language === 'ar';

  return (
    <div className="product-detail-modal-backdrop" role="presentation">
      <main
        className="product-detail-page product-detail-skeleton-page"
        dir={isArabic ? 'rtl' : 'ltr'}
        role="status"
        aria-live="polite"
        aria-label={isArabic ? 'جاري تحميل التفاصيل' : 'Loading details'}
      >
        <header className="product-detail-header">
          <Placeholder className="h-9 w-9 rounded-full" />
          <Placeholder className="h-9 w-9 rounded-full justify-self-end" />
        </header>

        <section className="product-detail-layout product-detail-skeleton-layout">
          <aside className="product-detail-gallery product-detail-skeleton-gallery">
            <div className="product-detail-photo product-detail-skeleton-photo">
              <div className="h-full w-full animate-pulse rounded-[inherit] bg-[#F0E7E3] dark:bg-[#252D28]" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-12 w-12 animate-pulse rounded-full border border-white/70 bg-white/35 dark:border-white/10 dark:bg-white/5" />
              </div>
            </div>

            <div className="product-detail-thumbnails product-detail-skeleton-thumbnails">
              {Array.from({ length: 4 }, (_, index) => (
                <Placeholder key={index} className="h-11 w-11 shrink-0 rounded-xl" />
              ))}
            </div>

            <div className="product-detail-guarantee">
              <Placeholder className="h-3 w-2/3" />
            </div>
          </aside>

          <section className="product-detail-content product-detail-skeleton-content">
            <div className="product-detail-copy product-detail-skeleton-copy">
              <p className="text-xs font-semibold text-[#A65370] dark:text-[#E9A1B7]">
                {isArabic ? 'جاري تحميل التفاصيل...' : 'Loading details...'}
              </p>

              <div className="flex items-center justify-between gap-3">
                <Placeholder className="h-6 w-1/3" />
                <Placeholder className="h-3 w-1/4" />
              </div>

              <div className="space-y-2">
                <Placeholder className="h-7 w-4/5 rounded-lg" />
                <Placeholder className="h-7 w-3/5 rounded-lg" />
              </div>

              <div className="space-y-2">
                <Placeholder className="h-3 w-full" />
                <Placeholder className="h-3 w-5/6" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="space-y-3 rounded-xl border border-[#EEE5E1] bg-white/70 p-3 dark:border-[#2D352F] dark:bg-[#191F1B]">
                    <Placeholder className="h-3 w-2/3" />
                    <Placeholder className="h-5 w-4/5 rounded-md" />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <Placeholder className="h-3 w-1/3" />
                <div className="flex flex-wrap gap-2">
                  <Placeholder className="h-9 w-20 rounded-xl" />
                  <Placeholder className="h-9 w-24 rounded-xl" />
                  <Placeholder className="h-9 w-16 rounded-xl" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <Placeholder className="h-4 w-1/4" />
                <Placeholder className="h-9 w-28 rounded-full" />
              </div>
            </div>

            <footer className="product-detail-buybar product-detail-skeleton-buybar">
              <Placeholder className="h-11 w-full rounded-xl" />
              <Placeholder className="mx-auto mt-2 h-3 w-2/3" />
            </footer>
          </section>
        </section>
      </main>
    </div>
  );
};

export default ProductDetailSkeleton;
