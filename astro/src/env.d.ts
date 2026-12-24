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

// `cf-typegen` leaves the Worker's runtime types out: as globals they replace the
// browser's, and `element.append(child)` in src/scripts stops compiling. These are
// the ones the template's bindings and `Astro.locals.cfContext` need.
declare module "cloudflare:workers" {
  export const env: Cloudflare.Env;
}

interface Fetcher {
  fetch: typeof fetch;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}
