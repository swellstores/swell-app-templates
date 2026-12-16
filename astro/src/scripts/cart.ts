import type { StorefrontCartSeed } from "swell-js";
import type { StorefrontClient, StorefrontConfig } from "swell-js/storefront";

const cartButton = document.querySelector<HTMLButtonElement>(".cart")!;
const count = cartButton.querySelector<HTMLElement>(".count")!;
const checkoutStatus = document.querySelector<HTMLElement>(".checkout-status")!;
const form = document.querySelector<HTMLFormElement>(".buy");
const inlineCheckout = form?.querySelector<HTMLButtonElement>(".checkout");
const formStatus = form?.querySelector<HTMLElement>(".status");
const reloadMessage = "The cart could not be checked. Reload the page before adding again.";
const config: StorefrontConfig | undefined = document.body.dataset.swell ? JSON.parse(document.body.dataset.swell) : undefined;
const seed: StorefrontCartSeed | undefined = cartButton.dataset.seed ? JSON.parse(cartButton.dataset.seed) : undefined;
let client: Promise<StorefrontClient> | undefined;
let revision = 0;
let busy = false;
let checkoutStarted = false;

// Stop can leave this document open without firing pageshow or rejecting a
// navigation promise. A new cart action supersedes any pending checkout.
function beginAction() {
  if (checkoutStarted) window.stop();
  checkoutStarted = false;
  busy = true;
}

function swell() {
  return client ??= import("swell-js/storefront").then(({ createClient }) => {
    const api = createClient(config!, { transport: { type: "swell-js-5" }, initialCart: seed });
    api.cart.subscribe(() => {
      const summary = api.cart.getSummary();
      count.textContent = summary === undefined ? "" : String(summary?.item_quantity ?? 0);
    });
    return api;
  }).catch((error) => {
    client = undefined;
    throw error;
  });
}

// A second tab or Back from checkout can invalidate the HTML before the SDK is loaded.
function invalidate() {
  revision++;
  count.textContent = "";
  checkoutStatus.textContent = "";
  if (inlineCheckout) inlineCheckout.hidden = true;
  if (form?.dataset.state === "added" && formStatus) formStatus.textContent = "";
  if (form?.dataset.state === "unconfirmed" && formStatus) formStatus.textContent = reloadMessage;
}
if (config) {
  const url = config.url?.replace(/\/+$/, "") ?? `https://${config.storeId}.swell.store`;
  const changeKey = "swell:cart-change:" + JSON.stringify([config.storeId, config.publicKey, url]);
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === changeKey) invalidate();
  });
  // swell-js records [time, nonce] even if this script has not loaded yet.
  try {
    const saved = localStorage.getItem(changeKey);
    if (saved && JSON.parse(saved)[0] >= performance.timeOrigin) invalidate();
  } catch {
    // Storage is optional.
  }
}
window.addEventListener("pagehide", invalidate);

async function restoreAfterCheckout(event: PageTransitionEvent) {
  if (!event.persisted) return;
  checkoutStarted = false;
  try {
    await (await swell()).cart.get();
  } catch {
    // Keep the count unknown until the next successful cart action.
  }
}

cartButton.disabled = !config;
async function checkout(event: MouseEvent, status: HTMLElement) {
  if (busy || (checkoutStarted && event.detail > 1)) return;
  beginAction();
  const start = revision;
  status.textContent = "Opening checkout…";
  try {
    const { cart } = await swell();
    const full = await cart.get();
    if (revision !== start) {
      status.textContent = "Your cart changed. Try checkout again.";
      return;
    }
    if (full === null || full?.order_id || full?.status === "converted" || (full?.item_quantity === 0 && !full.items?.length)) {
      status.textContent = "There are no items to check out.";
      return;
    }
    if (!full?.id || !full.item_quantity || !full.items?.length) {
      status.textContent = "The cart could not be loaded. Please try again.";
      return;
    }
    if (cart.getSummary()?.id !== full.id) {
      status.textContent = "Your cart changed. Try checkout again.";
      return;
    }
    const url = full.checkout_url && URL.canParse(full.checkout_url) ? new URL(full.checkout_url) : undefined;
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      status.textContent = "Checkout is unavailable. Please try again.";
      return;
    }
    status.textContent = "";
    window.location.assign(url.href);
    checkoutStarted = true;
    // Browser Forward can revisit checkout without another click on this document.
    window.addEventListener("pageshow", restoreAfterCheckout);
  } catch {
    status.textContent = "Checkout could not be opened. Please try again.";
  } finally {
    busy = false;
  }
}
cartButton.addEventListener("click", (event) => checkout(event, checkoutStatus));
inlineCheckout?.addEventListener("click", (event) => checkout(event, formStatus!));

// A fast response can unlock the form before the second click of a double click.
const addButton = form?.querySelector<HTMLButtonElement>('[type="submit"]');
addButton?.addEventListener("click", (event) => {
  if (event.detail > 1) event.preventDefault();
});

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const status = formStatus!;
  const checkoutButton = inlineCheckout!;
  const button = addButton!;
  const input = form.querySelector<HTMLInputElement>("[data-quantity]");
  if (button.disabled || !input?.validity.valid || !Number.isSafeInteger(input.valueAsNumber)) return;
  const quantity = input.valueAsNumber;
  const options = [...new FormData(form)].map(([name, value]) => ({ name, value: String(value) }));
  // Keep the selection shown on the page in sync with the item being added.
  const inputs = form.querySelectorAll<HTMLInputElement>("input:enabled");
  beginAction();
  inputs.forEach((field) => { field.disabled = true; });
  form.dataset.state = "pending";
  button.textContent = "Adding…";
  checkoutButton.hidden = true;
  checkoutStatus.textContent = "";
  status.textContent = "";
  try {
    const { cart } = await swell();
    const result = await cart.addItem({ product_id: form.dataset.product, quantity, options }).catch(() => undefined);
    if (result && typeof result === "object" && "errors" in result) {
      form.dataset.state = "refused";
      status.textContent = Object.values(result.errors).map((error) => error?.message).join(" ") || "This item could not be added.";
      return;
    }
    // A lost or incomplete reply can hide a successful add. Refresh the count once, never retry the write.
    const summary = cart.getSummary();
    if (!result || !summary?.item_quantity || result.id !== summary.id || result.item_quantity !== summary.item_quantity) {
      // On HTTP the count from the HTML can still be visible with no SDK snapshot.
      count.textContent = "";
      await cart.get();
      form.dataset.state = "unconfirmed";
      status.textContent = cart.getSummary() === undefined
        ? reloadMessage
        : "The add could not be confirmed. Check the updated cart count before adding again.";
      return;
    }
    form.dataset.state = "added";
    status.textContent = "Added to cart.";
    checkoutButton.hidden = false;
    count.classList.remove("bump");
    void count.offsetWidth;
    count.classList.add("bump");
  } catch {
    form.dataset.state = "refused";
    status.textContent = reloadMessage;
  } finally {
    busy = false;
    inputs.forEach((field) => { field.disabled = false; });
    button.textContent = "Add to cart";
  }
});
