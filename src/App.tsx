import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Sparkles,
  Heart,
  MessageCircle,
  Search,
  Filter,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Truck,
  Leaf,
  Flower2,
  Facebook,
  Instagram,
  ArrowUpRight,
} from 'lucide-react';
import { Navbar } from './components/Navbar.tsx';
import { Hero } from './components/Hero.tsx';
import { CategoriesSection } from './components/CategoriesSection.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { ProductCardSkeleton } from './components/ProductCardSkeleton.tsx';
import type { PolicyType } from './components/PolicyModal.tsx';
const ProductDetailPage = lazy(() => import('./components/ProductDetailPage.tsx').then(({ ProductDetailPage }) => ({ default: ProductDetailPage })));
const CheckoutModal = lazy(() => import('./components/CheckoutModal.tsx').then(({ CheckoutModal }) => ({ default: CheckoutModal })));
const OrderSuccessModal = lazy(() => import('./components/OrderSuccessModal.tsx').then(({ OrderSuccessModal }) => ({ default: OrderSuccessModal })));
const PolicyModal = lazy(() => import('./components/PolicyModal.tsx').then(({ PolicyModal }) => ({ default: PolicyModal })));
import { Footer } from './components/Footer.tsx';
const SearchModal = lazy(() => import('./components/SearchModal.tsx').then(({ SearchModal }) => ({ default: SearchModal })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard.tsx').then(({ AdminDashboard }) => ({ default: AdminDashboard })) );
import { OffersSection } from './components/OffersSection.tsx';
import { OffersTicker } from './components/OffersTicker.tsx';
import { WhatsAppChatWidget } from './components/WhatsAppChatWidget.tsx';
import { TulipOpeningMark } from './components/TulipOpeningMark.tsx';
const TrackingModal = lazy(() => import('./components/TrackingModal.tsx').then(({ TrackingModal }) => ({ default: TrackingModal })));
import type { Product, Category, StoreSettings, Order, StoreOffer } from './types/store.ts';
import { Language, Theme, translations } from './utils/i18n.ts';

interface StoreProductPage {
  items: Product[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

const EMPTY_PRODUCT_PAGE = {
  page: 1,
  pageSize: 20,
  total: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPreviousPage: false,
};

const readStoreCache = <T,>(key: string): T | null => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : null;
  } catch {
    return null;
  }
};

const writeStoreCache = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep the storefront usable when browser storage is full or unavailable.
  }
};

