import assert from 'node:assert/strict';

// Use a real pair of pointer clicks. The first request can finish before the
// second click, unlike two synchronous calls to button.click().
async function verifyDoubleClick(page, state, productId) {
  const add = page.getByRole('button', { name: 'Add to cart' });
  const badge = page.locator('.cart .count, [data-cart-count]');
  const before = Number(await badge.textContent());
  const added = n => badge.filter({ hasText: new RegExp('^' + (before + n) + '$') }).waitFor();
  const writes = () => state.requests.filter(r => r.method === 'POST').map(r => r.body.product_id);
  state.requests.length = 0;
  await add.dblclick({ delay: 140 });
  await added(1);
  assert.deepEqual(writes(), [productId]);
  await add.press('Enter');
  await added(2);
  assert.deepEqual(writes(), [productId, productId], 'a separate keyboard add still works');
}

export async function verifyPurchaseOptions(origin, page, state) {
  const subscription = { plans: [{ id: 'monthly', price: 10 }] };
  const product = { id: 'one', name: 'Coffee', slug: 'coffee', price: 12, currency: 'USD' };
  for (const [properties, reason] of [
    [{ price: null, purchase_options: {} }, /unavailable for purchase/],
    // Pricing may still return the option surcharge when the shopper has no offer.
    [{ price: null, purchase_options: {},
      options: [{ name: 'Size', variant: true, values: [{ id: 'm', name: 'M', price: 5 }] }],
      variants: { results: [{ option_value_ids: ['m'], price: 5 }] } }, /unavailable for purchase/],
    [{ purchase_options: { subscription } }, /sold by subscription/i],
    [{ delivery: 'subscription', purchase_options: {} }, /sold by subscription/i],
    [{ purchase_options: { standard: { active: false } } }, /unavailable for a one-time purchase/],
    [{ purchase_options: { trial: { active: true } } }, /unavailable for a one-time purchase/],
  ]) {
    state.catalog = [{ ...product, ...properties }];
    await page.goto(origin + '/products/coffee');
    await page.getByText(reason).waitFor();
    assert(await page.getByRole('button', { name: 'Not available' }).isDisabled());
    if (properties.price === null) assert.equal(await page.getByText(/\$\d/).count(), 0);
  }
  for (const properties of [
    { purchase_options: { standard: { price: 12 }, subscription } },
    { purchase_options: {} },
    { price: 0, purchase_options: {} },
  ]) {
    state.catalog = [{ ...product, ...properties }];
    await page.goto(origin + '/products/coffee', { waitUntil: 'networkidle' });
    assert(await page.getByRole('button', { name: 'Add to cart' }).isEnabled());
    if (properties.price === 0) await page.getByText('$0.00').waitFor();
  }
  await verifyDoubleClick(page, state, product.id);
  await verifyLostReply(page, state);
  await verifyCheckoutReads(page);
}

async function verifyCheckoutReads(page) {
  await page.reload({ waitUntil: 'networkidle' });
  const checkout = page.locator('.cart, .cart-badge');
  const start = page.url();
  for (const partial of [{ items: undefined }, { item_quantity: undefined }, { items: [] }, { item_quantity: 0 }]) {
    await page.route('**/api/cart', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), ...partial } });
    }, { times: 1 });
    await Promise.all([page.waitForResponse('**/api/cart'), checkout.click()]);
    await page.getByText('The cart could not be loaded. Please try again.').waitFor({ timeout: 5000 });
    assert.equal(page.url(), start);
  }

  // A cookie can change without a storage event after the server read the old cart.
  const context = page.context();
  const session = (await context.cookies()).find(cookie => cookie.name === 'swell-session');
  assert(session);
  await page.route('**/api/cart', async route => {
    const response = await route.fetch();
    await context.addCookies([{ ...session, value: 'another-shopper' }]);
    await route.fulfill({ response });
  }, { times: 1 });
  try {
    await checkout.click();
    await page.getByText('Your cart changed. Try checkout again.').waitFor({ timeout: 5000 });
    assert.equal(page.url(), start);
  } finally { await context.addCookies([session]); }
}

// Without Web Crypto the initial count comes from the Worker. A failed
// reconciliation cannot leave that number on screen.
async function verifyLostReply(page, state) {
  await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
  await page.reload({ waitUntil: 'networkidle' });
  const badge = page.locator('.cart .count, [data-cart-count]');
  const before = Number(await badge.textContent());
  assert(before > 0);
  state.requests.length = 0;
  for (const path of ['/api/cart/items', '/api/cart']) {
    await page.route('**' + path, async route => {
      await route.fetch();
      await route.abort('failed');
    }, { times: 1 });
  }
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByText(/Reload the page before adding again/).waitFor();
  assert.equal(await badge.textContent(), '');
  assert.deepEqual(state.requests.map(r => r.method + ' ' + r.url.pathname), ['POST /api/cart/items', 'GET /api/cart']);
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await badge.textContent(), String(before + 1));

  // A later change in another tab can also invalidate a recovered count.
  await page.route('**/api/cart/items', async route => {
    await route.fetch();
    await route.abort('failed');
  }, { times: 1 });
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByText(/Check the updated cart count/).waitFor();
  assert.equal(await badge.textContent(), String(before + 2));
  const writer = await page.context().newPage();
  try {
    await writer.goto(page.url(), { waitUntil: 'networkidle' });
    await writer.getByRole('button', { name: 'Add to cart' }).click();
    await page.getByText(/Reload the page before adding again/).waitFor();
    assert.equal(await badge.textContent(), '');
    assert.equal(await page.getByText(/Check the updated cart count/).count(), 0);
  } finally { await writer.close(); }
}

export async function verifyQuickAdd(origin, page, state) {
  state.catalog = [
    { id: 'plan', name: 'Monthly', slug: 'monthly', purchase_options: { subscription: { active: true } } },
    { id: 'members', name: 'Members only', slug: 'members', purchase_options: {}, price: null },
    { id: 'mug', name: 'Mug', slug: 'mug', purchase_options: {}, price: 0 },
  ];
  const context = page.context();
  await context.clearCookies();
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Cart.*checkout/i }).click();
  const empty = page.getByText('Your cart is empty.', { exact: true });
  await empty.waitFor();
  const writer = await context.newPage();
  try {
    await writer.goto(origin, { waitUntil: 'networkidle' });
    await verifyDoubleClick(writer, state, 'mug');
    await empty.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-cart-count]').textContent(), '');
  } finally { await writer.close(); }
}
