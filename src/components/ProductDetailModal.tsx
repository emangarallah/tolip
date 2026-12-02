import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Heart,
  MessageCircle,
  Plus,
  Minus,
  Check,
  Sparkles,
  ShieldCheck,
  PackageCheck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Product, ProductVariant } from '../types/store.ts';
import { Language, translations } from '../utils/i18n.ts';
import { getRegionalPrices } from '../utils/regional-prices.ts';
import ProductReviews from './ProductReviews.tsx';

const formatPrice = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);

interface ProductDetailModalProps {
  product: Product | null;
  similarProducts: Product[];
  isFavorite: boolean;
  language: Language;
  onClose: () => void;
  onToggleFavorite: (product: Product) => void;
  onOrder: (product: Product, variantId: string, quantity: number) => void;
  onSelectSimilarProduct: (product: Product) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  similarProducts,
  isFavorite,
  language,
  onClose,
  onToggleFavorite,
  onOrder,
  onSelectSimilarProduct,
}) => {
  const t = translations[language];
  const isArabic = language === 'ar';
  const modalScrollRef = useRef<HTMLDivElement>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product?.variants[0]?.id || ''
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [selectedImageIdx, setSelectedImageIdx] = useState<number>(0);
  const [mobileSection, setMobileSection] = useState<'product' | 'reviews' | 'similar'>('product');

  useEffect(() => {
    if (!product) return;
    setSelectedVariantId(product.variants[0]?.id || '');
    setQuantity(1);
    setSelectedImageIdx(0);
    setMobileSection('product');
    modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [product?.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const selectedVariant: ProductVariant | undefined =
    product?.variants.find((variant) => variant.id === selectedVariantId) || product?.variants[0];
  const selectedRegionalPrices = getRegionalPrices(selectedVariant);
  const galleryImages = product?.images?.filter(Boolean) ?? [];
  const activeImage =
    galleryImages[selectedImageIdx] || galleryImages[0] || '/images/tolip-logo.png';
  const canOrder = Boolean(product?.inStock && selectedVariant && selectedVariant.stock > 0);
  const maxQuantity = Math.max(1, Math.min(selectedVariant?.stock || 1, 99));
  const canIncreaseQuantity = quantity < maxQuantity;

  const handleWhatsAppOrder = () => {
    if (!product || !selectedVariant || !canOrder) return;
    onOrder(product, selectedVariant.id, quantity);
  };

  if (!product) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-hidden bg-[#171311]/70 p-0 backdrop-blur-md sm:items-center sm:overflow-y-auto sm:p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-detail-title"
        className="relative flex h-[100dvh] max-h-[100dvh] w-full max-w-6xl flex-col overflow-hidden rounded-none border border-white/70 bg-[#FFFEFC] text-start shadow-[0_28px_100px_rgba(20,12,10,0.32)] dark:border-[#303833] dark:bg-[#151A17] sm:my-auto sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-[2rem]"
      >
        {/* A compact, persistent header keeps the close action easy to reach. */}
        <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between border-b border-[#F0E8E4] bg-[#FFFEFC]/95 px-3 py-2 backdrop-blur-xl dark:border-[#2B332E] dark:bg-[#151A17]/95 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#FFF0F4] text-[#C74169] sm:h-9 sm:w-9 sm:rounded-2xl dark:bg-[#2A161E] dark:text-[#E97898]">
              <Sparkles className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-[#27211F] dark:text-white">
                {isArabic ? 'تفاصيل المنتج' : 'Product details'}
              </p>
              <p className="text-[10px] font-medium text-[#8A817C] dark:text-[#9DA8A0]">
                {isArabic ? 'تجربة تسوق من توليب' : 'The Tulip shopping experience'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isArabic ? 'إغلاق تفاصيل المنتج' : 'Close product details'}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border sm:h-10 sm:w-10 border-[#EEE7E2] bg-white text-[#5D5550] shadow-sm transition hover:border-[#E7B9C8] hover:bg-[#FFF3F6] hover:text-[#C74169] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] dark:border-[#343D37] dark:bg-[#202722] dark:text-[#D5DDD7] dark:hover:bg-[#2A2024] dark:hover:text-[#F18EAC]"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <nav aria-label={isArabic ? 'أقسام تفاصيل المنتج' : 'Product detail sections'} className="flex shrink-0 items-center gap-1 border-b border-[#F0E8E4] bg-[#FFFEFC] px-2 py-1.5 dark:border-[#2B332E] dark:bg-[#151A17] sm:hidden">
          <button type="button" onClick={() => setMobileSection('product')} aria-pressed={mobileSection === 'product'} className={mobileSection === 'product' ? 'min-h-8 flex-1 rounded-lg bg-[#C74169] px-2 text-[10px] font-bold text-white' : 'min-h-8 flex-1 rounded-lg px-2 text-[10px] font-bold text-[#746A64] dark:text-[#B7C0B9]'}>{isArabic ? 'المنتج' : 'Product'}</button>
          <button type="button" onClick={() => setMobileSection('reviews')} aria-pressed={mobileSection === 'reviews'} className={mobileSection === 'reviews' ? 'min-h-8 flex-1 rounded-lg bg-[#C74169] px-2 text-[10px] font-bold text-white' : 'min-h-8 flex-1 rounded-lg px-2 text-[10px] font-bold text-[#746A64] dark:text-[#B7C0B9]'}>{isArabic ? 'التقييمات' : 'Reviews'}</button>
          {similarProducts.length > 0 && <button type="button" onClick={() => setMobileSection('similar')} aria-pressed={mobileSection === 'similar'} className={mobileSection === 'similar' ? 'min-h-8 flex-1 rounded-lg bg-[#C74169] px-2 text-[10px] font-bold text-white' : 'min-h-8 flex-1 rounded-lg px-2 text-[10px] font-bold text-[#746A64] dark:text-[#B7C0B9]'}>{isArabic ? 'منتجات مشابهة' : 'Similar'}</button>}
        </nav>

        <div
          ref={modalScrollRef}
          className="min-h-0 flex-1 overflow-hidden overscroll-contain sm:overflow-y-auto"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className={mobileSection === 'product' ? 'grid h-full min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:h-auto sm:min-h-0 sm:grid-cols-1 lg:grid-cols-2' : 'hidden sm:grid sm:grid-cols-1 lg:grid-cols-2'}>
            {/* Product gallery */}
            <div className="min-h-0 min-w-0 overflow-hidden border-b border-[#F0E8E4] bg-[radial-gradient(ellipse_at_top,_#FFF7F4_0%,_#F8F3EE_72%)] p-1.5 dark:border-[#2B332E] dark:bg-[radial-gradient(ellipse_at_top,_#202722_0%,_#171C19_72%)] sm:overflow-visible sm:p-6 lg:border-b-0 lg:border-e lg:p-8">
              <div className="relative mx-auto max-w-[600px]">
                <div className="grid grid-cols-2 gap-1.5 sm:hidden">
                  {(galleryImages.length > 0 ? galleryImages.slice(0, 4) : ['/images/tolip-logo.png']).map((image, index) => (
                    <button key={'mobile-gallery-' + index} type="button" onClick={() => setSelectedImageIdx(index)} aria-label={isArabic ? 'عرض الصورة رقم ' + (index + 1) : 'Show image ' + (index + 1)} aria-pressed={selectedImageIdx === index} className={selectedImageIdx === index ? 'relative aspect-square min-w-0 overflow-hidden rounded-lg border border-[#C74169] bg-white ring-1 ring-[#C74169]/40 dark:border-[#E97898]' : 'relative aspect-square min-w-0 overflow-hidden rounded-lg border border-white/80 bg-white dark:border-[#303833] dark:bg-[#1D2420]'}>
                      <img src={image} alt={product.name} loading={index === 0 ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover object-center" onError={(event) => { (event.currentTarget as HTMLImageElement).src = '/images/tolip-logo.png'; }} />
                      {galleryImages.length > 4 && index === 3 && <span className="absolute inset-0 grid place-items-center bg-black/45 text-sm font-black text-white">+{galleryImages.length - 3}</span>}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => onToggleFavorite(product)} aria-label={isFavorite ? (isArabic ? 'إزالة من المفضلة' : 'Remove from favorites') : (isArabic ? 'إضافة إلى المفضلة' : 'Add to favorites')} aria-pressed={isFavorite} className={isFavorite ? 'absolute end-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full border border-white/70 bg-[#FFF0F4] text-[#C74169] shadow-md sm:hidden' : 'absolute end-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full border border-white/70 bg-white/90 text-[#655A55] shadow-md sm:hidden'}><Heart className={isFavorite ? 'h-4 w-4 fill-current' : 'h-4 w-4'} /></button>
                <div className="group relative mt-0 hidden aspect-square max-h-none overflow-hidden rounded-xl border border-white/80 bg-white/75 shadow-[0_8px_24px_rgba(77,53,43,0.07)] dark:border-[#303833] dark:bg-[#1D2420] sm:block sm:rounded-[1.75rem]">
                  <img
                    src={activeImage}
                    alt={product.name}
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    className="h-full w-full select-none object-cover object-center"
                    onError={(event) => {
                      (event.currentTarget as HTMLImageElement).src = '/images/tolip-logo.png';
                    }}
                  />
                  <div className="absolute start-3 top-3 flex items-center gap-1.5 rounded-full border border-white/70 bg-white/90 px-3 py-1.5 text-[10px] font-bold text-[#685A53] shadow-sm backdrop-blur dark:border-[#424B45] dark:bg-[#171D19]/90 dark:text-[#D2DBD4]">
                    <Sparkles className="h-3.5 w-3.5 text-[#C74169] dark:text-[#E97898]" />
                    {isArabic ? 'اختيار توليب' : 'Tulip selection'}
                  </div>
                  {galleryImages.length > 1 && (
                    <span className="absolute bottom-3 start-3 rounded-full bg-[#27211F]/70 px-3 py-1.5 text-[10px] font-semibold tabular-nums text-white backdrop-blur">
                      {selectedImageIdx + 1} / {galleryImages.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(product)}
                    aria-label={isFavorite ? (isArabic ? 'إزالة من المفضلة' : 'Remove from favorites') : (isArabic ? 'إضافة إلى المفضلة' : 'Add to favorites')}
                    aria-pressed={isFavorite}
                    className={`absolute end-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-white/70 shadow-lg backdrop-blur-md transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] ${
                      isFavorite
                        ? 'bg-[#FFF0F4] text-[#C74169] dark:bg-[#351D27] dark:text-[#F18EAC]'
                        : 'bg-white/90 text-[#655A55] hover:bg-white hover:text-[#C74169] dark:bg-[#171D19]/90 dark:text-[#E1E7E2] dark:hover:text-[#F18EAC]'
                    }`}
                  >
                    <Heart className={`h-5 w-5 ${isFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {galleryImages.length > 1 && (
                  <div className="mt-2 hidden gap-2 overflow-x-auto pb-1 sm:mt-3 sm:flex sm:gap-2.5 sm:pb-2" aria-label={isArabic ? 'صور المنتج' : 'Product images'}>
                    {galleryImages.map((image, index) => (
                      <button
                        key={`${image}-${index}`}
                        type="button"
                        onClick={() => setSelectedImageIdx(index)}
                        aria-label={isArabic ? `عرض الصورة رقم ${index + 1}` : `Show image ${index + 1}`}
                        aria-pressed={selectedImageIdx === index}
                        className={`h-9 w-9 shrink-0 overflow-hidden rounded-xl border-2 bg-white p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] dark:bg-[#202722] sm:h-[4.75rem] sm:w-[4.75rem] sm:rounded-2xl sm:p-1 ${
                          selectedImageIdx === index
                            ? 'border-[#C74169] shadow-md dark:border-[#E97898]'
                            : 'border-transparent opacity-75 hover:border-[#E8C5D0] hover:opacity-100 dark:hover:border-[#68404C]'
                        }`}
                      >
                        <img src={image} alt="" loading="lazy" className="h-full w-full rounded-xl object-contain" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-4 hidden items-start gap-3 rounded-2xl border border-[#EDE5DD] bg-white/75 p-3.5 dark:border-[#303833] dark:bg-[#1B211D] sm:mt-6 sm:flex sm:p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF5EE] text-[#3B6948] dark:bg-[#1E3325] dark:text-[#79C78E]">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#302923] dark:text-white">
                      {t.naturalGuarantee}
                    </p>
                    <p className="mt-1 text-[11px] leading-5 text-[#716A64] dark:text-[#A9B3AC]">
                      {t.naturalGuaranteeDesc}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Product information and purchase controls */}
            <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-[#FFFEFC] dark:bg-[#151A17]">
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2 sm:space-y-6 sm:overflow-visible sm:p-7 lg:p-8">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {product.categoryName && (
                      <span className="rounded-full bg-[#FFF0F4] px-2 py-1 text-[9px] font-bold sm:px-3 sm:py-1.5 sm:text-[10px] text-[#99465F] dark:bg-[#2A1C22] dark:text-[#F095B0]">
                        {product.categoryName}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold ${
                        canOrder
                          ? 'bg-[#EDF5EE] text-[#2D7144] dark:bg-[#1B3022] dark:text-[#81D497]'
                          : 'bg-[#FFF0F0] text-[#C43F49] dark:bg-[#351D20] dark:text-[#F28D93]'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${canOrder ? 'bg-current' : 'bg-current'}`} />
                      {canOrder ? t.readyToOrder : t.outOfStockNow}
                    </span>
                  </div>

                  <div>
                    <h1 id="product-detail-title" className="text-sm font-black leading-tight tracking-tight text-[#27211F] dark:text-white sm:text-3xl">
                      {product.name}
                    </h1>
                    {product.description && (
                      <p className="mt-1 line-clamp-2 text-[9px] leading-3.5 text-[#716963] dark:text-[#AAB4AD] sm:mt-2.5 sm:line-clamp-none sm:text-sm sm:leading-7 sm:text-[15px]">
                        {product.description}
                      </p>
                    )}
                  </div>
                </div>

                {product.variants.length > 0 && (
                  <section className="space-y-1.5 sm:space-y-3" aria-labelledby="product-variant-heading">
                    <div className="flex items-center justify-between gap-3">
                      <h2 id="product-variant-heading" className="text-sm font-extrabold text-[#302923] dark:text-white">
                        {t.selectSizeOrType}
                      </h2>
                      <span className="text-[10px] font-medium text-[#948A83] dark:text-[#909B93]">
                        {isArabic ? 'اختاري ما يناسبك' : 'Choose your option'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
                      {product.variants.map((variant) => {
                        const isSelected = selectedVariantId === variant.id;
                        const variantPrices = getRegionalPrices(variant);
                        const variantAvailable = variant.stock > 0;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => {
                              setSelectedVariantId(variant.id);
                              setQuantity(1);
                            }}
                            aria-pressed={isSelected}
                            className={`flex min-h-[4.25rem] min-w-0 flex-col items-stretch justify-center gap-1 rounded-xl border p-2 text-start transition-all sm:min-h-[5.5rem] sm:gap-2 sm:rounded-2xl sm:p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] ${
                              isSelected
                                ? 'border-[#C74169] bg-[#FFF5F7] shadow-[0_5px_18px_rgba(199,65,105,0.10)] dark:border-[#D96C8D] dark:bg-[#2B1E23]'
                                : 'border-[#EDE6E0] bg-white hover:border-[#D9B6C2] dark:border-[#343D37] dark:bg-[#1C231E] dark:hover:border-[#74505B]'
                            }`}
                          >
                            <span className="flex w-full items-center justify-between gap-2">
                              <span className="min-w-0 break-words text-[10px] font-extrabold text-[#342B27] dark:text-[#F2F5F2] sm:text-xs">
                                {variant.name}
                              </span>
                              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                                isSelected
                                  ? 'border-[#C74169] bg-[#C74169] text-white dark:border-[#E97898] dark:bg-[#E97898]'
                                  : 'border-[#D9D1CA] text-transparent dark:border-[#566159]'
                              }`}>
                                <Check className="h-3 w-3" />
                              </span>
                            </span>
                            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 sm:gap-x-2 sm:gap-y-1">
                              {variantPrices.length > 0 ? variantPrices.map(({ label, value }) => (
                                <span key={label} className="text-[9px] font-semibold text-[#786F69] dark:text-[#AEB8B0] sm:text-[10px]">
                                  {label} <b className="tabular-nums text-[#39312C] dark:text-[#F0F3F0]">{formatPrice(value)}</b>
                                </span>
                              )) : (
                                <span className="text-[10px] text-[#8C837D] dark:text-[#9BA69E]">{t.determinedAfterAgreement}</span>
                              )}
                              <span className={`ms-auto text-[10px] font-bold ${variantAvailable ? 'text-[#3B784B] dark:text-[#81D497]' : 'text-[#C43F49] dark:text-[#F28D93]'}`}>
                                {variantAvailable ? t.inStock : t.outOfStock}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                <section className="space-y-1.5 sm:space-y-3" aria-label={isArabic ? 'أسعار المنتج' : 'Product prices'}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-extrabold text-[#302923] dark:text-white">
                      {isArabic ? 'السعر حسب المنطقة' : 'Price by region'}
                    </h2>
                    {quantity > 1 && (
                      <span className="text-[10px] font-semibold text-[#8C817A] dark:text-[#A3ADA5]">
                        {isArabic ? 'الإجمالي للكمية المختارة' : 'Total for selected quantity'}
                      </span>
                    )}
                  </div>
                  {selectedRegionalPrices.length > 0 ? (
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {selectedRegionalPrices.map(({ label, value, originalValue }) => (
                        <div key={label} className="min-w-0 rounded-lg border border-[#EFE7E1] bg-[#FAF7F3] p-1 dark:border-[#343D37] dark:bg-[#202722] sm:rounded-2xl sm:p-3">
                          <span className="block text-[9px] font-bold text-[#8A8079] dark:text-[#A4AEA6] sm:text-[10px]">
                            {label}
                          </span>
                          {originalValue != null && (
                            <span className="mt-1 block truncate text-[10px] text-[#A69B94] line-through tabular-nums">
                              {formatPrice(originalValue * quantity)}
                            </span>
                          )}
                          <span className={`mt-0.5 block break-words text-sm font-black leading-tight tabular-nums sm:mt-1 sm:text-lg ${originalValue != null ? 'text-[#C74169] dark:text-[#F08EAB]' : 'text-[#302923] dark:text-white'}`}>
                            {formatPrice(value * quantity)}
                          </span>
                          {quantity > 1 && (
                            <span className="mt-1 block text-[9px] text-[#8A8079] dark:text-[#A4AEA6]">
                              {formatPrice(value)} × {quantity}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-[#F1DCE3] bg-[#FFF5F7] p-3.5 text-xs font-semibold leading-6 text-[#9B4560] dark:border-[#57303B] dark:bg-[#2A1C22] dark:text-[#F095B0]">
                      <MessageCircle className="mt-1 h-4 w-4 shrink-0" />
                      <span>{t.consultPriceWhatsApp}</span>
                    </div>
                  )}
                </section>

                <section className="flex items-center justify-between gap-2 rounded-lg border border-[#EFE7E1] bg-[#FCFAF7] p-1.5 dark:border-[#343D37] dark:bg-[#1C231E] sm:gap-3 sm:rounded-2xl sm:p-3.5">
                  <div className="min-w-0">
                    <h2 className="text-xs font-extrabold text-[#302923] dark:text-white sm:text-sm">{t.quantityRequired}</h2>
                    <p className="mt-1 hidden text-[10px] text-[#8C817A] dark:text-[#9BA69E] sm:block">
                      {isArabic ? 'حددي عدد القطع المطلوبة' : 'Choose how many items you need'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 rounded-full border border-[#E8DED7] bg-white p-1 shadow-sm dark:border-[#3B463F] dark:bg-[#151A17]">
                    <button
                      type="button"
                      onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                      disabled={quantity <= 1}
                      aria-label={isArabic ? 'تقليل الكمية' : 'Decrease quantity'}
                      className="grid h-6 w-6 place-items-center rounded-full sm:h-10 sm:w-10 text-[#4E4540] transition hover:bg-[#FFF0F4] hover:text-[#C74169] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#E0E7E1] dark:hover:bg-[#302229] dark:hover:text-[#F095B0]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span aria-live="polite" className="min-w-[1.5rem] text-center text-xs font-black tabular-nums text-[#302923] dark:text-white">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}
                      disabled={!canIncreaseQuantity}
                      aria-label={isArabic ? 'زيادة الكمية' : 'Increase quantity'}
                      className="grid h-8 w-8 place-items-center rounded-full sm:h-10 sm:w-10 text-[#4E4540] transition hover:bg-[#FFF0F4] hover:text-[#C74169] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#E0E7E1] dark:hover:bg-[#302229] dark:hover:text-[#F095B0]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </section>

                {product.usageInstructions && (
                  <section className="hidden rounded-2xl border border-[#EBE5DD] bg-[#F9F6F1] p-4 dark:border-[#343D37] dark:bg-[#202722] sm:block">
                    <h2 className="flex items-center gap-2 text-xs font-extrabold text-[#302923] dark:text-white">
                      <PackageCheck className="h-4 w-4 text-[#A46A57] dark:text-[#D69A83]" />
                      {t.usageMethod}
                    </h2>
                    <p className="mt-2 text-xs leading-6 text-[#716963] dark:text-[#ADB7AF]">
                      {product.usageInstructions}
                    </p>
                  </section>
                )}

                {product.features && product.features.length > 0 && (
                  <section className="hidden space-y-3 sm:block">
                    <h2 className="text-sm font-extrabold text-[#302923] dark:text-white">{t.productFeatures}</h2>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {product.features.map((feature, index) => (
                        <div key={`${feature}-${index}`} className="flex min-w-0 items-start gap-2.5 rounded-xl bg-[#F8F6F2] px-3 py-2.5 text-xs leading-5 text-[#615B55] dark:bg-[#202722] dark:text-[#B4BDB6]">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3B784B] dark:text-[#81D497]" />
                          <span className="min-w-0">{feature}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {(product.usageInstructions || (product.features && product.features.length > 0)) && (
                  <details className="rounded-lg border border-[#EBE5DD] bg-[#F9F6F1] px-2 py-1.5 dark:border-[#343D37] dark:bg-[#202722] sm:hidden">
                    <summary className="cursor-pointer list-none text-[10px] font-extrabold text-[#302923] marker:hidden dark:text-white">
                      {isArabic ? 'طريقة الاستخدام ومميزات المنتج' : 'How to use & product features'}
                    </summary>
                    {product.usageInstructions && (
                      <p className="mt-2 text-[11px] leading-5 text-[#716963] dark:text-[#ADB7AF]">
                        {product.usageInstructions}
                      </p>
                    )}
                    {product.features && product.features.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {product.features.map((feature, index) => (
                          <li key={`mobile-${feature}-${index}`} className="flex items-start gap-2 text-[11px] leading-5 text-[#615B55] dark:text-[#B4BDB6]">
                            <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#3B784B] dark:text-[#81D497]" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                )}
              </div>

              {/* The order action stays easy to find without covering product information. */}
              <div className="z-20 mt-auto shrink-0 border-t border-[#F0E8E4] bg-[#FFFEFC]/95 px-2 py-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-xl dark:border-[#2B332E] dark:bg-[#151A17]/95 sm:sticky sm:bottom-0 sm:px-7 sm:py-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-8">
                <button
                  type="button"
                  onClick={handleWhatsAppOrder}
                  disabled={!canOrder}
                  className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold sm:min-h-[3.35rem] sm:gap-2.5 sm:rounded-2xl sm:px-4 sm:py-3.5 sm:text-sm shadow-[0_8px_22px_rgba(37,211,102,0.18)] transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#151A17] ${
                    canOrder
                      ? 'bg-[#21C765] text-white hover:bg-[#1CB65A] hover:shadow-[0_10px_26px_rgba(37,211,102,0.24)]'
                      : 'cursor-not-allowed bg-[#E9E9E6] text-[#929892] shadow-none dark:bg-[#29312B] dark:text-[#78837B]'
                  }`}
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>{canOrder ? t.orderNowViaWhatsApp : t.outOfStockNow}</span>
                </button>
                <p className="mt-0.5 text-center text-[8px] leading-3 text-[#8A817B] dark:text-[#9BA69E] sm:mt-2.5 sm:text-[10px] sm:leading-5">
                  {t.codDisclaimer}
                </p>
              </div>
            </div>
          </div>

          <div className={mobileSection === 'reviews' ? 'block h-full min-h-0 overflow-y-auto sm:block' : 'hidden sm:block'} >
            <div className="border-t border-[#F0E8E4] bg-white dark:border-[#2B332E] dark:bg-[#151A17]">
              <ProductReviews productId={product.id} language={language} />
            </div>
          </div>

          {similarProducts.length > 0 && (
            <section className={mobileSection === 'similar' ? 'block h-full min-h-0 overflow-y-auto sm:block border-t border-[#F0E8E4] bg-[#FAF7F3] p-4 dark:border-[#2B332E] dark:bg-[#171D19] sm:p-7 lg:p-8' : 'hidden sm:block border-t border-[#F0E8E4] bg-[#FAF7F3] p-4 dark:border-[#2B332E] dark:bg-[#171D19] sm:p-7 lg:p-8'}>
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B47789] dark:text-[#D989A3]">
                    {isArabic ? 'اختيارات لكِ' : 'Curated for you'}
                  </p>
                  <h2 className="mt-1 text-base font-black text-[#302923] dark:text-white">
                    {t.similarProductsTitle}
                  </h2>
                </div>
                <span className="text-[10px] text-[#8C817A] dark:text-[#9BA69E]">
                  {similarProducts.length} {isArabic ? 'منتجات' : 'items'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                {similarProducts.map((similarProduct) => (
                  <button
                    key={similarProduct.id}
                    type="button"
                    onClick={() => onSelectSimilarProduct(similarProduct)}
                    className="group min-w-0 rounded-2xl border border-[#EEE6DF] bg-white p-2.5 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-[#DDBBC6] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C74169] dark:border-[#343D37] dark:bg-[#1D2420] dark:hover:border-[#74505B] sm:p-3"
                  >
                    <span className="block aspect-square overflow-hidden rounded-xl bg-[#F7F2ED] dark:bg-[#252D27]">
                      <img
                        src={similarProduct.images[0] || '/images/tolip-logo.png'}
                        alt={similarProduct.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                      />
                    </span>
                    <span className="mt-2.5 block truncate text-xs font-extrabold text-[#302923] group-hover:text-[#C74169] dark:text-white dark:group-hover:text-[#F095B0]">
                      {similarProduct.name}
                    </span>
                    <span className="mt-1 block text-[10px] font-semibold text-[#847A73] dark:text-[#A7B1A9]">
                      {similarProduct.variants[0]?.price !== null && similarProduct.variants[0]?.price !== undefined
                        ? `${formatPrice(similarProduct.variants[0].price)} ${t.currencyShort}`
                        : t.contactForPrice}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
    </div>
  );
};
