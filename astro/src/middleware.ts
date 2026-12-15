import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { getStorefrontCartSeed, getStorefrontConfig, verifySwellContext } from "@swell/apps-sdk";
import { createStorefrontClient } from "@swell/apps-sdk/storefront";

// Runs before every page and endpoint, so each of them finds Swell in Astro.locals.
export const onRequest = defineMiddleware(async ({ request, cookies, locals, url }, next) => {
  // Swell adds a signed context to each request it routes here. Without one the frontend
  // was opened on its own, as `npm run dev` does: every address shows the same page.
  if (!request.headers.has("Swell-Context")) {
    return url.pathname === "/not-connected" ? next() : next("/not-connected");
  }

  // Verified once, here: the context is valid for about a minute. An invalid one throws.
  // A page that rewrites to another, as a missing product does to /404, comes through again.
  locals.swell ??= await verifySwellContext(request.headers, { env });
  locals.cartSeed = getStorefrontCartSeed(locals.swell);
  const config = getStorefrontConfig(locals.swell);
  locals.storefront ??= createStorefrontClient({
    ...config, headers: { ...config.headers, "Swell-Session-Mode": "lazy" },
  }, {
    cookies: {
      get: (name) => cookies.get(name)?.value,
      set: (name, value, options) => cookies.set(name, value, options),
    },
  });

  const response = await next();
  // A page carries the store's public config and follows the shopper's session
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
