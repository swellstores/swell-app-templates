import { useRef, useState, type FormEvent } from 'react'
import { useAddToCart } from './use-add-to-cart'
import { type cartProduct, money } from '../cart-product'

export default function ProductForm({ product }: { product: ReturnType<typeof cartProduct> }) {
  const { addItem, pending, adding, message } = useAddToCart(product)
  const [values, setValues] = useState(() =>
    product.options.map((option) => (option.required ? option.values[0].name : '')),
  )
  const quantityInput = useRef<HTMLInputElement>(null)
  const [quantity, setQuantity] = useState(String(product.minimum))
  const chosen = product.options.map((option, i) => option.values.find((value) => value.name === values[i]))
  const variantIds = chosen.flatMap((value, i) => (product.options[i].variant ? [value?.id] : []))
  const variant = product.variants?.find(
    (entry) => entry.ids.length === variantIds.length && entry.ids.every((id) => variantIds.includes(id)),
  )
  const missing = variantIds.length > 0 && !variant
  const unavailable = product.unavailable || (missing ? 'This combination is unavailable.' : '')
  const soldOut = variant?.soldOut ?? product.soldOut
  const price = variant?.price ?? product.price
  const original = variant ? variant.original : product.original
  const extras = chosen.reduce((amount, value) => amount + (value?.extra ?? 0), 0)

  function choose(index: number, name: string) {
    setValues((previous) => previous.map((value, i) => (i === index ? name : value)))
  }

  function step(direction: number) {
    const input = quantityInput.current
    if (!input) return
    input.stepUp(direction)
    setQuantity(input.value)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (soldOut || unavailable) return
    const units = Number(quantity)
    if (!Number.isSafeInteger(units) || units < product.minimum || units % product.increment !== 0) return
    const options = product.options.flatMap((option, i) => (values[i] ? [{ name: option.name, value: values[i] }] : []))
    void addItem({ quantity: units, options })
  }

  return (
    <>
      {price != null && !missing && (
        <p className="product-price" aria-live="polite">
          {money(price + extras, product.currency)}
          {original != null && original > price && (
            <s>
              <span className="sr-only">Was </span>
              {money(original + extras, product.currency)}
            </s>
          )}
        </p>
      )}
      <form className="product-form" onSubmit={submit}>
        {!product.unavailable &&
          product.options.map((option, i) =>
            option.variant && option.values.length <= 8 ? (
              <fieldset key={option.name} disabled={pending} className="option-chips">
                <legend>{option.name}</legend>
                {option.values.map((value) => (
                  <label key={value.name}>
                    <input
                      type="radio"
                      name={`option-${i}`}
                      value={value.name}
                      checked={values[i] === value.name}
                      onChange={() => choose(i, value.name)}
                    />
                    <span>{value.name}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <label key={option.name} className="form-field">
                {option.name}
                <select
                  disabled={pending}
                  value={values[i]}
                  onChange={(event) => choose(i, event.target.value)}
                  required={option.required}
                >
                  {!option.required && <option value="">None</option>}
                  {option.values.map((value) => (
                    <option key={value.name} value={value.name}>
                      {value.name}
                      {value.extra > 0 && ` (+${money(value.extra, product.currency)})`}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
        <div className="purchase">
          {!unavailable && !soldOut && (
            <div className="form-field">
              <label htmlFor="quantity">Quantity</label>
              <div className="stepper">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={pending || Number(quantity) <= product.minimum}
                  onClick={() => step(-1)}
                >
                  −
                </button>
                <input
                  ref={quantityInput}
                  disabled={pending}
                  id="quantity"
                  name="quantity"
                  inputMode="numeric"
                  type="number"
                  min={product.minimum}
                  step={product.increment}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                />
                <button type="button" aria-label="Increase quantity" disabled={pending} onClick={() => step(1)}>
                  +
                </button>
              </div>
            </div>
          )}
          <button
            className="buy-button"
            disabled={pending || soldOut || Boolean(unavailable)}
            type="submit"
            onClick={(event) => {
              if (event.detail > 1) event.preventDefault()
            }}
          >
            {unavailable ? 'Not available' : soldOut ? 'Sold out' : adding ? 'Adding…' : 'Add to cart'}
          </button>
        </div>
        {!unavailable && !soldOut && (product.minimum > 1 || product.increment > 1) && (
          <p className="cart-feedback">
            Minimum {product.minimum}
            {product.increment > 1 && `, in steps of ${product.increment}`}.
          </p>
        )}
        <p className="cart-feedback" role="status">
          {unavailable || message}
        </p>
      </form>
    </>
  )
}
