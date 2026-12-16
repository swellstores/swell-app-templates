import assert from 'node:assert/strict';
import { verifyPurchaseOptions, verifyQuickAdd } from './purchase-checks.mjs';

// Every tag becomes a space, so an emphasized word is followed by one: "a visitor ."
export function text(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

export function waitForCount(page, quantity) {
  return page.waitForFunction(n => document.querySelector('[data-cart-count]')?.textContent === String(n), quantity);
}

export async function verifyCartJourney(origin, browser, mock, template, hydration) {
  const react = template === 'react';
  const { state } = mock;
  const wrap = { name: 'Gift wrap', input_type: 'select', required: false, values: [{ name: 'Box', price: 5 }] };
  state.catalog = [
    { id: 'p1', slug: 'tee', name: 'Fixture Tee', price: 20, currency: 'USD',
      images: [{ file: { url: '/missing-product-photo' } }],
      description: '<p>Soft <strong>cotton</strong>.</p><ul><li>Machine wash</li></ul>',
      options: [
      { name: 'Size', variant: true, values: [{ id: 's', name: 'S' }, { id: 'm', name: 'M' }, { id: 'xl', name: 'XL' }] }, wrap,
    ], variants: { results: [
      { option_value_ids: ['s'], price: 20 }, { option_value_ids: ['m'], price: 22, orig_price: 25 },
      { option_value_ids: ['xl'], price: 27, stock_status: 'out_of_stock' },
    ] } },
    { id: 'p0', name: 'Fixture Mug', slug: 'mug', currency: 'USD', options: [{ name: 'Retired field', active: false, required: true }] },
    { id: 'p2', slug: 'engraved', name: 'Engraved ring', options: [
      { name: 'Engraving', required: true, input_type: 'text' },
    ] },
  ];
  const context = await browser.newContext();
  try {
    let withSummary = true;
    await context.route(origin + '/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const needsContext = react ? pathname === '/app-api/config'
        : route.request().isNavigationRequest() || route.request().headers().rsc || pathname.endsWith('.rsc');
      if (!needsContext) return route.continue();
      const headers = await route.request().allHeaders();
      return route.continue({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie, {}, withSummary) } });
    });
    await hydration?.verifyProductHydration(context, origin);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const badge = page.locator('[data-cart-count]');
    const successNotice = page.getByText('Added to cart.', { exact: true });
    const checkout = page.getByRole('button', { name: /Cart.*checkout/i });
    const add = page.getByRole('button', { name: 'Add to cart' });
    const calls = () => state.requests.filter(({ url }) => url.pathname.startsWith('/api/'))
      .map(({ method, url }) => method + ' ' + url.pathname);
    state.requests.length = 0;
    const visitor = await page.goto(origin, { waitUntil: 'networkidle' });
    if (react) {
      await waitForCount(page, 0);
      assert.match(await page.locator('.card').nth(1).innerText(), /Fixture Mug/);
      assert.deepEqual(calls(), ['GET /api/products']);
      assert.equal(state.requests[0].headers['swell-session-mode'], 'lazy');
    } else {
      const serverHtml = await visitor.text();
      assert.match(text(serverHtml), /Cart 0 /);
      assert.match(serverHtml, /<button[^>]*class="demo-add"[^>]*disabled/, 'quick add waits for hydration');
      assert.match(text(serverHtml), /Fixture Mug Add to cart/);
    }
    const apiRoute = page.getByRole('link', { name: 'API route /app-api/hello' });
    assert.equal(await apiRoute.getAttribute('href'), '/app-api/hello');
    assert.equal(await apiRoute.getAttribute('target'), '_blank');
    await page.getByRole('link', { name: 'Fixture Tee' }).click();
    await page.getByRole('heading', { name: 'Fixture Tee' }).waitFor();
    if (react) {
      assert.equal(await page.locator('.product-description strong').innerText(), 'cotton');
      assert.equal(await page.locator('.product-description li').innerText(), 'Machine wash');
      await page.waitForFunction(() => document.querySelector('.product-gallery img')?.hidden);
    }
    assert.deepEqual(await context.cookies(), []);
    assert.equal(await page.getByLabel('Gift wrap').inputValue(), '');
    const size = page.getByRole('group', { name: 'Size' });
    assert.equal(await size.getByLabel('S', { exact: true }).isChecked(), true);
    await size.getByLabel('XL', { exact: true }).check();
    assert.equal(await page.getByRole('button', { name: 'Sold out' }).isDisabled(), true);
    await size.getByLabel('M', { exact: true }).check();
    assert.match(await page.locator('.product-price').innerText(), /\$22.00.*\$25.00/s);
    await page.getByLabel('Gift wrap').selectOption({ label: 'Box (+$5.00)' });
    assert.match(await page.locator('.product-price').innerText(), /\$27.00/);
    await page.getByLabel('Gift wrap').selectOption('');
    await page.getByLabel('Quantity', { exact: true }).fill('2');
    await size.getByLabel('XL', { exact: true }).check();
    await size.getByLabel('M', { exact: true }).check();
    assert.equal(await page.getByLabel('Quantity', { exact: true }).inputValue(), '2', 'looking at a sold-out size preserves quantity');
    await add.press('Enter');
    await waitForCount(page, 2);
    const added = state.requests.find((r) => r.method === 'POST');
    assert.deepEqual(added.body, { product_id: 'p1', quantity: 2, options: [{ id: 'Size', value: 'M' }] });
    assert.equal(added.headers['swell-cart-if-match'], 'none');
    assert.deepEqual(calls(), ['GET /api/products', 'GET /api/products/tee', 'POST /api/cart/items']);
    assert.equal(await successNotice.count(), 0);
    const session = (await context.cookies()).find(c => c.name === 'swell-session').value;

    state.requests.length = 0;
    state.gatewayCartReads = 0;
    const [bootstrap] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + (react ? '/app-api/config' : '/products/tee')),
      page.reload({ waitUntil: 'networkidle' }),
    ]);
    assert.match(bootstrap.headers()['cache-control'], /private.*no-store|no-store.*private/);
    const body = await bootstrap.text();
    if (react) assert.equal(JSON.parse(body).initialCart.cart.item_quantity, 2);
    else assert.match(text(body), /Cart 2 /);
    assert(!body.includes('private-account-fixture') && !body.includes('private-sentinel'));
    assert.equal(await badge.innerText(), '2');
    assert.deepEqual(calls(), ['GET /api/products/tee']);
    assert.equal(state.requests.find(r => r.url.pathname === '/api/products/tee').headers['x-session'], session);
    assert.equal(state.gatewayCartReads, 1, 'one gateway summary read, separately from Storefront API calls');
    const other = await fetch(origin + (react ? '/app-api/config' : ''), { headers: mock.storefrontHeaders() });
    const otherBody = await other.text();
    if (react) assert.equal(JSON.parse(otherBody).initialCart.cart, null);
    else assert.match(text(otherBody), /Cart 0 /);
    assert(!otherBody.includes(state.carts.get(session).id));

    // The persistent layout keeps the updated client when navigating on the storefront.
    withSummary = false;
    await page.getByRole('link', { name: 'Catalog' }).click();
    await page.getByRole('heading', { name: 'Your Swell app is connected.' }).waitFor();
    assert.equal(await badge.innerText(), '2');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await badge.innerText(), '');
    state.requests.length = 0;
    assert.equal(await page.getByLabel('Quantity', { exact: true }).count(), 0);
    await add.click();
    await waitForCount(page, 3);
    assert.deepEqual(calls(), ['POST /api/cart/items']);
    assert.deepEqual(state.requests.find(r => r.method === 'POST').body, { product_id: 'p0', quantity: 1 });
    assert.equal(await successNotice.count(), 0);

    withSummary = true;
    const second = await context.newPage();
    await second.goto(origin);
    // Pause the checkout response after the store has read the cart.
    const held = Promise.withResolvers();
    const release = Promise.withResolvers();
    const cartApi = mock.origin + '/api/cart';
    await page.route(cartApi, async (route) => {
      const response = await route.fetch();
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
    });
    await checkout.click();
    await held.promise;
    await second.getByRole('button', { name: 'Add to cart' }).click();
    await waitForCount(second, 4);
    await page.waitForFunction(() => document.querySelector('[data-cart-count]').textContent === '');
    release.resolve();
    await page.getByText('Your cart changed. Try checkout again.').waitFor();
    assert.equal(page.url(), origin + '/');
    await page.unroute(cartApi);
    await second.close();
    const cart = state.carts.get(session);
    const url = mock.origin + '/checkout/changed-' + cart.id;
    cart.checkout_url = url;
    for (const pathname of ['/', '/products/tee']) {
      await page.goto(origin + pathname, { waitUntil: 'networkidle' });
      state.requests.length = 0;
      state.failCatalog = true;
      await checkout.press('Enter');
      await page.getByText('Checkout could not be opened. Please try again.').waitFor();
      assert.equal(await badge.innerText(), '4');
      state.failCatalog = false;
      await checkout.evaluate((el) => { el.click(); el.click(); });
      await page.waitForURL(url);
      assert.deepEqual(JSON.parse(await page.locator('body').innerText()), cart.items);
      assert.deepEqual(calls(), ['GET /api/cart', 'GET /api/cart']);
      state.carts.delete(session);
      await page.goBack({ waitUntil: 'networkidle' });
      assert.equal(await badge.innerText(), '0');
      state.carts.set(session, cart);
    }
    for (const invalid of [undefined, 'not a URL', 'javascript:void(0)', 'https://user:pw@example.com/']) {
      cart.checkout_url = invalid;
      await checkout.click();
      await page.getByText('Checkout is unavailable. Please try again.').waitFor();
    }
    cart.checkout_url = url;
    for (const blocked of [null, { ...cart, item_quantity: 0 }, { ...cart, status: 'converted' }, { ...cart, order_id: 'placed' }]) {
      state.carts.set(session, blocked);
      await checkout.click();
      const notice = blocked?.order_id || blocked?.status === 'converted' ? 'This cart has already been checked out.' : 'Your cart is empty.';
      await page.getByText(notice, { exact: true }).waitFor();
      assert.equal(page.url(), origin + '/products/tee');
    }
    state.carts.set(session, cart);
    state.refuse = { quantity: { message: 'Fixture refusal.' } };
    await add.click();
    await page.getByText('Fixture refusal.').waitFor();
    state.refuse = null;
    await add.click();
    await waitForCount(page, 5);

    // The store accepts the add but the browser loses its reply. Only the read may be automatic.
    await page.route(mock.origin + '/api/cart/items', async (route) => {
      await route.fetch();
      await route.abort('failed');
    }, { times: 1 });
    state.requests.length = 0;
    await add.click();
    await page.getByText('The add could not be confirmed.', { exact: false }).waitFor();
    assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart']);
    assert.equal(await badge.innerText(), String(state.carts.get(session).item_quantity));
    await add.click();
    await waitForCount(page, 7);
    assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart', 'POST /api/cart/items']);

    // A successful HTTP status with a partial cart is also an uncertain write.
    await page.route(mock.origin + '/api/cart/items', async (route) => {
      const response = await route.fetch();
      const { id } = await response.json();
      await route.fulfill({ response, json: { id } });
    }, { times: 1 });
    state.requests.length = 0;
    await add.click();
    await page.getByText('The add could not be confirmed.', { exact: false }).waitFor();
    assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart']);
    assert.equal(await badge.innerText(), '8');

    state.failCatalog = true;
    state.requests.length = 0;
    await add.click();
    await page.getByText('The cart could not be checked. Reload the page before adding again.').waitFor();
    assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart']);
    state.failCatalog = false;
    await page.reload({ waitUntil: 'networkidle' });
    const latest = state.carts.get(session);
    // Stop a pending document navigation in Chromium, then retry from the same page.
    latest.checkout_url = mock.origin + '/checkout/slow';
    const releaseNavigation = Promise.withResolvers();
    await page.route(latest.checkout_url, async (route) => {
      await releaseNavigation.promise;
      await route.abort('aborted').catch(() => {});
    }, { times: 1 });
    const slowRequest = page.waitForRequest(latest.checkout_url);
    await checkout.evaluate(el => el.click());
    try {
      await slowRequest;
      const cdp = await context.newCDPSession(page);
      await cdp.send('Page.stopLoading');
      await cdp.detach();
    } finally { releaseNavigation.resolve(); }
    if (!react) await page.getByText('Checkout was canceled. You can try again.').waitFor();
    assert.equal(await add.isEnabled(), true);
    assert.equal(await checkout.isEnabled(), true);
    latest.checkout_url = page.url() + '#checkout';
    await checkout.click();
    await page.waitForURL(latest.checkout_url);
    state.requests.length = 0;
    for (const restored of [null, latest]) {
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      state.carts.set(session, restored);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await page.waitForFunction((n) => document.querySelector('[data-cart-count]').textContent === String(n), restored?.item_quantity ?? 0);
    }
    assert.deepEqual(calls(), ['GET /api/cart', 'GET /api/cart'], 'each persisted history return refreshes once');
    if (react) {
      state.failCatalog = true;
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      });
      await page.getByText('The cart could not be loaded. Please try again.').waitFor();
      assert.equal(await badge.innerText(), '');
      assert.equal(await checkout.isEnabled(), true);
      state.failCatalog = false;
    }
    await page.goto(origin + '/products/engraved', { waitUntil: 'networkidle' });
    await page.getByText('This product requires Engraving that this form cannot collect.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Not available' }).isDisabled(), true);
    assert.equal(await checkout.isEnabled(), true);
    if (react) await verifyDelayedConfig(context, origin, mock, calls);
    else await hydration.verifyDelayedHydration(context, origin, calls);
    state.catalog = [state.catalog[0]];
    await page.goto(origin, { waitUntil: 'networkidle' });
    assert.equal(await add.count(), 0);
    const options = page.getByRole('link', { name: 'Choose options' });
    assert.equal(await options.getAttribute('href'), '/products/tee');
    assert.equal(await page.getByText(/^Showing .* products\.$/).count(), 0);
    await options.click();
    await page.getByRole('group', { name: 'Size' }).waitFor();
    state.catalog = [];
    await page.goto(origin, { waitUntil: 'networkidle' });
    await page.getByText(/^No products yet\./).waitFor();
    await page.getByText('No products available to add.', { exact: true }).waitFor();
    assert.equal(await add.count(), 0);
    assert.equal(await options.count(), 0);
    assert.equal(await checkout.isEnabled(), true);
    await context.clearCookies();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText('Your cart is empty.', { exact: true }).waitFor();
    assert.equal(await badge.innerText(), '0');
    withSummary = false;
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText('No products available to add.', { exact: true }).waitFor();
    assert.equal(await badge.innerText(), '');
    withSummary = true;
    state.catalog = [
      { id: 'bulk', slug: 'pack', name: 'Pairs', quantity_min: 3, quantity_inc: 2 },
      { id: 'no-sizes', slug: 'no-sizes', name: 'Unavailable sizes', price: 20,
        options: [{ name: 'Size', variant: true, values: [{ id: 'm', name: 'M' }] }],
        variants: { count: 0, results: [] } },
    ];
    await page.goto(origin + '/products/no-sizes', { waitUntil: 'networkidle' });
    await page.getByText('This combination is unavailable.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Not available' }).isDisabled(), true);
    assert.equal(await page.locator('.product-price').count(), 0);

    await page.goto(origin + '/products/pack', { waitUntil: 'networkidle' });
    const quantity = page.getByLabel('Quantity', { exact: true });
    assert.equal(await quantity.inputValue(), '4', 'the cart rounds up to the next whole pack');
    state.requests.length = 0;
    if (react) {
      const down = page.getByRole('button', { name: 'Decrease quantity' });
      assert.equal(await down.isDisabled(), true);
      await page.getByRole('button', { name: 'Increase quantity' }).click();
      assert.equal(await quantity.inputValue(), '6');
      await down.click();
      assert.equal(await quantity.inputValue(), '4');
    }
    await quantity.fill('5');
    await add.click();
    assert.equal(await quantity.evaluate(input => input.validity.stepMismatch), true);
    await quantity.fill('6');
    await add.evaluate(button => { button.click(); button.click(); });
    await waitForCount(page, 6);
    assert.deepEqual(calls(), ['POST /api/cart/items']);
    assert.equal(state.requests.find(r => r.method === 'POST').body.quantity, 6);
    await verifyPurchaseOptions(origin, page, state);
    await verifyQuickAdd(origin, page, state);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}


