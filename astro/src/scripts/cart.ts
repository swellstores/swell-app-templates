import type { StorefrontCartSeed } from "swell-js";
import type { StorefrontClient, StorefrontConfig } from "swell-js/storefront";

const cartButton = document.querySelector<HTMLButtonElement>(".cart")!;
const count = cartButton.querySelector<HTMLElement>(".count")!;
const checkoutStatus = document.querySelector<HTMLElement>(".checkout-status")!;
const form = document.querySelector<HTMLFormElement>(".buy");
const inlineCheckout = form?.querySelector<HTMLButtonElement>(".checkout");
const formStatus = form?.querySelector<HTMLElement>(".status");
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
}
window.addEventListener("storage", (event) => {
  if (!event.key || event.key.startsWith("swell:cart-change:")) invalidate();
});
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
    const cart = await (await swell()).cart.get();
    if (revision !== start) {
      status.textContent = "Your cart changed. Try checkout again.";
      return;
    }
    if (!cart || !cart.item_quantity || !cart.items?.length || cart.order_id || cart.status === "converted") {
      status.textContent = "There are no items to check out.";
      return;
    }
    const url = cart.checkout_url && URL.canParse(cart.checkout_url) ? new URL(cart.checkout_url) : undefined;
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

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const status = formStatus!;
  const checkoutButton = inlineCheckout!;
  const button = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const quantity = form.querySelector<HTMLInputElement>("[data-quantity]")?.valueAsNumber;
  if (button.disabled || !Number.isSafeInteger(quantity) || !quantity || quantity < 1) return;
  const options = [...new FormData(form)].map(([name, value]) => ({ name, value: String(value) }));
  beginAction();
  form.dataset.state = "pending";
  button.textContent = "Adding…";
  checkoutButton.hidden = true;
  checkoutStatus.textContent = "";
  status.textContent = "";
  try {
    const cart = await (await swell()).cart.addItem({ product_id: form.dataset.product, quantity, options });
    if ("errors" in cart) {
      form.dataset.state = "refused";
      status.textContent = Object.values(cart.errors).map((error) => error?.message).join(" ");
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
    status.textContent = "Check your cart before trying again.";
  } finally {
    busy = false;
    button.textContent = button.disabled ? "Sold out" : "Add to cart";
  }
});
