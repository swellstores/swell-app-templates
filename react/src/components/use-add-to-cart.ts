import { useCartActivity, useSwell } from '../swell'

export function useAddToCart(product?: { id?: string; name: string }) {
  const { cart } = useSwell()
  const { pending, lastAction, run, reconcileAdd } = useCartActivity()
  const current = lastAction?.kind === 'add' && lastAction.id === product?.id ? lastAction : undefined

  function addItem(item: Pick<Parameters<typeof cart.addItem>[0], 'quantity' | 'options'>) {
    if (!product?.id) return
    const { id, name } = product
    return run({ kind: 'add', id, name }, async () => {
      try {
        const result = await cart.addItem({ product_id: id, ...item })
        if ('errors' in result) {
          return (
            Object.values(result.errors)
              .map((error) => error?.message)
              .join(' ') || 'This item could not be added.'
          )
        }
        const summary = cart.getSummary()
        if (summary?.item_quantity && summary.id === result.id && summary.item_quantity === result.item_quantity) {
          return
        }
      } catch {
        // A lost reply can hide a successful add, just like an incomplete cart.
      }
      // Reconcile once. Only the shopper can start another write.
      return reconcileAdd()
    })
  }

  return { addItem, pending, adding: pending && Boolean(current), message: current?.message }
}
