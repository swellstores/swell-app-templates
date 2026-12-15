// What src/middleware.ts puts on every request, read as Astro.locals in pages and
// components and as context.locals in endpoints. Neither is set on /not-connected.
declare namespace App {
  interface Locals {
    /** Swell's verified context, credentials included: it stays on the server. */
    swell: import("@swell/apps-sdk").SwellRequestContext;
    cartSeed?: import("@swell/apps-sdk").StorefrontCartSeed;
    /** Storefront API client on the shopper's session: products, categories, content. */
    storefront: import("swell-js").SwellClient;
  }
}
