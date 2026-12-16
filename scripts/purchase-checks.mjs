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
    [{ purchase_options: { subscription } }, /sold by subscription/i],
    [{ delivery: 'subscription', purchase_options: {} }, /sold by subscription/i],
    [{ purchase_options: { standard: { active: false } } }, /unavailable for a one-time purchase/],
    [{ purchase_options: { trial: { active: true } } }, /unavailable for a one-time purchase/],
  ]) {
    state.catalog = [{ ...product, ...properties }];
    await page.goto(origin + '/products/coffee');
    await page.getByText(reason).waitFor();
    assert(await page.getByRole('button', { name: 'Not available' }).isDisabled());
  }
  for (const purchase_options of [{ standard: { price: 12 }, subscription }, {}]) {
    state.catalog = [{ ...product, purchase_options }];
    await page.goto(origin + '/products/coffee', { waitUntil: 'networkidle' });
    assert(await page.getByRole('button', { name: 'Add to cart' }).isEnabled());
  }
  await verifyDoubleClick(page, state, product.id);
}

export async function verifyQuickAdd(origin, page, state) {
  state.catalog = [
    { id: 'plan', name: 'Monthly', slug: 'monthly', purchase_options: { subscription: { active: true } } },
    { id: 'mug', name: 'Mug', slug: 'mug', purchase_options: {} },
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
