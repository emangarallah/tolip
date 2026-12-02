import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, Heart, Info, MessageCircle, Minus,
  Plus, Sparkles, Star, X, ChevronLeft, ChevronRight,
} from 'lucide-react';
import type { Product, ProductVariant } from '../types/store.ts';
import type { Language } from '../utils/i18n.ts';
import { translations } from '../utils/i18n.ts';
import { getRegionalPrices } from '../utils/regional-prices.ts';
import ProductReviews from './ProductReviews.tsx';

const formatPrice = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);

type DetailPanel = 'usage' | 'features' | 'reviews' | 'similar' | null;

interface ProductDetailPageProps {
  product: Product;
  similarProducts: Product[];
  isFavorite: boolean;
  language: Language;
  onBack: () => void;
  onToggleFavorite: (product: Product) => void;
  onOrder: (product: Product, variantId: string, quantity: number) => void;
  onSelectSimilarProduct: (product: Product) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  similarProducts,
  isFavorite,
  language,
  onBack,
  onToggleFavorite,
  onOrder,
  onSelectSimilarProduct,
}) => {
  const t = translations[language];
  const isArabic = language === 'ar';
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [activePanel, setActivePanel] = useState<DetailPanel>(null);

  useEffect(() => {
    setSelectedVariantId(product.variants[0]?.id || '');
    setQuantity(1);
    setSelectedImageIdx(0);
    setActivePanel(null);
  }, [product.id]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onBack]);

  const selectedVariant: ProductVariant | undefined =
    product.variants.find((variant) => variant.id === selectedVariantId) || product.variants[0];
  const regionalPrices = getRegionalPrices(selectedVariant);
  const available = Boolean(product.inStock && selectedVariant && selectedVariant.stock > 0);
  const images = product.images?.filter(Boolean) || [];
  const currentImage = images[selectedImageIdx] || images[0] || '/images/tolip-logo.png';

  const handleOrder = () => {
    if (!available || !selectedVariant) return;
    onOrder(product, selectedVariant.id, quantity);
  };

  const panelTitle = activePanel === 'usage'
    ? (isArabic ? 'طريقة الاستخدام' : 'How to use')
    : activePanel === 'features'
      ? (isArabic ? 'مميزات المنتج' : 'Product benefits')
      : activePanel === 'reviews'
        ? (isArabic ? 'تقييمات وآراء العملاء' : 'Customer reviews')
        : (isArabic ? 'منتجات مشابهة' : 'Similar products');

  return (
    <div
      className="product-detail-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onBack();
      }}
    >
    <main
      className="product-detail-page"
      dir={isArabic ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      tabIndex={-1}
    >
      <header className="product-detail-header">
        <button
          type="button"
          onClick={onBack}
          className="product-detail-back product-detail-close"
          aria-label={isArabic ? 'إغلاق تفاصيل المنتج' : 'Close product details'}
          title={isArabic ? 'إغلاق' : 'Close'}
        >
          <X className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(product)}
          className={'product-detail-favorite' + (isFavorite ? ' is-favorite' : '')}
          aria-label={isFavorite ? (isArabic ? 'إزالة من المفضلة' : 'Remove from favorites') : (isArabic ? 'أضف للمفضلة' : 'Add to favorites')}
        >
          <Heart className={'h-5 w-5' + (isFavorite ? ' fill-current' : '')} />
        </button>
      </header>

      <section className="product-detail-layout">
        <aside className="product-detail-gallery">
          <div className="product-detail-photo">
            <img src={currentImage} alt={product.name} decoding="async" referrerPolicy="no-referrer" />
            <span className="product-detail-photo-tag">
              <Sparkles className="h-3.5 w-3.5" />
              {isArabic ? 'اختيار توليب' : 'Tulip selection'}
            </span>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  className="product-detail-image-nav previous"
                  onClick={() => setSelectedImageIdx((index) => (index - 1 + images.length) % images.length)}
                  aria-label={isArabic ? 'الصورة السابقة' : 'Previous image'}
                >
                  {isArabic ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  className="product-detail-image-nav next"
                  onClick={() => setSelectedImageIdx((index) => (index + 1) % images.length)}
                  aria-label={isArabic ? 'الصورة التالية' : 'Next image'}
                >
                  {isArabic ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="product-detail-thumbnails" aria-label={isArabic ? 'صور المنتج' : 'Product images'}>
              {images.slice(0, 8).map((image, index) => (
                <button
                  type="button"
                  key={image + index}
                  onClick={() => setSelectedImageIdx(index)}
                  className={'product-detail-thumbnail' + (selectedImageIdx === index ? ' active' : '')}
                  aria-label={(isArabic ? 'الصورة ' : 'Image ') + (index + 1)}
                  aria-pressed={selectedImageIdx === index}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}

          <div className="product-detail-guarantee">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{isArabic ? 'منتجات مختارة بعناية لتجربة أجمل' : 'Carefully selected for a better experience'}</span>
          </div>
        </aside>

        <section className="product-detail-content">
          <div className="product-detail-copy">
            <div className="product-detail-meta">
              <span className="product-detail-category">{product.categoryName || (isArabic ? 'منتجات توليب' : 'Tulip products')}</span>
              <span className={'product-detail-stock' + (available ? ' in-stock' : ' out-stock')}>
                <i />
                {available ? t.readyToOrder : t.outOfStockNow}
              </span>
            </div>

            <h1 className="product-detail-title">{product.name}</h1>
            {product.description?.trim() && (
              <p className="product-detail-description">{product.description}</p>
            )}

            <div className="product-detail-prices" aria-label={isArabic ? 'الأسعار حسب المنطقة' : 'Regional prices'}>
              {regionalPrices.length > 0 ? regionalPrices.map(({ label, value, originalValue }) => (
                <div className="product-detail-price-card" key={label}>
                  <span>{label}</span>
                  <div>
                    {originalValue != null && <del>{formatPrice(originalValue * quantity)}</del>}
                    <strong>{formatPrice(value * quantity)}</strong>
                  </div>
                </div>
              )) : (
                <div className="product-detail-no-price">{t.consultPriceWhatsApp}</div>
              )}
            </div>

            {product.variants.length > 0 && (
              <div className="product-detail-variants">
                <div className="product-detail-section-label">{t.selectSizeOrType}</div>
                <div className="product-detail-variant-list">
                  {product.variants.map((variant) => {
                    const selected = variant.id === selectedVariant?.id;
                    const hasStock = variant.stock > 0;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(variant.id);
                          setQuantity(1);
                        }}
                        disabled={!hasStock}
                        className={'product-detail-variant' + (selected ? ' selected' : '') + (!hasStock ? ' unavailable' : '')}
                        aria-pressed={selected}
                      >
                        <span>{variant.name}</span>
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="product-detail-quantity-row">
              <span>{t.quantityRequired}</span>
              <div className="product-detail-stepper" dir="ltr">
                <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity">
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <strong>{quantity}</strong>
                <button type="button" onClick={() => setQuantity((value) => Math.min(selectedVariant?.stock || 1, 99, value + 1))} aria-label="Increase quantity">
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="product-detail-links">
              {product.usageInstructions?.trim() && (
                <button type="button" onClick={() => setActivePanel('usage')}>
                  <Info className="h-3.5 w-3.5" />
                  {isArabic ? 'طريقة الاستخدام' : 'How to use'}
                </button>
              )}
              {product.features?.length > 0 && (
                <button type="button" onClick={() => setActivePanel('features')}>
                  <Check className="h-3.5 w-3.5" />
                  {isArabic ? 'المميزات' : 'Features'}
                </button>
              )}
              <button type="button" onClick={() => setActivePanel('reviews')}>
                <Star className="h-3.5 w-3.5" />
                {isArabic ? 'التقييمات' : 'Reviews'}
              </button>
              {similarProducts.length > 0 && (
                <button type="button" onClick={() => setActivePanel('similar')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  {isArabic ? 'منتجات مشابهة' : 'Similar'}
                </button>
              )}
            </div>
          </div>

          <footer className="product-detail-buybar">
            <button type="button" onClick={handleOrder} disabled={!available} className="product-detail-order-button">
              <MessageCircle className="h-4 w-4" />
              <span>{t.orderNowViaWhatsApp}</span>
            </button>
            <p>{t.codDisclaimer}</p>
          </footer>
        </section>
      </section>

      {activePanel && (
        <div className="product-detail-panel-backdrop" role="presentation" onClick={() => setActivePanel(null)}>
          <section
            className="product-detail-panel"
            role="dialog"
            aria-modal="true"
            aria-label={panelTitle}
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <h2>{panelTitle}</h2>
              <button type="button" onClick={() => setActivePanel(null)} aria-label={isArabic ? 'إغلاق' : 'Close'}>
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="product-detail-panel-body">
              {activePanel === 'usage' && (
                <p className="product-detail-panel-copy">{product.usageInstructions}</p>
              )}

              {activePanel === 'features' && (
                <ul className="product-detail-feature-list">
                  {product.features.map((feature, index) => (
                    <li key={index}><Check className="h-4 w-4" /><span>{feature}</span></li>
                  ))}
                </ul>
              )}

              {activePanel === 'reviews' && (
                <ProductReviews productId={product.id} language={language} />
              )}

              {activePanel === 'similar' && (
                <div className="product-detail-similar-grid">
                  {similarProducts.map((similar) => (
                    <button
                      type="button"
                      key={similar.id}
                      onClick={() => {
                        setActivePanel(null);
                        onSelectSimilarProduct(similar);
                      }}
                    >
                      <img src={similar.images[0] || '/images/tolip-logo.png'} alt="" loading="lazy" />
                      <span>{similar.name}</span>
                      <small>{isArabic ? 'عرض المنتج' : 'View product'}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
    </div>
  );
};

export default ProductDetailPage;
