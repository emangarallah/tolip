import React from 'react';
import { motion } from 'motion/react';
import { Heart, MessageCircle, Eye, Sparkles } from 'lucide-react';
import type { Product } from '../types/store.ts';
import { Language, translations } from '../utils/i18n.ts';
import { getRegionalPrices } from '../utils/regional-prices.ts';

interface ProductCardProps {
  product: Product;
  isFavorite: boolean;
  language: Language;
  onToggleFavorite: (product: Product) => void;
  onViewDetails: (product: Product) => void;
  onOrder: (product: Product) => void;
}

// Keep price digits Western (0–9) even when the storefront language is Arabic.
const formatPrice = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isFavorite,
  language,
  onToggleFavorite,
  onViewDetails,
  onOrder,
}) => {
  const t = translations[language];

  const hasVariants = product.variants.length > 1;
  const hasDiscount = product.variants.some((variant) =>
    getRegionalPrices(variant).some(
      (price) => price.originalValue != null && price.originalValue > price.value
    )
  );
  const isAvailable = product.variants.some((variant) => variant.stock > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.99, transition: { duration: 0.16, ease: 'easeOut' } }}
      transition={{ duration: 0.32, ease: 'easeOut' }}
      className="tolip-product-card group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[#EEE7E0] bg-white text-start shadow-sm transition-all duration-300 hover:border-[#DCCBC0] hover:shadow-xl dark:border-[#2A302C] dark:bg-[#181C19] dark:hover:border-[#465149]"
    >
      {/* Product image and floating controls */}
      <div
        className="relative aspect-square w-full cursor-pointer overflow-hidden bg-[#F8F4EF] dark:bg-[#202522]"
        onClick={() => onViewDetails(product)}
      >
        <motion.img
          src={product.images[0] || '/src/assets/images/product_skincare_cream_1795590418002.jpg'}
          alt={product.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          transition={{ duration: 0.55, ease: 'easeOut' }}
          onError={(event) => {
            (event.target as HTMLImageElement).style.display = 'none';
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-black/5" />

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite(product);
          }}
          aria-label={isFavorite ? t.favorites : t.favorites}
          aria-pressed={isFavorite}
          className={`absolute start-2 top-2 z-10 grid h-8 w-8 place-items-center sm:start-3 sm:top-3 sm:h-10 sm:w-10 rounded-full shadow-md backdrop-blur-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] ${
            isFavorite
              ? 'bg-[#FFF0F4]/95 text-[#C74169] dark:bg-[#2A161E]/95 dark:text-[#E97898]'
              : 'bg-white/90 text-[#606862] hover:bg-white hover:text-[#C74169] dark:bg-[#171B19]/85 dark:text-[#D0D6D1] dark:hover:bg-[#202522]'
          }`}
        >
          <Heart className={`h-4 w-4 sm:h-[18px] sm:w-[18px] ${isFavorite ? 'fill-current' : ''}`} />
        </button>

        <div className="absolute end-3 top-3 z-10 flex flex-col items-end gap-1.5">
          {hasDiscount && (
            <span className="rounded-full bg-[#C74169] px-3 py-1 text-[10px] font-extrabold text-white shadow-md">
              {t.specialDiscount}
            </span>
          )}
          {product.isBestSeller && !hasDiscount && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#356B49] px-3 py-1 text-[10px] font-extrabold text-white shadow-md">
              <Sparkles className="h-3 w-3" />
              {t.mostRequested}
            </span>
          )}
        </div>

      </div>

      {/* Product information */}
      <div className="flex flex-1 flex-col p-2.5 min-[420px]:p-3 sm:p-4 lg:p-5">
        <div className="mb-2 sm:mb-3 flex items-center justify-between gap-1.5 sm:gap-2">
          <span className="min-w-0 truncate rounded-full bg-[#F7F2ED] px-2 py-1 text-[9px] sm:px-2.5 sm:text-[10px] font-semibold text-[#806C60] dark:bg-[#252B27] dark:text-[#B9C2BB]">
            {product.categoryName}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 text-[9px] sm:text-[10px] font-bold ${
              isAvailable
                ? 'text-[#2D7144] dark:text-[#5BD681]'
                : 'text-[#C43F49] dark:text-[#F07A80]'
            }`}
          >
            <span className={`h-1 w-1 sm:h-1.5 sm:w-1.5 rounded-full ${isAvailable ? 'bg-current' : 'bg-current'}`} />
            {isAvailable ? t.inStock : t.outOfStock}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onViewDetails(product)}
          className="product-card-title line-clamp-1 text-start text-[11px] min-[420px]:text-xs sm:text-[15px] font-bold leading-5 sm:leading-6 text-[#202521] transition-colors hover:text-[#C74169] focus-visible:outline-none focus-visible:text-[#C74169] dark:text-white dark:hover:text-[#E97898]"
        >
          {product.name}
        </button>

        <p className="mt-1 line-clamp-2 min-h-8 text-[11px] leading-4 sm:mt-1.5 sm:min-h-10 sm:text-xs sm:leading-5 text-[#747C76] dark:text-[#A0AAA2]">
          {product.description}
        </p>

        {hasVariants && (
          <p className="mt-1.5 sm:mt-2 text-[9px] sm:text-[10px] font-medium text-[#8A928C] dark:text-[#8D9890]">
            {t.availableVariants.replace('{count}', String(product.variants.length))}
          </p>
        )}

        {/* Regional prices */}
        <div className="mt-auto space-y-2 pt-3 sm:space-y-3 sm:pt-4">
          <div className="border-t border-[#F0EBE6] pt-2.5 sm:pt-3 dark:border-[#2B332E]">
            {product.variants.map((variant) => {
              const regionalPrices = getRegionalPrices(variant);

              return (
                <div key={variant.id} className="space-y-2">
                  {hasVariants && (
                    <p className="text-[11px] font-bold text-[#555F58] dark:text-[#C0C9C2]">
                      {variant.name}
                    </p>
                  )}

                  {regionalPrices.length > 0 ? (
                    <div className="tolip-product-price-grid grid grid-cols-3 gap-1 sm:gap-2">
                      {regionalPrices.map(({ label, value, originalValue }) => (
                        <div
                          key={label}
                          className="flex min-w-0 flex-col items-center justify-center rounded-lg sm:rounded-xl border border-[#EEE8E1] bg-[#FAF8F5] px-1 py-1.5 sm:px-1.5 sm:py-2 dark:border-[#303A33] dark:bg-[#202622]"
                        >
                          <span className="mb-1 text-[8px] sm:text-[9px] font-bold text-[#858D87] dark:text-[#A0AAA2]">
                            {label}
                          </span>
                          {originalValue != null && (
                            <span className="text-[9px] sm:text-[10px] font-medium leading-none text-[#9A9F9B] line-through tabular-nums">
                              {formatPrice(originalValue)}
                            </span>
                          )}
                          <span
                            dir="ltr"
                            className={`product-card-price mt-0.5 max-w-full whitespace-nowrap text-[11px] sm:text-sm font-black tracking-tight tabular-nums sm:text-[15px] ${
                              originalValue != null
                                ? 'text-[#C74169] dark:text-[#F07898]'
                                : 'text-[#202521] dark:text-white'
                            }`}
                          >
                            {formatPrice(value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl bg-[#FAF6F2] px-3 py-2 text-center text-xs font-semibold text-[#8C4A5E] dark:bg-[#25201F] dark:text-[#E97898]">
                      {t.contactForPrice}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-1.5 sm:gap-2 lg:grid-cols-1">
            <motion.button
              type="button"
              onClick={() => onOrder(product)}
              disabled={!isAvailable}
              whileTap={isAvailable ? { scale: 0.96 } : undefined}
              whileHover={isAvailable ? { y: -1 } : undefined}
              transition={{ type: 'spring', stiffness: 420, damping: 25 }}
              className={`product-card-action flex min-h-9 min-w-0 overflow-hidden items-center justify-center gap-1 rounded-full px-1.5 py-1.5 text-[9px] min-[420px]:text-[10px] sm:min-h-10 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs font-semibold leading-tight transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                isAvailable
                  ? 'bg-[#25C96A] text-white shadow-[0_2px_8px_rgba(37,201,106,0.16)] hover:bg-[#20BA57] hover:shadow-[0_4px_12px_rgba(37,201,106,0.22)] focus-visible:ring-[#25D366] dark:focus-visible:ring-offset-[#181C19]'
                  : 'cursor-not-allowed bg-[#F0F1EF] text-[#A3AAA4] dark:bg-[#252B27] dark:text-[#69736B]'
              }`}
            >
              <MessageCircle className="h-2.5 w-2.5 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="truncate">{language === 'ar' ? 'اطلب الآن' : 'Order now'}</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={() => onViewDetails(product)}
              whileTap={{ scale: 0.96 }}
              whileHover={{ y: -1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 25 }}
              className="product-card-action product-card-details-button flex min-h-10 min-w-0 w-full overflow-hidden lg:overflow-visible flex-row items-center justify-center gap-1.5 rounded-full border border-[#E8C7D1] bg-white px-1 py-1.5 text-[9px] min-[420px]:text-[10px] sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs font-semibold leading-tight text-[#A33F60] shadow-[0_2px_8px_rgba(163,63,96,0.07)] transition-colors duration-200 hover:border-[#D99AAF] hover:bg-[#FFF7F9] hover:shadow-[0_4px_12px_rgba(163,63,96,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] focus-visible:ring-offset-2 dark:border-[#69404D] dark:bg-[#2A1C22] dark:text-[#F095B0] dark:hover:bg-[#35212A] dark:focus-visible:ring-offset-[#181C19]"
            >
              <Eye className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="min-w-0 max-w-full whitespace-nowrap overflow-hidden text-ellipsis text-center leading-[1.15] lg:min-w-max lg:max-w-none lg:shrink-0 lg:overflow-visible lg:text-clip">{t.viewDetails}</span>
            </motion.button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
