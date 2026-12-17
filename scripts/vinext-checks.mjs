import assert from 'node:assert/strict';
import { verifyCartJourney, waitForCount, text } from './cart-checks.mjs';

export async function verifyVinextTemplate(origin, asset, browser, mock) {
  const hello = await fetch(`${origin}/app-api/hello`);
  assert.equal(hello.status, 200);
  assert.deepEqual(await hello.json(), { message: 'Hello from vinext on Cloudflare Workers' });
  assert.equal((await fetch(`${origin}/api/hello`)).status, 404);
  const hashed = await fetch(`${origin}${asset}`);
  assert.equal(hashed.status, 200);
  assert.match(hashed.headers.get('cache-control'), /max-age=31536000.*immutable/);

  // Opened without Swell: a designed page, not an error.
  const bare = await fetch(origin);
  assert.equal(bare.status, 200);
  assert.match(text(await bare.text()), /Not connected to a store\..*swell app dev/);

  const { state } = mock;
  const home = async (storeUser = false, cookie, claims) => {
    state.requests.length = 0;
    const response = await fetch(origin, { headers: { ...mock.headers(storeUser, claims), ...(cookie ? { Cookie: cookie } : {}) } });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert(!html.includes('private-sentinel'), 'the access token must never reach the browser');
    return { response, html, body: text(html) };
  };
  // First visit: no session cookie. Rendering opts into lazy catalog reads.
  const visitor = await home();
  assert.match(visitor.body, /Your Swell app is connected\./);
  assert.match(visitor.body, /Live data from store fixture \(test environment\)\./);
  assert.match(visitor.body, /Showing 3 of 10 products\./);
  assert.match(visitor.html, /src="https:\/\/cdn\.fixture\.test\/p1\.jpg\?width=64"/);
  assert.match(visitor.html, /data-initial="N"/);
  assert.match(visitor.html, /src="\/local\/p3\.jpg"/);
  assert.match(visitor.body, /Fixture product No image Relative image/);
  assert.match(visitor.body, /You’re browsing as a visitor\. Preview a dashboard user with swell app dev --store-user \./);
  assert.equal(visitor.response.headers.get('set-cookie'), null);
  assert.match(visitor.response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(state.requests.map((request) => `${request.method} ${request.url.pathname}`).sort(), ['GET /api/products']);
  assert(state.requests.every((request) => request.headers.authorization === `Basic ${btoa('fixture-public')}`));

  // On a storefront the card names the shoppers, not --store-user: the CLI refuses that flag for a storefront app.
  const storefront = await home(false, undefined, { storefront_id: 'sf1' });
  assert.match(storefront.body, /You’re browsing as a shopper\. In the dashboard, this card shows the signed-in user\./);
  assert(!storefront.body.includes('--store-user'));

  // A returning visitor's session reaches the Storefront API.
  await home(false, 'swell-session=visitor-session');
  assert(state.requests.every((request) => request.headers['x-session'] === 'visitor-session'));

  // Store user identity comes from signed context; the name is read with the app's token.
  const storeUser = await home(true);
  assert.match(storeUser.body, /Signed in as Fixture User \./);
  const userRead = state.requests.find((request) => request.url.pathname === '/:users/u1');
  assert.equal(userRead.url.searchParams.get('fields'), 'name');
  assert.equal(userRead.headers.authorization, `Basic ${btoa('fixture:private-sentinel')}`);

  // Declared permissions without the user read: still a store user, no name, no error.
  state.denyUsers = true;
  assert.match((await home(true)).body, /Signed in as a store user \. This app has no permission to read your name\./);
  state.denyUsers = false;

  // Legacy cookies cannot grant store user access; the signed context decides.
  assert.match((await home(false, '_swell_admin_session=user-ok')).body, /You’re browsing as a visitor\./);

  state.failUsers = true;
  assert.match((await home(true)).body, /Signed in as a store user \. Your name could not be loaded/);
  state.failUsers = false;

  // One failing card does not take the page down.
  state.failCatalog = true;
  const degraded = await home(true);
  assert.match(degraded.body, /The catalog could not be loaded\./);
  assert.match(degraded.body, /Signed in as Fixture User \./);
  state.failCatalog = false;

  // Exercise the shipped store-user-only endpoint. The proxy owns origin checks;
  // after a foreign-origin write it supplies visitor context, represented here.
  const write = (headers) => fetch(`${origin}/app-api/hello`, { method: 'POST', headers });
  state.requests.length = 0;
  const allowed = await write(mock.headers(true));
  assert.equal(allowed.status, 200);
  assert.match(allowed.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(await allowed.json(), { storeUser: { userId: 'u1', storeId: 'fixture' } });
  for (const headers of [mock.headers(), {}, { ...mock.headers(), Origin: 'https://other-app.swell.store' },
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

  // Concurrent renders cannot share cached store context or store user identity.
  const [storeUserPage, otherPage] = await Promise.all([
    fetch(origin, { headers: mock.headers(true) }).then(response => response.text()),
    fetch(origin, { headers: mock.headers(false, { store_id: 'other-store' }) }).then(response => response.text()),
  ]);
  assert.match(text(storeUserPage), /store fixture .*Signed in as Fixture User \./);
  assert.match(text(otherPage), /store other-store .*You’re browsing as a visitor\./);
  assert(!otherPage.includes('Fixture User'));

  await verifyCartJourney(origin, browser, mock, 'vinext', { verifyProductHydration, verifyDelayedHydration });
}

// A field changed before hydration can display one variant while React submits another.
// An image can also finish loading (or fail) before its handler attaches.
async function verifyProductHydration(context, origin) {
  const page = await context.newPage();
  const released = Promise.withResolvers();
  await page.route(/\/_next\/.*\.js(?:\?|$)/, async route => {
    await released.promise;
    await route.continue();
  });
  await page.route('**/missing-product-photo', route => route.fulfill({ status: 404, body: '' }));
  try {
    await page.goto(origin + '/products/tee', { waitUntil: 'commit' });
    const size = page.getByRole('radio', { name: 'M', exact: true });
    await size.waitFor({ state: 'attached' });
    assert.equal(await size.isDisabled(), true);
    assert.equal(await page.getByLabel('Gift wrap').isDisabled(), true);
    assert.equal(await page.getByLabel('Quantity').isDisabled(), true);
    await page.waitForFunction(() => document.querySelector('.product-gallery img')?.complete);
    released.resolve();
    await size.check();
    await page.waitForFunction(() => document.querySelector('.product-gallery img')?.hidden);
    assert.equal(await page.locator('.product-description strong').innerText(), 'cotton');
    assert.equal(await page.locator('.product-description li').innerText(), 'Machine wash');
  } finally {
    released.resolve();
    await page.close();
  }
}

async function verifyDelayedHydration(context, origin, calls) {
  await context.clearCookies();
  const writer = await context.newPage();
  await writer.goto(origin);
  for (const before of [0, 1]) {
    const reader = await context.newPage();
    const released = Promise.withResolvers();
    await reader.route(/\/_next\/.*\.js(?:\?|$)/, async (route) => {
      await released.promise;
      await route.continue();
    });
    try {
      const html = await reader.goto(origin, { waitUntil: 'commit' });
      assert.match(text(await html.text()), new RegExp(`Cart ${before} `));
      await writer.getByRole('button', { name: 'Add to cart' }).click();
      await waitForCount(writer, before + 1);
    } finally { released.resolve(); }
    const reads = calls().filter(call => call === 'GET /api/cart').length;
    await reader.waitForLoadState('networkidle');
    assert.equal(await reader.locator('[data-cart-count]').innerText(), '');
    assert.equal(calls().filter(call => call === 'GET /api/cart').length, reads, 'hydration never reads the full cart');
    if (before === 0) {
      // The first cart was created under a different credential from the document seed.
      await reader.getByRole('button', { name: 'Add to cart' }).click();
      await reader.getByText('The add could not be confirmed.', { exact: false }).waitFor();
      assert.equal(await reader.locator('[data-cart-count]').innerText(), '1', 'the click reconciles the changed cart');
    }
    await reader.close();
  }
  await writer.close();
}
