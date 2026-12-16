"use client";

import { useState } from "react";
import { useCartActivity, useSwell } from "@/components/swell-provider";

export function useAddToCart() {
  const { cart } = useSwell();
  const { pending, lastAction, run, confirmAdd, clearCount, count } = useCartActivity();
  const [failure, setFailure] = useState<{ message: string } | "unconfirmed">();

  function addItem(item: Parameters<typeof cart.addItem>[0]) {
    return run("add", async () => {
      setFailure(undefined);
      try {
        const result = await cart.addItem(item);
        if ("errors" in result) {
          const message = Object.values(result.errors).map((error) => error?.message).join(" ");
          setFailure({ message: message || "This item could not be added." });
          return;
        }
        const summary = cart.getSummary();
        if (summary?.item_quantity && summary.id === result.id && summary.item_quantity === result.item_quantity) {
          confirmAdd();
          return;
        }
      } catch {
        // A lost reply can hide a successful add, just like an incomplete cart.
      }
      // Reconcile once. Only the shopper can start another write.
      clearCount();
      await cart.get().catch(() => undefined);
      setFailure("unconfirmed");
    });
  }

  const message = failure === "unconfirmed"
    ? count === undefined
      ? "The cart could not be checked. Reload the page before adding again."
      : "The add could not be confirmed. Check the updated cart count before adding again."
    : failure?.message;
  return { addItem, pending, message: lastAction === "add" ? message : "" };
}
