import assert from 'node:assert/strict';
import { verifyPurchaseOptions } from './purchase-checks.mjs';

// Every tag becomes a space, as in the Vinext checks
function text(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<template[\s\S]*?<\/template>/g, '')
    .replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
}

// A store's products as the Storefront API returns them, one of each kind the template tells apart
const image = (name) => ({ file: { url: `https://cdn.fixture.test/${name}.jpg` } });
const tee = {
  id: 'p-tee', slug: 'tee', name: 'Fixture Tee', price: 32, currency: 'USD', images: [image('tee'), image('tee-back')], description: '<p>A <b>cotton</b> tee.</p>',
  stock_status: 'in_stock',
  options: [
    { id: 'o-size', name: 'Size', variant: true, required: true, values: [{ id: 'v-s', name: 'S' }, { id: 'v-xl', name: 'XL' }] },
    { id: 'o-color', name: 'Color', variant: true, required: true, values: [{ id: 'v-moss', name: 'Moss' }, { id: 'v-clay', name: 'Clay' }] },
    { id: 'o-wrap', name: 'Gift wrap', input_type: 'toggle', required: false, price: 4 },
  ],
  variants: { results: [
    { id: 'var-xl-clay', name: 'XL, Clay', price: 36, option_value_ids: ['v-xl', 'v-clay'], stock_status: 'out_of_stock' },
    { id: 'var-xl-moss', name: 'XL, Moss', price: 36, orig_price: 40, option_value_ids: ['v-moss', 'v-xl'], stock_status: 'in_stock' },
    { id: 'var-s-clay', name: 'S, Clay', price: 32, option_value_ids: ['v-s', 'v-clay'], stock_status: 'in_stock' },
    { id: 'var-s-moss', name: 'S, Moss', price: 32, option_value_ids: ['v-s', 'v-moss'], stock_status: 'in_stock' },
  ] },
};
const catalog = [
  tee,
  { id: 'p-mug', slug: 'mug', name: 'Fixture Mug', price: 12.5, orig_price: 16, sale: true, currency: 'EUR', images: [image('mug')], stock_status: null },
  { id: 'p-vase', slug: 'vase', name: 'Fixture Vase', price: 86, currency: 'USD', stock_status: 'out_of_stock' },
  { id: 'p-notebook', slug: 'notebook', name: 'Backorder Notebook', price: 9, currency: 'USD', stock_status: 'out_of_stock', stock_purchasable: true },
  { id: 'p-plan', slug: 'plan', name: 'Coffee Plan', price: 18, currency: 'USD', purchase_options: { subscription: { plans: [{ id: 'monthly', price: 18 }] } } },
  { id: 'p-beans', slug: 'beans', name: 'Coffee Beans', price: 20, currency: 'USD', purchase_options: { standard: { price: 20 }, subscription: { plans: [{ id: 'monthly', price: 17 }] } } },
  { id: 'p-keyring', slug: 'keyring', name: 'Engraved Keyring', price: 14, currency: 'USD', options: [{ id: 'o-text', name: 'Engraving', input_type: 'short_text', required: true }] },
  { id: 'p-set', slug: 'set', name: 'Gift Set', price: 40, currency: 'USD', bundle: true,
    bundle_items: [{ product_id: 'p-tee', quantity: 1, product: { options: tee.options } }, { product_id: 'p-mug', quantity: 1, product: {} }] },
];
const many = Array.from({ length: 30 }, (_, index) => ({ id: `p${index}`, slug: `product-${index}`, name: `Product ${index}`, price: index, currency: 'USD' }));

