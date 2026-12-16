# Contributing to Swell app templates

Keep each template independently usable. Do not add runtime imports from the repository root or sibling templates.

## Upstream provenance

`upstream.json` records the generator versions and source revisions. Its `scaffoldCommand` entries use `frontend` as an example destination directory. The `init` commit preserves the original React scaffold. Regenerate Vinext with its recorded `create-vinext-app` command to compare with upstream. The first Astro commit (`Astro: create-astro 5.3.3 minimal with astro add cloudflare, as generated`) preserves that generator's output, so `git diff <that commit> -- astro` shows every change to it. The storefront starter is imported from the source revision recorded under `react-storefront`.

The top-level `createCloudflare` field records the C3 version used for the
original React scaffold. The Swell CLI pins the C3 version for managed template
creation in `C3_VERSION` and disables automatic updates.

## Managed template verification

The templates support Node `>=22.19.0`: C3 installs the latest Wrangler while it creates an app, and Wrangler requires that from 4.173.0. CI runs the checks on that version and on a current LTS. Use the latest Node.js 22 release and Bun 1.3.14 for local verification:

```sh
npm ci
npx playwright install chromium
npm ci --prefix ../swell-cli
npm run build --prefix ../swell-cli
npm run verify
```

This checks `react`, `vinext`, `astro` and `react-storefront`. To select one, pass its directory name, for example `npm run verify -- react-storefront`. React, Vinext and Astro use npm lockfiles; the storefront uses its Bun lockfile. Astro 7 needs Node `>=22.23.4`, above the other templates' minimum.

The checks copy the template to an isolated directory, install its lockfile, simulate C3 configuration changes, run the finalizer, check types and the available lint/tests scripts, build, and exercise the local Worker and browser. Vinext has no lint or test script; its checks are typechecking, building, package capture and the local Worker and browser. React runs its `check` script (lint, typecheck and build) and has no test script. For React and Vinext, capture checks the shipped template: cache off and only `ASSETS`, no local variables file, and for Vinext the retained SSR modules. Their runtime checks share one mock platform (`scripts/mock-platform.mjs`) and use a local signing key and JWKS service with signature verification enabled, plus mock Storefront and Backend APIs. They cover no context, first and returning visitor sessions, a visitor on a storefront, a store user with and without permission to read the user, a failing name lookup, a failing Storefront API, invalid signatures, expired context, concurrent store isolation, and the shipped store-user-only POST. The React scenario runs the same cases through its Worker endpoints and in Chromium, where the catalog and cart are read with `swell-js`. Foreign-origin writes are represented by the visitor context the platform supplies; these checks do not test the proxy's origin enforcement. Chromium adds an item through `swell-js`, reloads, and checks that the same session is used afterwards: by the server render in Vinext, by the browser in React. Generated packages and the result summary are written under `.verification/`. Capture requires a built sibling `swell-cli` checkout; set `SWELL_CLI_PACKAGE_MODULE` to the absolute path of another built CLI's `dist/lib/apps/frontend-package.js` to use it instead. Astro runs its `check` script (types, `astro check` and build) and has no lint or test script. Its runtime checks (`scripts/astro-checks.mjs`) give the mock platform a catalog with one product of each kind the template tells apart, and cover: no context on any address, one storefront read for a home view and for a product page, prices in each product's currency, sale and sold-out, paging and the page past the end, the empty store in test and in live, what a page cannot sell, not found, a forged, malformed and expired context, concurrent store isolation, and the session cookie both when the platform answers a first read with a session and when it does not. In Chromium a shopper who only looks makes no Storefront API request from the browser, gets no cookie and requests nothing from another host; then a variant's own price and stock, the add through `swell-js` with the chosen options, the link to hosted checkout, the same session after a reload, and a refusal by the store. Platform responses are mocked. These checks do not establish real Swell session, tunnel or managed deployment behavior. The GitHub Actions workflow runs the same checks using the public npm package `@swell/cli@2.9.21` for capture. It requires no private repository credentials or temporary source branch. Astro is outside the current workflow matrix. CLI 2.9.57 passed local Astro capture with the SDK packs. Add `astro` to the matrix, on Node `22.23.4` and the current LTS, once the required SDKs are available. Local verification can continue to use the built sibling checkout; qualify a new published CLI version before changing the CI pin.

