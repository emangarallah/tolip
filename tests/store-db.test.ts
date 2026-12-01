import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const runtimeProcess = (globalThis as any).process;
const originalCwd = runtimeProcess.cwd();
const tempRoot = mkdtempSync(join(tmpdir(), 'tolip-store-test-'));
mkdirSync(join(tempRoot, 'data'), { recursive: true });
runtimeProcess.chdir(tempRoot);

// Import after changing cwd so the store's JSON file is isolated from the repository.
const { db, generateToken, verifyToken } = await import('../src/server/db.ts');

after(() => {
  runtimeProcess.chdir(originalCwd);
  rmSync(tempRoot, { recursive: true, force: true });
});

test('seed data includes the requested store catalog and valid category links', () => {
  const categories = db.getCategories(true);
  const products = db.getProducts({ includeInactive: true });
  assert.equal(categories.length, 7);
  assert.equal(products.length, 25);
  assert.ok(products.every((product: any) => categories.some((category: any) => category.id === product.categoryId)));
  assert.ok(products.every((product: any) => product.variants.length > 0));
});

test('admin can create, update and delete a category and product persistently', () => {
  const category = db.createCategory({
    name: 'Test Category',
    slug: 'test-category-' + Date.now(),
    description: '',
    image: '',
    sortOrder: 99,
    isActive: true,
  });
  assert.ok(db.getCategoryById(category.id));

  const updatedCategory = db.updateCategory(category.id, { name: 'Updated Test Category' });
  assert.equal(updatedCategory?.name, 'Updated Test Category');

  const product = db.createProduct({
    name: 'Test Product',
    slug: 'test-product-' + Date.now(),
    categoryId: category.id,
    description: '',
    features: [],
    usageInstructions: '',
    images: [],
    variants: [{ id: 'test-variant', name: 'Small', price: 100, stock: 3 }],
    isFeatured: false,
    isBestSeller: false,
    isActive: true,
    inStock: true,
  });
  assert.equal(db.getProductById(product.id)?.name, 'Test Product');

  const updatedProduct = db.updateProduct(product.id, {
    variants: [{ id: 'test-variant', name: 'Small', price: 125, stock: 2 }],
  });
  assert.equal(updatedProduct?.variants[0].price, 125);
  assert.equal(updatedProduct?.variants[0].stock, 2);

  assert.equal(db.deleteProduct(product.id), true);
  assert.equal(db.getProductById(product.id), undefined);
  assert.equal(db.deleteCategory(category.id), true);
  assert.equal(db.getCategoryById(category.id), undefined);

  const persisted = JSON.parse(readFileSync(join(tempRoot, 'data', 'store_database.runtime.json'), 'utf8'));
  assert.ok(!persisted.products.some((entry: any) => entry.id === product.id));
  assert.ok(!persisted.categories.some((entry: any) => entry.id === category.id));
});

test('admin can delete an offer and persist its removal', async () => {
  const product = db.getProducts({ includeInactive: true })[0];
  assert.ok(product);

  const offer = db.createOffer({
    title: 'Offer Delete Test',
    description: '',
    image: '',
    type: 'percentage',
    productIds: [product.id],
    value: 15,
    bundlePrice: null,
    buyQuantity: 2,
    getQuantity: 1,
    startsAt: null,
    endsAt: null,
    isActive: true,
  });

  assert.ok(db.getOfferById(offer.id));
  assert.equal(await db.deleteOffer(offer.id), true);
  assert.equal(db.getOfferById(offer.id), undefined);

  const persisted = JSON.parse(readFileSync(join(tempRoot, 'data', 'store_database.runtime.json'), 'utf8'));
  assert.ok(!persisted.offers.some((entry: any) => entry.id === offer.id));
});

test('optimized product, offer and order creators retain the local JSON fallback', async () => {
  const category = db.getCategories(true)[0];
  const product = await db.createProductInStore({
    name: 'Optimized Create Test Product',
    slug: 'optimized-create-test-' + Date.now(),
    categoryId: category.id,
    description: '',
    features: [],
    usageInstructions: '',
    images: [],
    variants: [{ id: 'optimized-variant-' + Date.now(), name: 'Test Size', price: 100, stock: 5 }],
    isFeatured: false,
    isBestSeller: false,
    isActive: true,
    inStock: true,
  });
  assert.equal(db.getProductById(product.id)?.name, product.name);

  const offer = await db.createOfferInStore({
    title: 'Optimized Create Test Offer',
    description: '',
    image: '',
    type: 'percentage',
    productIds: [product.id],
    value: 10,
    bundlePrice: null,
    buyQuantity: 2,
    getQuantity: 1,
    startsAt: null,
    endsAt: null,
    isActive: true,
  });
  assert.equal(db.getOfferById(offer.id)?.title, offer.title);

  const order = await db.createOrderInStore({
    customerDetails: {
      fullName: 'Optimized Test Customer',
      phone: '771000001',
      city: 'صنعاء',
      area: 'الحي',
      detailedAddress: 'عنوان اختبار',
    },
    items: [{
      productId: product.id,
      productName: product.name,
      variantId: product.variants[0].id,
      variantName: product.variants[0].name,
      quantity: 1,
      unitPrice: 100,
      totalPrice: 100,
      image: '',
    }],
    itemsTotal: 100,
    deliveryFee: 2000,
    finalTotal: 2100,
    status: 'awaiting_whatsapp_confirmation',
    whatsappMessage: 'Optimized order test',
  }, 'TLP-2026-OPTIMIZED');

  assert.equal(db.getOrderById(order.id)?.orderNumber, 'TLP-2026-OPTIMIZED');

  // Keep shared seed data unchanged for the pagination tests that follow.
  await db.deleteOffer(offer.id);
  db.deleteProduct(product.id);
});

