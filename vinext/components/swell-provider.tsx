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

  // swell-js 5 records [time, nonce] under this key for cross-tab cart changes.
  const apiUrl = config.url?.replace(/\/+$/, "") ?? `https://${config.storeId}.swell.store`;
  const changeKey = "swell:cart-change:" + JSON.stringify([config.storeId, config.publicKey, apiUrl]);

  useEffect(() => {
    const current = () => setSummary(client.cart.getSummary());
    const unsubscribe = client.cart.subscribe(current);
    const snapshot = client.cart.getSummary();
    if (snapshot !== undefined) {
      setSummary(snapshot);
    } else {
      // The storage event may have arrived after the request started but before hydration.
      try {
        const saved = localStorage.getItem(changeKey);
        if (saved && JSON.parse(saved)[0] >= performance.timeOrigin) setSummary(undefined);
      } catch {
        // Storage is optional. Subsequent cart observations still update the count.
      }
    }
    // The HTML count can still be visible on HTTP previews where the browser
    // cannot verify the seed. Retire that count when the document or cart changes.
    const invalidate = () => setSummary(undefined);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === changeKey) invalidate();
    };
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("storage", onStorage);
    };
  }, [client, changeKey]);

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
