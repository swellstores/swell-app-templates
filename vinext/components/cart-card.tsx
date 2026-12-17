"use client";

import Link from "next/link";
import Card from "@/components/card";
import CartBadge from "@/components/cart-badge";
import { useCart } from "@/components/swell-provider";
import type { DemoItem } from "@/lib/cart-product";

export default function CartCard({ item }: { item?: DemoItem }) {
  const { addItem, count, pending, addingId, message } = useCart();
  return (
    <Card title="Try the cart" file="components/cart-card.tsx" action={<CartBadge />}>
      {item ? (
        <>
          <p>{item.name}</p>
          {item.choicesUrl ? (
            <Link className="demo-link" prefetch={false} href={item.choicesUrl}>Choose options →</Link>
          ) : (
            <button className="demo-add" type="button" disabled={pending} onClick={(event) => {
              if (event.detail <= 1) void addItem(item);
            }}>
              {addingId === item.id ? "Adding…" : "Add to cart"}
            </button>
          )}
        </>
      ) : (
        !message && <p>{count === 0 ? "Your cart is empty." : "No products available to add."}</p>
      )}
    </Card>
  );
}
