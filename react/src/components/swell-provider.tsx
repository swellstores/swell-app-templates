import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CartContext, SwellContext, type CartAction, type connect } from '../swell'

type Connection = NonNullable<Awaited<ReturnType<typeof connect>>>

function previewCount({ config, initialCart }: Connection) {
  // On HTTP previews Web Crypto is unavailable. A fresh Back navigation can
  // also leave the SDK snapshot unknown. Use the Worker count for display only.
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (!initialCart || (crypto.subtle && navigation?.type !== 'back_forward')) return
  if (Date.now() > initialCart.expiresAt + 5000) return
  try {
    const url = config.url?.replace(/\/+$/, '') ?? `https://${config.storeId}.swell.store`
    const key = 'swell:cart-change:' + JSON.stringify([config.storeId, config.publicKey, url])
    const saved = localStorage.getItem(key)
    if (saved && JSON.parse(saved)[0] >= performance.timeOrigin) return
  } catch {
    // Storage is optional.
  }
  return initialCart.cart?.item_quantity ?? 0
}

export default function SwellProvider({ connection, children }: { connection: Connection; children: ReactNode }) {
  const { client } = connection
  const { cart } = client
  const summary = useSyncExternalStore(cart.subscribe, cart.getSummary)
  const [initialCount, setInitialCount] = useState(() => previewCount(connection))
  const count = summary === undefined ? initialCount : summary?.item_quantity ?? 0
  const [confirmedAdds, confirmAdd] = useReducer((n: number) => n + 1, 0)
  const [pending, setPending] = useState(false)
  const [lastAction, setLastAction] = useState<CartAction>()
  const active = useRef<symbol | null>(null)
  const navigating = useRef(false)

  useEffect(() => {
    const clear = () => setInitialCount(undefined)
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith('swell:cart-change:')) clear()
    }
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      active.current = null
      navigating.current = false
      setPending(false)
      setLastAction(undefined)
    }
    const unsubscribe = cart.subscribe(clear)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', restore)
    window.addEventListener('storage', onStorage)
    return () => {
      unsubscribe()
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('storage', onStorage)
    }
  }, [cart])

  // Stop can leave navigation promises pending in Firefox. Lock only the cart
  // request and let a new shopper action supersede a slow checkout.
  function openCheckout(url: string) {
    window.location.assign(url)
    navigating.current = true
  }

  async function reconcileAdd() {
    // On HTTP the SDK can stay unknown throughout the write, so no subscription
    // callback retires the Worker's count. Hide it before the recovery read.
    setInitialCount(undefined)
    const current = await cart.get().then(
      () => cart.getSummary(),
      () => undefined,
    )
    return current === undefined
      ? 'The cart could not be checked. Reload the page before adding again.'
      : 'The add could not be confirmed. Check the updated cart count before adding again.'
  }

  async function run(action: CartAction, task: () => Promise<string | void>) {
    if (active.current) return
    if (navigating.current) window.stop()
    navigating.current = false
    const token = Symbol()
    active.current = token
    setLastAction(action)
    setPending(true)
    try {
      const message = await task()
      if (active.current !== token || action.kind !== 'add') return
      if (message) setLastAction({ ...action, message })
      else confirmAdd()
    } finally {
      if (active.current === token) {
        active.current = null
        setPending(false)
      }
    }
  }

  return (
    <SwellContext.Provider value={client}>
      <CartContext.Provider value={{ count, confirmedAdds, pending, lastAction, run, reconcileAdd, openCheckout }}>
        {children}
      </CartContext.Provider>
    </SwellContext.Provider>
  )
}
