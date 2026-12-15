"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Card from "@/components/card";
import { useCartCount, useSwell } from "@/components/swell-provider";
import type { cartProduct } from "@/lib/cart-product";

const button = "mt-3 rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-100 disabled:opacity-60";

export default function CartCard({ product }: { product: ReturnType<typeof cartProduct> }) {
  const { cart } = useSwell();
  const count = useCartCount();
  const [message, setMessage] = useState("");
  // The server-rendered form becomes actionable after its JS handlers attach.
  const [pending, setPending] = useState(true);
  const busy = useRef(false);
  const openedCheckout = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    setPending(false);
    const onRestore = (event: PageTransitionEvent) => {
      if (!event.persisted || !openedCheckout.current) return;
      busy.current = false;
      setPending(false);
      setMessage("");
      // Hosted checkout may have changed the cart while this document was frozen.
      void cart.get().catch(() => setMessage("The cart could not be loaded. Please try again."));
    };
    const invalidate = () => { revision.current++; };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith("swell:cart-change:")) invalidate();
    };
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onRestore);
    return () => {
      invalidate();
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onRestore);
    };
  }, [cart]);

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !product) return;
    const fields = new FormData(event.currentTarget);
    const quantity = Number(fields.get("quantity"));
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    const options = product.options.map(({ name }, i) => ({ name, value: String(fields.get(`option-${i}`)) }));
    busy.current = true;
    setPending(true);
    setMessage("");
    try {
      const result = await cart.addItem({ product_id: product.id, quantity, options });
      setMessage("errors" in result
        ? Object.values(result.errors).map((error) => error?.message).join(" ")
        : "Added to cart.");
    } catch {
      setMessage("Check your cart before trying again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function checkout() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    let navigating = false;
    const start = revision.current;
    try {
      const full = await cart.get();
      if (revision.current !== start) {
        setMessage("Your cart changed. Try checkout again.");
        return;
      }
      if (!full?.item_quantity || !full.items?.length || full.order_id || full.status === "converted") {
        setMessage("There are no items to check out.");
        return;
      }
      if (cart.getSummary()?.id !== full.id) {
        setMessage("Your cart changed. Try checkout again.");
        return;
      }
      const url = full.checkout_url && URL.canParse(full.checkout_url) ? new URL(full.checkout_url) : undefined;
      if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        setMessage("Checkout is unavailable. Please try again.");
        return;
      }
      window.location.assign(url.href);
      openedCheckout.current = true;
      navigating = true;
    } catch {
      setMessage("Checkout could not be opened. Please try again.");
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  return (
    <Card title="Use the cart" file="components/cart-card.tsx">
      <p className="font-medium">Cart <span data-cart-count>{count}</span></p>
      {product && (
        <form onSubmit={addItem} className="mt-3 grid gap-2">
          <p>{product.name}</p>
          {product.options.map(({ name, values }, i) => (
            <label key={name}>{name} <select className="rounded border" name={`option-${i}`}>
              {values.map((value) => <option key={value}>{value}</option>)}
            </select></label>
          ))}
          <label>Quantity <input className="w-16 rounded border px-1" name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label>
          <button className={button} disabled={pending} type="submit">Add to cart</button>
        </form>
      )}
      <button className={button} disabled={pending} onClick={checkout} type="button">Checkout</button>
      <p className="mt-2" role="status">{message}</p>
    </Card>
  );
}
