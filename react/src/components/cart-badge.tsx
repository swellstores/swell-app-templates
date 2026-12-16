import { useEffect, useRef, useState } from 'react'
import { useCartActivity, useSwell } from '../swell'

export default function CartBadge({ showsEmptyCart = false, productId }: { showsEmptyCart?: boolean; productId?: string }) {
  const { cart } = useSwell()
  const { count, confirmedAdds, run, pending, lastAction, openCheckout } = useCartActivity()
  const [message, setMessage] = useState('')
  const openedCheckout = useRef(false)
  const revision = useRef(0)

  const opening = pending && lastAction?.kind === 'checkout'
  // The form shows its own result. After navigation keep it with the cart.
  const other = lastAction?.kind === 'add' && lastAction.id !== productId ? lastAction : undefined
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

  useEffect(() => {
    const onRestore = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setMessage('')
      if (!openedCheckout.current) return
      // Hosted checkout may have changed the cart while this document was frozen.
      void cart.get().catch(() => setMessage('The cart could not be loaded. Please try again.'))
    }
    const invalidate = () => {
      revision.current++
    }
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith('swell:cart-change:')) {
        invalidate()
        setMessage('')
      }
    }
    window.addEventListener('pagehide', invalidate)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onRestore)
    return () => {
      invalidate()
      window.removeEventListener('pagehide', invalidate)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onRestore)
    }
  }, [cart])

  async function checkout() {
    setMessage('')
    const start = revision.current
    try {
      const full = await cart.get()
      if (revision.current !== start) {
        setMessage('Your cart changed. Try checkout again.')
        return
      }
      if (full?.order_id || full?.status === 'converted') {
        setMessage('This cart has already been checked out.')
        return
      }
      if (!full?.item_quantity || !full.items?.length) {
        setMessage('Your cart is empty.')
        return
      }
      if (cart.getSummary()?.id !== full.id) {
        setMessage('Your cart changed. Try checkout again.')
        return
      }
      const url = full.checkout_url && URL.canParse(full.checkout_url) ? new URL(full.checkout_url) : undefined
      if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        setMessage('Checkout is unavailable. Please try again.')
        return
      }
      openedCheckout.current = true
      openCheckout(url.href)
    } catch {
      setMessage('Checkout could not be opened. Please try again.')
    }
  }

  return (
    <div className="cart-action">
      <button
        className="cart-badge"
        type="button"
        disabled={pending}
        onClick={(event) => {
          if (event.detail <= 1) void run({ kind: 'checkout' }, checkout)
        }}
        title="Open checkout"
      >
        <span className="cart-total" aria-live="polite" aria-atomic="true">
          Cart{' '}
          <span data-cart-count ref={counter}>
            {count}
          </span>
        </span>
        <span aria-hidden="true">{opening ? '…' : '→'}</span>
        <span className="sr-only">Open checkout</span>
      </button>
      <p
        className={opening || (showsEmptyCart && message === 'Your cart is empty.') ? 'sr-only' : 'cart-feedback'}
        role="status"
      >
        {opening && 'Opening checkout…'}
        {other && pending && `Adding ${other.name}…`}
        {other?.message && `${other.name} — ${other.message}`}
        {!opening && lastAction?.kind !== 'add' && message}
      </p>
    </div>
  )
}
