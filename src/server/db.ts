import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool } from 'pg';
import { getRelationalOrderPage, getRelationalProductPage, loadRelationalStore, persistRelationalChanges, type RelationalPage } from './relational-store.ts';
import type {
  Category,
  Product,
  Order,
  StoreSettings,
  AdminStats,
  OrderStatus,
  StoreOffer,
  ProductReview,
  ProductReviewStatus,
  ProductReviewSource,
} from '../types/store.ts';

dotenv.config();

/**
 * Normalize PostgreSQL URLs without weakening TLS verification.
 * This keeps the current pg-connection-string behavior explicit across
 * future major versions of node-postgres.
 */
export function normalizeNeonConnectionString(connectionString: string): string {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return connectionString;
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    return connectionString;
  }

  parsed.searchParams.set('sslmode', 'verify-full');
  return parsed.toString();
}

export interface NeonInitializationReadiness {
  schemaReady: boolean;
  migrationsReady: boolean;
  rowLevelSecurityReady: boolean;
  perfumeCategoryReady: boolean;
  productCurrencyPricesReady?: boolean;
  productRegionalDiscountPricesReady?: boolean;
  offerFixedCurrencyReady?: boolean;
  adminSessionsReady?: boolean;
  orderCurrencyReady?: boolean;
  orderConfirmationReady?: boolean;
  productReviewsReady?: boolean;
}

/**
 * Healthy, already-migrated instances perform read-only initialization and
 * may share the startup lock. Any incomplete state retains exclusive access
 * so startup repair cannot race with another function instance.
 */
export function getNeonInitializationLockQuery(readiness: NeonInitializationReadiness): string {
  const canInitializeConcurrently = readiness.schemaReady &&
    readiness.migrationsReady &&
    readiness.rowLevelSecurityReady &&
    readiness.perfumeCategoryReady &&
    readiness.productCurrencyPricesReady !== false && readiness.productRegionalDiscountPricesReady !== false &&
    readiness.offerFixedCurrencyReady !== false &&
    readiness.adminSessionsReady !== false &&
    readiness.orderCurrencyReady !== false &&
    readiness.orderConfirmationReady !== false &&
    readiness.productReviewsReady !== false;

  return canInitializeConcurrently
    ? 'SELECT pg_advisory_xact_lock_shared(7319462027)'
    : 'SELECT pg_advisory_xact_lock(7319462027)';
}

// In-app database file location
// Keep the committed seed outside Vite's public dist directory and never write
// live local orders/admin state back into the tracked seed file.
const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'store_database.runtime.json');
const DB_SEED_FILE = path.join(DB_DIR, 'store_database.json');

export interface DatabaseSchema {
  version: number;
  adminUser: {
    id: string;
    email: string;
    passwordHash: string;
    salt: string;
    sessionVersion?: string;
    bootstrapCompleted?: boolean;
    name: string;
  };
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  orders: Order[];
  offers?: StoreOffer[];
  reviews?: ProductReview[];
}

export type StoreDataSection = 'adminUser' | 'settings' | 'categories' | 'products' | 'offers' | 'orders';
export type DirtyRecords = Map<StoreDataSection, Set<string>>;

export interface StoreRequestContext {
  client: any | null;
  data: DatabaseSchema;
  readOnly: boolean;
  dirtyRecords: DirtyRecords;
  adminSessionValid: boolean;
}

export interface StoreRequestIdentity {
  adminCandidate?: ReturnType<typeof verifyToken>;
  loginEmail?: string;
  trackingOrderNumber?: string;
  trackingPhone?: string;
}


function mapProductReviewRow(row: any): ProductReview {
  let images: string[] = [];
  if (Array.isArray(row.images)) images = row.images.filter((item: unknown): item is string => typeof item === 'string');
  else if (typeof row.images === 'string') {
    try {
      const parsed = JSON.parse(row.images);
      if (Array.isArray(parsed)) images = parsed.filter((item: unknown): item is string => typeof item === 'string');
    } catch { images = []; }
  }
  const date = (value: unknown) => {
    const parsed = value instanceof Date ? value : new Date(String(value || ''));
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : new Date().toISOString();
  };
  return {
    id: String(row.id),
    productId: String(row.product_id),
    customerName: String(row.customer_name || ''),
    rating: Number(row.rating) || 0,
    comment: String(row.comment || ''),
    images,
    status: row.status as ProductReviewStatus,
    source: row.source as ProductReviewSource,
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

const ALL_STORE_SECTIONS = new Set<StoreDataSection>([
  'adminUser', 'settings', 'categories', 'products', 'offers', 'orders',
]);

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!/^[a-f0-9]{128}$/i.test(expectedHash)) return false;
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(expectedHash, 'hex'));
}

function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32 || configured === 'change-this-to-a-secure-random-secret-key') {
      throw new Error('Production requires AUTH_SECRET with at least 32 characters.');
    }
    return configured;
  }
  return configured || 'local-development-only-tulip-auth-secret';
}

export interface AdminTokenPayload {
  email: string;
  id: string;
  sessionVersion: string;
  sessionId: string;
  role: 'admin';
}

