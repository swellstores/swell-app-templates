"use client";

import Link from "next/link";
import Card from "@/components/card";
import CartBadge from "@/components/cart-badge";
import { useCartCount } from "@/components/swell-provider";
import { useAddToCart } from "@/components/use-add-to-cart";
import type { DemoItem } from "@/lib/cart-product";

export default function CartCard({ item }: { item?: DemoItem }) {
  const { addItem, pending, message } = useAddToCart();
  const count = useCartCount();
  const showsEmptyCart = !item && count === 0;
  return (
    <Card title="Try the cart" file="components/cart-card.tsx" action={<CartBadge showsEmptyCart={showsEmptyCart} />}>
      {item ? (
        <>
          <p>{item.name}</p>
          {item.choicesUrl ? (
            <Link className="demo-link" prefetch={false} href={item.choicesUrl}>Choose options →</Link>
          ) : (
            <button className="demo-add" type="button" disabled={pending} onClick={(event) => {
              if (event.detail <= 1) void addItem({ product_id: item.id, quantity: 1 });
            }}>
              Add to cart
            </button>
          )}
        </>
      ) : (
        <p>{showsEmptyCart ? "Your cart is empty." : "No products available to add."}</p>
      )}
      <p className="cart-feedback" role="status">{message}</p>
    </Card>
  );
}
