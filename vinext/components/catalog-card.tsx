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

  return (
    <>
      <Card title="Read the catalog" file="components/catalog-card.tsx">
        {!products ? (
          <p>The catalog could not be loaded. Please try again.</p>
        ) : products.count === 0 ? (
          <p>No products yet. Add one in the Swell dashboard to see it here.</p>
        ) : (
          <>
            <p>{products.count} {products.count === 1 ? "product" : "products"} in this store, read on the server.</p>
            <ul className="catalog-list">
              {products.results.map(product => {
                const slug = product.slug || product.id;
                if (!slug) return null;
                return (
                  <li key={slug}>
                    <Link prefetch={false} href={productUrl(slug)}>
                      <SwellImage src={product.images?.[0]?.file?.url} alt="" name={product.name} width={32} />
                      <span>{product.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
      <CartCard item={demoItem(products?.results ?? [])} />
    </>
  );
}
