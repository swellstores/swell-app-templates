# Swell app frontend

The frontend of a Swell app, built with [vinext](https://github.com/cloudflare/vinext),
TypeScript and Tailwind CSS. Swell builds it, hosts it and connects it to the
store where the app is installed. You do not need a Cloudflare account.

Vinext implements the Next.js App Router API on Vite. Use `app/`, server and
client components, route handlers and `next/*` imports. Vinext provides those
imports; do not install the `next` package. Pages render on each request;
response caching, prerendering and image optimization are off.

## Develop

From the app folder, one level above this one:

```sh
swell app dev
```

Open the address it prints. Edits reload in place. This preview opens as a
visitor. In a dashboard app, run `swell app dev --store-user` to be recognized
as the store user logged in to the CLI; anyone with the preview address then
shares that access. A storefront app refuses the flag: its viewers are shoppers.
The Swell dashboard shows the deployed build, after `swell app push`.

Running `npm run dev` in this folder starts the frontend without Swell. The
home page then says "Not connected to a store", which is expected.

Swell signs the context it sends with each request, and the app verifies the
signature. To skip verification in local development, set
`SWELL_VERIFY_HEADERS` to `"false"` in `.dev.vars`. `swell app push` excludes
this file; deployed apps always verify.

## Working patterns

The home page is a demonstration. Replace it and delete cards you do not need.
The code and this table are the starting points for extending the app:

| Need | Example |
| --- | --- |
| Read the catalog on the server | `components/catalog-card.tsx` |
| Add one catalog item | `components/cart-card.tsx` |
| Show a product and buy a selected variant | `app/products/[slug]/page.tsx`, `components/product-form.tsx` |
| Show the count and the last cart message | `components/cart-badge.tsx` |
| Add items and open hosted checkout | `components/swell-provider.tsx` |
| Recognize store users and read private Backend data | `components/store-user-card.tsx` |
| Add a public endpoint or store-user-only POST | `app/app-api/hello/route.ts` |
| Configure the browser's `swell-js` client | `app/layout.tsx`, `components/swell-provider.tsx` |
| Display a Swell image | `components/swell-image.tsx` |

`lib/swell.ts` connects the server SDK to the framework. It reads Swell's context
and verifies it once per request, however many helpers run. The context contains
credentials. Keep it on the server. The root layout passes the public config and
the verified cart seed to one provider. A storefront scaffold requests
`storefront.context: "summary"`. The count starts in the HTML and follows cart
updates across client navigation. With no summary the page shows “Cart” alone.

The home page reads three products once. The middle card adds one item or links to its options. Both pages use lazy catalog reads and turn off link prefetch.

Use `const { count, pending, message, addItem, checkout } = useCart()` from `components/swell-provider.tsx` in a client component. Call `addItem(product)` for one unit or `addItem(product, quantity, options)` for a selection. Disable the controls while `pending` is true. Keep `count` and `message` visible when replacing the demo cards. An add can finish with a refusal or a lost reply. The provider checks the cart once after a lost reply and leaves any retry to the shopper. On click, `checkout()` reads the current cart and opens its `checkout_url`.

- **Storefront API:** use `getStorefront()` on the server or `useSwell()` in a
  client component for products, cart, account and checkout. They share the
  visitor's session cookie. Prefer browser effects and event handlers for cart
  and account changes; server actions and route handlers can also save cookies,
  while a page render cannot.
- **Backend API:** use `getBackend()` on the server. It uses the app's access
  token, not the viewer's permissions. Authorize the caller before exposing
  private data. The server chooses the endpoint and query; the browser supplies
  only the inputs the operation needs.
- **Store users:** read `context.storeUser` for optional identity or call
  `requireStoreUser()` from `lib/swell` in a store-user-only route handler or
  server action. Anyone signed in to the store's dashboard counts, including
  partners and Swell support. The app decides what each store user may do.
  Swell's proxy withholds their identity on foreign-origin writes. Pages and GET
  handlers must not change data.

Put frontend endpoints under `app/app-api`: Swell reserves `/api` and
`/functions`. The example POST only returns the store user; it changes no data.

`getSwellContext()` returns `null` when no context was supplied. An invalid
context or verification failure throws; it must not be treated as a visitor.
The other server helpers require a connection and explain how to start one.

API reference: <https://developers.swell.is>. `@swell/apps-sdk` is the server
library; `swell-js` is the browser library.

## Check and deploy

```sh
npm run check     # generate route types, typecheck and build, in this folder
swell app push    # build and deploy, from the app folder
```

Requires Node.js 22.19 or newer. Managed hosting is in preview.

To host it in your own Cloudflare account, set `frontend.hosting` to
`self-hosted` in `swell.json`, sign in with `npx wrangler login`, set
`CLOUDFLARE_ACCOUNT_ID` and run `swell app push`. `wrangler.jsonc` is then
yours to change, and its `name` must be free in that account.
