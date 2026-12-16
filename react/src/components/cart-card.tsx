import { useCart } from '../swell'
import type { DemoItem } from '../cart-product'
import Card from './card'
import CartBadge from './cart-badge'
import StoreLink from './store-link'

export default function CartCard({ item, loading }: { item?: DemoItem; loading: boolean }) {
  const { count, pending, addingId, addItem, message } = useCart()

  return (
    <Card title="Try the cart" file="src/components/cart-card.tsx" action={<CartBadge />}>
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
              onClick={(event) => {
                if (event.detail <= 1) void addItem(item)
              }}
            >
              {addingId === item.id ? 'Adding…' : 'Add to cart'}
            </button>
          )}
        </>
      ) : (
        !message && <p>{count === 0 ? 'Your cart is empty.' : 'No products available to add.'}</p>
      )}
    </Card>
  )
}
