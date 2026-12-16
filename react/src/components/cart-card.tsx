import { useCartActivity } from '../swell'
import type { DemoItem } from '../cart-product'
import Card from './card'
import CartBadge from './cart-badge'
import StoreLink from './store-link'
import { useAddToCart } from './use-add-to-cart'

export default function CartCard({ item, loading }: { item?: DemoItem; loading: boolean }) {
  const { count } = useCartActivity()
  const { addItem, pending, adding, message } = useAddToCart()
  const showsEmptyCart = !item && !loading && count === 0

  return (
    <Card
      title="Try the cart"
      file="src/components/cart-card.tsx"
      action={<CartBadge showsEmptyCart={showsEmptyCart} />}
    >
      {loading ? (
        <p>Loading products…</p>
      ) : item ? (
        <>
          <p>{item.name}</p>
          {item.choicesUrl ? (
            <StoreLink className="primary" href={item.choicesUrl}>
              Choose options →
            </StoreLink>
          ) : (
            <button
              className="primary"
              type="button"
              disabled={pending}
              onClick={() => addItem({ product_id: item.id, quantity: 1 })}
            >
              {adding ? 'Adding…' : 'Add to cart'}
            </button>
          )}
        </>
      ) : (
        <p>{showsEmptyCart ? 'Your cart is empty.' : 'No products available to add.'}</p>
      )}
      <p className="cart-feedback" role="status">
        {message}
      </p>
    </Card>
  )
}