### Qualifying the local Astro, Vinext and React cart changes

This branch uses packed `swell-js` (`154e8e6`) and `@swell/apps-sdk` (`a23b7bf`) until their storefront APIs are published. Build those revisions with their repository build commands. From the templates checkout, stage the packages for `npm ci`, local CLI scaffolding and `npm run verify -- astro vinext react`.

```sh
mkdir -p astro/local-sdk vinext/local-sdk react/local-sdk
pack_dir="$PWD/astro/local-sdk"
(cd "$SWELL_JS_WORKTREE" && npm pack --ignore-scripts --pack-destination "$pack_dir")
(cd "$APPS_SDK_WORKTREE" && npm pack --ignore-scripts --pack-destination "$pack_dir")
cp astro/local-sdk/*.tgz vinext/local-sdk/
cp astro/local-sdk/*.tgz react/local-sdk/
```

Set `SWELL_JS_WORKTREE` and `APPS_SDK_WORKTREE` to those built checkouts. The lockfile checks the packed bytes. Replace the two file dependencies with their qualified release versions and sync the finalizer before publishing the template. All three scaffolds need the gateway’s lazy catalog reads and cart observation support. Vinext and React declare summary support in `package.json` so the CLI can opt in compatible storefronts. Dashboard apps keep their existing settings.

`scripts/cart-checks.mjs` exercises Vinext and React + Vite with the same signed storefront fixture. It checks variant pricing, extras, quantity rules, missing combinations, uncertain writes, cross-tab changes and hosted checkout. Vinext receives the initial cart in the HTML. React + Vite receives it from `/app-api/config`. Count these gateway observations separately from browser API requests.

## Deviations from the Vinext 1.4.5 scaffold

The scaffold uses Wrangler mode with CDN/data caches, image optimization,
prerendering and cache warming disabled. These are generator options, not patches.
The complete changes to the generated tree are:

- `package.json` uses the name `frontend` and the template version for CLI
  scaffolding. Exact direct dependency versions and the npm lockfile make
  installs reproducible. `swell-js` alone takes patch releases (`~`): the CLI
  writes a fresh lockfile for each new app, so a swell-js fix reaches new apps
  without a template release. `engines` declares Node `>=22.19.0`, which current Wrangler requires.
  The manifest omits the generator's npm-only `packageManager` declaration so
  Corepack permits the CLI-selected Yarn manager.
- Scripts: remove direct Cloudflare `deploy`, since Swell owns deployment; add
  `preview`, `cf-typegen`, `typecheck` and the one-shot `prepare:managed` expected
  by local qualification and CLI scaffolding. Upstream `dev`, `build` and `start`
  remain unchanged. No lint or test framework is added to the base.
