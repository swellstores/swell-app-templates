import assert from 'node:assert/strict';
import { firefox } from 'playwright';

// Use the generated routes, including real history entries and document navigations.
export async function verifyCartNavigation(origin, browser, mock) {
  await checkNavigation(origin, browser, mock);
  if (!process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE) return;
  const second = await firefox.launch({ executablePath: process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE });
  try { await checkNavigation(origin, second, mock); }
  finally { await second.close(); }
}

async function checkNavigation(origin, browser, mock) {
  const { state } = mock;
  const product = origin + '/products/tee';
  const checkout = mock.origin + '/checkout/slow';
  state.catalog = [
    { id: 'mug', slug: 'mug', name: 'Cup', price: 5 },
    { id: 'tee', slug: 'tee', name: 'Tee', price: 12,
      options: [{ name: 'Size', variant: true, values: [{ id: 'm', name: 'M' }] }],
      variants: { results: [{ option_value_ids: ['m'], price: 12 }] } },
  ];
  const session = 'navigation';
  state.carts.set(session, { id: 'current', items: [{ id: 'first' }], item_quantity: 1, checkout_url: checkout });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const cart = page.locator('.cart-badge');
  const add = page.getByRole('button', { name: 'Add to cart' });
  const catalog = page.getByRole('link', { name: 'Catalog' });
  const feedback = page.locator('.cart-badge + [role=status]');
  try {
    await context.addCookies([{ name: 'swell-session', value: session, url: origin }]);
    await page.route(origin + '/**', async route => {
      const request = route.request();
      const headers = await request.allHeaders();
      const path = new URL(request.url()).pathname;
      if (!request.isNavigationRequest() && !headers.rsc && !path.endsWith('.rsc') && path !== '/app-api/config') {
        return route.continue();
      }
      await route.continue({ headers: { ...headers, ...mock.storefrontHeaders(headers.cookie) } });
    });
    await page.goto(product, { waitUntil: 'networkidle' });

    // Firefox can leave navigation.finished pending after Stop. Retry must still work.
    const stop = Promise.withResolvers();
    await page.route(checkout, async route => {
      await stop.promise;
      await route.abort('aborted').catch(() => {});
    }, { times: 1 });
    try {
      const started = page.waitForRequest(checkout);
      await cart.evaluate(el => el.click());
      await started;
      if (browser.browserType().name() === 'firefox') {
        await page.evaluate(() => window.stop());
      } else {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Page.stopLoading');
        await cdp.detach();
      }
    } finally { stop.resolve(); }
    await page.locator('.cart-badge:enabled').waitFor();
    assert(await add.isEnabled());

    // A round trip to the same URL cancels an earlier checkout read.
    const read = Promise.withResolvers();
    await page.route(mock.origin + '/api/cart', async route => {
      const response = await route.fetch();
      await read.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    try {
      await Promise.all([page.waitForRequest(mock.origin + '/api/cart'), cart.click()]);
      await catalog.click();
      await page.getByRole('heading', { name: 'Try the cart' }).waitFor();
      await page.goBack();
      await catalog.waitFor();
      assert(await cart.isEnabled());
    } finally { read.resolve(); }
    await page.waitForLoadState('networkidle');
    assert.equal(page.url(), product);

    // The full cart has arrived, but the checkout document is still loading.
    // A real click on Catalog must also supersede this navigation.
    const hosted = Promise.withResolvers();
    await page.route(checkout, async route => {
      await hosted.promise;
      await route.fulfill({ contentType: 'text/html', body: 'Old checkout' }).catch(() => {});
    }, { times: 1 });
    const link = await catalog.boundingBox();
    try {
      const started = page.waitForRequest(checkout);
      await cart.evaluate(el => el.click());
      await started;
      const home = page.waitForEvent('framenavigated', frame => frame.url() === origin + '/');
      await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
      await home;
    } finally { hosted.resolve(); }
    await page.waitForLoadState('networkidle');
    await page.getByRole('heading', { name: 'Try the cart' }).waitFor();
    assert.equal(page.url(), origin + '/');
    await page.goto(product, { waitUntil: 'networkidle' });

    // A failed refresh from Back must not overwrite the next successful add.
    state.carts.get(session).checkout_url = product + '#checkout';
    await cart.click();
    await page.waitForURL(product + '#checkout');
    const refresh = Promise.withResolvers();
    await page.route(mock.origin + '/api/cart', async route => {
      await refresh.promise;
      await route.abort('failed');
    }, { times: 1 });
    try {
      const started = page.waitForRequest(mock.origin + '/api/cart');
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      });
      await started;
      await add.click();
    } finally { refresh.resolve(); }
    await page.locator('[data-cart-count]').filter({ hasText: /^2$/ }).waitFor();
    await page.locator('.cart-badge:enabled').waitFor();
    assert.equal(await feedback.textContent(), '');

    // On a phone the shopper may have scrolled past the header to submit the form.
    await page.setViewportSize({ width: 320, height: 480 });
    await add.evaluate(button => button.scrollIntoView({ block: 'center' }));
    state.refuse = { quantity: { message: 'Only one left.' } };
    await add.click();
    await feedback.filter({ hasText: 'Tee (M) — Only one left.' }).waitFor();
    const box = await feedback.boundingBox();
    assert(box.y >= 0 && box.y + box.height <= 480, 'the cart message must stay in view');

    // An add, unlike checkout, belongs to the cart even if the form has gone away.
    for (const refused of [true, false]) {
      await page.goto(product, { waitUntil: 'networkidle' });
      state.requests.length = 0;
      state.refuse = refused ? { quantity: { message: 'Only one left.' } } : null;
      const reply = Promise.withResolvers();
      await page.route(mock.origin + '/api/cart/items', async route => {
        const response = await route.fetch();
        await reply.promise;
        if (refused) return route.fulfill({ response });
        await route.abort('failed');
      }, { times: 1 });
      if (!refused) await page.route(mock.origin + '/api/cart', async route => {
        await route.fetch();
        await route.abort('failed');
      }, { times: 1 });
      try {
        await add.click();
        await catalog.click();
        await page.getByRole('heading', { name: 'Try the cart' }).waitFor();
        assert(await add.isDisabled());
      } finally { reply.resolve(); }
      const message = refused ? 'Only one left.' : 'The cart could not be checked.';
      await feedback.filter({ hasText: 'Tee (M) — ' + message }).waitFor();
      const calls = state.requests.filter(r => r.url.pathname.startsWith('/api/cart')).map(r => r.method);
      assert.deepEqual(calls, refused ? ['POST'] : ['POST', 'GET']);
    }
    console.log('PASS cart navigation in ' + browser.browserType().name());
  } finally {
    state.refuse = null;
    await context.close();
  }
}
