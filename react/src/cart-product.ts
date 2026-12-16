import type { Product, Variant } from 'swell-js'

export function productUrl(slug: string) {
  return `/products/${encodeURIComponent(slug)}`
}

function soldOut(product: Product, variant?: Variant) {
  return (variant?.stock_status ?? product.stock_status) === 'out_of_stock' && !product.stock_purchasable
}

function canSelect(option: NonNullable<Product['options']>[number]) {
  return (
    option.name &&
    !option.input_multi &&
    (!option.input_type || option.input_type === 'select') &&
    option.values?.some((value) => value.name)
  )
}

function purchaseIssue(product: Product) {
  // Pricing returns null when this shopper has no eligible offer. Zero is a valid price.
  if (product.price === null) return 'This product is unavailable for purchase.'
  if (product.discontinued || product.stock_status === 'discontinued') return 'This product has been discontinued.'
  const purchase = product.purchase_options ?? {}
  const { standard, subscription } = purchase
  if (!standard && (product.delivery === 'subscription' || (subscription && subscription.active !== false))) {
    return 'This product is sold by subscription.'
  }
  // With no purchase options (including {}), the cart allows a standard purchase.
  if (standard?.active === false || (!standard && Object.keys(purchase).length > 0)) {
    return 'This product is unavailable for a one-time purchase.'
  }
  if (
    product.bundle_items?.some((item) => !item.variant_id && item.product?.options?.some((option) => option.variant))
  ) {
    return 'This set needs choices for its bundled items.'
  }
  const missing = product.options?.find(
    (option) => option.active !== false && (option.required || option.variant) && !canSelect(option),
  )
  if (missing) return `This product requires ${missing.name || 'a choice'} that this form cannot collect.`
}

export type DemoItem = { id: string; name: string; choicesUrl?: string }

// The list has no variant stock or prices. Only add an ordinary single unit directly.
export function demoItem(products: Product[]): DemoItem | undefined {
  const available = products.filter((product) => product.id && !purchaseIssue(product) && !soldOut(product))
  const hasChoices = (product: Product) =>
    product.variable || product.options?.some((option) => option.active !== false)
  const simple = available.find(
    (product) =>
      !hasChoices(product) && !product.bundle && (product.quantity_min ?? 1) <= 1 && (product.quantity_inc ?? 1) <= 1,
  )
  if (simple?.id) return { id: simple.id, name: simple.name }
  const configurable = available.find(
    (product) => product.options?.some((option) => option.active !== false && canSelect(option)),
  )
  if (configurable?.id)
    return {
      id: configurable.id,
      name: configurable.name,
      choicesUrl: productUrl(configurable.slug || configurable.id),
    }
}

export function money(amount: number, currency?: string) {
  return new Intl.NumberFormat('en-US', currency ? { style: 'currency', currency } : {}).format(amount)
}

// Only the data the browser needs to display the chosen offer and send one add.
export function cartProduct(product: Product) {
  const options = (product.options ?? []).flatMap((option) => {
    if (option.active === false || !option.name || !canSelect(option)) return []
    const values = (option.values ?? []).flatMap((value) =>
      value.name ? [{ name: value.name, id: value.id, extra: option.variant ? 0 : value.price ?? 0 }] : [],
    )
    return [
      {
        name: option.name,
        variant: Boolean(option.variant),
        required: Boolean(option.required || option.variant),
        values,
      },
    ]
  })
  const variants = product.variants?.results?.map((variant) => ({
    ids: variant.option_value_ids ?? [],
    price: variant.price ?? product.price,
    original: variant.orig_price,
    soldOut: variant.active === false || soldOut(product, variant),
  }))
  // The cart rounds up to a multiple of the increment, including the first pack.
  const increment = product.quantity_inc || 1
  const minimum = Math.ceil((product.quantity_min || 1) / increment) * increment
  return {
    id: product.id,
    name: product.name,
    currency: product.currency,
    price: product.price,
    original: product.orig_price,
    soldOut: soldOut(product),
    unavailable: purchaseIssue(product),
    options,
    variants,
    minimum,
    increment,
  }
}
