import type { Product } from "swell-js";

// The browser form needs only the choices from the product the server just read.
export function cartProduct(product?: Product) {
  if (!product?.id) return null;
  const options = (product.options ?? []).flatMap((option) => {
    const values = (option.values ?? []).flatMap((v) => v.name ? [v.name] : []);
    return option.name && values.length ? [{ name: option.name, values }] : [];
  });
  return { id: product.id, name: product.name, options };
}
