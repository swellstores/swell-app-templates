// The cart, in the browser. The server sends every shopper the same page with an empty
// cart; here swell-js reads the shopper's own cart from the store and changes it. Swell
// keeps the shopper's session in the swell-session cookie, and the server reads the same
// cookie, so the cart survives a reload. This is the one place that changes a cart.
import type { Cart, PublicConfig, SwellClient } from "swell-js";

const link = document.querySelector<HTMLAnchorElement>(".cart")!;
const count = link.querySelector<HTMLElement>(".count")!;
const config = document.body.dataset.swell;

// swell-js is loaded when it is first needed, not on every page
let client: Promise<SwellClient> | undefined;
function swell() {
  return (client ??= import("swell-js").then(({ default: swell }) => {
    const options: PublicConfig = JSON.parse(config!);
    return swell.create(options.storeId, options.publicKey, options);
  }));
}

// The count, and the cart's own link to Swell's hosted checkout
function show(cart: Cart | null) {
  const quantity = cart?.item_quantity ?? 0;
  count.textContent = quantity ? String(quantity) : "";
  if (quantity && cart?.checkout_url) {
    link.href = cart.checkout_url;
    link.removeAttribute("aria-disabled");
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
  }
}

// A shopper who has added nothing has no session, so no cart: nothing is read
if (config && document.cookie.includes("swell-session=")) {
  swell()
    .then((swell) => swell.cart.get())
    .then(show)
    .catch((error: unknown) => console.error("Cart lookup failed", error));
}

// Add to cart: the form of src/components/ProductView.astro
const form = document.querySelector<HTMLFormElement>(".buy");
form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (form.dataset.state === "pending") return;
  const button = form.querySelector("button")!;
  const status = form.querySelector<HTMLElement>(".status")!;
  // Each field of the form is one option of the item: its name and the chosen value
  const options = [...new FormData(form)].map(([name, value]) => ({ name, value: String(value) }));
  form.dataset.state = "pending";
  button.textContent = "Adding…";
  status.textContent = "";
  try {
    const cart = await (await swell()).cart.addItem({ product_id: form.dataset.product, quantity: 1, options });
    if ("errors" in cart) {
      // The store refused the item, with its reasons. A refusal is returned, not thrown.
      form.dataset.state = "refused";
      status.textContent = Object.values(cart.errors).map((error) => error?.message).join(" ");
      return;
    }
    form.dataset.state = "added";
    const checkout = Object.assign(document.createElement("a"), { href: cart.checkout_url, textContent: "Checkout" });
    status.replaceChildren("Added to cart. ", checkout);
    show(cart);
    count.classList.remove("bump");
    void count.offsetWidth; // restarts the animation when the count bumps twice
    count.classList.add("bump");
  } catch (error) {
    console.error("Cart change failed", error);
    form.dataset.state = "refused";
    status.textContent = "The item could not be added. Please try again.";
  } finally {
    button.textContent = "Add to cart";
  }
});
