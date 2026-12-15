import type { Product } from "swell-js";

// The browser form needs only the choices from the product the server just read.
export function cartProduct(product?: Product) {
  if (!product?.id) return null;
  let unavailable: string | undefined;
  const money = product.currency ? new Intl.NumberFormat("en", { style: "currency", currency: product.currency }) : undefined;
  const options = (product.options ?? []).flatMap((option) => {
    if (option.active === false) return [];
    const required = Boolean(option.required || option.variant);
    const selectable = !option.input_multi && (!option.input_type || option.input_type === "select");
    const values = (option.values ?? []).flatMap(({ name, price }) => {
      if (!name) return [];
      const extra = !option.variant && money && typeof price === "number" && price > 0 ? ` (+${money.format(price)})` : "";
      return [{ name, label: name + extra }];
    });
    if (!selectable || !option.name || !values.length) {
      if (required) unavailable ??= `This product requires ${option.name || "a choice"} that this form cannot collect.`;
      return [];
    }
    return [{ name: option.name, required, values }];
  });
  return { id: product.id, name: product.name, options, unavailable };
}
