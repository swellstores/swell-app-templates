# Swell storefront

A small storefront built with [Astro](https://astro.build): the store's
products, a page for each, a cart, and Swell's hosted checkout. Swell builds
it, hosts it and connects it to the store where the app is installed. You do
not need a Cloudflare account.

It is a place to start. Restyle it in `src/styles/site.css`, set the store's
name in `src/store.ts`, cut the parts you do not need and add your own pages.

## Develop

From the app folder, one level above this one:

```sh
swell app dev
```

Open the address it prints. Edits reload in place. The storefront shows the
products of the store's test environment. If there are none yet, this adds
eight sample products there:

```sh
swell sample-products
```

Running `npm run dev` in this folder starts the frontend without Swell. Every
address then says "Not connected to a store", which is expected.

Swell signs the context it sends with each request, and `src/middleware.ts`
verifies the signature. To skip verification in local development, set
`SWELL_VERIFY_HEADERS` to `"false"` in `.dev.vars`. `swell app push` excludes
this file; deployed apps always verify.

## Where things are

| Need | File |
| --- | --- |
| Colors, type, spacing | the tokens at the top of `src/styles/site.css` |
| The store's name | `src/store.ts` |
| Read the store on the server | `Astro.locals.storefront`, as in `src/pages/index.astro` |
| Change the cart in the browser | `src/scripts/cart.ts` |
| A product in the grid, a product's page | `src/components/ProductCard.astro`, `ProductView.astro` |
| What a page can sell and what it cannot | `src/lib/product.ts` |
| Display a Swell image | `src/components/Media.astro` |
| Header, footer, fonts | `src/layouts/Layout.astro`, `src/components/Header.astro` |

Each optional part says in its own comment how to remove it: the gallery
(`Gallery.astro`), product options (`Options.astro`), the sale price
(`Price.astro`), paging (`Pages.astro`), page transitions (`site.css`) and the
sample products line (`index.astro`).

## What the hosting asks

- **Every page renders on request.** Do not prerender a page: one build serves
  every store and environment, so a prerendered page would show one store's
  catalog, as it was at the push, to all of them.
- **The cart count is rendered per shopper.** The app's `swell.json` opts into `"storefront": { "context": "summary" }`. Middleware verifies the incoming context. The layout sends the public config and the cart button carries the verified cart seed. A missing observation shows “Cart” with no count. Serve these pages with `Cache-Control: private, no-store`.
- **The browser loads the SDK on action.** The product form adds the selected options and quantity. Clicking Cart or Checkout reads the current full cart and opens its hosted `checkout_url`. Reloading the catalog or product page needs only the catalog or product read.
- **Endpoints go under `src/pages/app-api`.** Swell reserves `/api` and
  `/functions`.
- **`wrangler.jsonc` is fixed.** A changed compatibility date, flag, binding or
  variable is rejected at push. Astro's sessions and image service would each
  add a binding, so `astro.config.mjs` turns them off.
- **`.env` holds `ASTRO_KEY`**, which `swell create app` generated for this
  project. `swell app push` builds with it, so unchanged source is the same
  package at every push. It stays out of Git.

API reference: <https://developers.swell.is>. `@swell/apps-sdk` is the server
library; `swell-js` is the browser library.

## Check and deploy

```sh
npm run check     # generate types, check and build, in this folder
swell app push    # build and deploy, from the app folder
```

Requires Node.js 22.23.4 or newer. Managed hosting is in preview.
