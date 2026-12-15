"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { CartSummary, StorefrontCartSeed } from "swell-js";
import { createClient, type StorefrontClient, type StorefrontConfig } from "swell-js/storefront";

type Snapshot = CartSummary | null | undefined;
const SwellContext = createContext<StorefrontClient | null>(null);
const CountContext = createContext<number | undefined>(undefined);

export function SwellProvider({ config, initialCart, children }: Readonly<{
  config: StorefrontConfig;
  initialCart?: StorefrontCartSeed;
  children: React.ReactNode;
}>) {
  const [client] = useState(() => createClient(config, { transport: { type: "swell-js-5" }, initialCart }));
  const [summary, setSummary] = useState<Snapshot>(initialCart?.cart);

  useEffect(() => {
    const current = () => setSummary(client.cart.getSummary());
    const unsubscribe = client.cart.subscribe(current);
    if (client.cart.getSummary() !== undefined) current();
    // The HTML count can still be visible on HTTP previews where the browser
    // cannot verify the seed. Retire that count when the document or cart changes.
    const invalidate = () => setSummary(undefined);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith("swell:cart-change:")) invalidate();
    };
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("storage", onStorage);
    };
  }, [client]);

  return (
    <SwellContext.Provider value={client}>
      <CountContext.Provider value={summary === undefined ? undefined : summary?.item_quantity ?? 0}>
        {children}
      </CountContext.Provider>
    </SwellContext.Provider>
  );
}

export function useSwell() {
  const client = useContext(SwellContext);
  if (!client) throw new Error("useSwell() needs SwellProvider");
  return client;
}

export function useCartCount() {
  return useContext(CountContext);
}