export default function App() {
  // Restore the visitor's saved theme; light remains the default for first-time visitors.
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem('tulip_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Language State ('ar' | 'en')
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const savedLang = localStorage.getItem('tulip_lang');
      return savedLang === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  // Restore the last public catalog snapshot immediately on slow or unavailable networks.
  const [initialStoreCache] = useState(() => ({
    settings: readStoreCache<StoreSettings>('tulip_store_settings'),
    categories: readStoreCache<Category[]>('tulip_store_categories') ?? [],
    products: readStoreCache<Product[]>('tulip_store_products') ?? [],
  }));

  // Main Data States
  const [settings, setSettings] = useState<StoreSettings | null>(initialStoreCache.settings);
  const [categories, setCategories] = useState<Category[]>(initialStoreCache.categories);
  const [products, setProducts] = useState<Product[]>(initialStoreCache.products.slice(0, 20));
  const [productPageInfo, setProductPageInfo] = useState(() => ({
    ...EMPTY_PRODUCT_PAGE,
    total: initialStoreCache.products.length,
    totalPages: Math.ceil(initialStoreCache.products.length / 20),
  }));
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [homeShowcaseProducts, setHomeShowcaseProducts] = useState<Product[]>(
    initialStoreCache.products.filter((product) => product.isFeatured && product.isActive).slice(0, 4)
  );
  const [hasFeaturedProducts, setHasFeaturedProducts] = useState(
    initialStoreCache.products.some((product) => product.isFeatured && product.isActive)
  );
  const [similarProducts, setSimilarProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(!initialStoreCache.settings);
  // Skip the branded opening screen when the visitor refreshes the current page.
  const [isPageReload] = useState(() => {
    try {
      const navigationEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      return navigationEntry?.type === 'reload';
    } catch {
      return false;
    }
  });
  const [splashMinimumElapsed, setSplashMinimumElapsed] = useState(isPageReload);

  // Navigation & View States
  // Restore the visitor's current store page after a browser refresh in the same tab.
  const [activeTab, setActiveTab] = useState<'home' | 'products' | 'categories' | 'offers' | 'about' | 'contact'>(() => {
    try {
      const savedTab = sessionStorage.getItem('tulip_active_tab');
      return savedTab && ['home', 'products', 'categories', 'offers', 'about', 'contact'].includes(savedTab)
        ? savedTab as 'home' | 'products' | 'categories' | 'offers' | 'about' | 'contact'
        : 'home';
    } catch {
      return 'home';
    }
  });
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('tulip_selected_category') || 'all';
    } catch {
      return 'all';
    }
  });
  const [productSortBy, setProductSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'name'>('newest');
  const [filterInStockOnly, setFilterInStockOnly] = useState(false);
  const [filterBestSellersOnly, setFilterBestSellersOnly] = useState(false);
  const [filterSearchQuery, setFilterSearchQuery] = useState('');

  // Favorites State (Persisted in localStorage)
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tulip_favorites');
      const parsed: unknown = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [];
    } catch {
      return [];
    }
  });

  // Modals & Drawers
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState<Product | null>(null);
  const [checkoutVariantId, setCheckoutVariantId] = useState('');
  const [checkoutQuantity, setCheckoutQuantity] = useState(1);
  const [checkoutOfferId, setCheckoutOfferId] = useState<string | undefined>(undefined);
  const [checkoutOffer, setCheckoutOffer] = useState<StoreOffer | undefined>(undefined);
  const [isTrackingOpen, setIsTrackingOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [policyType, setPolicyType] = useState<PolicyType | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{ order: Order; whatsappUrl: string } | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(() => {
    try {
      return sessionStorage.getItem('tulip_show_favorites_only') === 'true';
    } catch {
      return false;
    }
  });

  // Keep the document class, browser controls and stored preference in sync.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#121513' : '#FFF7F5'
    );
    try {
      localStorage.setItem('tulip_theme', theme);
    } catch (e) {
      console.error('Unable to persist theme preference:', e);
    }
  }, [theme]);

  // Show the branded opening screen on a fresh visit, but not after a page refresh.
  // If the API takes longer on a fresh visit, the opening screen remains until the store is ready.
  useEffect(() => {
    if (isPageReload) return;
    const timer = window.setTimeout(() => setSplashMinimumElapsed(true), 1800);
    return () => window.clearTimeout(timer);
  }, [isPageReload]);

  // Language & Direction Sync effect
  useEffect(() => {
    document.documentElement.setAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', language);
    try {
      localStorage.setItem('tulip_lang', language);
    } catch (e) {
      console.error(e);
    }
  }, [language]);

  // Keep the current page and selected category when the customer refreshes.
  useEffect(() => {
    try {
      sessionStorage.setItem('tulip_active_tab', activeTab);
      sessionStorage.setItem('tulip_selected_category', selectedCategoryId);
      sessionStorage.setItem('tulip_show_favorites_only', String(showFavoritesOnly));
    } catch (err) {
      console.error('Unable to save the current store page:', err);
    }
  }, [activeTab, selectedCategoryId, showFavoritesOnly]);

  // Sync Favorites to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('tulip_favorites', JSON.stringify(favorites));
    } catch (err) {
      console.error(err);
    }
  }, [favorites]);

  // Load only the first catalog page and a small independent homepage showcase.
  const fetchStoreData = async () => {
    const requestJson = async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const response = await fetch(url, init);
      if (!response.ok) throw new Error(`Store request failed: ${url} (${response.status})`);
      return response.json() as Promise<T>;
    };

    const storefrontHeaders = { 'X-Tolip-Storefront': '1' };
    const [settingsResult, categoriesResult, productsResult, featuredResult, bestSellerResult] = await Promise.allSettled([
      requestJson<StoreSettings>('/api/settings', { headers: storefrontHeaders }),
      requestJson<Category[]>('/api/categories', { cache: 'no-store', headers: storefrontHeaders }),
      requestJson<StoreProductPage>('/api/products?page=1&pageSize=20', { cache: 'no-store', headers: storefrontHeaders }),
      requestJson<StoreProductPage>('/api/products?isFeatured=true&page=1&pageSize=4', { cache: 'no-store', headers: storefrontHeaders }),
      requestJson<StoreProductPage>('/api/products?isBestSeller=true&page=1&pageSize=4', { cache: 'no-store', headers: storefrontHeaders }),
    ]);

    if (settingsResult.status === 'fulfilled') {
      setSettings(settingsResult.value);
      writeStoreCache('tulip_store_settings', settingsResult.value);
    }
    if (categoriesResult.status === 'fulfilled' && Array.isArray(categoriesResult.value)) {
      setCategories(categoriesResult.value);
      writeStoreCache('tulip_store_categories', categoriesResult.value);
    }
    if (productsResult.status === 'fulfilled' && Array.isArray(productsResult.value?.items)) {
      setProducts(productsResult.value.items);
      setProductPageInfo({
        page: productsResult.value.page,
        pageSize: productsResult.value.pageSize,
        total: productsResult.value.total,
        totalPages: productsResult.value.totalPages,
        hasNextPage: productsResult.value.hasNextPage,
        hasPreviousPage: productsResult.value.hasPreviousPage,
      });
      writeStoreCache('tulip_store_products', productsResult.value.items);
    }

    const featuredPage = featuredResult.status === 'fulfilled' ? featuredResult.value : null;
    const bestSellerPage = bestSellerResult.status === 'fulfilled' ? bestSellerResult.value : null;
    const hasFeatured = Boolean(featuredPage?.total);
    const showcase = hasFeatured ? featuredPage?.items : bestSellerPage?.items;
    setHasFeaturedProducts(hasFeatured);
    setHomeShowcaseProducts(Array.isArray(showcase) ? showcase.slice(0, 4) : []);

    setIsLoading(false);
  };

  useEffect(() => {
    fetchStoreData();
  }, []);


  // Open shared product and category URLs inside the existing storefront UI.
  useEffect(() => {
    let disposed = false;

    const syncRoute = async () => {
      const path = window.location.pathname;
      const productMatch = path.match(/^\/products\/([^/]+)\/?$/);

      if (productMatch) {
        if (!window.history.state?.tulipProductFromApp) {
          window.history.replaceState(
            { ...(window.history.state || {}), tulipProductDirect: true },
            '',
            window.location.href
          );
        }
        setActiveTab('products');
        try {
          const slug = decodeURIComponent(productMatch[1]);
          const response = await fetch(`/api/products/${encodeURIComponent(slug)}`, { cache: 'no-store' });
          if (!response.ok) throw new Error('Product page not found');
          const product = await response.json() as Product;
          if (!disposed) setSelectedProduct(product);
        } catch (error) {
          if (!disposed) {
            console.error('Unable to open shared product page:', error);
            setSelectedProduct(null);
          }
        }
        return;
      }

      setSelectedProduct(null);
      const categoryMatch = path.match(/^\/categories\/([^/]+)\/?$/);
      if (categoryMatch) {
        try {
          const slug = decodeURIComponent(categoryMatch[1]);
          const response = await fetch('/api/categories', { cache: 'no-store' });
          if (!response.ok) throw new Error('Category page not found');
          const availableCategories = await response.json() as Category[];
          const category = availableCategories.find((item) => item.slug === slug && item.isActive);
          if (!disposed && category) {
            setActiveTab('products');
            setSelectedCategoryId(category.id);
            setShowFavoritesOnly(false);
          }
        } catch (error) {
          if (!disposed) console.error('Unable to open shared category page:', error);
        }
      }
    };

    const handlePopState = () => { void syncRoute(); };
    void syncRoute();
    window.addEventListener('popstate', handlePopState);
    return () => {
      disposed = true;
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Keep page titles and share metadata aligned with the selected product or category.
  useEffect(() => {
    const category = activeTab === 'products' && window.location.pathname.startsWith('/categories/')
      ? categories.find((item) => item.id === selectedCategoryId)
      : undefined;
    const origin = window.location.origin;
    const productPage = Boolean(selectedProduct);
    const title = selectedProduct
      ? `${selectedProduct.name} | متجر توليب للعناية والجمال`
      : category
        ? `${category.name} | متجر توليب`
        : 'متجر توليب | العناية بالبشرة والشعر والعطور في اليمن والسعودية';
    const description = selectedProduct
      ? (selectedProduct.description?.trim() || `تعرّفي على ${selectedProduct.name} من متجر توليب للعناية والجمال.`)
      : category
        ? (category.description?.trim() || `تصفحي منتجات قسم ${category.name} من متجر توليب.`)
        : 'تسوّقي من متجر توليب منتجات العناية بالبشرة والجسم والشعر والعطور، مع إمكانية الطلب أونلاين والتوصيل في اليمن والسعودية.';
    const rawImage = selectedProduct?.images?.[0] || category?.image || '/images/tolip-logo.png';
    const image = (() => { try { return new URL(rawImage, origin).toString(); } catch { return `${origin}/images/tolip-logo.png`; } })();
    const url = selectedProduct
      ? `${origin}/products/${encodeURIComponent(selectedProduct.slug || selectedProduct.id)}`
      : category
        ? `${origin}/categories/${encodeURIComponent(category.slug)}`
        : `${origin}/`;

    document.title = title;
    const setMeta = (key: string, value: string, attribute: 'name' | 'property' = 'name') => {
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = value.slice(0, 300);
    };
    setMeta('description', description);
    setMeta('og:type', productPage ? 'product' : 'website', 'property');
    setMeta('og:title', title, 'property');
    setMeta('og:description', description, 'property');
    setMeta('og:url', url, 'property');
    setMeta('og:image', image, 'property');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:image', image);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;

    const schemaId = 'seo-page-schema';
    let schemaScript = document.getElementById(schemaId) as HTMLScriptElement | null;
    if (selectedProduct || category) {
      if (!schemaScript) {
        schemaScript = document.createElement('script');
        schemaScript.id = schemaId;
        schemaScript.type = 'application/ld+json';
        document.head.appendChild(schemaScript);
      }
      if (selectedProduct) {
        schemaScript.textContent = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: selectedProduct.name,
          description,
          image: selectedProduct.images.map((item) => { try { return new URL(item, origin).toString(); } catch { return image; } }),
          sku: selectedProduct.slug || selectedProduct.id,
          category: selectedProduct.categoryName,
          brand: { '@type': 'Brand', name: 'Tulip' },
          offers: selectedProduct.variants.flatMap((variant) => [
            { price: variant.priceYerNorth, currency: 'YER', country: 'Yemen', regionLabel: 'اليمن' },
            { price: variant.priceYerSouth, currency: 'YER', country: 'Yemen', regionLabel: 'اليمن' },
            { price: variant.priceSar, currency: 'SAR', country: 'Saudi Arabia', regionLabel: 'السعودية' },
          ].filter((entry) => typeof entry.price === 'number' && Number.isFinite(entry.price) && entry.price >= 0)
            .map((entry) => ({
              '@type': 'Offer',
              name: `${variant.name} - ${entry.regionLabel}`,
              price: Number(entry.price),
              priceCurrency: entry.currency,
              availability: variant.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url,
              eligibleRegion: { '@type': 'Country', name: entry.country },
            }))),
        });
      } else if (category) {
        schemaScript.textContent = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: category.name,
          description,
          url,
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: products
              .filter((item) => item.categoryId === category.id)
              .map((item, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: item.name,
                url: `${origin}/products/${encodeURIComponent(item.slug || item.id)}`,
              })),
          },
        });
      }
    } else {
      schemaScript?.remove();
    }
  }, [selectedProduct, categories, selectedCategoryId, activeTab, products]);

  // Keep structured search data aligned with the social profiles configured by the admin.
  useEffect(() => {
    const schemaScript = document.getElementById('store-website-schema');
    if (!schemaScript || !settings) return;

    try {
      const schema = JSON.parse(schemaScript.textContent || '{}') as Record<string, unknown>;
      const sameAs = [settings.facebookUrl, settings.instagramUrl]
        .filter((url): url is string => typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim()))
        .map((url) => url.trim());

      if (sameAs.length > 0) schema.sameAs = sameAs;
      else delete schema.sameAs;

      schemaScript.textContent = JSON.stringify(schema);
    } catch (error) {
      console.error('Unable to sync store social schema:', error);
    }
  }, [settings]);

  // Fetch only the requested 20-product page; filters and sorting are applied in SQL.
  const favoriteIdsKey = favorites.join(',');
  useEffect(() => {
    if (activeTab !== 'products') return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (showFavoritesOnly && !favoriteIdsKey) {
        setProducts([]);
        setProductPageInfo({ ...EMPTY_PRODUCT_PAGE });
        setCatalogLoading(false);
        return;
      }

      setCatalogLoading(true);
      const params = new URLSearchParams({
        page: String(catalogPage),
        pageSize: '20',
        sortBy: productSortBy,
      });
      if (showFavoritesOnly) params.set('ids', favoriteIdsKey);
      else if (selectedCategoryId !== 'all') params.set('categoryId', selectedCategoryId);
      if (!showFavoritesOnly && filterSearchQuery.trim()) params.set('search', filterSearchQuery.trim());
      if (!showFavoritesOnly && filterInStockOnly) params.set('inStockOnly', 'true');
      if (!showFavoritesOnly && filterBestSellersOnly) params.set('isBestSeller', 'true');

      try {
        const response = await fetch(`/api/products?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'X-Tolip-Storefront': '1' },
        });
        if (!response.ok) throw new Error(`Store products request failed (${response.status})`);
        const data = await response.json() as StoreProductPage;
        if (!controller.signal.aborted && Array.isArray(data.items)) {
          setProducts(data.items);
          setProductPageInfo({
            page: data.page,
            pageSize: data.pageSize,
            total: data.total,
            totalPages: data.totalPages,
            hasNextPage: data.hasNextPage,
            hasPreviousPage: data.hasPreviousPage,
          });
          writeStoreCache('tulip_store_products', data.items);
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error('Unable to load product page:', error);
      } finally {
        if (!controller.signal.aborted) setCatalogLoading(false);
      }
    }, filterSearchQuery.trim() ? 250 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeTab,
    catalogPage,
    selectedCategoryId,
    productSortBy,
    filterInStockOnly,
    filterBestSellersOnly,
    filterSearchQuery,
    showFavoritesOnly,
    favoriteIdsKey,
  ]);

  // Load similar products on demand instead of downloading the whole catalog.
  useEffect(() => {
    if (!selectedProduct) {
      setSimilarProducts([]);
      return;
    }

    const controller = new AbortController();
    fetch(`/api/products/${encodeURIComponent(selectedProduct.id)}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load related products');
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data.similarProducts)) {
          setSimilarProducts(data.similarProducts.slice(0, 4));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.error('Unable to load similar products:', error);
      });

    return () => controller.abort();
  }, [selectedProduct?.id]);

  // Toggle between light and dark; light remains the default for new visitors.
  // The theme-sync effect above persists the customer's selected preference.
  const handleToggleTheme = () => {
    setTheme((currentTheme) => (currentTheme === 'light' ? 'dark' : 'light'));
  };

  const t = translations[language];
  const isRtl = language === 'ar';

  // Open the delivery form directly for a single selected product.
  const handleStartOrder = (product: Product, variantId?: string, quantity = 1, offer?: StoreOffer) => {
    const selectedVariant =
      product.variants.find((variant) => variant.id === variantId && variant.stock > 0) ||
      product.variants.find((variant) => variant.stock > 0);

    if (!selectedVariant || !product.inStock) return;
    setCheckoutProduct(product);
    setCheckoutVariantId(selectedVariant.id);
    setCheckoutQuantity(Math.max(1, Math.floor(quantity)));
    setCheckoutOfferId(offer?.id);
    setCheckoutOffer(offer);
    setSelectedProduct(null);
    setIsCheckoutOpen(true);
  };


  const openProductDetails = (product: Product) => {
    const productPath = `/products/${encodeURIComponent(product.slug || product.id)}`;
    if (window.location.pathname !== productPath) {
      window.history.pushState(
        { ...(window.history.state || {}), tulipProductFromApp: true },
        '',
        productPath
      );
    }
    setSelectedProduct(product);
  };

  const closeProductDetails = () => {
    if (window.location.pathname.startsWith('/products/')) {
      if (window.history.state?.tulipProductFromApp) {
        window.history.back();
        return;
      }
      window.history.replaceState({}, '', '/');
    }
    setSelectedProduct(null);
  };

  // Favorites Action
  const handleToggleFavorite = (product: Product) => {
    setFavorites((prev) =>
      prev.includes(product.id) ? prev.filter((id) => id !== product.id) : [...prev, product.id]
    );
  };

  // Navigation router handler
  const handleNavigate = (tab: string, categoryId?: string) => {
    if (tab === 'home') {
      setActiveTab('home');
      setSelectedCategoryId('all');
      setShowFavoritesOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'products') {
      setActiveTab('products');
      if (categoryId) setSelectedCategoryId(categoryId);
      setShowFavoritesOnly(false);
      setCatalogPage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'offers') {
      setActiveTab('offers');
      setShowFavoritesOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'categories') {
      setActiveTab('categories');
      setShowFavoritesOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'about') {
      setActiveTab('about');
      setShowFavoritesOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'contact') {
      setActiveTab('contact');
      setShowFavoritesOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Products are already filtered and sorted by the server for the current page.
  const sortedProducts = products;

  if (!isPageReload && (isLoading || !settings || !splashMinimumElapsed)) {
    return (
      <main className="relative flex min-h-[100svh] items-center justify-center overflow-hidden bg-[#F3D0DC] px-5 py-8 text-[#5B2638] dark:bg-[#171B18] dark:text-[#E7ECE8]">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-8 h-64 w-64 rounded-full bg-[#EAAFC4]/60 blur-3xl dark:bg-[#5C2940]/35" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-[#F7E0E7]/75 blur-3xl dark:bg-[#263B2D]/55" />

        <div className="relative z-10 mx-auto flex w-full max-w-sm flex-col items-center text-center animate-in fade-in duration-700">
          <TulipOpeningMark className="mb-1 h-auto w-60 max-w-[72vw] drop-shadow-[0_12px_18px_rgba(199,65,105,0.10)] sm:w-64" />

          <div className="mt-7 space-y-2">
            <p className="text-xl font-bold leading-relaxed text-[#B83F6B] dark:text-[#E98EAD]">
              لقد تم اختيار منتجك بكل عناية
            </p>
            <p className="text-base font-semibold leading-8 text-[#6A4552] dark:text-[#C5CEC8]">
              ليضيف لمسة من الجمال والتميز إلى يومك.
            </p>
          </div>

          <div className="mt-8 h-1 w-24 overflow-hidden rounded-full bg-[#E7B5C7] dark:bg-[#3A4540]">
            <div className="h-full w-2/5 rounded-full bg-[#B83F6B] animate-pulse dark:bg-[#E06287]" />
          </div>
        </div>
      </main>
    );
  }

  if (isLoading || !settings) return null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF9F7] text-[#5B2638] dark:bg-[#111512] dark:text-[#E7ECE8] selection:bg-[#F8D7E3] dark:selection:bg-[#6A2035] selection:text-[#832742] dark:selection:text-[#FCE8EF] transition-colors duration-200">
      {selectedProduct ? (
        <Suspense fallback={<div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#FFF9F7] text-[#8C4A5E] dark:bg-[#121513] dark:text-[#E06287]">{language === 'ar' ? 'جارٍ تحميل المنتج...' : 'Loading product...'}</div>}>
          <ProductDetailPage
            product={selectedProduct}
            similarProducts={similarProducts}
            isFavorite={favorites.includes(selectedProduct.id)}
            language={language}
            onBack={closeProductDetails}
            onToggleFavorite={handleToggleFavorite}
            onOrder={handleStartOrder}
            onSelectSimilarProduct={openProductDetails}
          />
        </Suspense>
      ) : (
        <>
      {/* 1. Header & Navigation */}
      <Navbar
        settings={settings}
        favoritesCount={favorites.length}
        activeTab={activeTab}
        language={language}
        theme={theme}
        onNavigate={handleNavigate}
        onOpenFavorites={() => {
          // Open the full saved list without carrying over category/search/stock filters.
          setActiveTab('products');
          setSelectedCategoryId('all');
          setFilterSearchQuery('');
          setFilterInStockOnly(false);
          setFilterBestSellersOnly(false);
          setProductSortBy('newest');
          setShowFavoritesOnly(true);
          setCatalogPage(1);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenSearch={() => setIsSearchOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

      {/* Main Content Sections */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={activeTab}
          className="flex-1"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
        >
        {/* -------------------------------------------------------------
            VIEW 1: HOME PAGE
        ------------------------------------------------------------- */}
        {activeTab === 'home' && (
          <div>
            {/* Hero Section */}
            <Hero
              settings={settings}
              language={language}
              onShopClick={() => handleNavigate('products')}
              onExploreClick={() => {
                const sec = document.getElementById('categories-preview');
                sec?.scrollIntoView({ behavior: 'smooth' });
              }}
            />

            {/* Scrolling announcement for currently active offers */}
            <OffersTicker language={language} onClick={() => handleNavigate('offers')} />

            {/* Categories Section Preview */}
            <div id="categories-preview">
              <CategoriesSection
                categories={categories.slice(0, 4)}
                selectedCategoryId={selectedCategoryId}
                language={language}
                compact
                onViewAll={() => handleNavigate('categories')}
                onSelectCategory={(catId) => handleNavigate('products', catId)}
              />
            </div>


            {/* Featured Products Showcase */}
            {homeShowcaseProducts.length > 0 && (
              <section className="py-14 sm:py-20 bg-[#FAF7F3] dark:bg-[#151816] border-y border-[#F0EBE6] dark:border-[#222724] transition-colors duration-200">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-start">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase text-[#C74169] dark:text-[#E06287] bg-[#FFF0F4] dark:bg-[#2A161E] px-3 py-1 rounded-full mb-3 border border-[#F5E1E8] dark:border-[#3D202B]">
                        <Sparkles className="w-3.5 h-3.5 text-[#C74169] dark:text-[#E06287]" />
                        <span>{hasFeaturedProducts ? t.exceptionalPicks : t.trustedLove}</span>
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F2421] dark:text-white tracking-tight">
                        {hasFeaturedProducts ? t.featuredProducts : t.bestSellers}
                      </h2>
                    </div>
                    <button
                      onClick={() => handleNavigate('products')}
                      className="text-xs font-bold text-[#C74169] dark:text-[#E06287] hover:text-[#B3355A] flex items-center gap-1.5 transition-colors self-start sm:self-auto"
                    >
                      <span>{t.viewAllProducts}</span>
                      {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
                    {homeShowcaseProducts.slice(0, 4).map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        isFavorite={favorites.includes(product.id)}
                        language={language}
                        onToggleFavorite={handleToggleFavorite}
                        onViewDetails={openProductDetails}
                        onOrder={(p) => handleStartOrder(p)}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}


          </div>
        )}

        {/* -------------------------------------------------------------
            VIEW 2: FULL PRODUCTS CATALOG
        ------------------------------------------------------------- */}
        {activeTab === 'offers' && <OffersSection products={[...homeShowcaseProducts, ...products]} settings={settings} language={language} onOrder={(product, offerId) => handleStartOrder(product, undefined, 1, offerId)} />}

        {activeTab === 'products' && (
          <div className="py-10 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-start">
            {/* Header */}
            <div className="mb-8 space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#717772] dark:text-[#8D9690]">
                <button onClick={() => handleNavigate('home')} className="hover:text-[#1F2421] dark:hover:text-white">
                  {t.home}
                </button>
                <span>/</span>
                <span className="text-[#C74169] dark:text-[#E06287] font-semibold">
                  {showFavoritesOnly ? t.favorites : t.allProducts}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F2421] dark:text-white">
                {showFavoritesOnly ? t.favorites : t.allProducts}
              </h1>
              <p className="text-xs sm:text-sm text-[#555C57] dark:text-[#A8B0AA]">
                {t.categoriesSub}
              </p>
            </div>

            {/* Category Filter Horizontal Scroll Tabs */}
            {!showFavoritesOnly && (
              <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 no-scrollbar border-b border-[#F0EBE6] dark:border-[#262C28]">
                <button
                  type="button"
                  onClick={() => { setSelectedCategoryId('all'); setCatalogPage(1); }}
                  className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    selectedCategoryId === 'all'
                      ? 'bg-[#1F2421] text-white dark:bg-[#D45278] shadow-sm'
                      : 'bg-white dark:bg-[#1A1E1B] text-[#555C57] dark:text-[#D1D8D3] border border-[#E5DFD7] dark:border-[#2D332F] hover:border-[#1F2421]'
                  }`}
                >
                  {t.allProducts} ({productPageInfo.total})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => { setSelectedCategoryId(cat.id); setCatalogPage(1); }}
                    className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                      selectedCategoryId === cat.id
                        ? 'bg-[#1F2421] text-white dark:bg-[#D45278] shadow-sm'
                        : 'bg-white dark:bg-[#1A1E1B] text-[#555C57] dark:text-[#D1D8D3] border border-[#E5DFD7] dark:border-[#2D332F] hover:border-[#1F2421]'
                    }`}
                  >
                    {cat.name} ({cat.productCount ?? 0})
                  </button>
                ))}
              </div>
            )}

            {/* Filter & Sort Bar */}
            <div className="bg-[#FAF8F5] dark:bg-[#181C19] p-4 rounded-2xl border border-[#EFE9E2] dark:border-[#262C28] mb-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              {/* Search in products */}
              <div className="relative flex-1 max-w-md">
                <input
                  type="text"
                  value={filterSearchQuery}
                  onChange={(e) => { setFilterSearchQuery(e.target.value); setCatalogPage(1); }}
                  placeholder={t.quickSearchInProducts}
                  className="w-full pe-9 ps-3 py-2 rounded-xl border border-[#D9D2C9] dark:border-[#2D332F] text-xs bg-white dark:bg-[#1E2320] text-[#1F2421] dark:text-white focus:outline-none focus:border-[#C74169]"
                />
                <Search className="w-4 h-4 text-[#9CA3AF] absolute end-3 top-2.5" />
              </div>

              {/* Toggles & Sort dropdown */}
              <div className="flex flex-wrap items-center gap-3">
                {/* In stock toggle */}
                <button
                  type="button"
                  onClick={() => { setFilterInStockOnly(!filterInStockOnly); setCatalogPage(1); }}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                    filterInStockOnly
                      ? 'bg-[#EBF5ED] dark:bg-[#1A3320] text-[#25D366] dark:text-[#42E67D] border-[#C6ECD1] dark:border-[#295634]'
                      : 'bg-white dark:bg-[#1E2320] text-[#555C57] dark:text-[#A8B0AA] border-[#D9D2C9] dark:border-[#2D332F]'
                  }`}
                >
                  {t.inStockOnly}
                </button>

                {/* Best seller toggle */}
                <button
                  type="button"
                  onClick={() => { setFilterBestSellersOnly(!filterBestSellersOnly); setCatalogPage(1); }}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                    filterBestSellersOnly
                      ? 'bg-[#FFF0F4] dark:bg-[#2A161E] text-[#C74169] dark:text-[#E06287] border-[#F5E1E8] dark:border-[#3D202B]'
                      : 'bg-white dark:bg-[#1E2320] text-[#555C57] dark:text-[#A8B0AA] border-[#D9D2C9] dark:border-[#2D332F]'
                  }`}
                >
                  {t.bestSellersOnly}
                </button>

                {/* Sort dropdown */}
                <select
                  value={productSortBy}
                  onChange={(e) => { setProductSortBy(e.target.value as any); setCatalogPage(1); }}
                  className="px-3 py-2 rounded-xl border border-[#D9D2C9] dark:border-[#2D332F] text-xs bg-white dark:bg-[#1E2320] text-[#1F2421] dark:text-white focus:outline-none"
                >
                  <option value="newest">{t.sortByNewest}</option>
                  <option value="price-asc">{t.sortByPriceAsc}</option>
                  <option value="price-desc">{t.sortByPriceDesc}</option>
                  <option value="name">{t.sortByName}</option>
                </select>
              </div>
            </div>

            {/* Products Grid */}
            {catalogLoading ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4" aria-label={language === 'ar' ? 'جارٍ تحميل المنتجات' : 'Loading products'}>
                {Array.from({ length: 8 }, (_, index) => <ProductCardSkeleton key={index} />)}
              </div>
            ) : sortedProducts.length === 0 ? (
              <div className="py-16 text-center space-y-3 bg-white dark:bg-[#181C19] rounded-3xl border border-[#EFE9E2] dark:border-[#262C28] p-8">
                <p className="text-base font-bold text-[#1F2421] dark:text-white">
                  {showFavoritesOnly
                    ? (language === 'ar' ? 'لم تضيفي منتجات إلى المفضلة بعد' : 'Your wishlist is empty')
                    : t.noProductsFound}
                </p>
                <p className="text-xs text-[#717772] dark:text-[#8D9690]">
                  {showFavoritesOnly
                    ? (language === 'ar' ? 'اضغطي على علامة القلب في أي منتج لحفظه هنا والعودة إليه لاحقًا.' : 'Tap the heart on any product to save it here for later.')
                    : (language === 'ar' ? 'جربي إعادة ضبط خيارات الفلترة أو تصفح كافة الأقسام.' : 'Try adjusting your filters or browse all categories.')}
                </p>
                <button
                  onClick={() => {
                    setSelectedCategoryId('all');
                    setFilterInStockOnly(false);
                    setFilterBestSellersOnly(false);
                    setFilterSearchQuery('');
                    setShowFavoritesOnly(false);
                    setCatalogPage(1);
                    setActiveTab('products');
                  }}
                  className="px-5 py-2.5 rounded-full bg-[#1F2421] dark:bg-[#2D332F] text-white text-xs font-bold hover:bg-[#C74169] transition-all"
                >
                  {t.resetFilters}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                {sortedProducts.map((product) => (
                  <ProductCard
                        key={product.id}
                        product={product}
                        isFavorite={favorites.includes(product.id)}
                        language={language}
                        onToggleFavorite={handleToggleFavorite}
                        onViewDetails={openProductDetails}
                        onOrder={(p) => handleStartOrder(p)}
                      />
                ))}
              </div>
            )}

            {!catalogLoading && productPageInfo.totalPages > 1 && (
              <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-[#EFE9E2] pt-5 dark:border-[#262C28] sm:flex-row">
                <p className="text-xs text-[#717772] dark:text-[#8D9690]">
                  {language === 'ar'
                    ? `عرض ${(productPageInfo.page - 1) * productPageInfo.pageSize + 1}–${Math.min(productPageInfo.page * productPageInfo.pageSize, productPageInfo.total)} من ${productPageInfo.total} منتج · صفحة ${productPageInfo.page} من ${productPageInfo.totalPages}`
                    : `Showing ${(productPageInfo.page - 1) * productPageInfo.pageSize + 1}–${Math.min(productPageInfo.page * productPageInfo.pageSize, productPageInfo.total)} of ${productPageInfo.total} products · Page ${productPageInfo.page} of ${productPageInfo.totalPages}`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!productPageInfo.hasPreviousPage}
                    onClick={() => { setCatalogPage((page) => Math.max(1, page - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className="rounded-xl border border-[#D9D2C9] px-4 py-2 text-xs font-semibold text-[#4A4E4B] transition-colors hover:border-[#C74169] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2D332F] dark:text-[#D1D8D3]"
                  >
                    {language === 'ar' ? 'السابق' : 'Previous'}
                  </button>
                  <button
                    type="button"
                    disabled={!productPageInfo.hasNextPage}
                    onClick={() => { setCatalogPage((page) => page + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className="rounded-xl border border-[#D9D2C9] px-4 py-2 text-xs font-semibold text-[#4A4E4B] transition-colors hover:border-[#C74169] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2D332F] dark:text-[#D1D8D3]"
                  >
                    {language === 'ar' ? 'التالي' : 'Next'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* -------------------------------------------------------------
            VIEW 3: CATEGORIES VIEW
        ------------------------------------------------------------- */}
        {activeTab === 'categories' && (
          <div className="py-10 sm:py-16">
            <CategoriesSection
              categories={categories}
              selectedCategoryId={selectedCategoryId}
              language={language}
              onSelectCategory={(catId) => handleNavigate('products', catId)}
            />
          </div>
        )}

        {/* -------------------------------------------------------------
            VIEW 4: ABOUT US
        ------------------------------------------------------------- */}
        {activeTab === 'about' && (
          <div className="py-12 sm:py-20 max-w-4xl mx-auto px-4 sm:px-6 text-start space-y-8">
            <div className="space-y-3">
              <span className="text-xs font-bold uppercase text-[#C74169] dark:text-[#E06287] bg-[#FFF0F4] dark:bg-[#2A161E] px-3.5 py-1.5 rounded-full">
                {t.about}
              </span>
              <h1 className="text-3xl sm:text-4xl font-black text-[#1F2421] dark:text-white">
                {language === 'ar' ? 'عن متجر توليب للعناية الطبيعية' : 'About Tulip Natural Care'}
              </h1>
              <p className="text-sm text-[#717772] dark:text-[#8D9690]">
                {t.brandBadge}
              </p>
            </div>

            <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#181C19] border border-[#EFE9E2] dark:border-[#262C28] shadow-sm space-y-4 text-sm text-[#4A4E4B] dark:text-[#D1D8D3] leading-relaxed">
              <p>{settings.aboutUsText}</p>
              <p>
                {t.philosophyDesc}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#181C19] border border-[#EFE9E2] dark:border-[#262C28] space-y-2">
                <Leaf className="w-6 h-6 text-[#3B6948] dark:text-[#529E67]" />
                <h3 className="font-bold text-sm text-[#1F2421] dark:text-white">{t.natural100}</h3>
                <p className="text-xs text-[#717772] dark:text-[#8D9690]">{t.natural100Sub}</p>
              </div>
              <div className="p-5 rounded-2xl bg-white dark:bg-[#181C19] border border-[#EFE9E2] dark:border-[#262C28] space-y-2">
                <ShieldCheck className="w-6 h-6 text-[#C74169] dark:text-[#E06287]" />
                <h3 className="font-bold text-sm text-[#1F2421] dark:text-white">{t.noHarmfulChemicals}</h3>
                <p className="text-xs text-[#717772] dark:text-[#8D9690]">{t.noHarmfulChemicalsDesc}</p>
              </div>
              <div className="p-5 rounded-2xl bg-white dark:bg-[#181C19] border border-[#EFE9E2] dark:border-[#262C28] space-y-2">
                <Truck className="w-6 h-6 text-[#2563EB] dark:text-[#60A5FA]" />
                <h3 className="font-bold text-sm text-[#1F2421] dark:text-white">{t.fastOrder}</h3>
                <p className="text-xs text-[#717772] dark:text-[#8D9690]">{t.codDisclaimer}</p>
              </div>
            </div>
          </div>
        )}

        {/* -------------------------------------------------------------
            VIEW 5: CONTACT US
        ------------------------------------------------------------- */}
        {activeTab === 'contact' && (
          <div className="py-12 sm:py-20 max-w-4xl mx-auto px-4 sm:px-6 text-start space-y-8">
            <div className="space-y-3">
              <span className="text-xs font-bold uppercase text-[#25D366] bg-[#EBF8EE] dark:bg-[#1A3121] px-3.5 py-1.5 rounded-full">
                {t.contact}
              </span>
              <h1 className="text-3xl sm:text-4xl font-black text-[#1F2421] dark:text-white">
                {t.contactTitle}
              </h1>
              <p className="text-sm text-[#717772] dark:text-[#8D9690]">
                {t.contactSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* WhatsApp Card */}
              <div className="p-6 rounded-3xl bg-[#EBF8EE] dark:bg-[#152B1B] border border-[#C6ECD1] dark:border-[#204E2D] space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#25D366] text-white flex items-center justify-center">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#1F2421] dark:text-white">{t.ownerWhatsApp}</h3>
                  <p className="text-xs text-[#1E5C31] dark:text-[#5BE886] mt-1">
                    {t.ownerWhatsAppDesc}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#1F2421] dark:text-white mt-2" dir="ltr">
                    +967 {settings.whatsappPhone}
                  </p>
                </div>
                <a
                  href={settings.whatsappOfficialLink || `https://wa.me/967${settings.whatsappPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 rounded-2xl bg-[#25D366] hover:bg-[#20BA57] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t.startChatNow}</span>
                </a>
              </div>

              {/* Social & Delivery Coverage */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#181C19] border border-[#EFE9E2] dark:border-[#262C28] space-y-4 shadow-sm">
                <h3 className="text-lg font-bold text-[#1F2421] dark:text-white">{t.otherChannels}</h3>
                <div className="space-y-3 text-xs">
                  <a
                    href={settings.facebookUrl || 'https://www.facebook.com/profile.php?id=61593499303278'}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-3 rounded-xl border border-[#D9D2C9] dark:border-[#2D332F] hover:border-[#1877F2] transition-colors"
                  >
                    <span className="font-semibold text-[#1F2421] dark:text-white">{t.facebookOfficial}</span>
                    <Facebook className="w-4 h-4 text-[#1877F2]" />
                  </a>

                  <a
                    href={settings.instagramUrl || 'https://www.instagram.com/tolip.s14/'}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-3 rounded-xl border border-[#D9D2C9] dark:border-[#2D332F] hover:border-[#E1306C] transition-colors"
                  >
                    <span className="font-semibold text-[#1F2421] dark:text-white">{t.instagramAccount}</span>
                    <Instagram className="w-4 h-4 text-[#E1306C]" />
                  </a>
                </div>

                <div className="pt-2 text-xs text-[#717772] dark:text-[#8D9690] space-y-1">
                  <p className="font-bold text-[#1F2421] dark:text-white">{language === 'ar' ? 'مناطق التغطية:' : 'Coverage:'}</p>
                  <p>{t.deliveryCoverageText}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </motion.main>
      </AnimatePresence>

      {/* Footer */}
      <Footer
        settings={settings}
        categories={categories}
        language={language}
        theme={theme}
        activeTab={activeTab}
        onNavigate={handleNavigate}
        onOpenPolicy={(pType) => setPolicyType(pType)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

        </>
      )}

      {/* -------------------------------------------------------------
          MODALS & DRAWERS
      ------------------------------------------------------------- */}

      <Suspense fallback={null}>
        {isTrackingOpen && (
          <TrackingModal isOpen={isTrackingOpen} language={language} onClose={() => setIsTrackingOpen(false)} />
        )}

        {isCheckoutOpen && (
          <CheckoutModal
            offerId={checkoutOfferId}
            offer={checkoutOffer}
            isOpen={isCheckoutOpen}
            product={checkoutProduct}
            initialVariantId={checkoutVariantId}
            initialQuantity={checkoutQuantity}
            settings={settings}
            language={language}
            onClose={() => {
              setIsCheckoutOpen(false);
              setCheckoutProduct(null);
              setCheckoutVariantId('');
              setCheckoutQuantity(1);
              setCheckoutOfferId(undefined);
              setCheckoutOffer(undefined);
            }}
            onOrderSuccess={(order, whatsappUrl) => {
              setIsCheckoutOpen(false);
              setCheckoutProduct(null);
              setCheckoutVariantId('');
              setCheckoutQuantity(1);
              setCheckoutOfferId(undefined);
              setCheckoutOffer(undefined);
              setCompletedOrder({ order, whatsappUrl });
            }}
          />
        )}

        {completedOrder && (
          <OrderSuccessModal
            order={completedOrder.order}
            whatsappUrl={completedOrder.whatsappUrl}
            settings={settings}
            language={language}
            onClose={() => setCompletedOrder(null)}
          />
        )}



        {isSearchOpen && (
          <SearchModal
            isOpen={isSearchOpen}
            products={products}
            categories={categories}
            language={language}
            onClose={() => setIsSearchOpen(false)}
            onSelectProduct={openProductDetails}
          />
        )}

        {policyType && (
          <PolicyModal
            type={policyType}
            settings={settings}
            language={language}
            onClose={() => setPolicyType(null)}
          />
        )}
      </Suspense>

      {/* Load the admin-only bundle only when the dashboard is opened. */}
      <Suspense fallback={null}>
        {isAdminOpen && (
          <AdminDashboard
            isOpen={isAdminOpen}
            onClose={() => setIsAdminOpen(false)}
            onStoreUpdated={fetchStoreData}
          />
        )}
      </Suspense>

      {/* Floating WhatsApp Live Chat Widget */}
      {settings && !selectedProduct && (
        <WhatsAppChatWidget
          settings={settings}
          language={language}
        />
      )}
    </div>
  );
}
