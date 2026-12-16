"use client";

import { createContext, useContext, useEffect, useReducer, useRef, useState } from "react";
import type { CartSummary, StorefrontCartSeed } from "swell-js";
import { createClient, type StorefrontClient, type StorefrontConfig } from "swell-js/storefront";

type Snapshot = CartSummary | null | undefined;
const SwellContext = createContext<StorefrontClient | null>(null);
type Action = "add" | "checkout";

const CartActivity = createContext<{
  count?: number;
  confirmedAdds: number;
  confirmAdd: () => void;
  clearCount: () => void;
  pending: boolean;
  lastAction?: Action;
  run: (kind: Action, action: () => Promise<void>) => Promise<void>;
} | null>(null);

export function SwellProvider({ config, initialCart, children }: Readonly<{
  config: StorefrontConfig;
  initialCart?: StorefrontCartSeed;
  children: React.ReactNode;
}>) {
  const [client] = useState(() => createClient(config, { transport: { type: "swell-js-5" }, initialCart }));
  const [summary, setSummary] = useState<Snapshot>(initialCart?.cart);

  const [confirmedAdds, confirmAdd] = useReducer((total: number) => total + 1, 0);

  // Add and checkout share one lock, including the time before hydration.
  const [pending, setPending] = useState(true);
  const [lastAction, setLastAction] = useState<Action>();
  const active = useRef<symbol | null>(null);

  async function run(kind: Action, action: () => Promise<void>) {
    if (active.current) return;
    const token = Symbol();
    active.current = token;
    setLastAction(kind);
    setPending(true);
    try {
      await action();
    } finally {
      if (active.current === token) {
        active.current = null;
        setPending(false);
      }
    }
  }

  // swell-js 5 records [time, nonce] under this key for cross-tab cart changes.
  const apiUrl = config.url?.replace(/\/+$/, "") ?? `https://${config.storeId}.swell.store`;
  const changeKey = "swell:cart-change:" + JSON.stringify([config.storeId, config.publicKey, apiUrl]);

  useEffect(() => {
    setPending(false);
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        active.current = null;
        setPending(false);
      }
    };
    window.addEventListener("pageshow", onRestore);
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
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("storage", onStorage);
    };
  }, [client, changeKey]);

  const count = summary === undefined ? undefined : summary?.item_quantity ?? 0;
  return (
    <SwellContext.Provider value={client}>
      <CartActivity.Provider value={{ count, confirmedAdds, confirmAdd, clearCount: () => setSummary(undefined), pending, lastAction, run }}>
        {children}
      </CartActivity.Provider>
    </SwellContext.Provider>
  );
}

export function useSwell() {
  const client = useContext(SwellContext);
  if (!client) throw new Error("useSwell() needs SwellProvider");
  return client;
}

export function useCartCount() {
  return useContext(CartActivity)?.count;
}

export function useCartActivity() {
  const activity = useContext(CartActivity);
  if (!activity) throw new Error("useCartActivity() needs SwellProvider");
  return activity;
}