- `wrangler.jsonc` uses the managed `ASSETS`-only profile with Worker name
  `swell-vinext`, compatibility date `2026-09-08`, and empty compatibility flags.
  Swell's package admission requires the Wrangler defaults `html_handling:
  auto-trailing-slash` and `run_worker_first: false`. The upstream generator
  sets `html_handling: none` and a list of `run_worker_first` routes. A leading
  comment tells the app developer the profile is fixed.
- `vite.config.ts`: allow Swell's `.trycloudflare.com`, `.swell.store` and
  `.swell.test` tunnel hosts.
- Move `app/api/hello` to `app/app-api/hello` because Swell owns `/api`.
- `scripts/prepare-managed.mjs` and its two byte-for-byte snapshots restore the
  managed settings after C3 rewrites them, then delete themselves.
- `.gitignore`: exclude generated Worker types, TypeScript build metadata and
  `.dev.vars` files.
- `.dev.vars`: names the header-signature verification switch, left enabled.
  It is tracked in this repository although `.gitignore` covers it, so a
  generated app gets the file and its git ignores it. Use `git add -f` to add
  it again.
  Managed package capture verifies that the file is excluded from deployment.
- No custom `_headers`, cache adapter or application tests are shipped.

The generated Vinext `_headers` comment and immutable static-asset rule are
accepted unchanged by backend admission. The backend replaces the beta profile:
cache-on packages and `CF_VERSION_METADATA` are rejected. C3 remote template
mode must still be qualified from a pushed candidate branch before moving the release tag;
the local-template CLI override and finalizer simulation do not qualify it.

## Vinext: the Swell layer

Everything Swell-specific sits on top of that base, written for the app developer
and their coding agent. Keep it minimal: one way to do each thing.

- `package.json`: `@swell/apps-sdk` and `swell-js`, pinned, and a `check` script
  (route type generation, typecheck without incremental state, and build).
- `lib/swell.ts`: the server helpers that bind the framework-neutral SDK to
  `headers()` and `cookies()`, with render-local context verification.
- `components/`: three cards, one pattern per file (server storefront read, browser
  cart through `swell-js`, store user check with a Backend API read), plus the card
  shell, the `swell-js` provider and `SwellImage`.
- `app/layout.tsx` passes the public config and the verified cart seed to the provider. `app/page.tsx` replaces
  the upstream sample cards with the three pattern cards and a "not connected"
  state for a page opened without Swell, and keeps upstream's "API route" link. The catalog and cart cards share one list read. The product route owns the gallery and variant form. Both routes use the cart badge to open checkout on click.
- The code and `README.md` guide the app developer and coding agent. The shipped
  `POST /app-api/hello` demonstrates store user authorization without mutating data.
  Advanced recipes belong in the Swell app skill; no `AGENTS.md` is shipped.

## Astro: deviations from upstream

The base is `create-astro` 5.3.3's `minimal` template with `astro add cloudflare`
(Astro 7.5.0, `@astrojs/cloudflare` 14.4.11), preserved in its own commit. The
complete changes to the generated tree are:

- `package.json`: name `frontend` and the template version for CLI scaffolding;
  exact direct dependency versions, with `swell-js` on patch releases as in the
  other templates, and an npm lockfile. Wrangler is 4.171.0, the version the
  adapter's Vite plugin brings, so one workerd runs `astro dev` and
  `wrangler types`; the other templates are on 4.170.0. `engines` is upstream's
  Node `>=22.23.4`. `@astrojs/check` and TypeScript 6.0 are added for
  `astro check`, which does not run on TypeScript 7.
- Scripts: upstream's `dev`, `build`, `preview` and `astro` unchanged; upstream's
  `generate-types` is named `cf-typegen`, which the CLI runs after install; add
  `typecheck`, `check` and the one-shot `prepare:managed`.
- `astro.config.mjs`: `output: 'server'`, because one build serves every store
  and environment; `session: false` and `imageService: 'passthrough'`, because
  Astro's sessions and image service would each add a binding; the font; and
  Swell's `.trycloudflare.com`, `.swell.store` and `.swell.test` tunnel hosts.
- `wrangler.jsonc` uses the managed `ASSETS`-only profile with Worker name
  `swell-astro`, compatibility date `2026-09-08` and empty compatibility flags,
  without upstream's observability. A leading comment tells the app developer
  the profile is fixed.
- `scripts/prepare-managed.mjs` and its two byte-for-byte snapshots restore the
  managed settings after C3 rewrites them, then delete themselves.
- `.gitignore`: add `.dev.vars` files. Upstream's already covers `.env`, where
  the CLI writes the project's `ASTRO_KEY`.
- `.dev.vars`: names the header-signature verification switch, left enabled.
  Tracked in this repository although `.gitignore` covers it, as in Vinext.
- Removed: upstream's README, `.vscode/`, `public/` with its two favicons, and
  the placeholder home page.

`tsconfig.json` is upstream's, unchanged.

## Astro: the Swell layer

A very small real storefront, drawn from the mockup in the storefront experience
workbench: a home grid, a product page, a cart count, add to cart and the link to
hosted checkout. It is for storefront apps only, so it has no store user check
and no endpoint. Keep it small: one way to do each thing, and each optional part
removable by deleting one file or one marked block.

- `package.json`: `@swell/apps-sdk` and `swell-js`, pinned, and
  `@fontsource-variable/host-grotesk`, the one font, which the build copies
  under `/_astro/`.
- `src/middleware.ts` verifies Swell's context once per request and puts it and
  the Storefront API client in `Astro.locals` (`src/env.d.ts`). A request without
  a context is shown `src/pages/not-connected.astro` at every address. Responses
  are `private, no-store`.
- `src/pages/`: the home page reads one page of products, a product's page reads
  one product, and `404.astro` answers a missing product through `Astro.rewrite`.
  Each page is one storefront read. No page is prerendered.
- `src/scripts/cart.ts` loads the storefront SDK on the first add or checkout action. The header starts with the verified request's cart count and subscribes to changes. Both checkout buttons read the current cart on click.
- `src/lib/product.ts` decides what a page sells: sold out comes from the stock
  fields, because the store takes a sold-out item into a cart, and a
  subscription-only product, a required option that makes no variant and a
  bundle with choices get a switched-off button and a sentence.
- `src/components/`, `src/layouts/` and `src/styles/site.css` are the mockup's
  markup and styles, each component with its own. `src/store.ts` holds the
  store's name, which Swell does not send with a request.
- The empty store names `swell sample-products`, a CLI command, in the test
  environment only. The template holds no products.
- The code and `README.md` guide the app developer and coding agent. No
  `AGENTS.md` is shipped.

## React: deviations from upstream

The base is C3's `react-ts` scaffold, preserved in the `init` commit. A fresh
scaffold with C3 2.75.3 and `create-vite` 9.4.0 on 2026-12-03 has the same source
files; only dependency ranges moved. The complete changes to the generated tree are:

- `package.json`: name `frontend` and the template version for CLI scaffolding;
  exact direct dependency versions, with `swell-js` on patch releases as in
  Vinext, and an npm lockfile for reproducible installs;
  Node `>=22.19.0`. Vite, `@cloudflare/vite-plugin` and Wrangler use the versions
  Vinext is qualified on, so both templates build with one Workers toolchain.
  TypeScript follows upstream's 7.0 line.
- Scripts: remove direct Cloudflare `deploy`, since Swell owns deployment; add
  `typecheck`, `check` and the one-shot `prepare:managed`. Upstream `dev`, `build`,
  `lint` (oxlint with upstream's `.oxlintrc.json`), `preview` and `cf-typegen`
  remain unchanged. No test framework is added.
- `wrangler.jsonc`: Worker name `swell-react`, qualified date `2026-09-08` and
  empty compatibility flags; the `ASSETS` binding with `html_handling: none` and
  `run_worker_first`, so the Worker answers `/app-api` and passes everything else
  to the assets; observability and source-map upload off; and a leading comment
  that tells the app developer the profile is fixed, in place of upstream's
  configuration hints.
- `vite.config.ts`: allow Swell's `.trycloudflare.com`, `.swell.store` and
  `.swell.test` tunnel hosts.
- `public/_headers`: immutable caching for hashed `/assets/*`.
- `scripts/prepare-managed.mjs` and its two byte-for-byte snapshots restore the
  managed settings after C3 rewrites them, then delete themselves.
- `.gitignore` also excludes local SDK archives during qualification.
- `.dev.vars`: names the header-signature verification switch, left enabled.
  Tracked in this repository although `.gitignore` covers it, as in Vinext.
  Managed package capture verifies that the file is excluded from deployment.
- `index.html`: the title.
- Removed: upstream's README, the hero image and Cloudflare logo, and the social
  links section with its styles.

`src/main.tsx`, the TypeScript configs, `.oxlintrc.json` and the
files under `public/` other than `_headers` are upstream's, unchanged.

## React: the Swell layer

The same patterns as Vinext, mapped to a client-rendered app with a Worker. Keep
it minimal: one way to do each thing.

- `package.json`: `@swell/apps-sdk` and `swell-js`, pinned.
- `worker/swell.ts`: reads and verifies Swell's context from the request.
  `worker/index.ts` replaces upstream's `/api/` example with a small route list
  under `/app-api`, including public config and an optional cart observation, the store user check with a
  Backend API read, and the example endpoint with a store-user-only POST.
- `src/swell.ts` and `src/components/swell-provider.tsx` create one browser client, subscribe to its cart count and serialize add and checkout actions across both views.
- `src/App.tsx` handles connection states, developer links and navigation between the three example cards and `/products/:slug`. The catalog and quick add share a single browser read. Storefront pages skip the dashboard user lookup.
- `src/components/product-page.tsx` shows product images, a description with restricted markup, options, price and the quantity form. `src/cart-product.ts` checks what the form can sell. `src/App.css` and `src/index.css` cover narrow screens, keyboard focus and light and dark themes.
- The code and `README.md` guide the app developer and coding agent. No
  `AGENTS.md` is shipped.

## Fresh scaffold qualification

The Swell CLI scaffolds from a moving compatibility tag of this repository, named by `FRONTEND_TEMPLATE_REF` in the CLI. degit resolves only branch and tag tips, so qualify a candidate from a pushed branch before moving the tag. Use the C3 version pinned by the CLI release that will scaffold the template.

```sh
npm create "cloudflare@$C3_VERSION" -- frontend --template="swellstores/swell-app-templates/react#$CANDIDATE_BRANCH" --deploy=false --git=false --no-agents --no-auto-update --lang=ts
```

Replace `react` with `vinext`, `astro` or `react-storefront` to qualify another template. Use Bun for the storefront install and scripts as described in its README. In the generated directory, run `npm run prepare:managed` once. C3 changes configuration, scripts and some dependency versions. The finalizer restores the committed manifest, including the template's package name, and restores `wrangler.jsonc` byte for byte. It then removes `prepare:managed` from the manifest and deletes itself and both snapshots, removing `scripts/` only if empty. For manual npm scaffolds, run `npm install` after finalizing to sync the lockfile with the restored pins, then generate types. The Swell CLI runs the finalizer and creates a fresh lockfile during workspace installation. Follow the template README for the remaining checks.

Before releasing managed templates, verify fresh scaffolds with supported Node/package-manager versions, Swell CLI creation and finalization, dev/tunnels, and deployment through Swell to untrusted Workers for Platforms. Exercise real sessions and browser data access. Managed setup must not require a developer Cloudflare account. Record the tested template revision, tool versions, results and limitations.

## Storefront template verification

The storefront check builds the empty starter, then composes a temporary page using its commerce hooks and blocks. Browser checks exercise SDK product reads, cart additions, the checkout link, deep links and the existing editor bridge with mocked platform responses. No fixture pages are added to the template. Its Worker must keep `/app-api` unsupported and expose only public configuration. Preserve the imported source revision in `upstream.json` when making changes.

## Maintenance

Review Cloudflare/C3, framework and dependency updates weekly. Aim for monthly routine updates; expedite security and compatibility fixes. Run template checks on pull requests and complete fresh-scaffold and deployment qualification before release.

## Releases

The Swell CLI pins C3 and references the tag named by its `FRONTEND_TEMPLATE_REF`. A patch release moves that tag, so template hotfixes need no CLI release. A breaking template change gets the next minor tag and a CLI release that updates `FRONTEND_TEMPLATE_REF` to it.

1. Update exact dependencies and lockfiles, and bump each template's `version`. `swell-js` keeps its `~` range in every template; `@swell/apps-sdk` stays exact while its patch releases add API.
2. Run `npm run sync` from the repository root. Each finalizer restores `scripts/managed-manifest.json` and `scripts/managed-wrangler.jsonc`, which are byte copies of the template's committed `package.json` and `wrangler.jsonc`; `npm run verify` fails while those snapshots are stale.
3. Run `npm run verify`, then qualify fresh scaffolds as described above.
4. Commit and push, then move the tag for a patch (`git tag -f <TAG> && git push --force origin <TAG>`) or create the next minor tag.
5. Rerun the CLI's `npm run test:frontend-scaffolds` against the tag.
