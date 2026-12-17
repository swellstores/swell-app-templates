import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CartContext, SwellContext, type AddItem, type connect } from '../swell'

type Connection = NonNullable<Awaited<ReturnType<typeof connect>>>

function previewCount(initialCart: Connection['initialCart'], changeKey: string) {
  // On HTTP previews Web Crypto is unavailable. A fresh Back navigation can
  // also leave the SDK snapshot unknown. Use the Worker count for display only.
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (!initialCart || (crypto.subtle && navigation?.type !== 'back_forward')) return
  if (Date.now() > initialCart.expiresAt + 5000) return
  try {
    const saved = localStorage.getItem(changeKey)
    if (saved && JSON.parse(saved)[0] >= performance.timeOrigin) return
  } catch {
    // Storage is optional.
  }
  return initialCart.cart?.item_quantity ?? 0
}

type Action = { kind: 'add'; id: string; label: string } | { kind: 'checkout' }
type Notice = string | { unconfirmed: string }

type Props = { connection: Connection; path: string; children: ReactNode }

export default function SwellProvider({ connection, path, children }: Props) {
  const { client, config, initialCart } = connection
  const { cart } = client
  const apiUrl = config.url?.replace(/\/+$/, '') ?? `https://${config.storeId}.swell.store`
  const changeKey = 'swell:cart-change:' + JSON.stringify([config.storeId, config.publicKey, apiUrl])
  const summary = useSyncExternalStore(cart.subscribe, cart.getSummary)
  const [initialCount, setInitialCount] = useState(() => previewCount(initialCart, changeKey))
  const count = summary === undefined ? initialCount : summary?.item_quantity ?? 0
  const [confirmedAdds, confirmAdd] = useReducer((n: number) => n + 1, 0)
  const [pending, setPending] = useState<Action>()
  const [notice, setNotice] = useState<Notice>('')
  const active = useRef<Action | null>(null)
  const revision = useRef(0)
  const navigating = useRef(false)
  const openedCheckout = useRef(false)

  function cancelCheckout() {
    if (navigating.current) window.stop()
    navigating.current = false
    if (active.current?.kind === 'checkout') {
      active.current = null
      setPending(undefined)
    }
  }

  // Stop the old checkout before the new page starts fetching. Keep any add in flight.
  useLayoutEffect(() => {
    revision.current++
    cancelCheckout()
  }, [path])

  useEffect(() => {
    const clearCount = () => setInitialCount(undefined)
    const invalidate = () => {
      revision.current++
      clearCount()
      setNotice((previous) => (typeof previous === 'string' ? '' : previous))
    }
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === changeKey) invalidate()
    }
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      active.current = null
      navigating.current = false
      setPending(undefined)
      setNotice('')
      // Back and Forward can revisit checkout without another click here.
      if (openedCheckout.current) {
        const start = ++revision.current
        void cart.get().catch(() => {
          if (revision.current === start) setNotice('The cart could not be loaded. Please try again.')
        })
      }
    }
    const unsubscribe = cart.subscribe(clearCount)
    window.addEventListener('pagehide', invalidate)
    window.addEventListener('pageshow', restore)
    window.addEventListener('storage', onStorage)
    return () => {
      unsubscribe()
      window.removeEventListener('pagehide', invalidate)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('storage', onStorage)
    }
  }, [cart, changeKey])

  // Lock only the request. Stop can leave navigation pending in Firefox.
  async function run(action: Action, request: () => Promise<void>) {
    if (active.current) return
    cancelCheckout()
    revision.current++
    active.current = action
    setPending(action)
    setNotice('')
    try {
      await request()
    } finally {
      if (active.current === action) {
        active.current = null
        setPending(undefined)
      }
    }
  }

  const addItem: AddItem = async ({ id, name }, quantity = 1, options) => {
    if (!id) return
    const values = options?.map((option) => option.value).join(', ')
    const label = values ? `${name} (${values})` : name
    const action: Action = { kind: 'add', id, label }
    await run(action, async () => {
      const result = await cart.addItem({ product_id: id, quantity, options }).catch(() => undefined)
      if (active.current !== action) return
      if (result && typeof result === 'object' && 'errors' in result) {
        const error = Object.values(result.errors ?? {})
          .map((field) => field?.message)
          .join(' ')
        setNotice(`${label} — ${error || 'This item could not be added.'}`)
        return
      }
      const summary = cart.getSummary()
      if (
        result &&
        summary?.item_quantity &&
        summary.id === result.id &&
        summary.item_quantity === result.item_quantity
      ) {
        confirmAdd()
        return
      }

      // A lost or partial reply can hide a successful add. Drop the HTTP
      // preview count and read once. Only the shopper can start another write.
      setInitialCount(undefined)
      await cart.get().catch(() => undefined)
      if (active.current === action) setNotice({ unconfirmed: label })
    })
  }

  function checkout() {
    const action: Action = { kind: 'checkout' }
    return run(action, async () => {
      const start = revision.current
      try {
        const full = await cart.get()
        if (active.current !== action) return
        if (revision.current !== start) return setNotice('Your cart changed. Try checkout again.')
        if (full?.order_id || full?.status === 'converted') return setNotice('This cart has already been checked out.')
        if (full === null || (full?.item_quantity === 0 && !full.items?.length)) return setNotice('Your cart is empty.')
        if (!full?.id || !full.item_quantity || !full.items?.length) {
          return setNotice('The cart could not be loaded. Please try again.')
        }
        if (cart.getSummary()?.id !== full.id) return setNotice('Your cart changed. Try checkout again.')

        const url = full.checkout_url && URL.canParse(full.checkout_url) ? new URL(full.checkout_url) : undefined
        if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
          return setNotice('Checkout is unavailable. Please try again.')
        }
        window.location.assign(url.href)
        openedCheckout.current = true
        navigating.current = true
      } catch {
        if (active.current === action) setNotice('Checkout could not be opened. Please try again.')
      }
    })
  }

  function feedback() {
    if (pending?.kind === 'checkout') return 'Opening checkout…'
    if (pending?.kind === 'add') return `Adding ${pending.label}…`
    if (typeof notice === 'string') return notice
    const advice =
      count === undefined
        ? 'The cart could not be checked. Reload the page before adding again.'
        : 'The add could not be confirmed. Check the updated cart count before adding again.'
    return `${notice.unconfirmed} — ${advice}`
  }

  const value = {
    count,
    confirmedAdds,
    addItem,
    checkout,
    pending: Boolean(pending),
    addingId: pending?.kind === 'add' ? pending.id : undefined,
    message: feedback(),
  }
  return (
    <SwellContext.Provider value={client}>
      <CartContext.Provider value={value}>{children}</CartContext.Provider>
    </SwellContext.Provider>
  )
}
