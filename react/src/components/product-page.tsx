import type { Product } from 'swell-js'
import { cartProduct } from '../cart-product'
import { catalogOptions, useLoadOnce, useSwell } from '../swell'
import CartBadge from './cart-badge'
import ProductDescription from './product-description'
import ProductForm from './product-form'
import StoreLink from './store-link'
import SwellImage from './swell-image'

export default function ProductPage({ slug }: { slug: string }) {
  const swell = useSwell()
  const result = useLoadOnce(() => swell.request<Product | null>('get', '/products', slug, undefined, catalogOptions))
  const product = result && 'data' in result ? result.data : null
  const images = product?.images?.filter((image) => image.file?.url) ?? []

  return (
    <>
      <title>{`${product?.name || 'Product'} · Swell app`}</title>
      <nav className="product-nav" aria-label="Store">
        <StoreLink href="/">
          <span aria-hidden="true">←</span> Catalog
        </StoreLink>
        <CartBadge productId={product?.id} />
      </nav>
      {!result ? (
        <p role="status">Loading product…</p>
      ) : 'failed' in result ? (
        <div role="alert">
          <h1>This product could not be loaded.</h1>
          <button type="button" className="primary" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      ) : !product?.id ? (
        <h1>Product not found.</h1>
      ) : (
        <article className="product-page">
          <div className="product-gallery">
            {images.length ? (
              images.map((image, i) => (
                <SwellImage
                  key={image.id ?? i}
                  src={image.file?.url}
                  name={product.name}
                  alt={image.caption || product.name}
                  width={i === 0 ? 520 : 320}
                  eager={i === 0}
                />
              ))
            ) : (
              <SwellImage name={product.name} alt="" width={520} />
            )}
          </div>
          <div className="product-details">
            <h1 className={product.name.length > 40 ? 'long-title' : undefined}>{product.name}</h1>
            <ProductForm product={cartProduct(product)} />
            {product.description && <ProductDescription html={product.description} />}
          </div>
        </article>
      )}
    </>
  )
}
