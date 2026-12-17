import Link from "next/link";
import Card from "@/components/card";
import CartCard from "@/components/cart-card";
import SwellImage from "@/components/swell-image";
import { demoItem, productUrl } from "@/lib/cart-product";
import { getStorefront } from "@/lib/swell";

async function loadProducts() {
  const storefront = await getStorefront({ lazyCatalog: true });
  return storefront.products.list({ limit: 3, sort: "date_created desc" });
}

export default async function CatalogAndCart() {
  const products = await loadProducts().catch((error: unknown) => {
    console.error("Catalog lookup failed", error);
    return null;
  });

  const listed = (products?.results ?? []).flatMap(product => {
    const slug = product.slug || product.id;
    return slug ? [{ product, slug }] : [];
  });

  return (
    <>
      <Card title="Browse products" file="components/catalog-card.tsx">
        {!products ? (
          <p>The catalog could not be loaded. Please try again.</p>
        ) : products.count === 0 ? (
          <p>No products yet.</p>
        ) : (
          <>
            {listed.length < products.count && <p>Showing {listed.length} of {products.count} products.</p>}
            <ul className="catalog-list">
              {listed.map(({ product, slug }) => (
                <li key={slug}>
                  <Link prefetch={false} href={productUrl(slug)}>
                    <SwellImage src={product.images?.[0]?.file?.url} alt="" name={product.name} width={32} />
                    <span>{product.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <CartCard item={demoItem(products?.results ?? [])} />
    </>
  );
}
