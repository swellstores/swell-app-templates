"use client";

import Link from "next/link";
import Card from "@/components/card";
import CartBadge from "@/components/cart-badge";
import { useAddToCart } from "@/components/use-add-to-cart";
import type { DemoItem } from "@/lib/cart-product";

export default function CartCard({ item }: { item?: DemoItem }) {
  const { addItem, pending, message } = useAddToCart();
  return (
    <Card title="Use the cart" file="components/cart-card.tsx" action={<CartBadge />}>
      {item && (item.choicesUrl ? (
        <>
          <p>{item.name}</p>
          <Link className="demo-link" prefetch={false} href={item.choicesUrl}>Choose options →</Link>
        </>
      ) : (
        <>
          <p>Add one <strong className="font-medium text-slate-950">{item.name}</strong></p>
          <button className="demo-add" type="button" disabled={pending} onClick={() => addItem({ product_id: item.id, quantity: 1 })}>
            Add to cart
          </button>
        </>
      ))}
      <p className="cart-feedback" role="status">{message}</p>
    </Card>
  );
}