export async function verifyAstroTemplate(origin, asset, browser, mock) {
  const { state } = mock;
  const hashed = await fetch(`${origin}${asset}`);
  assert.equal(hashed.status, 200);
  assert.match(hashed.headers.get('cache-control'), /max-age=31536000.*immutable/);

  // Opened without Swell: every address is the designed page, and nothing is asked of a store.
  state.requests.length = 0;
  for (const pathname of ['/', '/products/tee', '/no-such-page']) {
    const bare = await fetch(`${origin}${pathname}`);
    assert.equal(bare.status, 200);
    assert.match(text(await bare.text()), /Not connected to a store .*Run swell app dev to connect\./);
  }
  assert.equal(state.requests.length, 0);

  const get = async (pathname, { cookie, claims, status = 200 } = {}) => {
    state.requests.length = 0;
    const response = await fetch(`${origin}${pathname}`, { redirect: 'manual',
      headers: { ...mock.storefrontHeaders(cookie, claims), ...(cookie ? { Cookie: cookie } : {}) } });
    assert.equal(response.status, status, pathname);
    const html = await response.text();
    assert(!html.includes('private-sentinel'), 'the access token must never reach the browser');
    assert(!html.includes('private-account-fixture'));
    return { response, html, body: text(html), reads: state.requests.map((request) => `${request.method} ${request.url.pathname}${request.url.search}`) };
  };
  state.catalog = catalog;

  // Home: one read of the store, and each product as its kind
  const home = await get('/');
  assert.deepEqual(home.reads, ['GET /api/products?limit=24&page=1'], 'one home view is one storefront read');
  assert(state.requests.every((request) => request.headers.authorization === `Basic ${btoa('fixture-public')}`));
  assert.match(home.response.headers.get('cache-control'), /private, no-store/);
  assert.match(home.body, /All products 8 /);
  assert.match(home.html, /<a class="card"[^>]* href="\/products\/tee"/);
  assert.match(home.html, /<img src="https:\/\/cdn\.fixture\.test\/tee\.jpg\?width=640" alt /, "Swell's CDN sizes the image");
  assert.match(home.body, /Fixture Tee \$32\.00 /);
  assert.match(home.body, /Fixture Mug Sale price €12\.50 was €16\.00 /, 'a price is in its product\'s currency');
  assert.match(home.body, /Fixture Vase \$86\.00 Sold out /);
  assert.match(home.body, /Backorder Notebook \$9\.00 Coffee Plan/, 'out of stock and still purchasable is not sold out');
  assert.match(home.html, /<div class="media"[^>]* data-initial="F"[^>]*><\/div>/, 'a product without a picture shows its initial');
  assert(!home.html.includes('Next page') && !home.html.includes('Previous page'));
  // The browser gets the public config and nothing else of the context
  const config = JSON.parse(home.html.match(/data-swell="([^"]+)"/)[1].replaceAll('&quot;', '"'));
  assert.deepEqual(Object.keys(config).sort(), ['headers', 'publicKey', 'storeId', 'url', 'vaultUrl']);
  assert.equal(config.publicKey, 'fixture-public');
  assert.deepEqual(config.headers, { 'Swell-Storefront-Id': 'sf1' });

  assert.equal(state.requests[0].headers['swell-session-mode'], 'lazy');
  assert.equal(home.response.headers.get('set-cookie'), null);
  assert.equal((await get('/products/tee')).response.headers.get('set-cookie'), null);
  // An older gateway can still issue a session on a catalog read.
  state.lazyCatalog = false;
  assert.match((await get('/')).response.headers.get('set-cookie'), /^swell-session=/);
  state.lazyCatalog = true;
  // A returning shopper's session reaches the Storefront API
  const returning = await get('/', { cookie: 'swell-session=visitor-session' });
  assert(state.requests.every((request) => request.headers['x-session'] === 'visitor-session'));
  assert.equal(returning.response.headers.get('set-cookie'), null);

  // Paging: 24 to a page, plain links, and a page past the end is not found
  state.catalog = many;
  const first = await get('/');
  assert.match(first.body, /All products 30 /);
  assert.equal(first.html.match(/<a class="card"/g).length, 24);
  assert.match(first.html, /<a href="\/\?page=2" rel="next"[^>]*>Next page<\/a>/);
  assert(!first.html.includes('Previous page'));
  const second = await get('/?page=2');
  assert.deepEqual(second.reads, ['GET /api/products?limit=24&page=2']);
  assert.equal(second.html.match(/<a class="card"/g).length, 6);
  assert.match(second.html, /<a href="\/" rel="prev"[^>]*>Previous page<\/a>/);
  assert(!second.html.includes('Next page'));
  assert.match(second.html, /<title>Page 2 · Store<\/title>/);
  assert.match((await get('/?page=3', { status: 404 })).body, /Page not found/);

  // The empty store: the test environment points to the dashboard, a live store does not
  state.catalog = [];
  const empty = await get('/');
  assert.match(empty.body, /All products 0 No products yet\. Add one in the Swell dashboard to see it here\. /);
  assert.equal(empty.html.match(/<div class="card"/g).length, 8, 'eight placeholders');
  const live = await get('/', { claims: { environment_id: null } });
  assert.match(live.body, /All products 0 No products yet\. /);
  assert(!live.body.includes('Swell dashboard'));
  state.catalog = catalog;

  // A product's page: one read, every picture, the options that make variants
  const product = await get('/products/tee');
  assert.deepEqual(product.reads, ['GET /api/products/tee']);
  assert.match(product.html, /<title>Fixture Tee · Store<\/title>/);
  assert.equal(product.html.match(/<div class="media"/g).length, 2);
  assert.match(product.body, /All products Fixture Tee \$32\.00 Size S XL Color Moss Clay Quantity Add to cart /);
  assert(!product.body.includes('Gift wrap'), 'an optional extra is not offered');
  assert.match(product.html, /<form class="buy"[^>]* data-product="p-tee" data-state="idle"/);
  assert(!/<form[^>]* (action|method)=/.test(product.html), 'the form posts nowhere: the script adds the item');
  assert.match(product.html, /<div class="description"[^>]*><p>A <b>cotton<\/b> tee\.<\/p><\/div>/);
  // What a page cannot sell it says, with the button off
  for (const [slug, reason] of [
    ['vase', /Fixture Vase \$86\.00 Sold out /],
    ['plan', /Not available Sold by subscription, which is not available here yet\./],
    ['keyring', /Not available Needs a choice \(Engraving\) that cannot be made here yet\./],
    ['set', /Not available A set with choices that cannot be made here yet\./],
  ]) {
    const page = await get(`/products/${slug}`);
    assert.match(page.body, reason);
    assert.match(page.html, /<button type="submit" disabled[^>]*>/, slug);
  }
  for (const slug of ['notebook', 'beans', 'mug']) {
    assert.match((await get(`/products/${slug}`)).html, /<button type="submit"(?! disabled)[^>]*>Add to cart<\/button>/, slug);
  }
  const missing = await get('/products/no-such-product', { status: 404 });
  assert.match(missing.body, /Page not found The product may no longer be for sale\. See all products/);
  assert.match((await get('/no-such-page', { status: 404 })).body, /Page not found/);
  assert.equal((await get('/not-connected', { status: 302 })).response.headers.get('location'), '/');
  assert.equal((await get('/api/products', { status: 404 })).reads.length, 0);

  // A context that fails verification is an error, never a visitor
  const forged = mock.headers(false, { storefront_id: 'sf1' });
  const parts = forged['Swell-Context'].split('.');
  const signature = Buffer.from(parts[2], 'base64url');
  signature[0] ^= 1;
  parts[2] = signature.toString('base64url');
  forged['Swell-Context'] = parts.join('.');
  state.requests.length = 0;
  for (const headers of [forged, { 'Swell-Context': 'invalid' }, mock.headers(false, { exp: Math.floor(Date.now() / 1000) - 10 })]) {
    const response = await fetch(origin, { headers });
    assert.equal(response.status, 500);
    assert(!(await response.text()).includes('Fixture Tee'));
  }
  assert.equal(state.requests.length, 0, 'signature verification must be enabled in qualification');

  // Concurrent renders keep their own store
  const [one, other] = await Promise.all(['fixture', 'other-store'].map((store_id) =>
    fetch(origin, { headers: mock.headers(false, { store_id, storefront_id: 'sf1' }) }).then((response) => response.text())));
  assert.match(one, /&quot;storeId&quot;:&quot;fixture&quot;/);
  assert.match(other, /&quot;storeId&quot;:&quot;other-store&quot;/);

  // Browser: a shopper who only looks asks the store nothing and gets no cookie
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const hosts = new Set();
  const sdkRequests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    hosts.add(url.origin);
    if (/\/_astro\/storefront\.[^/]+\.js$/.test(url.pathname)) sdkRequests.push(url.pathname);
  });
  await context.route('https://cdn.fixture.test/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' }));
  let withSummary = true;
  await context.route(`${origin}/**`, async (route) => {
    if (!route.request().isNavigationRequest()) return route.continue();
    const headers = await route.request().allHeaders();
    await route.continue({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie, {}, withSummary) } });
  });
  const calls = () => state.requests.filter(({ url }) => url.pathname.startsWith('/api/'))
    .map(({ method, url }) => `${method} ${url.pathname}`);
  const cartGets = () => calls().filter((call) => call === 'GET /api/cart').length;
  state.requests.length = 0;
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'Fixture Tee' }).click();
  await page.getByRole('heading', { name: 'Fixture Tee' }).waitFor();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(state.requests.map((request) => `${request.method} ${request.url.pathname}`), ['GET /api/products', 'GET /api/products/tee']);
  assert.deepEqual(await context.cookies(), []);
  assert.equal(await page.locator('.cart').getAttribute('href'), null);
  assert.deepEqual([...hosts].sort(), [origin, 'https://cdn.fixture.test'].sort(), 'fonts and scripts come from the storefront itself');

  // A variant has its own price and stock
  const button = page.locator('.buy [type=submit]');
  const price = page.locator('.details > .price');
  await page.getByText('XL', { exact: true }).click();
  assert.match(await price.innerText(), /^Sale price\s+\$36\.00\s+was\s+\$40\.00$/);
  assert.equal(await button.isEnabled(), true);
  await page.getByText('Clay', { exact: true }).click();
  assert.equal(await price.innerText(), '$36.00');
  assert.equal(await button.innerText(), 'Sold out');
  assert.equal(await button.isEnabled(), false);
  await page.getByText('S', { exact: true }).click();
  assert.equal(await price.innerText(), '$32.00');
  assert.equal(await button.innerText(), 'Add to cart');

  assert.equal(sdkRequests.length, 0, 'browsing never imports the cart SDK');
  await page.getByLabel('Quantity').fill('2');
  await button.press('Enter');
  await page.getByText('Added to cart.', { exact: true }).waitFor();
  const added = state.requests.find((request) => request.method === 'POST');
  assert.deepEqual(added.body, { product_id: 'p-tee', quantity: 2, options: [{ id: 'Size', value: 'S' }, { id: 'Color', value: 'Clay' }] });
  assert.equal(added.headers['swell-cart-if-match'], 'none');
  assert.deepEqual(calls(), ['GET /api/products', 'GET /api/products/tee', 'POST /api/cart/items']);
  assert.equal(await page.locator('.count').innerText(), '2');
  assert.equal(sdkRequests.length, 1, 'first action imports the storefront entry');
  const session = (await context.cookies()).find(({ name }) => name === 'swell-session').value;
  const cart = state.carts.get(session);
  assert.equal(cart.item_quantity, 2);

  state.requests.length = 0;
  state.gatewayCartReads = 0;
  const reload = await page.reload({ waitUntil: 'networkidle' });
  assert.match(text(await reload.text()), /Cart 2 /, 'returning count comes in the HTML');
  assert.equal(await page.locator('.count').innerText(), '2');
  assert.equal(sdkRequests.length, 1, 'reload uses the HTML count without importing the SDK');
  assert.equal(state.gatewayCartReads, 1, 'gateway reads the summary on this returning page');
  assert.deepEqual(calls(), ['GET /api/products/tee']);
  const stranger = await get('/');
  assert.match(stranger.body, /Cart 0 /);
  assert(!stranger.html.includes(cart.id));

  // Another tab can write before this page has imported the SDK.
  const secondTab = await context.newPage();
  await secondTab.goto(`${origin}/products/mug`);
  // A third tab has received the count in HTML but has not installed its storage listener.
  const reader = await context.newPage();
  const scripts = Promise.withResolvers();
  await reader.route('**/*.js', async route => {
    await scripts.promise;
    await route.continue();
  });
  try {
    await reader.goto(origin, { waitUntil: 'commit' });
    await reader.locator('.cart:disabled .count').filter({ hasText: /^2$/ }).waitFor({ timeout: 5000 });
    await secondTab.getByRole('button', { name: 'Add to cart' }).click();
    await secondTab.getByText('Added to cart.').waitFor();
  } finally { scripts.resolve(); }
  await page.waitForFunction(() => document.querySelector('.count').textContent === '');
  await reader.locator('.cart:enabled').waitFor();
  assert.equal(await reader.locator('.count').innerText(), '');
  await reader.close();
  await secondTab.close();
  assert.equal(state.carts.get(session).item_quantity, 3);

  // The same cart can acquire another checkout URL. A click always reads the current one.
  const active = state.carts.get(session);
  active.checkout_url = `${mock.origin}/checkout/updated-${cart.id}`;
  for (const pathname of ['/', '/products/tee']) {
    await page.goto(origin + pathname, { waitUntil: 'networkidle' });
    const checkout = page.locator('.cart');
    state.requests.length = 0;
    state.failCatalog = true;
    await checkout.press('Enter');
    await page.getByText('Checkout could not be opened. Please try again.').waitFor();
    assert.equal(await page.locator('.count').innerText(), '3');
    state.failCatalog = false;
    await checkout.evaluate((button) => { button.click(); button.click(); });
    await page.waitForURL(active.checkout_url);
    assert.deepEqual(JSON.parse(await page.locator('body').innerText()), active.items);
    assert.equal(cartGets(), 2, 'one failed read and one retry, even after a double click');
    // Checkout can consume the cart while the shopper is away.
    if (pathname === '/') state.carts.delete(session);
    await page.goBack();
    assert.equal(page.url(), origin + pathname);
    await page.waitForFunction(() => !document.querySelector('.cart').disabled);
    assert.equal(await page.locator('.count').innerText(), pathname === '/' ? '0' : '3');
    assert.equal(cartGets(), 2, 'Back with fresh HTML uses its server count');
    state.carts.set(session, active);
  }

  // Keep the document alive so we can exercise the persisted lifecycle even in
  // Chromium runs with the back/forward cache disabled by browser automation.
  const hostedUrl = active.checkout_url;
  active.checkout_url = page.url() + '#checkout';
  await page.locator('.cart').click();
  await page.waitForURL(active.checkout_url);
  // Forward can take the shopper back to checkout between restores without a second click.
  for (const cartAtReturn of [null, active]) {
    state.requests.length = 0;
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    assert.equal(await page.locator('.count').innerText(), '');
    state.carts.set(session, cartAtReturn);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await page.waitForFunction((count) => document.querySelector('.count').textContent === String(count), cartAtReturn?.item_quantity ?? 0);
    assert.deepEqual(calls(), ['GET /api/cart'], 'one read per cached return');
  }
  active.checkout_url = hostedUrl;

  withSummary = false;
  await page.goto(`${origin}/products/tee`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('.count').innerText(), '');
  state.requests.length = 0;
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.equal(await page.locator('.count').innerText(), '4');
  assert.deepEqual(calls(), ['POST /api/cart/items']);
  const current = state.carts.get(session);
  const inline = page.getByRole('button', { name: 'Checkout', exact: true });
  for (const bad of [undefined, 'not a URL', 'javascript:void(0)']) {
    current.checkout_url = bad;
    await inline.click();
    await page.getByText('Checkout is unavailable. Please try again.').waitFor();
    assert.equal(page.url(), `${origin}/products/tee`);
  }
  for (const blocked of [{ ...current, status: 'converted' }, { ...current, order_id: 'placed' },
    { ...current, item_quantity: 0, items: [] }, null]) {
    state.carts.set(session, blocked);
    await inline.click();
    await page.getByText('There are no items to check out.').waitFor();
    assert.equal(page.url(), `${origin}/products/tee`);
  }
  state.carts.set(session, current);
  current.checkout_url = active.checkout_url;
  await inline.press('Enter');
  await page.waitForURL(current.checkout_url);
  await page.goBack();
  state.requests.length = 0;
  state.refuse = { quantity: { message: 'Fixture Tee is out of stock.' } };
  await button.click();
  await page.getByText('Fixture Tee is out of stock.').waitFor();
  assert.deepEqual(calls(), ['POST /api/cart/items'], 'a refusal needs no recovery read');
  state.refuse = null;
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.equal(await page.locator('.count').innerText(), '5');

  // Stop a pending checkout without leaving the document. Both checkout buttons
  // and Add must still work, and a retry must use the current cart.
  state.requests.length = 0;
  const slowUrl = `${mock.origin}/checkout/slow`;
  state.carts.get(session).checkout_url = slowUrl;
  for (const trigger of [inline, page.locator('.cart')]) {
    const pending = Promise.withResolvers();
    await page.route(slowUrl, async (route) => {
      await pending.promise;
      await route.abort('aborted').catch(() => {});
    }, { times: 1 });
    const started = page.waitForRequest(slowUrl, { timeout: 5000 });
    await trigger.evaluate((el) => el.click());
    try {
      await started;
      const cdp = await context.newCDPSession(page);
      await cdp.send('Page.stopLoading');
      await cdp.detach();
    } finally { pending.resolve(); }
    assert.equal(page.url(), `${origin}/products/tee`);
    assert.equal(await page.getByText('Opening checkout…').count(), 0);
  }
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.equal(await page.locator('.count').innerText(), '6');
  await inline.click();
  await page.waitForURL(state.carts.get(session).checkout_url);
  assert.deepEqual(calls(), ['GET /api/cart', 'GET /api/cart', 'POST /api/cart/items', 'GET /api/cart']);

  // The first selection has no variant. A shopper can still choose a different one.
  withSummary = true;
  state.catalog = [
    { ...tee, slug: 'no-variants', variants: { results: [] } },
    { ...tee, quantity_min: 3, quantity_inc: 2,
      variants: { results: tee.variants.results.filter((variant) => variant.id !== 'var-s-moss') } },
  ];
  assert.match((await get('/products/no-variants')).body, /Not available This combination is unavailable\./);
  const sparse = await page.goto(`${origin}/products/tee`);
  const html = await sparse.text();
  assert.match(text(html), /Fixture Tee Size S XL Color Moss Clay Quantity Not available This combination is unavailable\./);
  assert.match(html, /<button type="submit" disabled[^>]*>/);
  const quantity = page.getByLabel('Quantity');
  assert.equal(await quantity.inputValue(), '4', 'the store rounds the minimum up to a multiple of the increment');
  assert.equal(await quantity.getAttribute('min'), '4');
  assert.equal(await quantity.getAttribute('step'), '2');
  state.requests.length = 0;
  await page.getByText('XL', { exact: true }).click();
  assert.match(await price.innerText(), /\$36\.00/);
  assert.equal(await button.isEnabled(), true);
  for (const invalid of ['2', '5']) {
    await quantity.fill(invalid);
    assert.equal(await quantity.evaluate((input) => input.validity.valid), false);
    await button.click();
  }
  await quantity.fill('6');
  await page.getByText('S', { exact: true }).click();
  assert.equal(await price.isVisible(), false);
  assert.equal(await button.innerText(), 'Not available');
  assert.equal(await button.isDisabled(), true);
  assert.equal(await page.locator('.buy .status').innerText(), 'This combination is unavailable.');
  await page.locator('.buy').evaluate((form) => form.requestSubmit());
  assert.deepEqual(calls(), []);
  await page.getByText('Clay', { exact: true }).click();
  assert.equal(await price.innerText(), '$32.00');
  assert.equal(await page.locator('.buy .status').innerText(), '');
  assert.equal(await quantity.inputValue(), '6');
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.deepEqual(calls(), ['POST /api/cart/items']);
  assert.equal(state.requests.at(-1).body.quantity, 6);
  await page.getByText('Moss', { exact: true }).click();
  assert.equal(await inline.isVisible(), false);
  assert.equal(await button.isDisabled(), true);
  await page.getByText('XL', { exact: true }).click();
  await page.getByText('Clay', { exact: true }).click();
  assert.equal(await button.innerText(), 'Sold out');
  assert.equal(await button.isDisabled(), true);

  // The store accepts the write, but the reply is incomplete or lost. Only read to recover.
  state.catalog = catalog;
  await page.goto(`${origin}/products/mug`);
  for (const reply of ['partial', 'lost']) {
    const before = state.carts.get(session).item_quantity;
    state.requests.length = 0;
    const release = Promise.withResolvers();
    await page.route(`${mock.origin}/api/cart/items`, async (route) => {
      const response = await route.fetch();
      await release.promise;
      if (reply === 'lost') return route.abort('failed');
      const { id } = await response.json();
      await route.fulfill({ response, json: { id } });
    }, { times: 1 });
    try {
      await button.click();
      assert.equal(await quantity.isDisabled(), true);
      await page.locator('.buy').evaluate((form) => form.requestSubmit());
    } finally { release.resolve(); }
    await page.getByText(/The add could not be confirmed/).waitFor();
    assert.equal(await quantity.isEnabled(), true);
    assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart']);
    assert.equal(await page.locator('.count').innerText(), String(before + 1));
    assert.equal(await page.locator('.count.bump').count(), 0);
    assert.equal(await inline.isVisible(), false);
  }
  state.requests.length = 0;
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.deepEqual(calls(), ['POST /api/cart/items']);
  assert.equal(await page.locator('.count').innerText(), String(state.carts.get(session).item_quantity));

  state.requests.length = 0;
  state.failCatalog = true;
  await button.click();
  await page.getByText(/Reload the page before adding again/).waitFor();
  assert.deepEqual(calls(), ['POST /api/cart/items', 'GET /api/cart']);
  assert.equal(await inline.isVisible(), false);
  state.failCatalog = false;
  await page.reload();
  assert.equal(await page.locator('.count').innerText(), String(state.carts.get(session).item_quantity));
  state.requests.length = 0;
  await button.click();
  await page.getByText('Added to cart.').waitFor();
  assert.deepEqual(calls(), ['POST /api/cart/items']);
  await verifyPurchaseOptions(origin, page, state);
  assert.deepEqual(errors, []);
  await context.close();
}
