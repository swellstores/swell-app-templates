import type { Product, Variant } from "swell-js";

// A price in its own currency: every product carries one.
export function money(amount: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

// The name's first letter or digit, drawn on the tile of a product without a picture.
export function initial(name: string) {
  return name.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase("en-US");
}

// Only complete combinations can match the form, on first render or after a change.
export function productVariants(product: Product) {
  const count = product.options?.filter((option) => option.variant).length;
  if (!count) return [];
  return (product.variants?.results ?? []).filter((variant) =>
    variant.active !== false && variant.option_value_ids?.length === count);
}

// The variant a product page starts on: the first value of each option.
export function firstVariant(product: Product) {
  const first = (product.options ?? []).filter((option) => option.variant).map((option) => option.values?.[0]?.id);
  return productVariants(product).find((variant) => first.every((id) => id && variant.option_value_ids?.includes(id)));
}

// Stock is tracked and there is none, for the product or for one variant of it.
// The store takes a sold-out item into a cart and refuses it when the order is placed,
// so the page is what keeps it out.
export function soldOut(product: Product, variant?: Variant) {
  const { stock_status } = variant ?? product;
  return stock_status === "out_of_stock" && !product.stock_purchasable;
}

// What these pages cannot sell, in words for the shopper. The store would take each
// into a cart as a plain item, without the plan or the choice it needs.
export function unsellable(product: Product) {
  // Pricing returns null when this shopper has no eligible offer. Zero is a valid price.
  if (product.price === null) return "This product is unavailable for purchase.";
  const purchase = product.purchase_options ?? {};
  const { standard, subscription } = purchase;
  if (!standard && (product.delivery === "subscription" || (subscription && subscription.active !== false))) {
    return "Sold by subscription, which is not available here yet.";
  }
  // With no purchase options (including {}), the cart allows a standard purchase.
  if (standard?.active === false || (!standard && Object.keys(purchase).length > 0)) {
    return "This product is unavailable for a one-time purchase.";
  }
  const option = product.options?.find((option) => option.required && !option.variant);
  if (option) return `Needs a choice (${option.name}) that cannot be made here yet.`;
  if (product.bundle_items?.some((item) => !item.variant_id && item.product?.options?.some((option) => option.variant))) {
    return "A set with choices that cannot be made here yet.";
  }
}
