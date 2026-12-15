import Link from "next/link";
import { notFound } from "next/navigation";
import CartCard from "@/components/cart-card";
import { cartProduct } from "@/lib/cart-product";
import { getStorefront, getSwellContext } from "@/lib/swell";

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  if (!await getSwellContext()) return <p>Not connected to a store. Run swell app dev.</p>;
  const storefront = await getStorefront({ lazyCatalog: true });
  const product = await storefront.products.get((await params).slug);
  if (!product) notFound();

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-5 px-6 py-10">
      <Link href="/" prefetch={false} className="underline">Catalog</Link>
      <h1 className="text-3xl font-semibold">{product.name}</h1>
      <CartCard key={product.id} product={cartProduct(product)} />
    </main>
  );
}
