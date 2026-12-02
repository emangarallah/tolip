import { Router, type Request, type Response } from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../db.ts';

const router = Router();
const SITE_URL = 'https://tulip-ye.vercel.app';
const LOGO_URL = `${SITE_URL}/images/tolip-logo.png`;

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

function absoluteUrl(value?: string): string {
  if (!value?.trim()) return LOGO_URL;
  try {
    return new URL(value.trim(), SITE_URL).toString();
  } catch {
    return LOGO_URL;
  }
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

async function getIndexHtml(): Promise<string> {
  return readFile(path.resolve(process.cwd(), 'dist', 'index.html'), 'utf8');
}

function replaceTag(html: string, pattern: RegExp, tag: string): string {
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `  ${tag}\n</head>`);
}

function applyPageMetadata(
  html: string,
  metadata: {
    title: string;
    description: string;
    url: string;
    image: string;
    ogType?: string;
  },
  schema: Record<string, unknown>,
  fallbackBody: string
): string {
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(metadata.description.slice(0, 300));
  const url = escapeHtml(metadata.url);
  const image = escapeHtml(metadata.image);
  let output = html;

  output = replaceTag(output, /<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  output = replaceTag(output, /<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${description}" />`);
  output = replaceTag(output, /<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${url}" />`);
  output = replaceTag(output, /<meta\s+property=["']og:type["'][^>]*>/i, `<meta property="og:type" content="${escapeHtml(metadata.ogType || 'website')}" />`);
  output = replaceTag(output, /<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${title}" />`);
  output = replaceTag(output, /<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${description}" />`);
  output = replaceTag(output, /<meta\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${url}" />`);
  output = replaceTag(output, /<meta\s+property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${image}" />`);
  output = replaceTag(output, /<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${title}" />`);
  output = replaceTag(output, /<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${description}" />`);
  output = replaceTag(output, /<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${image}" />`);

  const schemaScript = `<script id="seo-page-schema" type="application/ld+json">${safeJson(schema)}</script>`;
  output = output.replace('</head>', `  ${schemaScript}\n</head>`);
  return output.replace('<div id="root"></div>', `${fallbackBody}\n    <div id="root"></div>`);
}

function makeProductSchema(product: any, url: string, images: string[]) {
  const offers = (product.variants || []).flatMap((variant: any) => {
    const regionalPrices = [
      { price: variant.priceYerNorth, priceCurrency: 'YER', region: 'Yemen', label: 'اليمن' },
      { price: variant.priceYerSouth, priceCurrency: 'YER', region: 'Yemen', label: 'اليمن' },
      { price: variant.priceSar, priceCurrency: 'SAR', region: 'Saudi Arabia', label: 'السعودية' },
    ];

    return regionalPrices
      .filter((entry) => typeof entry.price === 'number' && Number.isFinite(entry.price) && entry.price >= 0)
      .map((entry) => ({
        '@type': 'Offer',
        name: `${variant.name} - ${entry.label}`,
        price: entry.price,
        priceCurrency: entry.priceCurrency,
        availability: Number(variant.stock) > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
        url,
        eligibleRegion: { '@type': 'Country', name: entry.region },
      }));
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description || `اكتشفي ${product.name} من متجر توليب للعناية والجمال.`,
    image: images,
    sku: product.slug || product.id,
    category: product.categoryName || 'منتجات العناية والجمال',
    brand: { '@type': 'Brand', name: 'Tulip' },
    ...(offers.length ? { offers } : {}),
  };
}

router.get('/api/products/seo/products/:slug', async (req: Request, res: Response) => {
  try {
    const product = db.getProductById(req.params.slug) || db.getProducts().find((item) => item.slug === req.params.slug);
    if (!product || !product.isActive) {
      res.status(404).setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.type('html').send('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="robots" content="noindex,nofollow"><title>المنتج غير موجود | متجر توليب</title></head><body><h1>المنتج غير موجود</h1></body></html>');
      return;
    }

    const url = `${SITE_URL}/products/${encodeURIComponent(product.slug || product.id)}`;
    const images = (product.images || []).filter((image: unknown) => typeof image === 'string' && image.trim()).map(absoluteUrl);
    if (!images.length) images.push(LOGO_URL);
    const description = product.description?.trim()
      || `تعرّفي على ${product.name} من متجر توليب، مع خيارات الطلب والتوصيل في اليمن والسعودية.`;
    const html = await getIndexHtml();
    const body = `<noscript><main lang="ar" dir="rtl"><h1>${escapeHtml(product.name)}</h1><p>${escapeHtml(description)}</p><p>القسم: ${escapeHtml(product.categoryName || 'منتجات العناية والجمال')}</p><img src="${escapeHtml(images[0])}" alt="${escapeHtml(product.name)}"></main></noscript>`;
    const page = applyPageMetadata(html, {
      title: `${product.name} | متجر توليب للعناية والجمال`,
      description,
      url,
      image: images[0],
      ogType: 'product',
    }, makeProductSchema(product, url, images), body);

    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('X-Robots-Tag', 'index, follow');
    res.type('html').send(page);
  } catch (error) {
    console.error('Product SEO page failed:', error);
    res.status(500).type('text').send('تعذر تحميل الصفحة حاليًا.');
  }
});

router.get('/api/products/seo/categories/:slug', async (req: Request, res: Response) => {
  try {
    const category = db.getCategories().find((item) => item.slug === req.params.slug);
    if (!category) {
      res.status(404).setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.type('html').send('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="robots" content="noindex,nofollow"><title>القسم غير موجود | متجر توليب</title></head><body><h1>القسم غير موجود</h1></body></html>');
      return;
    }

    const products = db.getProducts({ categoryId: category.id });
    const url = `${SITE_URL}/categories/${encodeURIComponent(category.slug)}`;
    const description = category.description?.trim()
      || `تصفحي منتجات قسم ${category.name} من متجر توليب للعناية والجمال.`;
    const image = absoluteUrl(category.image);
    const html = await getIndexHtml();
    const listItems = products.map((product: any, index: number) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: product.name,
      url: `${SITE_URL}/products/${encodeURIComponent(product.slug || product.id)}`,
    }));
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: category.name,
      description,
      url,
      image,
      mainEntity: { '@type': 'ItemList', itemListElement: listItems },
    };
    const body = `<noscript><main lang="ar" dir="rtl"><h1>${escapeHtml(category.name)}</h1><p>${escapeHtml(description)}</p><ul>${products.map((product: any) => `<li><a href="/products/${escapeHtml(encodeURIComponent(product.slug || product.id))}">${escapeHtml(product.name)}</a></li>`).join('')}</ul></main></noscript>`;
    const page = applyPageMetadata(html, {
      title: `${category.name} | متجر توليب`,
      description,
      url,
      image,
    }, schema, body);

    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('X-Robots-Tag', 'index, follow');
    res.type('html').send(page);
  } catch (error) {
    console.error('Category SEO page failed:', error);
    res.status(500).type('text').send('تعذر تحميل الصفحة حاليًا.');
  }
});

router.get('/api/products/seo/sitemap', (_req: Request, res: Response) => {
  try {
    const products = db.getProducts();
    const categories = db.getCategories();
    const urls = [
      `<url><loc>${SITE_URL}/</loc></url>`,
      ...categories.map((category) =>
        `<url><loc>${SITE_URL}/categories/${encodeURIComponent(category.slug)}</loc></url>`
      ),
      ...products.map((product) =>
        `<url><loc>${SITE_URL}/products/${encodeURIComponent(product.slug || product.id)}</loc>${product.updatedAt ? `<lastmod>${new Date(product.updatedAt).toISOString()}</lastmod>` : ''}</url>`
      ),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  ${urls.join('\n  ')}\n</urlset>`;
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
    res.type('application/xml').send(xml);
  } catch (error) {
    console.error('SEO sitemap generation failed:', error);
    res.status(500).type('text').send('Unable to generate sitemap');
  }
});

export default router;
