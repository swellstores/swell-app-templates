// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';

// https://astro.build/config
export default defineConfig({
  // Every page renders on request. One build serves every store and environment, so a
  // prerendered page would show one store's catalog, as it was at push, to all of them.
  output: 'server',
  // Swell's managed hosting gives the Worker one binding, ASSETS. Astro's sessions would add
  // a KV binding and its image service an IMAGES binding. The shopper's session is Swell's
  // own cookie, and Swell's CDN sizes the images.
  session: false,
  adapter: cloudflare({ imageService: 'passthrough' }),
  // The font is an npm package, and the build puts its file under /_astro/:
  // the shopper's browser asks no third party for it.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Host Grotesk',
      cssVariable: '--font-host-grotesk',
      options: {
        variants: [
          {
            src: ['@fontsource-variable/host-grotesk/files/host-grotesk-latin-wght-normal.woff2'],
            weight: '300 800',
            style: 'normal',
          },
        ],
      },
    },
  ],
  vite: {
    // `swell app dev` reaches the dev server through these hosts
    server: { allowedHosts: ['.trycloudflare.com', '.swell.store', '.swell.test'] },
  },
});
