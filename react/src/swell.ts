import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { StorefrontCartSeed } from 'swell-js'
import { createClient, type StorefrontClient, type StorefrontConfig } from 'swell-js/storefront'

export const Navigate = createContext<(path: string) => void>(() => {})
export const SwellContext = createContext<StorefrontClient | null>(null)

export function useSwell() {
  const client = useContext(SwellContext)
  if (!client) throw new Error('useSwell() needs SwellProvider')
  return client
}

export const catalogOptions = { headers: { 'Swell-Session-Mode': 'lazy' } }

type Bootstrap = { config: StorefrontConfig; initialCart?: StorefrontCartSeed }

// The Worker sends a fresh observation for this document, even on a history navigation.
export async function connect() {
  const response = await fetch('/app-api/config', { cache: 'no-store' })
  const body: Bootstrap | null = await response.json()
  if (!response.ok) throw new Error('Could not load the store configuration.')
  if (!body) return null
  const { config, initialCart } = body
  const client = createClient(config, { transport: { type: 'swell-js-5' }, initialCart })
  return { client, config, initialCart }
}

// One request per mounted view, including the development Strict Mode replay.
// Key the view by its route so an old reply never replaces a different product.
export function useLoadOnce<T>(load: () => Promise<T>) {
  const started = useRef(false)
  const [result, setResult] = useState<{ data: T } | { failed: true }>()
  useEffect(() => {
    if (started.current) return
    started.current = true
    load().then(
      (data) => setResult({ data }),
      () => setResult({ failed: true }),
    )
  }, [load])
  return result
}

export type CartAction = { kind: 'add'; id: string; name: string; message?: string } | { kind: 'checkout' }
export const CartContext = createContext<{
  count?: number
  confirmedAdds: number
  pending: boolean
  lastAction?: CartAction
  run: (action: CartAction, task: () => Promise<string | void>) => Promise<void>
  reconcileAdd: () => Promise<string>
  openCheckout: (url: string) => void
} | null>(null)

export function useCartActivity() {
  const activity = useContext(CartContext)
  if (!activity) throw new Error('useCartActivity() needs SwellProvider')
  return activity
}
