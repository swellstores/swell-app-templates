import type { Product, ResultsResponse } from 'swell-js'
import { catalogOptions, useLoadOnce, useSwell } from '../swell'
import { demoItem, productUrl } from '../cart-product'
import Card from './card'
import CartCard from './cart-card'
import StoreLink from './store-link'
import SwellImage from './swell-image'

export default function CatalogAndCart() {
  const swell = useSwell()
  const result = useLoadOnce(() =>
    swell.request<ResultsResponse<Product>>(
      'get',
      '/products',
      undefined,
      { limit: 3, sort: 'date_created desc' },
      catalogOptions,
    ),
  )
  const products = result && 'data' in result ? result.data : null
  const listed = (products?.results ?? []).flatMap((product) => {
    const slug = product.slug || product.id
    return slug ? [{ product, slug }] : []
  })

  return (
    <>
      <Card title="Browse products" file="src/components/catalog-card.tsx">
        {!result ? (
          <p role="status">Loading products…</p>
        ) : !products?.results ? (
          <>
            <p>The catalog could not be loaded.</p>
            <button type="button" className="primary" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        ) : !listed.length ? (
          <p>No products yet. Add one in the Swell dashboard to see it here.</p>
        ) : (
          <>
            {listed.length < products.count && (
              <p>
                Showing {listed.length} of {products.count} products.
              </p>
            )}
            <ul className="catalog-list">
              {listed.map(({ product, slug }) => (
                <li key={slug}>
                  <StoreLink href={productUrl(slug)}>
                    <SwellImage src={product.images?.[0]?.file?.url} name={product.name} alt="" width={36} />
                    <span>{product.name}</span>
                  </StoreLink>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <CartCard loading={!result} item={demoItem(products?.results ?? [])} />
    </>
  )
}
