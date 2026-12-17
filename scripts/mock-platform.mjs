import { generateKeyPairSync, createHash, randomBytes, randomUUID, sign } from 'node:crypto';
import http from 'node:http';

// Test platform with its own signing key: a JWKS service and the Storefront and
// Backend API routes the templates call. The Vinext and React checks share it.
export async function startMockPlatform(appOrigin) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { crv, kty, x, y } = publicKey.export({ format: 'jwk' });
  const kid = createHash('sha256').update(JSON.stringify({ crv, kty, x, y })).digest('base64url');
  const jwk = { crv, kty, x, y, kid, alg: 'ES256', use: 'sig' };
  // catalog: products for the list and for one product by slug, in place of the three below.
  // refuse: the errors the next add to the cart is answered with.
  let origin;
  const state = { requests: [], carts: new Map(), gatewayCartReads: 0, failCatalog: false, denyUsers: false, failUsers: false,
    catalog: null, lazyCatalog: true, refuse: null };
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://fixture');
    let body = '';
    for await (const chunk of request) body += chunk;
    const cors = {
      'Access-Control-Allow-Origin': appOrigin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': request.headers['access-control-request-headers'] || '',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
      'Access-Control-Expose-Headers': 'X-Session',
    };
    if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
    if (url.pathname === '/.well-known/jwks.json') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      return response.end(JSON.stringify({ keys: [jwk] }));
    }
    state.requests.push({ method: request.method, url, headers: request.headers, body: body ? JSON.parse(body) : undefined });
    const session = request.headers['x-session'] || randomUUID();
    const lazyRead = state.lazyCatalog && request.method === 'GET' && url.pathname.startsWith('/api/products')
      && request.headers['swell-session-mode'] === 'lazy';
    const send = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...cors,
        ...(url.pathname.startsWith('/api/') && !request.headers['x-session'] && !lazyRead
          ? { 'X-Session': session } : {}) });
      response.end(JSON.stringify(data));
    };
    const route = `${request.method} ${url.pathname}`;
    if (url.pathname.startsWith('/api/') && state.failCatalog) return send(500, { error: 'Fixture failure' });
    if (state.catalog && url.pathname.startsWith('/api/products')) {
      const slug = decodeURIComponent(url.pathname.split('/')[3] ?? '');
      if (slug) return send(200, state.catalog.find((product) => product.slug === slug) ?? null);
      const limit = Number(url.searchParams.get('limit')) || 15;
      const page = Number(url.searchParams.get('page')) || 1;
      // A list carries each product without its variants
      const results = state.catalog.slice((page - 1) * limit, page * limit).map(({ variants, ...product }) => product);
      return send(200, { count: state.catalog.length, page, limit, results });
    }
    if (route === 'GET /api/products') return send(200, { count: 10, page: 1, results: [
      { id: 'p1', name: 'Fixture product', images: [{ file: { url: 'https://cdn.fixture.test/p1.jpg' } }] },
      { id: 'p2', name: 'No image' },
      { id: 'p3', name: 'Relative image', images: [{ file: { url: '/local/p3.jpg' } }] },
    ] });
    const cart = state.carts.get(session);
    if (route === 'GET /api/cart') return send(200, cart ?? null);
    if (route === 'POST /api/cart/items') {
      const expected = request.headers['swell-cart-if-match'];
      if (expected && expected !== '*' && expected !== (cart?.id ?? 'none')) {
        return send(409, { code: 'cart_session_changed' });
      }
      if (state.refuse) return send(200, { errors: state.refuse });
      const id = cart?.id ?? randomUUID();
      const item = JSON.parse(body);
      const updated = { id, items: [...(cart?.items ?? []), item],
        item_quantity: (cart?.item_quantity ?? 0) + item.quantity, checkout_url: `${origin}/checkout/${id}` };
      state.carts.set(session, updated);
      return send(200, updated);
    }
    if (url.pathname.startsWith('/checkout/')) {
      const current = [...state.carts.values()].find((entry) => entry.checkout_url === origin + url.pathname);
      return send(current ? 200 : 404, current?.items);
    }
    if (route === 'GET /:users/u1') {
      if (state.denyUsers) return send(403, 'The client does not have the required permissions');
      if (state.failUsers) return send(500, 'Backend failure: private-sentinel');
      return send(200, { name: 'Fixture User' });
    }
    send(404, null);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
  function headers(storeUser = false, claims = {}) {
    const iat = Math.floor(Date.now() / 1000);
    const payload = { iss: origin, aud: 'fixture-app', iat, exp: iat + 60,
      store_id: 'fixture', app_id: 'fixture-app', installation_id: 'fixture-installation',
      environment_id: 'test', storefront_id: null, api_host: origin, admin_url: origin,
      admin: storeUser ? { user_id: 'u1' } : null, ...claims };
    const input = [JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }), JSON.stringify(payload)]
      .map(value => Buffer.from(value).toString('base64url')).join('.');
    const signature = sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return { 'Swell-Context': `${input}.${signature}`, 'Swell-Public-Key': 'fixture-public', 'Swell-Access-Token': 'private-sentinel' };
  }
  function storefrontHeaders(cookie, claims = {}, withSummary = true) {
    const page = { storefront_id: 'sf1', ...claims };
    if (!withSummary) return headers(false, page);
    const session = cookie?.match(/(?:^|; *)swell-session=([^;]+)/)?.[1] ?? null;
    const full = state.carts.get(session);
    if (full) state.gatewayCartReads++;
    const cart = full ? { id: full.id, item_quantity: full.item_quantity } : null;
    const projection = encodeURIComponent(JSON.stringify({ cart, account: { name: 'private-account-fixture' } }));
    const nonce = randomBytes(16).toString('base64url');
    const digest = (value) => createHash('sha256').update(value).digest('base64url');
    const scope = [nonce, page.store_id ?? 'fixture', 'fixture-public', page.storefront_id,
      origin, new URL(appOrigin).host, session, cart];
    page.cart_observation = { nonce, digest: digest(projection), binding: digest(JSON.stringify(scope)) };
    return { ...headers(false, page), 'Swell-Storefront-Context': projection };
  }
  return { state, origin, headers, storefrontHeaders,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) };
}