test('admin password is scrypt-verified and credential updates invalidate prior sessions', async () => {
  const previousSessionVersion = db.getAdminSessionVersion();
  const admin = db.getAdminInfo();
  const previousSession = await db.createAdminSession();
  const previousCandidate = verifyToken(generateToken({
    email: admin.email,
    id: admin.id,
    sessionVersion: previousSessionVersion,
    sessionId: previousSession.sessionId,
    role: 'admin',
  }));
  assert.ok(previousCandidate);

  const beforeUpdate = await db.beginRequest(true, undefined, { adminCandidate: previousCandidate });
  assert.equal(beforeUpdate.adminSessionValid, true);
  await db.endRequest(beforeUpdate);

  const password = 'T0lip-test-strong-password-2026!';
  db.updateAdminCredentials(admin.email, password);

  assert.equal(db.verifyAdminCredentials(admin.email, password), true);
  assert.equal(db.verifyAdminCredentials(admin.email, 'incorrect-password'), false);
  assert.notEqual(db.getAdminSessionVersion(), previousSessionVersion);

  const afterUpdate = await db.beginRequest(true, undefined, { adminCandidate: previousCandidate });
  assert.equal(afterUpdate.adminSessionValid, false);
  await db.endRequest(afterUpdate);
});

test('order creation stores the final WhatsApp message and status', () => {
  const product = db.getProducts()[0];
  const variant = product.variants.find((entry: any) => entry.stock > 0);
  assert.ok(variant);

  const order = db.createOrder({
    customerDetails: {
      fullName: 'Test Customer',
      phone: '771000000',
      city: 'صنعاء',
      area: 'الحي',
      detailedAddress: 'عنوان اختبار',
    },
    items: [{
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      variantName: variant.name,
      quantity: 1,
      unitPrice: variant.price,
      totalPrice: variant.price,
      image: product.images[0],
    }],
    itemsTotal: variant.price,
    deliveryFee: 2000,
    finalTotal: variant.price === null ? null : variant.price + 2000,
    status: 'awaiting_whatsapp_confirmation',
    whatsappMessage: 'Initial message',
  });

  const finalMessage = 'Order ' + order.orderNumber + ' exact WhatsApp message';
  const updated = db.updateOrderWhatsAppMessage(order.id, finalMessage);
  assert.equal(updated?.whatsappMessage, finalMessage);

  const statusUpdated = db.updateOrderStatus(order.id, 'confirmed');
  assert.equal(statusUpdated?.status, 'confirmed');

  const persisted = JSON.parse(readFileSync(join(tempRoot, 'data', 'store_database.runtime.json'), 'utf8'));
  const savedOrder = persisted.orders.find((entry: any) => entry.id === order.id);
  assert.equal(savedOrder.whatsappMessage, finalMessage);
  assert.equal(savedOrder.status, 'confirmed');
});

test('request contexts isolate request state and persist local writes', async () => {
  const readContext = await db.beginRequest(true);
  assert.equal(readContext.readOnly, true);
  assert.equal(readContext.client, null);

  const writeContext = await db.beginRequest(false);
  let createdId = '';
  db.runInRequest(writeContext, () => {
    const category = db.createCategory({
      name: 'Request Context Test',
      slug: 'request-context-test-' + Date.now(),
      description: '',
      image: '',
      sortOrder: 100,
      isActive: true,
    });
    createdId = category.id;
    assert.ok(db.getCategoryById(category.id));
  });
  await db.endRequest(writeContext);

  const persisted = JSON.parse(readFileSync(join(tempRoot, 'data', 'store_database.runtime.json'), 'utf8'));
  assert.ok(persisted.categories.some((entry: any) => entry.id === createdId));
});
test('database pagination returns bounded, distinct product and order pages', async () => {
  const context = await db.beginRequest(true);
  const firstProducts = await db.runInRequest(context, () =>
    db.getProductsPage({ includeInactive: true, sortBy: 'name' }, 1, 8)
  );
  const secondProducts = await db.runInRequest(context, () =>
    db.getProductsPage({ includeInactive: true, sortBy: 'name' }, 2, 8)
  );

  assert.equal(firstProducts.items.length, 8);
  assert.equal(firstProducts.total, 25);
  assert.equal(firstProducts.totalPages, 4);
  assert.equal(firstProducts.hasNextPage, true);
  assert.equal(secondProducts.page, 2);
  assert.equal(secondProducts.items.length, 8);
  assert.equal(new Set([...firstProducts.items, ...secondProducts.items].map((item: any) => item.id)).size, 16);

  const orders = await db.runInRequest(context, () => db.getOrdersPage({ status: 'confirmed' }, 1, 5));
  assert.ok(orders.total >= 1);
  assert.ok(orders.items.every((order: any) => order.status === 'confirmed'));
  assert.ok(orders.items.length <= 5);
});

