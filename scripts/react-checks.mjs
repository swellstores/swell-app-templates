import assert from 'node:assert/strict';
import { verifyCartJourney, waitForCount } from './cart-checks.mjs';

export async function verifyReactTemplate(origin, asset, browser, mock) {
  const { state } = mock;
  const api = (pathname, init) => fetch(`${origin}${pathname}`, init);

  const hello = await api('/app-api/hello');
  assert.equal(hello.status, 200);
  assert.match(hello.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(await hello.json(), { message: 'Hello from your app Worker' });
  const missing = await api('/app-api/missing', { headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' } });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'Not found' });
  assert.equal((await api('/app-api/hello', { method: 'PUT' })).status, 405);
  const hashed = await api(asset);
  assert.equal(hashed.status, 200);
  assert.match(hashed.headers.get('cache-control'), /max-age=31536000.*immutable/);
  const deepLink = await api('/example/deep-link', { headers: { 'Sec-Fetch-Mode': 'navigate' } });
  assert.equal(deepLink.status, 200);
  assert.match(await deepLink.text(), /id="root"/);

  // Opened without Swell: the config says so, and store endpoints explain how to connect.
  const bare = await api('/app-api/config');
  assert.equal(bare.status, 200);
  assert.equal(await bare.json(), null);
  const unconnected = await api('/app-api/store-user');
  assert.equal(unconnected.status, 401);
  assert.match((await unconnected.json()).error, /Not connected to a store\..*swell app dev/);

  // A dashboard app receives only public configuration.
  const config = await api('/app-api/config', { headers: mock.headers(true) });
  assert.equal(config.status, 200);
  assert.match(config.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(await config.json(),
    { config: { storeId: 'fixture', publicKey: 'fixture-public', url: mock.origin, vaultUrl: 'https://vault.schema.io' } });

  // A verified, private observation is separate from the SDK's public config.
  const headers = mock.storefrontHeaders();
  const bootstrap = await api('/app-api/config', { headers });
  assert.match(bootstrap.headers.get('cache-control'), /private, no-store/);
  const { config: publicConfig, initialCart } = await bootstrap.json();
  assert.equal(publicConfig.headers['Swell-Storefront-Id'], 'sf1');
  assert.equal(initialCart.cart, null);
  const changed = await api('/app-api/config', { headers: {
    ...headers, 'Swell-Storefront-Context': encodeURIComponent(JSON.stringify({ cart: { id: 'foreign', item_quantity: 9 } })),
  } });
  assert.equal((await changed.json()).initialCart, undefined, 'an unverified count stays unknown');
  assert.equal((await api('/app-api/config', { headers: { 'Swell-Context': 'invalid' } })).status, 401);

  const storeUser = async (headers) => {
    state.requests.length = 0;
    const response = await api('/app-api/store-user', { headers });
    const body = await response.text();
    assert(!body.includes('private-sentinel'), 'the access token must never reach the browser');
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    return { status: response.status, body: JSON.parse(body) };
  };
  assert.deepEqual(await storeUser(mock.headers()), { status: 200, body: { storeUser: null, storefront: false } });
  assert.equal(state.requests.length, 0, 'a visitor needs no Backend call');
  // A request for a storefront: its viewers are shoppers.
  assert.deepEqual(await storeUser(mock.headers(false, { storefront_id: 'sf1' })), { status: 200, body: { storeUser: null, storefront: true } });

  // Store user identity comes from signed context; the name is read with the app's token.
  assert.deepEqual(await storeUser(mock.headers(true)), { status: 200, body: { storeUser: { name: 'Fixture User' } } });
  const userRead = state.requests.find((request) => request.url.pathname === '/:users/u1');
  assert.equal(userRead.url.searchParams.get('fields'), 'name');
  assert.equal(userRead.headers.authorization, `Basic ${btoa('fixture:private-sentinel')}`);

  // Declared permissions without the user read: still a store user, no name, no error.
  state.denyUsers = true;
  assert.deepEqual(await storeUser(mock.headers(true)),
    { status: 200, body: { storeUser: {}, message: 'This app has no permission to read your name.' } });
  state.denyUsers = false;
  state.failUsers = true;
  assert.deepEqual(await storeUser(mock.headers(true)),
    { status: 200, body: { storeUser: {}, message: 'Your name could not be loaded. Please try again.' } });
  state.failUsers = false;

  // Legacy cookies cannot grant store user access; the signed context decides.
  assert.deepEqual(await storeUser({ ...mock.headers(), Cookie: '_swell_admin_session=user-ok' }), { status: 200, body: { storeUser: null, storefront: false } });
  assert.equal((await storeUser({ 'Swell-Context': 'invalid' })).status, 401);

  // Exercise the shipped store-user-only endpoint. The proxy owns origin checks;
  // after a foreign-origin write it supplies visitor context, represented here.
  const write = (headers) => api('/app-api/hello', { method: 'POST', headers });
  state.requests.length = 0;
  const allowed = await write(mock.headers(true));
  assert.equal(allowed.status, 200);
  assert.match(allowed.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(await allowed.json(), { storeUser: { userId: 'u1', storeId: 'fixture' } });
  const visitorWrite = await write(mock.headers());
  assert.equal(visitorWrite.status, 401);
  assert.deepEqual(await visitorWrite.json(), { error: 'Store user access required.' });
  for (const headers of [{}, { ...mock.headers(), Origin: 'https://other-app.swell.store' },
    mock.headers(true, { exp: Math.floor(Date.now() / 1000) - 10 }), { 'Swell-Context': 'invalid' }]) {
    assert.equal((await write(headers)).status, 401);
  }
  const forged = mock.headers(true);
  const parts = forged['Swell-Context'].split('.');
  const signature = Buffer.from(parts[2], 'base64url');
  signature[0] ^= 1;
  parts[2] = signature.toString('base64url');
  forged['Swell-Context'] = parts.join('.');
  assert.equal((await write(forged)).status, 401, 'signature verification must be enabled in qualification');
  assert.equal(state.requests.length, 0, 'the example must not call the Backend API');

  // Concurrent requests cannot share store context or store user identity.
  const [first, second] = await Promise.all([
    api('/app-api/config', { headers: mock.headers(true) }).then((response) => response.json()),
    api('/app-api/config', { headers: mock.headers(false, { store_id: 'other-store' }) }).then((response) => response.json()),
  ]);
  assert.deepEqual([first.config.storeId, second.config.storeId], ['fixture', 'other-store']);

  // Browser. Each page gets the context Swell's proxy would add to its requests.
  const errors = [];
  const bodies = [];
  const open = async (storeUser, connected = true, claims = {}) => {
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.url().startsWith(`${origin}/app-api/`)) bodies.push(response.text().catch(() => ''));
    });
    if (connected) {
      await page.route(`${origin}/**`, (route) => route.continue({ headers: { ...route.request().headers(), ...mock.headers(storeUser, claims) } }));
    }
    await page.goto(origin);
    return page;
  };

  // Opened without Swell: a designed page, not an error.
  const unconnectedPage = await open(false, false);
  await unconnectedPage.getByRole('heading', { name: 'Not connected to a store.' }).waitFor();
  await unconnectedPage.getByText('swell app dev', { exact: true }).waitFor();
  await unconnectedPage.close();

  // The dashboard visitor has no storefront observation. No full cart read on mount.
  state.requests.length = 0;
  const page = await open(false);
  await page.getByRole('heading', { name: 'Your Swell app is connected.' }).waitFor();
  await page.getByText('Live data from store fixture.').waitFor();
  await page.getByText('Showing 3 of 10 products.').waitFor();
  assert.equal(await page.locator('.catalog-list img').first().getAttribute('src'), 'https://cdn.fixture.test/p1.jpg?width=72');
  assert.equal(await page.locator('[data-initial="N"]').count(), 1);
  await page.getByText('You’re browsing as a visitor.').waitFor();
  await page.getByText('swell app dev --store-user').waitFor();
  assert(state.requests.every((request) => request.headers.authorization === `Basic ${btoa('fixture-public')}`));
  assert.equal(await page.locator('[data-cart-count]').innerText(), '');
  assert.deepEqual(state.requests.map(r => r.url.pathname), ['/api/products']);
  assert.deepEqual(await page.context().cookies(), []);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.waitForFunction(() => document.querySelector('[data-cart-count]').textContent === '1');
  assert.deepEqual(state.requests.find(r => r.method === 'POST').body, { product_id: 'p1', quantity: 1 });
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('[data-cart-count]').innerText(), '');
  const issued = (await page.context().cookies()).find(({ name }) => name === 'swell-session');
  assert(issued?.value);
  assert.equal(state.requests.at(-1).headers['x-session'], decodeURIComponent(issued.value));
  // A deep link serves the same app.
  await page.goto(`${origin}/example/deep-link`);
  await page.getByRole('heading', { name: 'Your Swell app is connected.' }).waitFor();
  assert(!(await page.content()).includes('private-sentinel'));
  await page.close();

  // A store user, and one failing API does not take the page down.
  state.failCatalog = true;
  const storeUserPage = await open(true);
  await storeUserPage.getByText('Signed in as Fixture User.').waitFor();
  await storeUserPage.getByText('The catalog could not be loaded.').waitFor();
  await storeUserPage.getByText('No products available to add.').waitFor();
  state.failCatalog = false;
  await storeUserPage.close();

  // On a storefront the card names the shoppers, not --store-user: the CLI refuses that flag for a storefront app.
  const storefrontPage = await open(false, true, { storefront_id: 'sf1' });
  await storefrontPage.getByText('You’re browsing as a shopper. In the dashboard, this card shows the signed-in user.').waitFor();
  assert.equal(await storefrontPage.getByText('--store-user').count(), 0);
  await storefrontPage.close();

  for (const body of await Promise.all(bodies)) assert(!body.includes('private-sentinel'), 'the access token must never reach the browser');
  assert.deepEqual(errors, []);
  await verifyCartJourney(origin, browser, mock, 'react');
  await verifyAddFeedback(origin, browser, mock);
  await verifyMobile(origin, browser, mock);
}

// The provider outlives the page that started an add or checkout.
async function verifyAddFeedback(origin, browser, mock) {
  const { state } = mock;
  state.requests.length = 0;
  state.catalog = [
    { id: 'hat', slug: 'hat', name: 'Beanie' },
    { id: 'top', slug: 'top', name: 'Hoodie',
      options: [{ name: 'Size', variant: true, values: [{ id: 's', name: 'S' }, { id: 'm', name: 'M' }] }],
      variants: { results: [{ option_value_ids: ['m'], price: 24 }] } },
  ];
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const add = page.getByRole('button', { name: 'Add to cart' });
  const cartCalls = () => state.requests.filter(r => r.url.pathname.startsWith('/api/cart')).map(r => r.method);
  try {
    await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
    await page.route(origin + '/app-api/config', async route => {
      const headers = await route.request().allHeaders();
      await route.continue({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie) } });
    });
    await page.goto(origin);
    await add.click();
    await waitForCount(page, 1);
    await page.reload();
    await waitForCount(page, 1);
    assert.deepEqual(cartCalls(), ['POST']);

    // Leave the form before a refusal. Only the original item is being added.
    state.refuse = { quantity: { message: 'Only one left.' } };
    const release = Promise.withResolvers();
    await page.route(mock.origin + '/api/cart/items', async route => {
      const response = await route.fetch();
      await release.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    try {
      await add.click();
      await page.getByRole('link', { name: 'Hoodie' }).click();
      await page.getByRole('heading', { name: 'Hoodie' }).waitFor();
      assert.equal(await page.title(), 'Hoodie · Swell app');
      assert.equal(await page.locator('head title').count(), 1);
      await page.getByRole('radio', { name: 'M', exact: true }).waitFor();
      assert(await page.getByRole('button', { name: 'Not available' }).isDisabled());
      await page.getByText('Adding Beanie…').waitFor();
    } finally { release.resolve(); }
    await page.getByText('Beanie — Only one left.').waitFor();
    await page.goBack();
    await page.getByText('Beanie — Only one left.', { exact: true }).waitFor();
    assert.equal(await page.title(), 'Swell app · React + Vite');
    assert.deepEqual(cartCalls(), ['POST', 'POST']);
    state.refuse = null;

    // A write can succeed even when neither the reply nor the recovery read arrives.
    // Start from the Worker count again, without a previous refusal in the SDK queue.
    state.requests.length = 0;
    await page.reload();
    await waitForCount(page, 1);
    assert.deepEqual(cartCalls(), []);
    await page.getByRole('link', { name: 'Hoodie' }).click();
    await page.getByRole('radio', { name: 'M', exact: true }).check();
    await page.route(mock.origin + '/api/cart/items', async route => {
      await route.fetch();
      await route.abort('failed');
    }, { times: 1 });
    const recovery = Promise.withResolvers();
    await page.route(mock.origin + '/api/cart', async route => {
      await route.fetch();
      await recovery.promise;
      await route.abort('failed');
    }, { times: 1 });
    try {
      await add.click();
      await page.locator('[data-cart-count]:empty').waitFor({ state: 'attached', timeout: 5000 });
      assert(await page.getByRole('button', { name: 'Adding…' }).isDisabled());
    } finally { recovery.resolve(); }
    await page.getByText(/Reload the page before adding again/).waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-cart-count]').textContent(), '');
    await page.getByRole('link', { name: 'Catalog' }).click();
    const warning = page.locator('.cart-badge + [role=status]').filter({ hasText: 'Hoodie (M) — The cart could not be checked' });
    await warning.waitFor();
    // The catalog above can finish loading and move the whole card between two Playwright calls.
    const aligned = await page.getByRole('heading', { name: 'Try the cart' }).evaluate(heading => {
      const badge = heading.closest('header')?.querySelector('.cart-badge');
      return badge && Math.abs(heading.getBoundingClientRect().top - badge.getBoundingClientRect().top) < 3;
    });
    assert(aligned, 'feedback must leave the cart button beside its heading');
    await page.goBack();
    await page.getByRole('heading', { name: 'Hoodie' }).waitFor();
    assert(await page.getByRole('radio', { name: 'S', exact: true }).isChecked());
    await page.getByText('This combination is unavailable.').waitFor();
    await warning.waitFor();
    await page.reload();
    await waitForCount(page, 2);
    assert.deepEqual(cartCalls(), ['POST', 'GET']);

    // Choosing another page while the checkout read is in flight cancels the redirect.
    const checkout = Promise.withResolvers();
    await page.route(mock.origin + '/api/cart', async route => {
      const response = await route.fetch();
      await checkout.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    try {
      await page.locator('.cart-badge').click();
      await page.getByRole('link', { name: 'Catalog' }).click();
      await page.getByRole('heading', { name: 'Try the cart' }).waitFor();
    } finally { checkout.resolve(); }
    await page.locator('.cart-badge:enabled').waitFor();
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(cartCalls(), ['POST', 'GET', 'GET']);
  } finally {
    state.refuse = null;
    await page.close();
  }
}

// A real deep link works after reload. Long text and images must fit on a phone.
async function verifyMobile(origin, browser, mock) {
  const name = 'Long_name_without_spaces_'.repeat(4);
  mock.state.catalog = [{
    name, slug: 'shirt', id: 'item', currency: 'USD', price: 0,
    images: [{ file: { url: '/missing' } }, { file: { url: '/missing-2' } }],
    description: '<h2>Care</h2><p>Wash <strong>cold</strong>.</p><a href="javascript:void(0)">Details</a>',
  }];
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce', colorScheme: 'dark' });
  try {
    let configurations = 0;
    await page.route(origin + '/app-api/**', async route => {
      assert.equal(new URL(route.request().url()).pathname, '/app-api/config');
      configurations++;
      const headers = await route.request().allHeaders();
      await route.continue({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie) } });
    });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto(origin);
    await waitForCount(page, 0);
    const link = page.getByRole('link', { name });
    await link.waitFor();
    assert(await fits());
    await link.press('Enter');
    await page.getByRole('heading', { name }).waitFor();
    assert.equal(await page.title(), name + ' · Swell app');
    assert.equal(configurations, 1, 'in-app navigation keeps the same client');
    assert(await fits());
    assert.equal(await page.locator('.product-description a').count(), 0);
    assert.equal(await page.locator('.product-price').innerText(), '$0.00');
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await waitForCount(page, 2);
    assert.equal(await page.locator('[data-cart-count]').evaluate(el => el.getAnimations().length), 0);
    await page.goBack();
    await link.waitFor();
    await waitForCount(page, 2);
    assert.equal(configurations, 1);
    await page.goto(origin + '/products/unknown');
    await page.getByRole('heading', { name: 'Product not found.' }).waitFor();
    assert.equal(await page.title(), 'Product · Swell app');
    await page.getByRole('link', { name: 'Catalog' }).click();
    await link.waitFor();
  } finally { await page.close(); }
}