export function generateToken(payload: AdminTokenPayload, expiresAt = Date.now() + 12 * 60 * 60 * 1000): string {
  const secret = getAuthSecret();
  const data = Buffer.from(JSON.stringify({ ...payload, exp: expiresAt })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${signature}`;
}

export function verifyToken(token: string): AdminTokenPayload | null {
  try {
    const [data, signature, extra] = token.split('.');
    if (!data || !signature || extra) return null;
    const secret = getAuthSecret();
    const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    const actual = Buffer.from(signature);
    const expected = Buffer.from(expectedSig);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const decoded = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!decoded.exp || decoded.exp < Date.now() || !decoded.email || !decoded.id ||
        !decoded.sessionVersion || !decoded.sessionId || decoded.role !== 'admin') return null;
    return {
      email: String(decoded.email),
      id: String(decoded.id),
      sessionVersion: String(decoded.sessionVersion),
      sessionId: String(decoded.sessionId),
      role: 'admin',
    };
  } catch {
    return null;
  }
}

// Initial seed data based on the exact user specification
function createDefaultDatabase(): DatabaseSchema {
  const adminSalt = crypto.randomBytes(16).toString('hex');
  const initialPassword = process.env.ADMIN_PASSWORD || crypto.randomBytes(32).toString('base64url');
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@tulip.ye';

  const defaultSettings: StoreSettings = {
    storeName: 'توليب – Tulip Natural Care',
    storeTagline: 'عناية طبيعية فاخرة للبشرة والجسم والشعر',
    storeDescription: 'علامة تجارية يمنية رائدة متخصصة في مستحضرات العناية الطبيعية المبتكرة من خيرات الطبيعة، صُنعت بعناية فائقة لتبرز جمالك الطبيعي بأمان وفعالية.',
    logoUrl: '',
    whatsappPhone: '771968642',
    whatsappOfficialLink: 'https://wa.me/message/QDUISDBNS6NEC1',
    facebookUrl: 'https://facebook.com/tulipnaturalcare',
    instagramUrl: 'https://instagram.com/tulip_natural_care',
    heroHeadline: 'جمالك يبدأ من عناية طبيعية',
    heroSubtext: 'اكتشفي منتجات توليب المختارة بعناية لتمنح بشرتك وجسمك وشعرك عناية مميزة كل يوم.',
    heroImage: '/src/assets/images/hero_tulip_botanical_1795590417391.jpg',
    deliveryFeeGeneralNote: 'تحدد رسوم التوصيل وفق العملة والمدينة المختارة',
    // Exchange values are expressed in old northern Yemeni riyals per one unit.
    southToNorthRate: 0.339928,
    sarToNorthRate: 139.5,
    cities: [
      { city: 'صنعاء', fee: 2000, estimatedDays: 'خلال 24-48 ساعة' },
      { city: 'عدن', fee: 3500, estimatedDays: 'خلال 2-3 أيام' },
      { city: 'تعز', fee: 3000, estimatedDays: 'خلال 2-3 أيام' },
      { city: 'إب', fee: 2500, estimatedDays: 'خلال 24-48 ساعة' },
      { city: 'حضرموت (المكلا)', fee: 4000, estimatedDays: 'خلال 3-4 أيام' },
      { city: 'الحديدة', fee: 3000, estimatedDays: 'خلال 2-3 أيام' },
      { city: 'ذمار', fee: 2500, estimatedDays: 'خلال 24-48 ساعة' },
      { city: 'باقي المحافظات', fee: null, estimatedDays: 'تحدد عبر واتساب' },
    ],
    deliveryPolicy: 'يتم توصيل الطلبات في جميع محافظات الجمهورية اليمنية. بعد تسجيل طلبك، يتواصل معك فريق متجر توليب عبر واتساب لتأكيد العنوان والتكلفة الدقيقة للتوصيل وموعد التسليم. الدفع يتم عند الاستلام يداً بيد.',
    returnPolicy: 'نحرص على رضا عملائنا التام. في حال وجود أي ملاحظة أو تلف أثناء النقل، يرجى التواصل معنا عبر واتساب خلال 48 ساعة من الاستلام مع تصوير المنتج لمعالجة الأمر فوراً بما يرضيكم.',
    privacyPolicy: 'نلتزم التزاماً تاماً بحماية خصوصية عملائنا. تُستخدم البيانات الشخصية وأرقام الهواتف والعناوين فقط لتنسيق توصيل الطلبات والتواصل المباشر معكم ولا يتم مشاركتها إطلاقاً مع أي أطراف أخرى.',
    aboutUsText: 'توليب هي علامة تجارية يمنية ولدت من شغف عميق بالعناية الطبيعية وأسرار الجمال الأصيل. ننتقي أفضل المكونات والزيوت والأعشاب الطبيعية لنقدم لكِ مستحضرات فاخرة وآمنة تمنح بشرتك وجسمك وشعرك التغذية والإشراقة التي تستحقينها.',
  };

  const defaultCategories: Category[] = [
    {
      id: 'cat-skin',
      name: 'تفتيح ومعالجة مشاكل البشرة',
      slug: 'skin-care-and-brightening',
      description: 'كريمات وصابونيات وسكراب طبيعي لتفتيح ونضارة البشرة ومعالجة التصبغات بلطف وأمان.',
      image: '/src/assets/images/product_skincare_cream_1795590418002.jpg',
      sortOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-moroccan',
      name: 'المجموعة المغربية',
      slug: 'moroccan-collection',
      description: 'أسرار الحمام المغربي الأصيل من تبريمة وصابون بلدي ومقشرات النيلة الزرقاء لنقاء ونعومة فائقة.',
      image: '/src/assets/images/product_moroccan_collection_1795590419516.jpg',
      sortOrder: 2,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-hair',
      name: 'العناية بالشعر',
      slug: 'hair-care',
      description: 'شامبو السدر الطبيعي وزيوت وأعشاب نقية لتطويل وتكثيف وتقوية بصيلات الشعر من الجذور.',
      image: '/src/assets/images/product_hair_oil_serum_1795590420472.jpg',
      sortOrder: 3,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-lashes-nails',
      name: 'العناية بالرموش والأظافر',
      slug: 'lashes-and-nails',
      description: 'سيرومات مركزة وموردات طبيعية لتقوية الأظافر وإطالة الرموش وتوريد الشفاه بمظهر حيوي جذاب.',
      image: '/src/assets/images/hero_tulip_botanical_1795590417391.jpg',
      sortOrder: 4,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-underarm',
      name: 'العناية بالإبط والأقدام',
      slug: 'underarm-and-feet',
      description: 'مزيلات عرق طبيعية وزيوت تقليل نمو الشعر ومرطبات توريد الأقدام لنعومة وانتعاش دائمين.',
      image: '/src/assets/images/product_skincare_cream_1795590418002.jpg',
      sortOrder: 5,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-body-slimming',
      name: 'التسمين والتنحيف',
      slug: 'body-shaping-slimming',
      description: 'خلطات طبيعية وأعشاب نقية مخصصة لدعم التوازن البدني والرشاقة بمكونات طبيعية وآمنة.',
      image: '/src/assets/images/product_hair_oil_serum_1795590420472.jpg',
      sortOrder: 6,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-perfumes',
      name: 'العطور والروائح والبخور',
      slug: 'perfumes-and-bakhour',
      description: 'عطور راقية وبخور يمني فاخر وبودرة ورائحة معطرة تدوم طويلاً وتمنحك أثراً عبقاً لا يُنسى.',
      image: '/src/assets/images/product_perfume_incense_1795590419608.jpg',
      sortOrder: 7,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  // All 25 exact products listed in the specification with their variants
  const defaultProducts: Product[] = [
    // القسم الأول: تفتيح ومعالجة مشاكل البشرة
    {
      id: 'prod-whitening-cream',
      name: 'كريم تبييض توليب',
      slug: 'tulip-whitening-cream',
      categoryId: 'cat-skin',
      description: 'تركيبة عشبية طبيعية مركزة لتفتيح لون البشرة وتوحيد لونها والتخلص من التصبغات والبقع الداكنة بلطف وأمان دون أي مواد تقشير كيميائية.',
      features: ['مكونات طبيعية 100%', 'تفتيح تدريجي آمن', 'يناسب الوجه والرقبة والمناطق الحساسة', 'خالٍ من الكورتيزون'],
      usageInstructions: 'يُوضع على بشرة نظيفة وجافة مساءً بحركات دائرية خفيفة حتى يمتصه الجلد تماماً. يُفضل استخدامه بانتظام للحصول على أفضل النتائج.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-wc-large', name: 'حجم كبير', price: 6500, originalPrice: 7500, stock: 25 },
        { id: 'v-wc-medium', name: 'حجم وسط', price: 4800, originalPrice: 5500, stock: 30 },
        { id: 'v-wc-small', name: 'حجم صغير', price: 3200, originalPrice: null, stock: 40 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-tulip-soap',
      name: 'صابونية توليب الطبيعية',
      slug: 'tulip-natural-soap',
      categoryId: 'cat-skin',
      description: 'صابونية غنية بالزيوت والأعشاب الطبيعية تنظف البشرة بعمق وتزيل الشوائب وتمنح الجلد ملمساً ناعماً كالحرير مع رائحة منعشة.',
      features: ['تنظيف لطيف وفعال', 'مزيج زيوت نقية ومرطبة', 'تساعد على إشراقة وتفتيح البشرة'],
      usageInstructions: 'تُدلك على الجسم المبلل بحركات دائرية وتُترك لمدة 3-5 دقائق ثم تُشطف جيداً بالماء الفاتر.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-ts-small', name: 'حجم صغير', price: 2800, originalPrice: null, stock: 35 },
        { id: 'v-ts-large', name: 'حجم كبير', price: 4500, originalPrice: 5000, stock: 20 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-body-moisturizer',
      name: 'مرطب الجسم الفاخر',
      slug: 'body-moisturizer',
      categoryId: 'cat-skin',
      description: 'لوشن ترطيب عميق للجسم غني بزبدة الشيا وزيت اللوز الطبيعي يحمي الجلد من الجفاف والتشققات ويمنحه نعومة تدوم طوال اليوم.',
      features: ['ترطيب عميق 24 ساعة', 'سريع الامتصاص وغير لزج', 'رائحة عطرية هادئة وجذابة'],
      usageInstructions: 'يُوزع بسخاء على كامل الجسم بعد الاستحمام أو كلما دعت الحاجة لترطيب مكثف.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-bm-standard', name: 'حجم قياسي', price: 4200, originalPrice: null, stock: 25 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-hibiscus-scrub',
      name: 'سكراب الكركدي والعكر الفاسي',
      slug: 'hibiscus-akar-fassi-scrub',
      categoryId: 'cat-skin',
      description: 'مقشر طبيعي استثنائي يجمع بين خلاصة الكركدي الغنية بمضادات الأكسدة ومسحوق العكر الفاسي الأصيل لإزالة خلايا الجلد الميتة وتوريد البشرة طبيعياً.',
      features: ['تقشير لطيف وتوريد طبيعي', 'تجديد فوري لخلايا البشرة', 'نعومة مخملية ولمعان صحي'],
      usageInstructions: 'يُفرد على البشرة المبللة ويدلك برقة بحركات دائرية لمدة دقيقتين ثم يُشطف جيداً بالماء الفاتر.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-hs-standard', name: 'حجم قياسي', price: 3800, originalPrice: 4400, stock: 18 },
      ],
      isFeatured: true,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم الثاني: المجموعة المغربية
    {
      id: 'prod-moroccan-tabrima',
      name: 'التبريمة المغربية بالأعشاب',
      slug: 'moroccan-tabrima',
      categoryId: 'cat-moroccan',
      description: 'خلطة التبريمة المغربية التقليدية بالأعشاب الطبيعية العطرية المنقية. تعمل على توحيد لون الجسم وإزالة التصبغات وإعادة النضارة للجلد.',
      features: ['مزيج أعشاب مغربية أصيلة', 'تنقية وتبييض الجسم', 'تفتح المسام وتزيل السموم'],
      usageInstructions: 'تُخلط ملعقتان من التبريمة مع ماء الورد أو الصابون المغربي وتُفرد على الجسم أثناء الحمام الساخن لمدة 15 دقيقة ثم تُشطف.',
      images: ['/src/assets/images/product_moroccan_collection_1795590419516.jpg'],
      variants: [
        { id: 'v-mt-standard', name: 'حجم قياسي', price: 3500, originalPrice: null, stock: 30 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-moroccan-soap',
      name: 'الصابون المغربي البلدي',
      slug: 'moroccan-black-soap',
      categoryId: 'cat-moroccan',
      description: 'صابون أسود بلدي مغربي طبيعي غني بزيت الزيتون البكر وفيتامين E، يهيئ البشرة للتقشير العميق بالليفة المغربية ويزيل الخلايا الميتة بكفاءة.',
      features: ['غني بزيت الزيتون وفيتامين E', 'ترطيب وتنعيم فوري', 'أساس الحمام المغربي الملكي'],
      usageInstructions: 'يُدهن على كامل الجسم بعد تعرضه للبخار أو الماء الدافئ لبضع دقائق، ثم يُشطف ويُفرك بالليفة المغربية.',
      images: ['/src/assets/images/product_moroccan_collection_1795590419516.jpg'],
      variants: [
        { id: 'v-ms-standard', name: 'حجم قياسي', price: 3000, originalPrice: 3500, stock: 25 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-blue-nila-scrub',
      name: 'مقشر النيلة الزرقاء الصحراوية',
      slug: 'blue-nila-scrub',
      categoryId: 'cat-moroccan',
      description: 'مقشر فاخر بخلاصة النيلة المغربية الزرقاء الصحراوية المشهورة بخصائصها الفائقة في تفتيح الركب والأكواع وتوحيد لون البشرة.',
      features: ['نيلة زرقاء مغربية طبيعية 100%', 'تفتيح الركب والأكواع والمناطق الداكنة', 'ملمس ناعم ورائحة هادئة'],
      usageInstructions: 'يُدلك على المناطق المستهدفة بحركات دائرية لمدة 3 دقائق ثم يُغسل جيداً بالماء.',
      images: ['/src/assets/images/product_moroccan_collection_1795590419516.jpg'],
      variants: [
        { id: 'v-bns-standard', name: 'حجم قياسي', price: 4000, originalPrice: 4800, stock: 20 },
      ],
      isFeatured: true,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم الثالث: العناية بالشعر
    {
      id: 'prod-sidr-shampoo',
      name: 'شامبو السدر الطبيعي',
      slug: 'natural-sidr-shampoo',
      categoryId: 'cat-hair',
      description: 'شامبو نباتي خالص مستخلص من أوراق السدر اليمني النقي، ينظف الفروة بلطف ويعالج القشرة ويقوي بصيلات الشعر ويمنحه حيوية ولمعاناً فائقاً.',
      features: ['خالٍ من السلفات والبارابين والسيليكون', 'يقلل تساقط الشعر ويقوي الجذور', 'مناسب للشعر العادي والدهني والمعالج'],
      usageInstructions: 'يُوضع على الشعر المبلل وتُدلك الفروة بأطراف الأصابع بلطف ثم يُشطف جيداً بالماء.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-ss-standard', name: 'حجم قياسي (300 مل)', price: 3800, originalPrice: null, stock: 35 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-hair-growth-oil',
      name: 'زيت تطويل الشعر المعجزة',
      slug: 'hair-growth-oil',
      categoryId: 'cat-hair',
      description: 'توليفة زيوت طبيعية معصورة على البارد تشمل زيت الخروع والسمسم واللوز والأرغان مدعمة بخلاصات عشبية لتسريع نمو الشعر وإطالته وتغذيته.',
      features: ['يحفز بصيلات الشعر الخاملة', 'يغذي أطراف الشعر ويمنع التقصف', 'نتائج ملحوظة مع الاستمرار'],
      usageInstructions: 'توضع قطرات على فروة الرأس وتُدلك لمدة 5 دقائق، يُترك لمدة ساعتين إلى ثلاث ساعات ثم يُغسل بالشامبو.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-hgo-standard', name: 'حجم قياسي (100 مل)', price: 4900, originalPrice: 5800, stock: 22 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-hair-thickening-powder',
      name: 'بودرة أعشاب تكثيف الشعر',
      slug: 'herbal-hair-thickening-powder',
      categoryId: 'cat-hair',
      description: 'مزيج فريد من الأعشاب الطبيعية المطحونة بعناية (السدر، المحلب، والروزماري) لملء الفراغات وتكثيف الشعر ومنحه قوة وحجماً طبيعياً.',
      features: ['تزيد كثافة الشعر وسماكته', 'تغذي الفروة بالعناصر الحيوية', 'خالية من أي إضافات كيميائية'],
      usageInstructions: 'تُخلط ملعقتان مع مغلي الأعشاب أو الزبادي حتى تتكون عجينة لينة، وتوضع ماسك على الشعر لمدة ساعة.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-htp-standard', name: 'حجم قياسي', price: 3600, originalPrice: null, stock: 20 },
      ],
      isFeatured: false,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم الرابع: العناية بالرموش والأظافر
    {
      id: 'prod-nail-serum',
      name: 'سيروم تطويل وتقوية الأظافر',
      slug: 'nail-growth-strengthening-serum',
      categoryId: 'cat-lashes-nails',
      description: 'سيروم زيتي مغذٍ غني بفيتامين E والكيراتين الطبيعي يقوي الأظافر الهشة ويمنع تكسرها ويساعد على نموها بشكل صحي وسريع.',
      features: ['يقوي الأظافر ويمنع تقصفها', 'يرطب الجلد المحيط بالظفر', 'فرشاة سهلة الاستخدام والامتصاص'],
      usageInstructions: 'يُدهن على الأظافر والجلد المحيط بها مرتين يومياً مع تدليك خفيف.',
      images: ['/src/assets/images/hero_tulip_botanical_1795590417391.jpg'],
      variants: [
        { id: 'v-ns-standard', name: 'حجم قياسي', price: 2500, originalPrice: null, stock: 30 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-lash-serum',
      name: 'سيروم تطويل وتكثيف الرموش',
      slug: 'eyelash-growth-density-serum',
      categoryId: 'cat-lashes-nails',
      description: 'تركيبة آمنة ولطيفة على العين بزيوت الخروع المعصورة على البارد وفيتامينات مغذية تطيل الرموش وتزيد كثافتها وجاذبيتها.',
      features: ['آمن على العيون الحساسة', 'فرشاة دقيقة لتطبيق مثالي', 'تكثيف وإطالة طبيعية للرموش والحواجب'],
      usageInstructions: 'يُمرر على جذور الرموش والحواجب قبل النوم على عيون نظيفة تماماً.',
      images: ['/src/assets/images/hero_tulip_botanical_1795590417391.jpg'],
      variants: [
        { id: 'v-ls-standard', name: 'حجم قياسي', price: 3000, originalPrice: 3500, stock: 25 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-lip-tint',
      name: 'مورد الشفايف الطبيعي',
      slug: 'natural-lip-tint',
      categoryId: 'cat-lashes-nails',
      description: 'بلسم ومورد شفايف طبيعي بخلاصة الشمندر والتوت وزبدة الكاكاو يمنح الشفاه لوناً وردياً جذاباً وترطيباً ناعماً يدوم ساعات طويلة.',
      features: ['لون وردي طبيعي جذاب', 'ترطيب فوري يمنع التشققات', 'مكونات صالحة للأكل وطبيعية 100%'],
      usageInstructions: 'يُطبق على الشفاه متى ما رغبتِ في لمسة توريد طبيعية وترطيب مخملي.',
      images: ['/src/assets/images/hero_tulip_botanical_1795590417391.jpg'],
      variants: [
        { id: 'v-lt-standard', name: 'حجم قياسي', price: 1800, originalPrice: null, stock: 45 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم الخامس: العناية بالإبط
    {
      id: 'prod-deodorant',
      name: 'مزيل العرق الطبيعي من توليب',
      slug: 'natural-deodorant',
      categoryId: 'cat-underarm',
      description: 'مزيل عرق كريمي طبيعي خالٍ تماماً من أملاح الألمنيوم الضارة، يقضي على البكتيريا المسببة للرائحة ويفتح منطقة الإبط بلطف.',
      features: ['خالٍ من الألمنيوم والكيماويات', 'حماية وانتعاش يدوم 48 ساعة', 'يساعد في تفتيح وتوحيد لون الإبط'],
      usageInstructions: 'تُوضع كمية صغيرة بحجم حبة الحمص على منطقة إبط نظيفة وجافة.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-deo-small', name: 'حجم صغير', price: 2200, originalPrice: null, stock: 40 },
        { id: 'v-deo-large', name: 'حجم كبير', price: 3800, originalPrice: 4200, stock: 30 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-hair-reducer-oil',
      name: 'زيت تقليل نمو الشعر',
      slug: 'hair-growth-inhibitor-oil',
      categoryId: 'cat-underarm',
      description: 'زيت طبيعي مستخلص من نبات السعد والنمل النقي يُضعف بصيلات الشعر غير المرغوب فيه ويقلل سرعة وكثافة نموه تدريجياً بعد الإزالة.',
      features: ['يبطئ نمو الشعر بشكل ملحوظ', 'يقلل سماكة الشعرة بعد كل استخدام', 'ينعم ويلطف البشرة بعد الحلاقة أو الشمع'],
      usageInstructions: 'يُدهن مباشرة بعد إزالة الشعر من الجذور يومياً لمدة 5 أيام متتالية بعد كل جلسة إزالة.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-hro-standard', name: 'حجم قياسي', price: 3400, originalPrice: 4000, stock: 20 },
      ],
      isFeatured: false,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-feet-balm',
      name: 'مرطب ومورد الأقدام',
      slug: 'feet-softening-and-pink-balm',
      categoryId: 'cat-underarm',
      description: 'بلسم مركز لعلاج تشققات القدمين والجفاف الشديد، مع لمسة توريد طبيعية بالكعبين ونعومة فائقة تعيد لقدميك حيويتهما.',
      features: ['علاج سريع لتشققات الكعبين', 'توريد وردي طبيعي وجذاب', 'ترطيب عميق بمواد شمعية وزيتية طبيعية'],
      usageInstructions: 'يُدهن على الأقدام قبل النوم وتُرتدى جوارب قطنية لنتائج مبهرة في الصباح.',
      images: ['/src/assets/images/product_skincare_cream_1795590418002.jpg'],
      variants: [
        { id: 'v-fb-standard', name: 'حجم قياسي', price: 2600, originalPrice: null, stock: 35 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم السادس: التسمين والتنحيف
    {
      id: 'prod-weight-gain-mix',
      name: 'خلطة التسمين الطبيعية',
      slug: 'natural-weight-gain-blend',
      categoryId: 'cat-body-slimming',
      description: 'خلطة مغذية ومقوية محضرة من أنقى المكسرات والعسل والحبوب الطبيعية لفتح الشهية وزيادة الوزن والكتلة البدنية بطريقة صحية وطبيعية.',
      features: ['مكونات طبيعية وغنية بالطاقة', 'تفتح الشهية وتمد الجسم بالحيوية', 'خالية من المواد الصناعية والهرمونات'],
      usageInstructions: 'تُؤخذ ملعقة كبيرة مرتين يومياً مذابة في كوب حليب دافئ بعد الوجبات الرئيسية.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-wgm-standard', name: 'حجم قياسي', price: 5500, originalPrice: 6200, stock: 15 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-slimming-herbs',
      name: 'أعشاب التنحيف والرشاقة',
      slug: 'natural-slimming-herbs',
      categoryId: 'cat-body-slimming',
      description: 'توليفة أعشاب برية منقية تساعد على تحسين الهضم والتخلص من الغازات والسوائل المحتبسة ودعم حرق الدهون بلطف ونقاء.',
      features: ['تحسين عملية الأيض والهضم', 'تخليص الجسم من السموم والانتفاخات', 'أعشاب طبيعية منتقاة بعناية'],
      usageInstructions: 'تُنقع ملعقة صغيرة في كوب ماء مغلي لمدة 10 دقائق وتُشرب دافئة بعد الوجبات.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-sh-size1', name: 'حجم أول (عبوة متوسطة)', price: 3400, originalPrice: null, stock: 25 },
        { id: 'v-sh-size2', name: 'حجم ثاني (عبوة كبيرة)', price: 5200, originalPrice: 6000, stock: 18 },
      ],
      isFeatured: false,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },

    // القسم السابع: العطور والروائح
    {
      id: 'prod-men-perfume',
      name: 'عطر توليب الرجالي الفاخر',
      slug: 'tulip-men-perfume',
      categoryId: 'cat-perfumes',
      description: 'عطر رجالي راقٍ يجمع بين نفحات العود والجلود وأخشاب الأرز مع لمسة توابل دافئة، حضور مهيب وثبات عالٍ يدوم طوال اليوم.',
      features: ['ثبات وفوحان استثنائي', 'تركيبة شرقية خشبية فاخرة', 'زجاجة كرستالية أنيقة'],
      usageInstructions: 'يُرش على نقاط النبض (المعصمين والرقبة وخلف الأذنين) لفوحان مثالي.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-mp-standard', name: 'حجم قياسي (100 مل)', price: 8500, originalPrice: 9500, stock: 15 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-women-perfume',
      name: 'عطر توليب النسائي الملكي',
      slug: 'tulip-women-perfume',
      categoryId: 'cat-perfumes',
      description: 'عطر أنثوي ساحر بنفحات زهور التوليب والياسمين وعبير المسك الأبيض والفانيليا الفاخرة، يمنحك هالة من الرقي والجاذبية التي تأسر الحواس.',
      features: ['رائحة زهرية مسكية ساحرة', 'ثبات فائق يدوم أكثر من 24 ساعة', 'إطلالة أنثوية مميزة لا تُنسى'],
      usageInstructions: 'يُرش على الملابس وأماكن النبض للاستمتاع بعبير فواح ومميز.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-wp-standard', name: 'حجم قياسي (100 مل)', price: 8500, originalPrice: 9500, stock: 20 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-body-powder',
      name: 'بودرة جسم معطرة',
      slug: 'perfumed-body-powder',
      categoryId: 'cat-perfumes',
      description: 'بودرة حريرية فائقة النعومة معطرة بروائح المسك والورد، تمنح الجسم ملمساً مخملياً وتساعد على امتصاص الرطوبة وانتعاش البشرة.',
      features: ['ملمس حريري ناعم', 'عطر مسكي هادئ ومريح', 'تحمي من الاحتكاك وتعطي انتعاشاً'],
      usageInstructions: 'تُوزع على الجسم بعد الاستحمام بالبف المرفق لنعومة وعبير منعش.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-bp-standard', name: 'حجم قياسي', price: 3200, originalPrice: null, stock: 25 },
      ],
      isFeatured: false,
      isBestSeller: false,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-hair-mist',
      name: 'رائحة الشعر (ميسك ومعطر للشعر)',
      slug: 'fragrant-hair-mist',
      categoryId: 'cat-perfumes',
      description: 'معطر شعر خفيف غني بزيت الأرغان وفيتامين B5 يمنح خصلات الشعر رائحة آسرة ولمعاناً صحياً دون أن يسبب أي جفاف للشعر.',
      features: ['خالٍ من الكحول المجفف للشعر', 'مدعم بزيت الأرغان المغذي', 'ثبات رائع مع حركة الشعر'],
      usageInstructions: 'يُرش برفق على أطراف الشعر من مسافة 20 سم بعد تصفيفه.',
      images: ['/src/assets/images/product_hair_oil_serum_1795590420472.jpg'],
      variants: [
        { id: 'v-hm-standard', name: 'حجم قياسي (50 مل)', price: 3800, originalPrice: 4200, stock: 30 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-body-mist',
      name: 'رائحة جسم (معطر الجسم الفواح)',
      slug: 'fragrant-body-mist',
      categoryId: 'cat-perfumes',
      description: 'سبلاش معطر للجسم بتركيبة خفيفة ومنعشة تنتشر برقة وتدوم لساعات، مثالي للاستخدام اليومي بعد الاستحمام.',
      features: ['انتعاش فوري يدوم طويلاً', 'لطيف جداً على البشرة', 'رائحة أنيقة منعشة تناسب كل الأوقات'],
      usageInstructions: 'يُرش مباشرة على كامل الجسم بعد الاستحمام.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-bmist-standard', name: 'حجم قياسي (150 مل)', price: 3500, originalPrice: null, stock: 25 },
      ],
      isFeatured: false,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-pyramid-bakhour',
      name: 'بخور أهرامات توليب',
      slug: 'tulip-pyramid-bakhour',
      categoryId: 'cat-perfumes',
      description: 'أهرامات بخور يمني ملكي محضرة يدوياً من دقة العود الفاخر والمسك والعنبر والزيوت العطرية العريقة، سهلة الاشتعال وتنشر أجواءً ساحرة.',
      features: ['شكل هرمي مميز وسهل الإشعال', 'دخان عطري كثيف وفوحان عالي', 'ثبات يدوم في أرجاء المنزل والملابس'],
      usageInstructions: 'يُشعل رأس الهرم حتى يجمر ثم يُوضع على المبخرة لينشر عبقه الملكي.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-pb-standard', name: 'عبوة أهرامات (12 حبة)', price: 4200, originalPrice: 4800, stock: 20 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'prod-discs-bakhour',
      name: 'بخور أقراص فاخر',
      slug: 'tulip-discs-bakhour',
      categoryId: 'cat-perfumes',
      description: 'أقراص بخور عرائسي يمني معتقة بأجود أنواع العطور الشرقية والظفر المعطر، متوفرة بثلاثة خيارات نغمية لتناسب مختلف الأذواق الرفيعة.',
      features: ['بخور عرائسي معتق على الأصول', 'ثلاث نكهات عطرية ملكية', 'فوحان عميق وثبات يدوم لأيام'],
      usageInstructions: 'يُوضع جزء من القرص على جمر هادئ في المبخرة لتبخير البيت والملابس ومجالس الضيوف.',
      images: ['/src/assets/images/product_perfume_incense_1795590419608.jpg'],
      variants: [
        { id: 'v-db-type1', name: 'النوع الأول (عود ملكي فاخر)', price: 4500, originalPrice: 5000, stock: 15 },
        { id: 'v-db-type2', name: 'النوع الثاني (مسك وعنبر عرائسي)', price: 4200, originalPrice: null, stock: 18 },
        { id: 'v-db-type3', name: 'النوع الثالث (زهري سويتي منعش)', price: 4000, originalPrice: null, stock: 20 },
      ],
      isFeatured: true,
      isBestSeller: true,
      isActive: true,
      inStock: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  return {
    version: 1,
    adminUser: {
      id: 'admin-1',
      email: adminEmail,
      passwordHash: hashPassword(initialPassword, adminSalt),
      salt: adminSalt,
      sessionVersion: crypto.randomUUID(),
      bootstrapCompleted: false,
      name: 'صاحب متجر توليب',
    },
    settings: defaultSettings,
    categories: defaultCategories,
    products: defaultProducts,
    orders: [],
    offers: [],
    reviews: [],
  };
}

class StoreDatabase {
  private baseData!: DatabaseSchema;
  private pool: Pool | null = null;
  private requestStorage = new AsyncLocalStorage<StoreRequestContext>();
  private localAdminSessions = new Map<string, {
    adminId: string;
    sessionVersion: string;
    expiresAt: number;
    revokedAt: number | null;
  }>();

  private get data(): DatabaseSchema {
    return this.requestStorage.getStore()?.data ?? this.baseData;
  }

  private set data(value: DatabaseSchema) {
    const context = this.requestStorage.getStore();
    if (context) context.data = value;
    else this.baseData = value;
  }

  constructor() {
    this.data = this.loadDatabase();
    if (!Array.isArray(this.data.offers)) this.data.offers = [];
    if (!Array.isArray(this.data.reviews)) this.data.reviews = [];

    // In production, the tracked seed file must never define the owner's login.
    // Use deployment secrets as the authoritative initial admin credentials.
    if (process.env.NODE_ENV === 'production') {
      const adminEmail = process.env.ADMIN_EMAIL?.trim();
      const adminPassword = process.env.ADMIN_PASSWORD;
      if (!adminEmail || !adminPassword || adminPassword.length < 12) {
        throw new Error('Production requires ADMIN_EMAIL and ADMIN_PASSWORD (minimum 12 characters).');
      }
      // Use a fresh random salt for the initial deployment-seeded admin password.
      // Existing Neon admin credentials remain authoritative after store initialization.
      const salt = crypto.randomBytes(16).toString('hex');
      this.data.adminUser.email = adminEmail;
      this.data.adminUser.salt = salt;
      this.data.adminUser.passwordHash = hashPassword(adminPassword, salt);
      this.data.adminUser.sessionVersion = crypto.randomUUID();
    }
  }

  private loadDatabase(): DatabaseSchema {
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }

      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.products && parsed.categories) {
          return parsed;
        }
      }

      // First run: initialize from the committed catalog seed. In production,
      // Neon persists the authoritative state; do not write into Vercel's read-only bundle.
      if (fs.existsSync(DB_SEED_FILE)) {
        const raw = fs.readFileSync(DB_SEED_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.products && parsed.categories) {
          if (process.env.NODE_ENV !== 'production') this.saveDirect(parsed);
          return parsed;
        }
      }
    } catch (err) {
      console.error('Error loading database, initializing fresh one:', err);
    }

    const initial = createDefaultDatabase();
    this.saveDirect(initial);
    return initial;
  }

  private saveDirect(dataToSave: DatabaseSchema) {
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      const tmpFile = `${DB_FILE}.tmp.${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(dataToSave, null, 2), 'utf8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.error('Failed to write database atomically:', err);
      throw new Error('تعذر حفظ بيانات المتجر. تحقق من صلاحية الكتابة أو إعداد قاعدة بيانات دائمة.');
    }
  }

  // Keep the requested perfumes section available in existing Neon stores too.
  // Older persistent rows may have been created before this category was seeded.
  private ensurePerfumesCategory(): void {
    if (!Array.isArray(this.data.categories)) this.data.categories = [];

    const existing = this.data.categories.find((category) => category.id === 'cat-perfumes');
    if (existing) {
      existing.name = 'العطور والروائح والبخور';
      existing.slug = 'perfumes-and-bakhour';
      existing.isActive = true;
      existing.description = existing.description || 'عطور راقية وبخور يمني فاخر وبودرة وروائح معطرة تدوم طويلاً وتمنحك أثراً عبقاً لا يُنسى.';
      existing.image = existing.image || '/src/assets/images/product_perfume_incense_1795590419608.jpg';
      return;
    }

    this.data.categories.push({
      id: 'cat-perfumes',
      name: 'العطور والروائح والبخور',
      slug: 'perfumes-and-bakhour',
      description: 'عطور راقية وبخور يمني فاخر وبودرة وروائح معطرة تدوم طويلاً وتمنحك أثراً عبقاً لا يُنسى.',
      image: '/src/assets/images/product_perfume_incense_1795590419608.jpg',
      sortOrder: Math.max(7, ...this.data.categories.map((category) => Number(category.sortOrder) || 0)) + 1,
      isActive: true,
      createdAt: new Date().toISOString(),
    });
  }

  public async initializePersistentStore(): Promise<void> {
    if (process.env.NODE_ENV !== 'production') return;
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('Production requires DATABASE_URL for Neon PostgreSQL.');
    if (this.pool) return;

    const pool = new Pool({
      connectionString: normalizeNeonConnectionString(connectionString),
      max: 5,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
    });
    // Keep the client handle nullable so failed pool.connect() calls are also
    // cleaned up. A checked-out client must be released before pool.end(), or
    // node-postgres waits for the very client that is still held by this scope.
    let client: any = null;
    let clientReleased = false;
    let transactionStarted = false;

    try {
      client = await pool.connect();
      await client.query('BEGIN');
      transactionStarted = true;
      await client.query("SET LOCAL lock_timeout = '10s'");
      await client.query("SET LOCAL statement_timeout = '20s'");
      // Startup is the only trusted bootstrap context. Normal API requests never receive it.
      await client.query("SELECT set_config('app.actor_role', 'bootstrap', true)");

      // Check readiness before selecting the lock mode. In a healthy migrated
      // store these checks and the subsequent hydration are read-only, so cold
      // Vercel instances can initialize concurrently instead of queueing behind
      // one exclusive Neon advisory lock.
      const schemaResult = await client.query(
        "SELECT to_regclass('public.tolip_store_state') IS NOT NULL AS legacy_exists, " +
        "to_regclass('public.tolip_schema_migrations') IS NOT NULL AS migrations_exist, " +
        "to_regclass('public.tolip_security_rate_limits') IS NOT NULL AS security_exists"
      );
      const schemaReady = Boolean(
        schemaResult.rows[0]?.legacy_exists &&
        schemaResult.rows[0]?.migrations_exist &&
        schemaResult.rows[0]?.security_exists
      );

      let migrationsReady = false;
      let rowLevelSecurityReady = false;
      let perfumeCategoryReady = false;
      let productCurrencyPricesReady = false;
      let productRegionalDiscountPricesReady = false;
      let offerFixedCurrencyReady = false;
      let adminSessionsReady = false;
      let orderCurrencyReady = false;
      let orderConfirmationReady = false;
      let productReviewsReady = false;

      if (schemaReady) {
        const migrationResult = await client.query(
          'SELECT version FROM tolip_schema_migrations WHERE version IN (1, 2, 3, 4, 5, 6, 7, 8, 9) ORDER BY version'
        );
        const installedVersions = new Set(migrationResult.rows.map((row: any) => Number(row.version)));
        migrationsReady = installedVersions.has(1) && installedVersions.has(2);

        const variantPriceColumnsResult = await client.query(
          "SELECT count(*)::int AS present FROM information_schema.columns " +
          "WHERE table_schema = 'public' AND table_name = 'tolip_product_variants' " +
          "AND column_name = ANY($1::text[])",
          [['price_sar', 'price_yer_south', 'price_yer_north']]
        );
        productCurrencyPricesReady = installedVersions.has(3) && Number(variantPriceColumnsResult.rows[0]?.present) === 3;
        const regionalDiscountColumnsResult = await client.query(
          "SELECT count(*)::int AS present FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tolip_product_variants' AND column_name = ANY($1::text[])",
          [['original_price_sar', 'original_price_yer_south', 'original_price_yer_north']]
        );
        productRegionalDiscountPricesReady = installedVersions.has(4) && Number(regionalDiscountColumnsResult.rows[0]?.present) === 3;
        const offerCurrencyColumnResult = await client.query(
          "SELECT count(*)::int AS present FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tolip_offers' AND column_name = 'fixed_currency'"
        );
        offerFixedCurrencyReady = installedVersions.has(5) && Number(offerCurrencyColumnResult.rows[0]?.present) === 1;

        const adminSessionsSecurityResult = await client.query(
          "SELECT c.relrowsecurity AND c.relforcerowsecurity AS rls_ready, " +
          "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'tolip_admin_sessions' AND p.policyname = 'tolip_admin_sessions_candidate_read') AS candidate_policy_ready, " +
          "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'tolip_admin_sessions' AND p.policyname = 'tolip_admin_sessions_admin_write') AS admin_policy_ready " +
          "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
          "WHERE n.nspname = 'public' AND c.relname = 'tolip_admin_sessions' AND c.relkind = 'r'"
        );
        const sessionSecurity = adminSessionsSecurityResult.rows[0];
        adminSessionsReady = installedVersions.has(6) && Boolean(
          sessionSecurity?.rls_ready &&
          sessionSecurity?.candidate_policy_ready &&
          sessionSecurity?.admin_policy_ready
        );

        const orderCurrencyColumnsResult = await client.query(
          "SELECT count(*)::int AS present FROM information_schema.columns " +
          "WHERE table_schema = 'public' AND table_name = 'tolip_orders' " +
          "AND column_name = ANY($1::text[])",
          [['currency', 'items_total_north', 'conversion_rate_to_north']]
        );
        orderCurrencyReady = installedVersions.has(7) && Number(orderCurrencyColumnsResult.rows[0]?.present) === 3;

        const orderConfirmationColumnResult = await client.query(
          "SELECT count(*)::int AS present FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tolip_orders' AND column_name = 'confirmed_at'"
        );
        orderConfirmationReady = installedVersions.has(8) && Number(orderConfirmationColumnResult.rows[0]?.present) === 1;

        const productReviewsSecurityResult = await client.query(
          "SELECT c.relrowsecurity AND c.relforcerowsecurity AS rls_ready, " +
          "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'tolip_product_reviews' AND p.policyname = 'tolip_product_reviews_read') AS read_policy_ready, " +
          "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'tolip_product_reviews' AND p.policyname = 'tolip_product_reviews_public_insert') AS public_insert_policy_ready, " +
          "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'tolip_product_reviews' AND p.policyname = 'tolip_product_reviews_admin_write') AS admin_write_policy_ready " +
          "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
          "WHERE n.nspname = 'public' AND c.relname = 'tolip_product_reviews' AND c.relkind = 'r'"
        );
        const reviewSecurity = productReviewsSecurityResult.rows[0];
        productReviewsReady = installedVersions.has(9) && Boolean(
          reviewSecurity?.rls_ready && reviewSecurity?.read_policy_ready &&
          reviewSecurity?.public_insert_policy_ready && reviewSecurity?.admin_write_policy_ready
        );

        const rlsResult = await client.query(
          "SELECT count(*)::int AS enabled FROM pg_class c " +
          "JOIN pg_namespace n ON n.oid = c.relnamespace " +
          "WHERE n.nspname = 'public' AND c.relkind = 'r' " +
          "AND c.relname = ANY($1::text[]) AND c.relrowsecurity AND c.relforcerowsecurity",
          [[
            'tolip_admin_users', 'tolip_store_settings', 'tolip_categories', 'tolip_products',
            'tolip_product_variants', 'tolip_offers', 'tolip_offer_products', 'tolip_orders',
            'tolip_order_items', 'tolip_schema_migrations', 'tolip_store_state',
            'tolip_security_rate_limits',
          ]]
        );
        rowLevelSecurityReady = Number(rlsResult.rows[0]?.enabled) === 12;

        if (migrationsReady && rowLevelSecurityReady) {
          const categoryResult = await client.query(
            "SELECT name, slug, description, image, is_active FROM tolip_categories WHERE id = 'cat-perfumes' LIMIT 1"
          );
          const category = categoryResult.rows[0];
          perfumeCategoryReady = Boolean(
            category &&
            category.name === 'العطور والروائح والبخور' &&
            category.slug === 'perfumes-and-bakhour' &&
            category.description &&
            category.image &&
            category.is_active
          );
        }
      }

      // Incomplete schema or a category requiring repair keeps the exclusive
      // lock. A fully healthy store uses a shared lock for read-only startup.
      await client.query(getNeonInitializationLockQuery({
        schemaReady,
        migrationsReady,
        rowLevelSecurityReady,
        perfumeCategoryReady,
        productCurrencyPricesReady,
        productRegionalDiscountPricesReady,
        offerFixedCurrencyReady,
        adminSessionsReady,
        orderCurrencyReady,
        orderConfirmationReady,
        productReviewsReady,
      }));

      if (!schemaReady || !migrationsReady) {
        throw new Error('Required Tolip database migrations are not installed.');
      }
      if (!rowLevelSecurityReady) {
        throw new Error('Tolip database Row Level Security is not fully enabled.');
      }

      // Add optional regional currency prices without changing existing product
      // prices. The exclusive startup lock ensures this migration runs once safely.
      if (!productCurrencyPricesReady) {
        await client.query(`ALTER TABLE tolip_product_variants ADD COLUMN IF NOT EXISTS price_sar numeric(12,2), ADD COLUMN IF NOT EXISTS price_yer_south numeric(12,2), ADD COLUMN IF NOT EXISTS price_yer_north numeric(12,2)`);
        await client.query("INSERT INTO tolip_schema_migrations (version, name) VALUES (3, 'product-variant-regional-currency-prices') ON CONFLICT (version) DO NOTHING");
      }
      if (!productRegionalDiscountPricesReady) {
        await client.query(`ALTER TABLE tolip_product_variants ADD COLUMN IF NOT EXISTS original_price_sar numeric(12,2), ADD COLUMN IF NOT EXISTS original_price_yer_south numeric(12,2), ADD COLUMN IF NOT EXISTS original_price_yer_north numeric(12,2)`);
        await client.query("INSERT INTO tolip_schema_migrations (version, name) VALUES (4, 'product-variant-regional-discount-prices') ON CONFLICT (version) DO NOTHING");
      }
      if (!offerFixedCurrencyReady) {
        await client.query("ALTER TABLE tolip_offers ADD COLUMN IF NOT EXISTS fixed_currency text NOT NULL DEFAULT 'yer_north'");
        await client.query("INSERT INTO tolip_schema_migrations (version, name) VALUES (5, 'fixed-currency-for-offers') ON CONFLICT (version) DO NOTHING");
      }
      if (!adminSessionsReady) {
        await client.query(
          "CREATE TABLE IF NOT EXISTS tolip_admin_sessions (" +
          "id text PRIMARY KEY, " +
          "admin_id text NOT NULL REFERENCES tolip_admin_users(id) ON DELETE CASCADE, " +
          "session_version text NOT NULL, " +
          "created_at timestamptz NOT NULL DEFAULT NOW(), " +
          "expires_at timestamptz NOT NULL, " +
          "revoked_at timestamptz NULL)"
        );
        await client.query(
          "CREATE INDEX IF NOT EXISTS tolip_admin_sessions_admin_active_idx " +
          "ON tolip_admin_sessions (admin_id, expires_at) WHERE revoked_at IS NULL"
        );
        await client.query("ALTER TABLE tolip_admin_sessions ENABLE ROW LEVEL SECURITY");
        await client.query("ALTER TABLE tolip_admin_sessions FORCE ROW LEVEL SECURITY");
        await client.query("DROP POLICY IF EXISTS tolip_admin_sessions_candidate_read ON tolip_admin_sessions");
        await client.query(
          "CREATE POLICY tolip_admin_sessions_candidate_read ON tolip_admin_sessions FOR SELECT USING (" +
          "current_setting('app.actor_role', true) = ANY (ARRAY['admin', 'bootstrap']) OR " +
          "id = NULLIF(current_setting('app.admin_candidate_session_id', true), ''))"
        );
        await client.query("DROP POLICY IF EXISTS tolip_admin_sessions_admin_write ON tolip_admin_sessions");
        await client.query(
          "CREATE POLICY tolip_admin_sessions_admin_write ON tolip_admin_sessions FOR ALL " +
          "USING (current_setting('app.actor_role', true) = ANY (ARRAY['admin', 'bootstrap'])) " +
          "WITH CHECK (current_setting('app.actor_role', true) = ANY (ARRAY['admin', 'bootstrap']))"
        );
        await client.query(
          "INSERT INTO tolip_schema_migrations (version, name) VALUES (6, 'multi-device-admin-sessions') ON CONFLICT (version) DO NOTHING"
        );
      }
      if (!orderCurrencyReady) {
        await client.query(
          "ALTER TABLE tolip_orders " +
          "ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'yer_north', " +
          "ADD COLUMN IF NOT EXISTS items_total_north numeric(12,2), " +
          "ADD COLUMN IF NOT EXISTS conversion_rate_to_north numeric(14,8) NOT NULL DEFAULT 1"
        );
        // Existing orders predate customer currency selection and are retained as northern-base orders.
        await client.query(
          "UPDATE tolip_orders SET items_total_north = items_total " +
          "WHERE items_total_north IS NULL AND items_total IS NOT NULL"
        );
        await client.query(
          "INSERT INTO tolip_schema_migrations (version, name) VALUES (7, 'customer-order-currency-and-northern-totals') ON CONFLICT (version) DO NOTHING"
        );
      }

      if (!orderConfirmationReady) {
        await client.query("ALTER TABLE tolip_orders ADD COLUMN IF NOT EXISTS confirmed_at timestamptz");
        // Backfill old confirmed sales using creation date; no confirmation date was stored then.
        await client.query(
          "UPDATE tolip_orders SET confirmed_at = created_at " +
          "WHERE confirmed_at IS NULL AND status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')"
        );
        await client.query(
          "INSERT INTO tolip_schema_migrations (version, name) VALUES (8, 'order-confirmation-timestamp') ON CONFLICT (version) DO NOTHING"
        );
      }
      if (!productReviewsReady) {
        await client.query(
          "CREATE TABLE IF NOT EXISTS tolip_product_reviews (" +
          "id text PRIMARY KEY, " +
          "product_id text NOT NULL REFERENCES tolip_products(id) ON DELETE CASCADE, " +
          "customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 60), " +
          "rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5), " +
          "comment text NOT NULL DEFAULT '', " +
          "images jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(images) = 'array' AND jsonb_array_length(images) <= 6), " +
          "status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')), " +
          "source text NOT NULL CHECK (source IN ('customer', 'admin')), " +
          "created_at timestamptz NOT NULL DEFAULT NOW(), " +
          "updated_at timestamptz NOT NULL DEFAULT NOW()" +
          ")"
        );
        await client.query("CREATE INDEX IF NOT EXISTS tolip_product_reviews_product_status_created_idx ON tolip_product_reviews (product_id, status, created_at DESC)");
        await client.query("GRANT SELECT, INSERT, UPDATE, DELETE ON tolip_product_reviews TO tolip_runtime");
        await client.query("ALTER TABLE tolip_product_reviews ENABLE ROW LEVEL SECURITY");
        await client.query("ALTER TABLE tolip_product_reviews FORCE ROW LEVEL SECURITY");
        await client.query("DROP POLICY IF EXISTS tolip_product_reviews_read ON tolip_product_reviews");
        await client.query(
          "CREATE POLICY tolip_product_reviews_read ON tolip_product_reviews FOR SELECT USING (" +
          "current_setting('app.actor_role', true) IN ('admin', 'bootstrap') OR " +
          "(status = 'approved' AND EXISTS (SELECT 1 FROM tolip_products p WHERE p.id = tolip_product_reviews.product_id AND p.is_active = true))" +
          ")"
        );
        await client.query("DROP POLICY IF EXISTS tolip_product_reviews_public_insert ON tolip_product_reviews");
        await client.query(
          "CREATE POLICY tolip_product_reviews_public_insert ON tolip_product_reviews FOR INSERT WITH CHECK (" +
          "current_setting('app.actor_role', true) = 'public' AND status = 'pending' AND source = 'customer' AND images = '[]'::jsonb AND " +
          "EXISTS (SELECT 1 FROM tolip_products p WHERE p.id = tolip_product_reviews.product_id AND p.is_active = true)" +
          ")"
        );
        await client.query("DROP POLICY IF EXISTS tolip_product_reviews_admin_write ON tolip_product_reviews");
        await client.query(
          "CREATE POLICY tolip_product_reviews_admin_write ON tolip_product_reviews FOR ALL USING (current_setting('app.actor_role', true) IN ('admin', 'bootstrap')) WITH CHECK (current_setting('app.actor_role', true) IN ('admin', 'bootstrap'))"
        );
        await client.query(
          "INSERT INTO tolip_schema_migrations (version, name) VALUES (9, 'product-reviews-with-multiple-images') ON CONFLICT (version) DO NOTHING"
        );
      }

      this.baseData = await loadRelationalStore(client, this.baseData, ALL_STORE_SECTIONS);

      // Persist only an actual repair made by ensurePerfumesCategory(). Do not
      // rewrite every category simply because production data differs from the
      // seed catalog; normal customer/admin edits remain untouched.
      const categoriesBeforeRepair = JSON.stringify(this.baseData.categories);
      this.ensurePerfumesCategory();
      if (JSON.stringify(this.baseData.categories) !== categoriesBeforeRepair) {
        const dirty: DirtyRecords = new Map([
          ['categories', new Set(this.baseData.categories.map((category) => category.id))],
        ]);
        await persistRelationalChanges(client, this.baseData, dirty);
      }

      await client.query('COMMIT');
      transactionStarted = false;
      this.pool = pool;
    } catch (error) {
      if (client && transactionStarted) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      if (client && !clientReleased) {
        clientReleased = true;
        try { client.release(); } catch {}
      }
      await pool.end().catch(() => undefined);
      throw error;
    } finally {
      if (client && !clientReleased) {
        clientReleased = true;
        client.release();
      }
    }
  }

  public async beginRequest(
    readOnly = false,
    scopes: ReadonlySet<StoreDataSection> = ALL_STORE_SECTIONS,
    identity: StoreRequestIdentity = {}
  ): Promise<StoreRequestContext> {
    if (!this.pool) {
      const candidate = identity.adminCandidate;
      const localSession = candidate ? this.localAdminSessions.get(candidate.sessionId) : undefined;
      const adminSessionValid = Boolean(
        candidate &&
        localSession &&
        !localSession.revokedAt &&
        localSession.expiresAt > Date.now() &&
        localSession.adminId === candidate.id &&
        localSession.sessionVersion === candidate.sessionVersion &&
        this.baseData.adminUser.id === candidate.id &&
        this.baseData.adminUser.email.toLowerCase() === candidate.email.toLowerCase() &&
        this.baseData.adminUser.sessionVersion === candidate.sessionVersion
      );
      return {
        client: null,
        data: this.baseData,
        readOnly,
        dirtyRecords: new Map(),
        adminSessionValid,
      };
    }

    let client: any = null;
    let transactionStarted = false;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN');
      transactionStarted = true;
      await client.query("SET LOCAL lock_timeout = '8s'");
      await client.query("SET LOCAL statement_timeout = '12s'");
      await client.query(
        readOnly
          ? 'SELECT pg_advisory_xact_lock_shared(7319462026)'
          : 'SELECT pg_advisory_xact_lock(7319462026)'
      );

      // Default-deny request context. Admin rights are granted only after the
      // signed token is matched against the current database session version.
      // Apply transaction-local security context in one round trip instead of
      // seven sequential Neon queries on every API request.
      await client.query(
        `SELECT
           set_config('app.actor_role', 'public', true),
           set_config('app.admin_candidate_id', $1, true),
           set_config('app.admin_candidate_session_id', $2, true),
           set_config('app.login_email', $3, true),
           set_config('app.track_order_number', $4, true),
           set_config('app.track_order_phone', $5, true),
           set_config('app.created_order_id', '', true),
           set_config('app.rate_limit_access', 'false', true)`,
        [
          identity.adminCandidate?.id || '',
          identity.adminCandidate?.sessionId || '',
          identity.loginEmail?.trim().toLowerCase() || '',
          identity.trackingOrderNumber?.trim() || '',
          identity.trackingPhone?.replace(/[^0-9]/g, '') || '',
        ]
      );

      let adminSessionValid = false;
      if (identity.adminCandidate) {
        const candidateResult = await client.query(
          'SELECT id, email, session_version FROM tolip_admin_users WHERE id = $1 LIMIT 1',
          [identity.adminCandidate.id]
        );
        const candidate = candidateResult.rows[0];
        const sessionResult = await client.query(
          "SELECT admin_id, session_version FROM tolip_admin_sessions " +
          "WHERE id = $1 AND expires_at > NOW() AND revoked_at IS NULL LIMIT 1",
          [identity.adminCandidate.sessionId]
        );
        const session = sessionResult.rows[0];
        adminSessionValid = Boolean(
          candidate &&
          String(candidate.email).toLowerCase() === identity.adminCandidate.email.toLowerCase() &&
          String(candidate.session_version || '') === identity.adminCandidate.sessionVersion &&
          session &&
          String(session.admin_id) === identity.adminCandidate.id &&
          String(session.session_version) === identity.adminCandidate.sessionVersion
        );
        if (adminSessionValid) {
          await client.query("SELECT set_config('app.actor_role', 'admin', true)");
        } else {
          await client.query(
            "SELECT set_config('app.admin_candidate_id', '', true), " +
            "set_config('app.admin_candidate_session_id', '', true)"
          );
        }
      }

      const data = await loadRelationalStore(client, this.baseData, scopes);
      return {
        client,
        data,
        readOnly,
        dirtyRecords: new Map(),
        adminSessionValid,
      };
    } catch (error) {
      if (client) {
        if (transactionStarted) {
          try { await client.query('ROLLBACK'); } catch {}
        }
        client.release();
      }
      throw error;
    }
  }

  public runInRequest<T>(context: StoreRequestContext, callback: () => T): T {
    return this.requestStorage.run(context, callback);
  }

  public async endRequest(context: StoreRequestContext): Promise<void> {
    if (!context.client) {
      if (!context.readOnly && context.dirtyRecords.size > 0) {
        this.saveDirect(context.data);
      }
      return;
    }

    try {
      if (!context.readOnly && context.dirtyRecords.size > 0) {
        await persistRelationalChanges(context.client, context.data, context.dirtyRecords);
      }
      await context.client.query('COMMIT');
    } catch (error) {
      try { await context.client.query('ROLLBACK'); } catch {}
      throw error;
    } finally {
      context.client.release();
    }
  }

  public async checkHealth(): Promise<void> {
    if (!this.pool) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('Neon connection pool is not initialized.');
      }
      return;
    }

    const result = await this.pool.query('SELECT 1 FROM tolip_schema_migrations WHERE version = 1');
    if (!result.rows.length) throw new Error('Normalized store schema is not initialized.');
  }

  private persist(section?: StoreDataSection, id?: string): void {
    const context = this.requestStorage.getStore();
    if (context) {
      if (context.readOnly) throw new Error('A read-only store request attempted to mutate data.');
      if (section && id) {
        const keys = context.dirtyRecords.get(section) || new Set<string>();
        keys.add(id);
        context.dirtyRecords.set(section, keys);
      }
      return;
    }

    this.saveDirect(this.data);
  }

  // --- Auth & Admin Methods ---
  private hashRateLimitKey(key: string): string {
    return crypto.createHmac('sha256', getAuthSecret()).update(key).digest('hex');
  }

  public async consumePersistentRateLimit(
    key: string,
    max: number,
    windowMs: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number } | null> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return null;

    const keyHash = this.hashRateLimitKey(key);
    await context.client.query("SELECT set_config('app.rate_limit_access', 'true', true)");
    const result = await context.client.query(
      `INSERT INTO tolip_security_rate_limits (key_hash, window_started_at, attempts, updated_at)
       VALUES ($1, now(), 1, now())
       ON CONFLICT (key_hash) DO UPDATE SET
         attempts = CASE
           WHEN tolip_security_rate_limits.window_started_at <= now() - ($2::int * interval '1 millisecond') THEN 1
           ELSE tolip_security_rate_limits.attempts + 1
         END,
         window_started_at = CASE
           WHEN tolip_security_rate_limits.window_started_at <= now() - ($2::int * interval '1 millisecond') THEN now()
           ELSE tolip_security_rate_limits.window_started_at
         END,
         updated_at = now()
       RETURNING attempts,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
           window_started_at + ($2::int * interval '1 millisecond') - now()
         ))))::int AS retry_after_seconds`,
      [keyHash, windowMs]
    );
    const attempts = Number(result.rows[0]?.attempts) || 1;
    return {
      allowed: attempts <= max,
      remaining: Math.max(0, max - attempts),
      retryAfterSeconds: Math.max(1, Number(result.rows[0]?.retry_after_seconds) || Math.ceil(windowMs / 1000)),
    };
  }

  public async consumePersistentRateLimits(
    keys: string[],
    max: number,
    windowMs: number
  ): Promise<Array<{ keyHash: string; allowed: boolean; remaining: number; retryAfterSeconds: number }> | null> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return null;
    if (keys.length === 0) return [];

    const keyHashes = [...new Set(keys.map((key) => this.hashRateLimitKey(key)))];
    await context.client.query("SELECT set_config('app.rate_limit_access', 'true', true)");
    const result = await context.client.query(
      `INSERT INTO tolip_security_rate_limits (key_hash, window_started_at, attempts, updated_at)
       SELECT key_hash, now(), 1, now()
       FROM unnest($1::text[]) AS requested(key_hash)
       ON CONFLICT (key_hash) DO UPDATE SET
         attempts = CASE
           WHEN tolip_security_rate_limits.window_started_at <= now() - ($2::int * interval '1 millisecond') THEN 1
           ELSE tolip_security_rate_limits.attempts + 1
         END,
         window_started_at = CASE
           WHEN tolip_security_rate_limits.window_started_at <= now() - ($2::int * interval '1 millisecond') THEN now()
           ELSE tolip_security_rate_limits.window_started_at
         END,
         updated_at = now()
       RETURNING key_hash, attempts,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
           window_started_at + ($2::int * interval '1 millisecond') - now()
         ))))::int AS retry_after_seconds`,
      [keyHashes, windowMs]
    );

    return result.rows.map((row: any) => {
      const attempts = Number(row.attempts) || 1;
      return {
        keyHash: String(row.key_hash),
        allowed: attempts <= max,
        remaining: Math.max(0, max - attempts),
        retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds) || Math.ceil(windowMs / 1000)),
      };
    });
  }

  public async clearPersistentRateLimits(keys: string[]): Promise<void> {
    const context = this.requestStorage.getStore();
    if (!context?.client || keys.length === 0) return;
    const keyHashes = [...new Set(keys.map((key) => this.hashRateLimitKey(key)))];
    await context.client.query("SELECT set_config('app.rate_limit_access', 'true', true)");
    await context.client.query(
      'DELETE FROM tolip_security_rate_limits WHERE key_hash = ANY($1::text[])',
      [keyHashes]
    );
  }

  public async clearPersistentRateLimit(key: string): Promise<void> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return;
    await context.client.query("SELECT set_config('app.rate_limit_access', 'true', true)");
    await context.client.query(
      'DELETE FROM tolip_security_rate_limits WHERE key_hash = $1',
      [this.hashRateLimitKey(key)]
    );
  }

  public verifyAdminCredentials(email: string, pass: string): boolean {
    if (this.data.adminUser.email.toLowerCase() !== email.toLowerCase()) {
      return false;
    }
    return verifyPassword(pass, this.data.adminUser.salt, this.data.adminUser.passwordHash);
  }

  // Allow the Vercel bootstrap secret to initialize an older Neon admin row once.
  // The fallback is permanently disabled after the first successful login or credential update.
  public matchesAdminBootstrapCredentials(email: string, pass: string): boolean {
    if (this.data.adminUser.bootstrapCompleted === true) return false;
    const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const configuredPassword = process.env.ADMIN_PASSWORD;
    return Boolean(
      configuredEmail &&
      configuredPassword &&
      email.trim().toLowerCase() === configuredEmail &&
      pass === configuredPassword
    );
  }

  public async completeAdminBootstrap(email: string, pass: string): Promise<boolean> {
    if (!this.matchesAdminBootstrapCredentials(email, pass)) return false;
    const context = this.requestStorage.getStore();
    if (context?.client) {
      await context.client.query("SELECT set_config('app.actor_role', 'bootstrap', true)");
    }
    this.updateAdminCredentials(email, pass);
    return true;
  }

  public async authorizeAuthenticatedAdmin(): Promise<void> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      await context.client.query("SELECT set_config('app.actor_role', 'admin', true)");
    }
  }

  public markAdminBootstrapCompleted(): void {
    if (this.data.adminUser.bootstrapCompleted !== true) {
      this.data.adminUser.bootstrapCompleted = true;
      this.persist('adminUser', this.data.adminUser.id);
    }
  }

  public getAdminInfo() {
    return {
      id: this.data.adminUser.id,
      email: this.data.adminUser.email,
      name: this.data.adminUser.name,
      role: 'admin' as const,
    };
  }

  public getAdminSessionVersion(): string {
    return this.data.adminUser.sessionVersion || this.data.adminUser.passwordHash;
  }

  public hasValidAdminSession(): boolean {
    return this.requestStorage.getStore()?.adminSessionValid === true;
  }

  public async createAdminSession(): Promise<{ sessionId: string; expiresAt: number }> {
    const sessionId = crypto.randomUUID();
    const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
    const adminId = this.data.adminUser.id;
    const sessionVersion = this.getAdminSessionVersion();
    const context = this.requestStorage.getStore();

    if (context?.client) {
      await context.client.query(
        "INSERT INTO tolip_admin_sessions (id, admin_id, session_version, expires_at) VALUES ($1, $2, $3, $4)",
        [sessionId, adminId, sessionVersion, new Date(expiresAt).toISOString()]
      );
      await context.client.query(
        "DELETE FROM tolip_admin_sessions WHERE expires_at <= NOW() OR revoked_at < NOW() - INTERVAL '7 days'"
      );
    } else {
      this.localAdminSessions.set(sessionId, {
        adminId,
        sessionVersion,
        expiresAt,
        revokedAt: null,
      });
    }

    return { sessionId, expiresAt };
  }

  public async revokeAdminSession(sessionId: string): Promise<void> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      await context.client.query(
        "UPDATE tolip_admin_sessions SET revoked_at = NOW() WHERE id = $1 AND admin_id = $2 AND revoked_at IS NULL",
        [sessionId, this.data.adminUser.id]
      );
      return;
    }

    const session = this.localAdminSessions.get(sessionId);
    if (session && session.adminId === this.data.adminUser.id) {
      session.revokedAt = Date.now();
    }
  }

  public updateAdminCredentials(newEmail?: string, newPassword?: string) {
    if (newEmail) {
      const normalizedEmail = newEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error('البريد الإلكتروني غير صحيح.');
      }
      this.data.adminUser.email = normalizedEmail;
    }
    if (newPassword) {
      if (newPassword.length < 12) {
        throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 12 حرفًا.');
      }
      const newSalt = crypto.randomBytes(16).toString('hex');
      this.data.adminUser.salt = newSalt;
      this.data.adminUser.passwordHash = hashPassword(newPassword, newSalt);
    }
    this.data.adminUser.sessionVersion = crypto.randomUUID();
    this.data.adminUser.bootstrapCompleted = true;
    this.persist('adminUser', this.data.adminUser.id);
    return this.getAdminInfo();
  }

  // --- Store Settings Methods ---
  public getSettings(): StoreSettings {
    return {
      ...this.data.settings,
      southToNorthRate: this.data.settings.southToNorthRate ?? 0.339928,
      sarToNorthRate: this.data.settings.sarToNorthRate ?? 139.5,
    };
  }

  public updateSettings(partial: Partial<StoreSettings>): StoreSettings {
    this.data.settings = {
      ...this.data.settings,
      ...partial,
    };
    this.persist('settings', '1');
    return this.data.settings;
  }

  // --- Categories Methods ---
  public getCategories(includeInactive = false): Category[] {
    const list = includeInactive ? this.data.categories : this.data.categories.filter((c) => c.isActive);
    return list
      .map((cat) => ({
        ...cat,
        productCount: this.data.products.filter((p) => p.categoryId === cat.id && (includeInactive || p.isActive)).length,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  public async getCategoriesWithCounts(includeInactive = false): Promise<Category[]> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.getCategories(includeInactive);

    const result = await context.client.query(
      `SELECT c.id, c.name, c.slug, c.description, c.image, c.sort_order, c.is_active, c.created_at,
              COUNT(p.id) FILTER (WHERE $1::boolean OR p.is_active = true)::int AS product_count
       FROM tolip_categories c
       LEFT JOIN tolip_products p ON p.category_id = c.id
       WHERE ($1::boolean OR c.is_active = true)
       GROUP BY c.id
       ORDER BY c.sort_order, c.id`,
      [includeInactive]
    );

    return result.rows.map((row: any): Category => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description || '',
      image: row.image || '',
      sortOrder: Number(row.sort_order) || 0,
      isActive: Boolean(row.is_active),
      productCount: Number(row.product_count) || 0,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    }));
  }

  public getCategoryById(id: string): Category | undefined {
    return this.data.categories.find((c) => c.id === id);
  }

  public createCategory(input: Omit<Category, 'id' | 'createdAt'>): Category {
    const id = `cat-${crypto.randomUUID()}`;
    const newCategory: Category = {
      ...input,
      id,
      createdAt: new Date().toISOString(),
    };
    this.data.categories.push(newCategory);
    this.persist('categories', id);
    return newCategory;
  }

  public updateCategory(id: string, partial: Partial<Category>): Category | null {
    const idx = this.data.categories.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const current = this.data.categories[idx];
    this.data.categories[idx] = {
      ...current,
      ...partial,
      id: current.id,
      createdAt: current.createdAt,
    };
    this.persist('categories', id);
    return this.data.categories[idx];
  }

  public deleteCategory(id: string): boolean {
    const idx = this.data.categories.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    this.data.categories.splice(idx, 1);
    // Hide products from a removed category and clear their relational reference.
    this.data.products.forEach((product) => {
      if (product.categoryId === id) {
        product.isActive = false;
        product.categoryId = '';
        this.persist('products', product.id);
      }
    });
    this.persist('categories', id);
    return true;
  }

  // Production deletion is set-based: it avoids hydrating and rewriting every
  // product and its variants just to remove a category.
  public async deleteCategoryFromStore(id: string): Promise<boolean> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.deleteCategory(id);

    await context.client.query(
      "UPDATE tolip_products SET is_active = false, category_id = NULL, updated_at = now() WHERE category_id = $1",
      [id]
    );
    const result = await context.client.query(
      'DELETE FROM tolip_categories WHERE id = $1 RETURNING id',
      [id]
    );
    return result.rows.length > 0;
  }

  // --- Products Methods ---
  public getProducts(options?: {
    categoryId?: string;
    ids?: string[];
    search?: string;
    isFeatured?: boolean;
    isBestSeller?: boolean;
    inStockOnly?: boolean;
    includeInactive?: boolean;
    sortBy?: 'price-asc' | 'price-desc' | 'newest' | 'name';
  }): Product[] {
    let list = this.data.products;

    if (!options?.includeInactive) {
      list = list.filter((p) => p.isActive);
    }

    if (options?.categoryId && options.categoryId !== 'all') {
      list = list.filter((p) => p.categoryId === options.categoryId);
    }

    if (options?.ids?.length) {
      const selectedIds = new Set(options.ids);
      list = list.filter((p) => selectedIds.has(p.id));
    }

    if (options?.isFeatured) {
      list = list.filter((p) => p.isFeatured);
    }

    if (options?.isBestSeller) {
      list = list.filter((p) => p.isBestSeller);
    }

    if (options?.inStockOnly) {
      list = list.filter((p) => p.inStock);
    }

    if (options?.search) {
      const q = options.search.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.features.some((f) => f.toLowerCase().includes(q))
      );
    }

    // Attach category name
    const result = list.map((p) => {
      const cat = this.data.categories.find((c) => c.id === p.categoryId);
      return {
        ...p,
        categoryName: cat?.name || 'عام',
      };
    });

    if (options?.sortBy === 'price-asc') {
      result.sort((a, b) => {
        const minA = Math.min(...a.variants.map((v) => v.price ?? Infinity));
        const minB = Math.min(...b.variants.map((v) => v.price ?? Infinity));
        return minA - minB;
      });
    } else if (options?.sortBy === 'price-desc') {
      result.sort((a, b) => {
        const maxA = Math.max(...a.variants.map((v) => v.price ?? 0));
        const maxB = Math.max(...b.variants.map((v) => v.price ?? 0));
        return maxB - maxA;
      });
    } else if (options?.sortBy === 'name') {
      result.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    } else {
      // Default: newest
      result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return result;
  }

  public async getProductsPage(
    options: {
      categoryId?: string;
      ids?: string[];
      search?: string;
      isFeatured?: boolean;
      isBestSeller?: boolean;
      inStockOnly?: boolean;
      includeInactive?: boolean;
      sortBy?: 'price-asc' | 'price-desc' | 'newest' | 'name';
    },
    page: number,
    pageSize: number
  ): Promise<RelationalPage<Product>> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      return getRelationalProductPage(context.client, options, page, pageSize);
    }

    const all = this.getProducts(options);
    const total = all.length;
    const totalPages = Math.ceil(total / pageSize);
    const safePage = Math.min(page, Math.max(1, totalPages));
    const offset = (safePage - 1) * pageSize;
    const items = all.slice(offset, offset + pageSize);
    return {
      items,
      page: safePage,
      pageSize,
      total,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPreviousPage: safePage > 1 && totalPages > 0,
    };
  }

  public getProductById(id: string): Product | undefined {
    const product = this.data.products.find((p) => p.id === id || p.slug === id);
    if (!product) return undefined;
    const cat = this.data.categories.find((c) => c.id === product.categoryId);
    return {
      ...product,
      categoryName: cat?.name || 'عام',
    };
  }

  public async getProductReviews(productId: string): Promise<ProductReview[]> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      const result = await context.client.query(
        "SELECT id, product_id, customer_name, rating, comment, images, status, source, created_at, updated_at FROM tolip_product_reviews WHERE product_id = $1 AND status = 'approved' ORDER BY created_at DESC, id DESC",
        [productId]
      );
      return result.rows.map(mapProductReviewRow);
    }
    return (this.data.reviews || [])
      .filter((review) => review.productId === productId && review.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async getAdminProductReviews(): Promise<ProductReview[]> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      const result = await context.client.query(
        'SELECT r.id, r.product_id, r.customer_name, r.rating, r.comment, r.images, r.status, r.source, r.created_at, r.updated_at FROM tolip_product_reviews r ORDER BY r.created_at DESC, r.id DESC'
      );
      return result.rows.map(mapProductReviewRow);
    }
    return [...(this.data.reviews || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async createProductReview(input: Omit<ProductReview, 'id' | 'createdAt' | 'updatedAt'>): Promise<ProductReview> {
    const id = `review-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const review: ProductReview = { ...input, id, createdAt: now, updatedAt: now };
    const context = this.requestStorage.getStore();
    if (context?.client) {
      const insertValues = [id, review.productId, review.customerName, review.rating, review.comment, JSON.stringify(review.images), review.status, review.source, now, now];
      if (review.source === 'customer') {
        // Pending guest submissions are intentionally hidden by the public SELECT policy,
        // so do not request INSERT ... RETURNING for this role.
        await context.client.query(
          'INSERT INTO tolip_product_reviews (id, product_id, customer_name, rating, comment, images, status, source, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)',
          insertValues
        );
        return review;
      }
      const result = await context.client.query(
        'INSERT INTO tolip_product_reviews (id, product_id, customer_name, rating, comment, images, status, source, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING id, product_id, customer_name, rating, comment, images, status, source, created_at, updated_at',
        insertValues
      );
      return mapProductReviewRow(result.rows[0]);
    }
    if (!Array.isArray(this.data.reviews)) this.data.reviews = [];
    this.data.reviews.unshift(review);
    this.saveDirect(context?.data || this.data);
    return review;
  }

  public async setProductReviewStatus(id: string, status: ProductReviewStatus): Promise<ProductReview | null> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      const result = await context.client.query(
        'UPDATE tolip_product_reviews SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING id, product_id, customer_name, rating, comment, images, status, source, created_at, updated_at',
        [id, status]
      );
      return result.rows[0] ? mapProductReviewRow(result.rows[0]) : null;
    }
    const reviews = this.data.reviews || [];
    const review = reviews.find((item) => item.id === id);
    if (!review) return null;
    review.status = status;
    review.updatedAt = new Date().toISOString();
    this.saveDirect(context?.data || this.data);
    return review;
  }

  public async deleteProductReview(id: string): Promise<boolean> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      const result = await context.client.query('DELETE FROM tolip_product_reviews WHERE id = $1 RETURNING id', [id]);
      return result.rows.length > 0;
    }
    const reviews = this.data.reviews || [];
    const index = reviews.findIndex((item) => item.id === id);
    if (index < 0) return false;
    reviews.splice(index, 1);
    this.saveDirect(context?.data || this.data);
    return true;
  }

  public createProduct(input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Product {
    const id = `prod-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const newProduct: Product = {
      ...input,
      id,
      createdAt: now,
      updatedAt: now,
    };
    this.data.products.unshift(newProduct);
    this.persist('products', id);
    return newProduct;
  }

  // Create a product directly in Neon when the request intentionally skips
  // hydrating the full product collection.
  public async createProductInStore(input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Promise<Product> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.createProduct(input);

    const id = `prod-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const product: Product = { ...input, id, createdAt: now, updatedAt: now };

    await context.client.query(
      'INSERT INTO tolip_products (id,name,slug,category_id,description,features,usage_instructions,images,is_featured,is_best_seller,is_active,in_stock,created_at,updated_at) VALUES ($1,$2,$3,NULLIF($4,\'\'),$5,$6::jsonb,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)',
      [
        product.id, product.name, product.slug, product.categoryId || '',
        product.description || '', JSON.stringify(product.features || []),
        product.usageInstructions || '', JSON.stringify(product.images || []),
        Boolean(product.isFeatured), Boolean(product.isBestSeller),
        Boolean(product.isActive), Boolean(product.inStock), now, now,
      ]
    );

    const variants = product.variants || [];
    if (variants.length > 0) {
      await context.client.query(
        `INSERT INTO tolip_product_variants (id,product_id,name,price,price_sar,price_yer_south,price_yer_north,original_price,original_price_sar,original_price_yer_south,original_price_yer_north,stock,sku)
         SELECT v.id, $1, v.name, v.price, v.price_sar, v.price_yer_south, v.price_yer_north, v.original_price, v.original_price_sar, v.original_price_yer_south, v.original_price_yer_north, v.stock, v.sku
         FROM unnest(
           $2::text[], $3::text[], $4::numeric[], $5::numeric[], $6::numeric[],
           $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[],
           $12::integer[], $13::text[]
         ) AS v(id, name, price, price_sar, price_yer_south, price_yer_north, original_price, original_price_sar, original_price_yer_south, original_price_yer_north, stock, sku)`,
        [
          product.id,
          variants.map((variant) => variant.id),
          variants.map((variant) => variant.name),
          variants.map((variant) => variant.price ?? null),
          variants.map((variant) => variant.priceSar ?? null),
          variants.map((variant) => variant.priceYerSouth ?? null),
          variants.map((variant) => variant.priceYerNorth ?? null),
          variants.map((variant) => variant.originalPrice ?? null),
          variants.map((variant) => variant.originalPriceSar ?? null),
          variants.map((variant) => variant.originalPriceYerSouth ?? null),
          variants.map((variant) => variant.originalPriceYerNorth ?? null),
          variants.map((variant) => Number(variant.stock) || 0),
          variants.map((variant) => variant.sku || null),
        ]
      );
    }

    return {
      ...product,
      categoryName: this.getCategoryById(product.categoryId)?.name || 'عام',
    };
  }

  public updateProduct(id: string, partial: Partial<Product>): Product | null {
    const idx = this.data.products.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const current = this.data.products[idx];
    this.data.products[idx] = {
      ...current,
      ...partial,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };
    this.persist('products', id);
    return this.data.products[idx];
  }

  // Update one product directly in Neon instead of hydrating every product
  // (and all variants) for a single-row edit or stock toggle.
  public async updateProductFromStore(id: string, partial: Partial<Product>): Promise<Product | null> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.updateProduct(id, partial);

    const result = await context.client.query(
      `SELECT p.id, p.name, p.slug, p.category_id, p.description, p.features,
              p.usage_instructions, p.images, p.is_featured, p.is_best_seller,
              p.is_active, p.in_stock, p.created_at, p.updated_at,
              COALESCE(c.name, 'عام') AS category_name
       FROM tolip_products p
       LEFT JOIN tolip_categories c ON c.id = p.category_id
       WHERE p.id = $1
       LIMIT 1`,
      [id]
    );
    const row = result.rows[0];
    if (!row) return null;

    const variantsResult = await context.client.query(
      'SELECT id, name, price, price_sar, price_yer_south, price_yer_north, original_price, original_price_sar, original_price_yer_south, original_price_yer_north, stock, sku FROM tolip_product_variants WHERE product_id = $1 ORDER BY id',
      [id]
    );
    const current: Product = {
      id: row.id,
      name: row.name,
      slug: row.slug,
      categoryId: row.category_id || '',
      categoryName: row.category_name || 'عام',
      description: row.description || '',
      features: Array.isArray(row.features) ? row.features : [],
      usageInstructions: row.usage_instructions || '',
      images: Array.isArray(row.images) ? row.images : [],
      variants: variantsResult.rows.map((variant: any) => ({
        id: variant.id,
        name: variant.name,
        price: variant.price === null ? null : Number(variant.price),
        priceSar: variant.price_sar === null ? null : Number(variant.price_sar),
        priceYerSouth: variant.price_yer_south === null ? null : Number(variant.price_yer_south),
        priceYerNorth: variant.price_yer_north === null ? null : Number(variant.price_yer_north),
        originalPrice: variant.original_price === null ? null : Number(variant.original_price),
        originalPriceSar: variant.original_price_sar === null ? null : Number(variant.original_price_sar),
        originalPriceYerSouth: variant.original_price_yer_south === null ? null : Number(variant.original_price_yer_south),
        originalPriceYerNorth: variant.original_price_yer_north === null ? null : Number(variant.original_price_yer_north),
        stock: Number(variant.stock) || 0,
        ...(variant.sku ? { sku: variant.sku } : {}),
      })),
      isFeatured: Boolean(row.is_featured),
      isBestSeller: Boolean(row.is_best_seller),
      isActive: Boolean(row.is_active),
      inStock: Boolean(row.in_stock),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString(),
    };

    const updated: Product = {
      ...current,
      ...partial,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };

    await context.client.query(
      `UPDATE tolip_products
       SET name = $2, slug = $3, category_id = NULLIF($4, ''),
           description = $5, features = $6::jsonb, usage_instructions = $7,
           images = $8::jsonb, is_featured = $9, is_best_seller = $10,
           is_active = $11, in_stock = $12, updated_at = $13
       WHERE id = $1`,
      [
        updated.id, updated.name, updated.slug, updated.categoryId || '',
        updated.description || '', JSON.stringify(updated.features || []),
        updated.usageInstructions || '', JSON.stringify(updated.images || []),
        Boolean(updated.isFeatured), Boolean(updated.isBestSeller),
        Boolean(updated.isActive), Boolean(updated.inStock), updated.updatedAt,
      ]
    );

    if (partial.variants !== undefined) {
      await context.client.query('DELETE FROM tolip_product_variants WHERE product_id = $1', [id]);
      const variants = updated.variants || [];
      if (variants.length > 0) {
        await context.client.query(
          `INSERT INTO tolip_product_variants (id,product_id,name,price,price_sar,price_yer_south,price_yer_north,original_price,original_price_sar,original_price_yer_south,original_price_yer_north,stock,sku)
           SELECT v.id, $1, v.name, v.price, v.price_sar, v.price_yer_south, v.price_yer_north, v.original_price, v.original_price_sar, v.original_price_yer_south, v.original_price_yer_north, v.stock, v.sku
           FROM unnest(
             $2::text[], $3::text[], $4::numeric[], $5::numeric[], $6::numeric[],
             $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[],
             $12::integer[], $13::text[]
           ) AS v(id, name, price, price_sar, price_yer_south, price_yer_north, original_price, original_price_sar, original_price_yer_south, original_price_yer_north, stock, sku)`,
          [
            id,
            variants.map((variant) => variant.id),
            variants.map((variant) => variant.name),
            variants.map((variant) => variant.price ?? null),
            variants.map((variant) => variant.priceSar ?? null),
            variants.map((variant) => variant.priceYerSouth ?? null),
            variants.map((variant) => variant.priceYerNorth ?? null),
            variants.map((variant) => variant.originalPrice ?? null),
            variants.map((variant) => variant.originalPriceSar ?? null),
            variants.map((variant) => variant.originalPriceYerSouth ?? null),
            variants.map((variant) => variant.originalPriceYerNorth ?? null),
            variants.map((variant) => Number(variant.stock) || 0),
            variants.map((variant) => variant.sku || null),
          ]
        );
      }
    }

    return updated;
  }

  public deleteProduct(id: string): boolean {
    const idx = this.data.products.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.data.products.splice(idx, 1);
    this.persist('products', id);
    // Keep offer-product links valid when a product is removed.
    for (const offer of this.data.offers || []) {
      if (offer.productIds.includes(id)) {
        offer.productIds = offer.productIds.filter((productId) => productId !== id);
        this.persist('offers', offer.id);
      }
    }
    return true;
  }

  // PostgreSQL cascades removal to product variants and offer-product links.
  // Use one DELETE statement rather than loading the complete catalog first.
  public async deleteProductFromStore(id: string): Promise<boolean> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.deleteProduct(id);

    const result = await context.client.query(
      'DELETE FROM tolip_products WHERE id = $1 RETURNING id',
      [id]
    );
    return result.rows.length > 0;
  }

  // --- Promotions / Offers Methods ---
  public getOffers(includeInactive = false): StoreOffer[] {
    const offers = this.data.offers || [];
    return offers.filter((offer) => includeInactive || offer.isActive).map((offer) => ({ ...offer, productIds: [...offer.productIds] }));
  }

  public getOfferById(id: string): StoreOffer | undefined {
    return (this.data.offers || []).find((offer) => offer.id === id);
  }

  public createOffer(input: Omit<StoreOffer, 'id' | 'createdAt' | 'updatedAt'>): StoreOffer {
    const now = new Date().toISOString();
    const offer: StoreOffer = { ...input, id: `offer-${crypto.randomUUID()}`, productIds: [...input.productIds], createdAt: now, updatedAt: now };
    if (!this.data.offers) this.data.offers = [];
    this.data.offers.unshift(offer);
    this.persist('offers', offer.id);
    return offer;
  }

  // Create an offer without hydrating the existing offer collection.
  public async createOfferInStore(
    input: Omit<StoreOffer, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<StoreOffer> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.createOffer(input);

    const now = new Date().toISOString();
    const offer: StoreOffer = {
      ...input,
      id: `offer-${crypto.randomUUID()}`,
      productIds: [...input.productIds],
      createdAt: now,
      updatedAt: now,
    };

    await context.client.query(
      'INSERT INTO tolip_offers (id,title,description,image,type,value,fixed_currency,bundle_price,buy_quantity,get_quantity,starts_at,ends_at,is_active,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
      [
        offer.id, offer.title, offer.description || '', offer.image || '',
        offer.type, Number(offer.value) || 0, offer.fixedCurrency || 'yer_north', offer.bundlePrice ?? null,
        Number(offer.buyQuantity) || 1, Number(offer.getQuantity) || 1,
        offer.startsAt || null, offer.endsAt || null, Boolean(offer.isActive),
        now, now,
      ]
    );

    if (offer.productIds.length > 0) {
      await context.client.query(
        'INSERT INTO tolip_offer_products (offer_id, product_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING',
        [offer.id, offer.productIds]
      );
    }

    return offer;
  }

  public updateOffer(id: string, partial: Partial<StoreOffer>): StoreOffer | null {
    const offer = (this.data.offers || []).find((item) => item.id === id);
    if (!offer) return null;
    Object.assign(offer, partial, { id: offer.id, createdAt: offer.createdAt, updatedAt: new Date().toISOString() });
    if (partial.productIds) offer.productIds = [...partial.productIds];
    this.persist('offers', id);
    return offer;
  }

  public async deleteOffer(id: string): Promise<boolean> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      // The normalized schema defines ON DELETE CASCADE on
      // tolip_offer_products.offer_id, so deleting the parent removes its
      // product links atomically in the same statement and transaction.
      const result = await context.client.query(
        'DELETE FROM tolip_offers WHERE id = $1 RETURNING id',
        [id]
      );
      if (!result.rowCount) return false;

      // The request-scoped cache may not contain this offer; SQL is authoritative.
      this.data.offers ??= [];
      const index = this.data.offers.findIndex((offer) => offer.id === id);
      if (index >= 0) this.data.offers.splice(index, 1);
      return true;
    }

    // Local development fallback uses the JSON store.
    if (!this.data.offers) this.data.offers = [];
    const index = this.data.offers.findIndex((offer) => offer.id === id);
    if (index < 0) return false;
    this.data.offers.splice(index, 1);
    this.persist('offers', id);
    return true;
  }

  // --- Orders Methods ---
  public createOrder(input: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'>): Order {
    const orderNum = `TLP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const id = `ord-${crypto.randomUUID()}`;

    const newOrder: Order = {
      ...input,
      id,
      orderNumber: orderNum,
      createdAt: now,
      updatedAt: now,
    };

    this.data.orders.unshift(newOrder);
    this.persist('orders', id);
    return newOrder;
  }

  // Checkout inserts the order and all of its items directly in one transaction.
  // No order-history hydration is needed for a new public order.
  public async createOrderInStore(
    input: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'>,
    requestedOrderNumber?: string
  ): Promise<Order> {
    const context = this.requestStorage.getStore();
    if (!context?.client) {
      const localOrder = this.createOrder(input);
      if (requestedOrderNumber) {
        localOrder.orderNumber = requestedOrderNumber;
        this.persist('orders', localOrder.id);
      }
      return localOrder;
    }

    const now = new Date().toISOString();
    const order: Order = {
      ...input,
      id: `ord-${crypto.randomUUID()}`,
      orderNumber: requestedOrderNumber || `TLP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
    };

    await context.client.query(
      'INSERT INTO tolip_orders (id,order_number,customer_details,items_total,currency,items_total_north,conversion_rate_to_north,delivery_fee,delivery_fee_note,final_total,status,whatsapp_message,created_at,updated_at) VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
      [
        order.id, order.orderNumber, JSON.stringify(order.customerDetails),
        order.itemsTotal ?? null, order.currency || 'yer_north', order.itemsTotalNorth ?? null,
        order.conversionRateToNorth ?? 1, order.deliveryFee ?? null, order.deliveryFeeNote ?? null,
        order.finalTotal ?? null, order.status, order.whatsappMessage || '',
        now, now,
      ]
    );

    await context.client.query("SELECT set_config('app.created_order_id', $1, true)", [order.id]);
    if (order.items.length > 0) {
      const items = order.items;
      await context.client.query(
        `INSERT INTO tolip_order_items (
           order_id,line_number,product_id,product_name,variant_id,variant_name,quantity,unit_price,total_price,image
         )
         SELECT $1, rows.line_number, rows.product_id, rows.product_name, rows.variant_id,
                rows.variant_name, rows.quantity, rows.unit_price, rows.total_price, rows.image
         FROM unnest(
           $2::integer[], $3::text[], $4::text[], $5::text[], $6::text[],
           $7::integer[], $8::numeric[], $9::numeric[], $10::text[]
         ) AS rows(line_number, product_id, product_name, variant_id, variant_name, quantity, unit_price, total_price, image)`,
        [
          order.id,
          items.map((_item, index) => index + 1),
          items.map((item) => item.productId),
          items.map((item) => item.productName),
          items.map((item) => item.variantId),
          items.map((item) => item.variantName),
          items.map((item) => item.quantity),
          items.map((item) => item.unitPrice ?? null),
          items.map((item) => item.totalPrice ?? null),
          items.map((item) => item.image ?? null),
        ]
      );
    }

    return order;
  }

  public getOrders(filters?: {
    status?: OrderStatus;
    search?: string;
  }): Order[] {
    let list = this.data.orders;
    if (filters?.status) {
      list = list.filter((o) => o.status === filters.status);
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerDetails.fullName.toLowerCase().includes(q) ||
          o.customerDetails.phone.includes(q) ||
          o.customerDetails.city.toLowerCase().includes(q)
      );
    }
    return list;
  }

  public async getOrdersPage(
    filters: { status?: OrderStatus; search?: string },
    page: number,
    pageSize: number
  ): Promise<RelationalPage<Order>> {
    const context = this.requestStorage.getStore();
    if (context?.client) {
      return getRelationalOrderPage(context.client, filters, page, pageSize);
    }

    const all = this.getOrders(filters);
    const total = all.length;
    const totalPages = Math.ceil(total / pageSize);
    const safePage = Math.min(page, Math.max(1, totalPages));
    const offset = (safePage - 1) * pageSize;
    const items = all.slice(offset, offset + pageSize);
    return {
      items,
      page: safePage,
      pageSize,
      total,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPreviousPage: safePage > 1 && totalPages > 0,
    };
  }

  public getOrderById(id: string): Order | undefined {
    return this.data.orders.find((o) => o.id === id || o.orderNumber === id);
  }

  // Keep the synchronous in-memory method for local use and existing callers.
  public updateOrderStatus(id: string, status: OrderStatus): Order | null {
    const order = this.data.orders.find((item) => item.id === id || item.orderNumber === id);
    if (!order) return null;
    const now = new Date().toISOString();
    order.status = status;
    if (!order.confirmedAt && ['confirmed', 'processing', 'out_for_delivery', 'delivered'].includes(status)) {
      order.confirmedAt = now;
    }
    order.updatedAt = now;
    this.persist('orders', order.id);
    return order;
  }

  // Update only the order status columns; do not rewrite order items or
  // depend on the request's in-memory order list for the row lookup.
  public async updateOrderStatusInStore(
    id: string,
    status: OrderStatus
  ): Promise<{ id: string; orderNumber: string; status: OrderStatus; updatedAt: string } | null> {
    const context = this.requestStorage.getStore();

    if (!context?.client) {
      const order = this.updateOrderStatus(id, status);
      return order
        ? { id: order.id, orderNumber: order.orderNumber, status: order.status, updatedAt: order.updatedAt }
        : null;
    }

    const result = await context.client.query(
      `UPDATE tolip_orders
       SET status = $2,
           confirmed_at = COALESCE(confirmed_at, CASE WHEN $2 IN ('confirmed', 'processing', 'out_for_delivery', 'delivered') THEN now() END),
           updated_at = now()
       WHERE id = $1 OR order_number = $1
       RETURNING id, order_number, status, updated_at, confirmed_at`,
      [id, status]
    );
    const row = result.rows[0];
    if (!row) return null;

    const updatedAt = row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : new Date(row.updated_at).toISOString();

    const confirmedAt = row.confirmed_at instanceof Date
      ? row.confirmed_at.toISOString()
      : row.confirmed_at ? new Date(row.confirmed_at).toISOString() : undefined;
    const cachedOrder = context.data.orders.find((item) => item.id === row.id);
    if (cachedOrder) {
      cachedOrder.status = row.status;
      if (confirmedAt) cachedOrder.confirmedAt = confirmedAt;
      cachedOrder.updatedAt = updatedAt;
    }

    return {
      id: row.id,
      orderNumber: row.order_number,
      status: row.status,
      updatedAt,
    };
  }

  public async updateOrderDeliveryFeeInStore(id: string, fee: number): Promise<{
    id: string;
    deliveryFee: number;
    deliveryFeeNote: string;
    finalTotal: number;
    updatedAt: string;
  } | null> {
    const context = this.requestStorage.getStore();
    const deliveryFeeNote = `${fee.toLocaleString('ar-YE')} ريال يمني شمالي قديم`;

    if (!context?.client) {
      const order = this.data.orders.find((item) => item.id === id || item.orderNumber === id);
      if (!order || order.itemsTotalNorth === null || order.itemsTotalNorth === undefined) return null;
      order.deliveryFee = fee;
      order.deliveryFeeNote = deliveryFeeNote;
      order.finalTotal = order.itemsTotalNorth + fee;
      order.updatedAt = new Date().toISOString();
      this.persist('orders', order.id);
      return {
        id: order.id,
        deliveryFee: fee,
        deliveryFeeNote,
        finalTotal: order.finalTotal,
        updatedAt: order.updatedAt,
      };
    }

    const result = await context.client.query(
      `UPDATE tolip_orders
       SET delivery_fee = $2,
           delivery_fee_note = $3,
           final_total = items_total_north + $2,
           updated_at = now()
       WHERE (id = $1 OR order_number = $1)
         AND items_total_north IS NOT NULL
       RETURNING id, delivery_fee, delivery_fee_note, final_total, updated_at`,
      [id, fee, deliveryFeeNote]
    );
    const row = result.rows[0];
    if (!row) return null;

    const updatedAt = row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : new Date(row.updated_at).toISOString();
    const cachedOrder = context.data.orders.find((item) => item.id === row.id);
    if (cachedOrder) {
      cachedOrder.deliveryFee = Number(row.delivery_fee);
      cachedOrder.deliveryFeeNote = row.delivery_fee_note;
      cachedOrder.finalTotal = Number(row.final_total);
      cachedOrder.updatedAt = updatedAt;
    }

    return {
      id: row.id,
      deliveryFee: Number(row.delivery_fee),
      deliveryFeeNote: row.delivery_fee_note,
      finalTotal: Number(row.final_total),
      updatedAt,
    };
  }

  public updateOrderWhatsAppMessage(id: string, whatsappMessage: string): Order | null {
    const order = this.data.orders.find((o) => o.id === id || o.orderNumber === id);
    if (!order) return null;
    order.whatsappMessage = whatsappMessage;
    order.updatedAt = new Date().toISOString();
    this.persist('orders', order.id);
    return order;
  }


  // Admin-only sales analytics. Each order keeps the conversion rate captured
  // at checkout, so historical reports never use today's exchange settings.
  public async getAdminSalesReport(
    period: 'daily' | 'weekly' | 'monthly' | 'yearly',
    year: number,
    month: number
  ): Promise<any> {
    const context = this.requestStorage.getStore();
    const includedStatuses: OrderStatus[] = ['confirmed', 'processing', 'out_for_delivery', 'delivered'];

    const getLocalDateKey = (value: string): string => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Aden',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(value));
      const yearPart = parts.find((part) => part.type === 'year')?.value || '1970';
      const monthPart = parts.find((part) => part.type === 'month')?.value || '01';
      const dayPart = parts.find((part) => part.type === 'day')?.value || '01';
      return yearPart + '-' + monthPart + '-' + dayPart;
    };

    const createTotals = () => ({
      orderCount: 0,
      units: 0,
      itemsNorth: 0,
      deliveryNorth: 0,
      revenueNorth: 0,
      salesByCurrency: { yerNorth: 0, yerSouth: 0, sar: 0 },
      salesByCurrencyNorth: { yerNorth: 0, yerSouth: 0, sar: 0 },
    });

    const addOrderToTotals = (target: any, order: Order) => {
      const currency = order.currency || 'yer_north';
      const originalItems = Number(order.itemsTotal) || 0;
      const rate = Number(order.conversionRateToNorth) > 0 ? Number(order.conversionRateToNorth) : 1;
      const itemsNorth = order.itemsTotalNorth !== null && order.itemsTotalNorth !== undefined
        ? Number(order.itemsTotalNorth)
        : originalItems * rate;
      const deliveryNorth = Number(order.deliveryFee) || 0;
      const revenueNorth = order.finalTotal !== null && order.finalTotal !== undefined
        ? Number(order.finalTotal)
        : itemsNorth + deliveryNorth;

      target.orderCount += 1;
      target.itemsNorth += itemsNorth;
      target.deliveryNorth += deliveryNorth;
      target.revenueNorth += revenueNorth;
      target.units += (order.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      if (currency === 'yer_south') {
        target.salesByCurrency.yerSouth += originalItems;
        target.salesByCurrencyNorth.yerSouth += itemsNorth;
      } else if (currency === 'sar') {
        target.salesByCurrency.sar += originalItems;
        target.salesByCurrencyNorth.sar += itemsNorth;
      } else {
        target.salesByCurrency.yerNorth += originalItems;
        target.salesByCurrencyNorth.yerNorth += itemsNorth;
      }
    };

    const makePeriodKey = (dateKey: string): string => {
      if (period === 'daily') return dateKey;
      if (period === 'monthly') return dateKey.slice(0, 7) + '-01';
      if (period === 'yearly') return dateKey.slice(0, 4) + '-01-01';
      const date = new Date(dateKey + 'T00:00:00Z');
      const weekday = date.getUTCDay() || 7;
      date.setUTCDate(date.getUTCDate() - weekday + 1);
      return date.toISOString().slice(0, 10);
    };

    if (!context?.client) {
    const allConfirmed = this.data.orders.filter((order) => includedStatuses.includes(order.status));
    const allYearTotals = new Map<number, { revenueNorth: number; orderCount: number }>();
    const availableYearsSet = new Set<number>();
    for (const order of allConfirmed) {
      const dateKey = getLocalDateKey(order.confirmedAt || order.createdAt);
      const orderYear = Number(dateKey.slice(0, 4));
      availableYearsSet.add(orderYear);
      const current = allYearTotals.get(orderYear) || { revenueNorth: 0, orderCount: 0 };
      const currentOrderTotals = createTotals();
      addOrderToTotals(currentOrderTotals, order);
      current.revenueNorth += currentOrderTotals.revenueNorth;
      current.orderCount += 1;
      allYearTotals.set(orderYear, current);
    }

    const scopedOrders = allConfirmed.filter((order) => {
      if (period === 'yearly') return true;
      const dateKey = getLocalDateKey(order.confirmedAt || order.createdAt);
      if (period === 'daily') {
        return dateKey.slice(0, 7) === year + '-' + String(month).padStart(2, '0');
      }
      return dateKey.slice(0, 4) === String(year);
    });

    const totals = createTotals();
    const periodsMap = new Map<string, any>();
    const productMap = new Map<string, any>();
    for (const order of scopedOrders) {
      addOrderToTotals(totals, order);
      const key = makePeriodKey(getLocalDateKey(order.confirmedAt || order.createdAt));
      const periodTotals = periodsMap.get(key) || {
        periodKey: key,
        orderCount: 0,
        units: 0,
        itemsNorth: 0,
        deliveryNorth: 0,
        revenueNorth: 0,
      };
      const oneOrderTotals = createTotals();
      addOrderToTotals(oneOrderTotals, order);
      periodTotals.orderCount += 1;
      periodTotals.units += oneOrderTotals.units;
      periodTotals.itemsNorth += oneOrderTotals.itemsNorth;
      periodTotals.deliveryNorth += oneOrderTotals.deliveryNorth;
      periodTotals.revenueNorth += oneOrderTotals.revenueNorth;
      periodsMap.set(key, periodTotals);

      const rate = Number(order.conversionRateToNorth) > 0 ? Number(order.conversionRateToNorth) : 1;
      for (const item of order.items || []) {
        const existing = productMap.get(item.productId) || {
          id: item.productId,
          name: item.productName,
          units: 0,
          revenueNorth: 0,
        };
        const lineTotal = item.totalPrice !== null && item.totalPrice !== undefined
          ? Number(item.totalPrice)
          : (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0);
        existing.units += Number(item.quantity) || 0;
        existing.revenueNorth += lineTotal * rate;
        productMap.set(item.productId, existing);
      }
    }

    const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);
    const comparisonYear = period === 'yearly' ? (availableYears[0] || year) : year;
    const currentYearTotals = allYearTotals.get(comparisonYear) || { revenueNorth: 0, orderCount: 0 };
    const previousYearTotals = allYearTotals.get(comparisonYear - 1) || { revenueNorth: 0, orderCount: 0 };
    const comparison = {
      year: comparisonYear,
      previousYear: comparisonYear - 1,
      revenueNorth: currentYearTotals.revenueNorth,
      previousRevenueNorth: previousYearTotals.revenueNorth,
      changePercent: previousYearTotals.revenueNorth > 0
        ? ((currentYearTotals.revenueNorth - previousYearTotals.revenueNorth) / previousYearTotals.revenueNorth) * 100
        : null,
    };

      return {
        period,
        year,
        month,
        totals,
        periods: Array.from(periodsMap.values()).sort((a, b) => a.periodKey.localeCompare(b.periodKey)),
        topProducts: Array.from(productMap.values()).sort((a, b) => b.units - a.units).slice(0, 10),
        availableYears,
        comparison,
      };
    }

    const bucketExpression = period === 'daily'
      ? "date_trunc('day', sale_local)"
      : period === 'weekly'
        ? "date_trunc('week', sale_local)"
        : period === 'monthly'
          ? "date_trunc('month', sale_local)"
          : "date_trunc('year', sale_local)";
    const dateFilter = period === 'daily'
      ? "sale_local >= make_date($1::int, $2::int, 1)::timestamp AND sale_local < (make_date($1::int, $2::int, 1) + INTERVAL '1 month')"
      : period === 'yearly'
        ? 'TRUE'
        : "sale_local >= make_date($1::int, 1, 1)::timestamp AND sale_local < make_date(($1::int + 1), 1, 1)::timestamp";
    const parameters = period === 'daily' ? [year, month] : [year];
    const baseCte =
      "WITH order_units AS (" +
      " SELECT order_id, SUM(quantity)::int AS units FROM tolip_order_items GROUP BY order_id" +
      "), normalized_orders AS (" +
      " SELECT o.id, COALESCE(o.currency, 'yer_north') AS currency, " +
      " COALESCE(o.items_total, 0)::numeric AS items_total, " +
      " COALESCE(o.items_total_north, COALESCE(o.items_total, 0) * COALESCE(NULLIF(o.conversion_rate_to_north, 0), 1))::numeric AS items_north, " +
      " COALESCE(o.delivery_fee, 0)::numeric AS delivery_north, " +
      " COALESCE(NULLIF(o.final_total, 0), COALESCE(o.items_total_north, COALESCE(o.items_total, 0) * COALESCE(NULLIF(o.conversion_rate_to_north, 0), 1)) + COALESCE(o.delivery_fee, 0))::numeric AS revenue_north, " +
      " COALESCE(NULLIF(o.conversion_rate_to_north, 0), 1)::numeric AS conversion_rate, " +
      " COALESCE(ou.units, 0)::int AS units, COALESCE(o.confirmed_at, o.created_at) AS sale_at " +
      " FROM tolip_orders o LEFT JOIN order_units ou ON ou.order_id = o.id " +
      " WHERE o.status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')" +
      "), scoped_orders AS (" +
      " SELECT *, sale_at AT TIME ZONE 'Asia/Aden' AS sale_local FROM normalized_orders" +
      ")";
    const filteredCte = baseCte + ", filtered_orders AS (SELECT * FROM scoped_orders WHERE " + dateFilter + ")";

    const [summaryResult, periodsResult, productsResult, yearTotalsResult] = await Promise.all([
      context.client.query(
        filteredCte +
        " SELECT COUNT(*)::int AS order_count, COALESCE(SUM(units), 0)::int AS units, " +
        " COALESCE(SUM(items_north), 0)::numeric AS items_north, " +
        " COALESCE(SUM(delivery_north), 0)::numeric AS delivery_north, " +
        " COALESCE(SUM(revenue_north), 0)::numeric AS revenue_north, " +
        " COALESCE(SUM(CASE WHEN currency = 'yer_north' THEN items_total ELSE 0 END), 0)::numeric AS sales_yer_north, " +
        " COALESCE(SUM(CASE WHEN currency = 'yer_south' THEN items_total ELSE 0 END), 0)::numeric AS sales_yer_south, " +
        " COALESCE(SUM(CASE WHEN currency = 'sar' THEN items_total ELSE 0 END), 0)::numeric AS sales_sar, " +
        " COALESCE(SUM(CASE WHEN currency = 'yer_north' THEN items_north ELSE 0 END), 0)::numeric AS sales_yer_north_converted, " +
        " COALESCE(SUM(CASE WHEN currency = 'yer_south' THEN items_north ELSE 0 END), 0)::numeric AS sales_yer_south_converted, " +
        " COALESCE(SUM(CASE WHEN currency = 'sar' THEN items_north ELSE 0 END), 0)::numeric AS sales_sar_converted " +
        " FROM filtered_orders",
        parameters
      ),
      context.client.query(
        filteredCte +
        " SELECT TO_CHAR(bucket, 'YYYY-MM-DD') AS period_key, order_count, units, items_north, delivery_north, revenue_north " +
        " FROM (" +
        "   SELECT " + bucketExpression + " AS bucket, COUNT(*)::int AS order_count, " +
        "   COALESCE(SUM(units), 0)::int AS units, " +
        "   COALESCE(SUM(items_north), 0)::numeric AS items_north, " +
        "   COALESCE(SUM(delivery_north), 0)::numeric AS delivery_north, " +
        "   COALESCE(SUM(revenue_north), 0)::numeric AS revenue_north " +
        "   FROM filtered_orders GROUP BY 1" +
        " ) grouped_periods ORDER BY bucket",
        parameters
      ),
      context.client.query(
        filteredCte +
        " SELECT oi.product_id AS id, COALESCE(MAX(oi.product_name), '') AS name, " +
        " SUM(oi.quantity)::int AS units, " +
        " COALESCE(SUM(COALESCE(oi.total_price, COALESCE(oi.unit_price, 0) * oi.quantity) * fo.conversion_rate), 0)::numeric AS revenue_north " +
        " FROM filtered_orders fo JOIN tolip_order_items oi ON oi.order_id = fo.id " +
        " GROUP BY oi.product_id ORDER BY units DESC, name ASC LIMIT 10",
        parameters
      ),
      context.client.query(
        baseCte +
        " SELECT EXTRACT(YEAR FROM sale_local)::int AS year, COUNT(*)::int AS order_count, " +
        " COALESCE(SUM(revenue_north), 0)::numeric AS revenue_north " +
        " FROM scoped_orders GROUP BY 1 ORDER BY 1 DESC"
      ),
    ]);

    const summary = summaryResult.rows[0] || {};
    const yearRows = yearTotalsResult.rows || [];
    const sqlAvailableYears = yearRows.map((row: any) => Number(row.year)).filter((value: number) => Number.isInteger(value));
    const sqlYearTotals = new Map<number, { revenueNorth: number; orderCount: number }>();
    for (const row of yearRows) {
      sqlYearTotals.set(Number(row.year), {
        revenueNorth: Number(row.revenue_north) || 0,
        orderCount: Number(row.order_count) || 0,
      });
    }
    const selectedComparisonYear = period === 'yearly' ? (sqlAvailableYears[0] || year) : year;
    const currentSqlYear = sqlYearTotals.get(selectedComparisonYear) || { revenueNorth: 0, orderCount: 0 };
    const previousSqlYear = sqlYearTotals.get(selectedComparisonYear - 1) || { revenueNorth: 0, orderCount: 0 };

    return {
      period,
      year,
      month,
      totals: {
        orderCount: Number(summary.order_count) || 0,
        units: Number(summary.units) || 0,
        itemsNorth: Number(summary.items_north) || 0,
        deliveryNorth: Number(summary.delivery_north) || 0,
        revenueNorth: Number(summary.revenue_north) || 0,
        salesByCurrency: {
          yerNorth: Number(summary.sales_yer_north) || 0,
          yerSouth: Number(summary.sales_yer_south) || 0,
          sar: Number(summary.sales_sar) || 0,
        },
        salesByCurrencyNorth: {
          yerNorth: Number(summary.sales_yer_north_converted) || 0,
          yerSouth: Number(summary.sales_yer_south_converted) || 0,
          sar: Number(summary.sales_sar_converted) || 0,
        },
      },
      periods: (periodsResult.rows || []).map((row: any) => ({
        periodKey: row.period_key,
        orderCount: Number(row.order_count) || 0,
        units: Number(row.units) || 0,
        itemsNorth: Number(row.items_north) || 0,
        deliveryNorth: Number(row.delivery_north) || 0,
        revenueNorth: Number(row.revenue_north) || 0,
      })),
      topProducts: (productsResult.rows || []).map((row: any) => ({
        id: row.id,
        name: row.name,
        units: Number(row.units) || 0,
        revenueNorth: Number(row.revenue_north) || 0,
      })),
      availableYears: sqlAvailableYears,
      comparison: {
        year: selectedComparisonYear,
        previousYear: selectedComparisonYear - 1,
        revenueNorth: currentSqlYear.revenueNorth,
        previousRevenueNorth: previousSqlYear.revenueNorth,
        changePercent: previousSqlYear.revenueNorth > 0
          ? ((currentSqlYear.revenueNorth - previousSqlYear.revenueNorth) / previousSqlYear.revenueNorth) * 100
          : null,
      },
    };
  }

  // Dashboard analytics are aggregated in PostgreSQL so the admin login
  // does not hydrate the entire products and order history into Node memory.
  public async getAdminStatsForDashboard(): Promise<AdminStats> {
    const context = this.requestStorage.getStore();
    if (!context?.client) return this.getAdminStats();

    const result = await context.client.query(
      `WITH metrics AS (
         SELECT
           (SELECT COUNT(*)::int FROM tolip_products) AS total_products,
           (SELECT COUNT(*)::int FROM tolip_categories) AS total_categories,
           (SELECT COUNT(*)::int FROM tolip_orders) AS total_orders,
           (SELECT COUNT(*)::int FROM tolip_orders
             WHERE status IN ('new', 'awaiting_whatsapp_confirmation')) AS new_orders,
           (SELECT COUNT(*)::int FROM tolip_products p
             WHERE p.in_stock = false OR NOT EXISTS (
               SELECT 1 FROM tolip_product_variants v
               WHERE v.product_id = p.id AND v.stock > 0
             )) AS out_of_stock_products,
           (SELECT COALESCE(SUM(COALESCE(NULLIF(final_total, 0), items_total_north, items_total, 0)), 0)::numeric
             FROM tolip_orders
             WHERE status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')) AS confirmed_revenue,
           (SELECT COALESCE(SUM(CASE WHEN currency = 'yer_north' THEN items_total ELSE 0 END), 0)::numeric
             FROM tolip_orders WHERE status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')) AS sales_yer_north,
           (SELECT COALESCE(SUM(CASE WHEN currency = 'yer_south' THEN items_total ELSE 0 END), 0)::numeric
             FROM tolip_orders WHERE status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')) AS sales_yer_south,
           (SELECT COALESCE(SUM(CASE WHEN currency = 'sar' THEN items_total ELSE 0 END), 0)::numeric
             FROM tolip_orders WHERE status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')) AS sales_sar,
           (SELECT COALESCE(SUM(delivery_fee), 0)::numeric
             FROM tolip_orders WHERE status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered')) AS delivery_north
       ),
       best_selling AS (
         SELECT
           oi.product_id AS id,
           COALESCE(MAX(oi.product_name), MAX(p.name), '') AS name,
           SUM(oi.quantity)::int AS sales_count,
           COALESCE(NULLIF(MAX(oi.image), ''), MAX(p.images->>0), '') AS image
         FROM tolip_order_items oi
         LEFT JOIN tolip_products p ON p.id = oi.product_id
         GROUP BY oi.product_id, p.images
         ORDER BY sales_count DESC, id ASC
         LIMIT 5
       ),
       recent_orders AS (
         SELECT
           o.id, o.order_number, o.customer_details, o.items_total, o.currency,
           o.items_total_north, o.conversion_rate_to_north, o.delivery_fee,
           o.delivery_fee_note, o.final_total, o.status, o.whatsapp_message,
           o.created_at, o.updated_at,
           COALESCE(
             json_agg(
               json_build_object(
                 'productId', oi.product_id,
                 'productName', oi.product_name,
                 'variantId', oi.variant_id,
                 'variantName', oi.variant_name,
                 'quantity', oi.quantity,
                 'unitPrice', oi.unit_price,
                 'totalPrice', oi.total_price,
                 'image', oi.image
               ) ORDER BY oi.line_number
             ) FILTER (WHERE oi.order_id IS NOT NULL),
             '[]'::json
           ) AS items
         FROM (
           SELECT * FROM tolip_orders
           ORDER BY created_at DESC, id DESC
           LIMIT 6
         ) o
         LEFT JOIN tolip_order_items oi ON oi.order_id = o.id
         GROUP BY
           o.id, o.order_number, o.customer_details, o.items_total, o.currency,
           o.items_total_north, o.conversion_rate_to_north, o.delivery_fee,
           o.delivery_fee_note, o.final_total, o.status, o.whatsapp_message,
           o.created_at, o.updated_at
       )
       SELECT
         metrics.*,
         COALESCE(
           (SELECT json_agg(json_build_object(
             'id', b.id, 'name', b.name, 'salesCount', b.sales_count, 'image', b.image
           ) ORDER BY b.sales_count DESC, b.id ASC) FROM best_selling b),
           '[]'::json
         ) AS best_selling_products,
         COALESCE(
           (SELECT json_agg(json_build_object(
             'id', r.id,
             'orderNumber', r.order_number,
             'customerDetails', r.customer_details,
             'items', r.items,
             'itemsTotal', r.items_total,
             'currency', r.currency,
             'itemsTotalNorth', r.items_total_north,
             'conversionRateToNorth', r.conversion_rate_to_north,
             'deliveryFee', r.delivery_fee,
             'deliveryFeeNote', r.delivery_fee_note,
             'finalTotal', r.final_total,
             'status', r.status,
             'createdAt', r.created_at,
             'updatedAt', r.updated_at,
             'whatsappMessage', r.whatsapp_message
           ) ORDER BY r.created_at DESC, r.id DESC) FROM recent_orders r),
           '[]'::json
         ) AS recent_orders
       FROM metrics`
    );

    const row = result.rows[0] || {};
    return {
      totalProducts: Number(row.total_products) || 0,
      totalCategories: Number(row.total_categories) || 0,
      totalOrders: Number(row.total_orders) || 0,
      newOrders: Number(row.new_orders) || 0,
      outOfStockProducts: Number(row.out_of_stock_products) || 0,
      confirmedRevenue: Number(row.confirmed_revenue) || 0,
      salesByCurrency: {
        yerNorth: Number(row.sales_yer_north) || 0,
        yerSouth: Number(row.sales_yer_south) || 0,
        sar: Number(row.sales_sar) || 0,
        deliveryNorth: Number(row.delivery_north) || 0,
      },
      bestSellingProducts: Array.isArray(row.best_selling_products) ? row.best_selling_products : [],
      recentOrders: Array.isArray(row.recent_orders) ? row.recent_orders : [],
    };
  }

  // --- Admin Analytics & Stats ---
  public getAdminStats(): AdminStats {
    const totalProducts = this.data.products.length;
    const totalCategories = this.data.categories.length;
    const totalOrders = this.data.orders.length;
    const newOrders = this.data.orders.filter(
      (o) => o.status === 'new' || o.status === 'awaiting_whatsapp_confirmation'
    ).length;
    const outOfStockProducts = this.data.products.filter(
      (p) => !p.inStock || p.variants.every((v) => v.stock <= 0)
    ).length;

    // Confirmed orders revenue
    const confirmedOrders = this.data.orders.filter(
      (o) => o.status === 'confirmed' || o.status === 'processing' || o.status === 'out_for_delivery' || o.status === 'delivered'
    );
    const salesByCurrency = confirmedOrders.reduce((totals, order) => {
      const currency = order.currency || 'yer_north';
      const amount = order.itemsTotal ?? 0;
      if (currency === 'yer_south') totals.yerSouth += amount;
      else if (currency === 'sar') totals.sar += amount;
      else totals.yerNorth += amount;
      totals.deliveryNorth += order.deliveryFee ?? 0;
      return totals;
    }, { yerNorth: 0, yerSouth: 0, sar: 0, deliveryNorth: 0 });
    const confirmedRevenue = confirmedOrders.reduce((sum, order) => {
      const northernSubtotal = order.itemsTotalNorth
        ?? (order.currency === 'yer_south' ? (order.itemsTotal ?? 0) * 0.339928
          : order.currency === 'sar' ? (order.itemsTotal ?? 0) * 139.5 : order.itemsTotal ?? 0);
      return sum + (order.finalTotal ?? (northernSubtotal + (order.deliveryFee ?? 0)));
    }, 0);

    // Best-selling analysis based on completed / confirmed orders
    const salesMap: Record<string, { name: string; count: number; image: string }> = {};
    for (const order of this.data.orders) {
      for (const item of order.items) {
        if (!salesMap[item.productId]) {
          const product = this.data.products.find((p) => p.id === item.productId);
          salesMap[item.productId] = {
            name: item.productName,
            count: 0,
            image: item.image || product?.images[0] || '',
          };
        }
        salesMap[item.productId].count += item.quantity;
      }
    }

    const bestSelling = Object.entries(salesMap)
      .map(([id, data]) => ({
        id,
        name: data.name,
        salesCount: data.count,
        image: data.image,
      }))
      .sort((a, b) => b.salesCount - a.salesCount)
      .slice(0, 5);

    return {
      totalProducts,
      totalCategories,
      totalOrders,
      newOrders,
      outOfStockProducts,
      confirmedRevenue,
      salesByCurrency,
      bestSellingProducts: bestSelling,
      recentOrders: this.data.orders.slice(0, 6),
    };
  }
}

// Export singleton instance
export const db = new StoreDatabase();
