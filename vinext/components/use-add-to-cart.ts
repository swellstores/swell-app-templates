"use client";

import { useEffect, useState } from "react";
import { useCartActivity, useSwell } from "@/components/swell-provider";

export function useAddToCart() {
  const { cart } = useSwell();
  const { pending, lastAction, run, confirmAdd } = useCartActivity();
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (message !== "Added to cart.") return;
    const timer = window.setTimeout(() => setMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  function addItem(item: Parameters<typeof cart.addItem>[0]) {
    return run("add", async () => {
      setMessage("");
      try {
        const result = await cart.addItem(item);
        if ("errors" in result) {
          setMessage(Object.values(result.errors).map((error) => error?.message).join(" ") || "This item could not be added.");
          return;
        }
        confirmAdd();
        setMessage("Added to cart.");
      } catch {
        // A lost response can hide a successful add. Reconcile once, never replay the write.
        try {
          await cart.get();
          setMessage("The add could not be confirmed. Check the updated cart count before adding again.");
        } catch {
          setMessage("The cart could not be checked. Reload the page before adding again.");
        }
      }
    });
  }

  return { addItem, pending, message: lastAction === "add" ? message : "" };
}
