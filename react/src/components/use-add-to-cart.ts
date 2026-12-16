import { useState } from 'react'
import { useCartActivity, useSwell } from '../swell'

export function useAddToCart() {
  const { cart } = useSwell()
  const { pending, lastAction, run, confirmAdd } = useCartActivity()
  const [message, setMessage] = useState('')

  function addItem(item: Parameters<typeof cart.addItem>[0]) {
    return run('add', async () => {
      setMessage('')
      try {
        const result = await cart.addItem(item)
        if ('errors' in result) {
          setMessage(
            Object.values(result.errors)
              .map((error) => error?.message)
              .join(' ') || 'This item could not be added.',
          )
          return
        }
        const summary = cart.getSummary()
        if (summary?.item_quantity && summary.id === result.id && summary.item_quantity === result.item_quantity) {
          confirmAdd()
          return
        }
      } catch {
        // A lost reply can hide a successful add, just like an incomplete cart.
      }
      // Reconcile once. Only the shopper can start another write.
      const current = await cart.get().then(
        () => cart.getSummary(),
        () => undefined,
      )
      setMessage(
        current === undefined
          ? 'The cart could not be checked. Reload the page before adding again.'
          : 'The add could not be confirmed. Check the updated cart count before adding again.',
      )
    })
  }

  return { addItem, pending, adding: pending && lastAction === 'add', message: lastAction === 'add' ? message : '' }
}