// A different tab can create the first cart or change an existing cart while
// the private configuration response is in flight.
async function verifyDelayedConfig(context, origin, mock, calls) {
  await context.clearCookies();
  const writer = await context.newPage();
  await writer.goto(origin, { waitUntil: 'networkidle' });
  for (const before of [0, 1]) {
    const reader = await context.newPage();
    const held = Promise.withResolvers();
    const release = Promise.withResolvers();
    await reader.route(origin + '/app-api/config', async route => {
      const headers = await route.request().allHeaders();
      const response = await route.fetch({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie) } });
      held.resolve((await response.json()).initialCart.cart);
      await release.promise;
      await route.fulfill({ response });
    });
    try {
      await reader.goto(origin);
      assert.equal((await held.promise)?.item_quantity ?? 0, before);
      await writer.getByRole('button', { name: 'Add to cart' }).click();
      await waitForCount(writer, before + 1);
    } finally { release.resolve(); }
    const reads = calls().filter(call => call === 'GET /api/cart').length;
    await reader.getByRole('button', { name: 'Add to cart' }).waitFor();
    await reader.waitForLoadState('networkidle');
    assert.equal(await reader.locator('[data-cart-count]').innerText(), '');
    assert.equal(calls().filter(call => call === 'GET /api/cart').length, reads);
    await reader.close();
  }
  await writer.close();
}
