import Link from "next/link";
import { notFound } from "next/navigation";
import CartBadge from "@/components/cart-badge";
import ProductDescription from "@/components/product-description";
import ProductForm from "@/components/product-form";
import SwellImage from "@/components/swell-image";
import { cartProduct } from "@/lib/cart-product";
import { getStorefront, getSwellContext } from "@/lib/swell";

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  if (!await getSwellContext()) {
    return <main className="page-shell"><Link href="/" prefetch={false}>Not connected to a store. Run swell app dev.</Link></main>;
  }
  const storefront = await getStorefront({ lazyCatalog: true });
  const product = await storefront.products.get((await params).slug);
  if (!product?.id) notFound();
  const images = product.images?.filter(image => image.file?.url) ?? [];

  return (
    <main className="page-shell">
      <nav className="product-nav" aria-label="Store">
        <Link prefetch={false} href="/"><span aria-hidden="true">←</span> Catalog</Link>
        <CartBadge />
      </nav>
      <article className="product-page">
        <div className="product-gallery">
          {images.length ? images.map((image, i) => (
            <SwellImage key={image.id ?? i} src={image.file?.url} name={product.name}
              alt={image.caption || product.name} width={i === 0 ? 520 : 320} eager={i === 0} />
          )) : <SwellImage name={product.name} alt="" width={520} />}
        </div>
        <div className="product-details">
          <h1 className={product.name.length > 40 ? "long-title" : undefined}>{product.name}</h1>
          <ProductForm key={product.id} product={cartProduct(product)} />
          {product.description && <ProductDescription html={product.description} />}
        </div>
      </article>
    </main>
  );
}
