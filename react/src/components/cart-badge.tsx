import { useEffect, useRef } from 'react'
import { useCart } from '../swell'

export default function CartBadge() {
  const { count, confirmedAdds, checkout, pending, message } = useCart()
  const counter = useRef<HTMLSpanElement>(null)
  const lastAnimatedAdd = useRef(confirmedAdds)

  useEffect(() => {
    if (confirmedAdds === lastAnimatedAdd.current) return
    lastAnimatedAdd.current = confirmedAdds
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const bump = counter.current?.animate(
      {
        transform: ['scale(1)', 'scale(1.3)', 'scale(1)'],
        offset: [0, 0.4, 1],
        easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)',
      },
      450,
    )
    return () => bump?.cancel()
  }, [confirmedAdds])

  return (
    <>
      <button
        className="cart-badge"
        type="button"
        disabled={pending}
        onClick={(event) => {
          if (event.detail <= 1) void checkout()
        }}
        title="Open checkout"
      >
        <span className="cart-total" aria-live="polite" aria-atomic="true">
          Cart{' '}
          <span data-cart-count ref={counter}>
            {count}
          </span>
        </span>
        <span aria-hidden="true">{pending ? '…' : '→'}</span>
        <span className="sr-only">Open checkout</span>
      </button>
      <p className={pending ? 'sr-only' : 'cart-feedback'} role="status">
        {message}
      </p>
    </>
  )
}
