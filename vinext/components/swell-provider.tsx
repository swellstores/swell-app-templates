"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { CartItemOptions, Product, StorefrontCartSeed } from "swell-js";
import { createClient, type StorefrontClient, type StorefrontConfig } from "swell-js/storefront";

type Action = { kind: "add"; id: string; label: string } | { kind: "checkout" };
type Notice = string | { unconfirmed: string };
type AddItem = (product: Pick<Product, "id" | "name">, quantity?: number, options?: CartItemOptions[]) => Promise<void>;

const SwellContext = createContext<StorefrontClient | null>(null);
const CartContext = createContext<{
  count?: number;
  confirmedAdds: number;
  pending: boolean;
  addingId?: string;
  message: string;
  addItem: AddItem;
  checkout: () => Promise<void>;
} | null>(null);

export function SwellProvider({ config, initialCart, children }: Readonly<{
  config: StorefrontConfig;
  initialCart?: StorefrontCartSeed;
  children: React.ReactNode;
}>) {
  const [client] = useState(() => createClient(config, { transport: { type: "swell-js-5" }, initialCart }));
  const { cart } = client;
  const [summary, setSummary] = useState(initialCart?.cart);
  const count = summary === undefined ? undefined : summary?.item_quantity ?? 0;
  const [ready, setReady] = useState(false);
  const [confirmedAdds, confirmAdd] = useReducer((n: number) => n + 1, 0);
  const [pending, setPending] = useState<Action>();
  const [notice, setNotice] = useState<Notice>("");
  const active = useRef<Action | null>(null);
  const revision = useRef(0);
  const navigating = useRef(false);
  const openedCheckout = useRef(false);
  const path = usePathname();

  function cancelCheckout() {
    if (navigating.current) window.stop();
    navigating.current = false;
    if (active.current?.kind === "checkout") {
      active.current = null;
      setPending(undefined);
    }
  }

  // Leaving the page cancels its checkout. An add belongs to the cart across pages.
  useLayoutEffect(() => {
    revision.current++;
    cancelCheckout();
  }, [path]);

  // swell-js 5 records [time, nonce] under this key for cross-tab cart changes.
  const apiUrl = config.url?.replace(/\/+$/, "") ?? `https://${config.storeId}.swell.store`;
  const changeKey = "swell:cart-change:" + JSON.stringify([config.storeId, config.publicKey, apiUrl]);

  useEffect(() => {
    setReady(true);
    const unsubscribe = cart.subscribe(() => setSummary(cart.getSummary()));
    const snapshot = cart.getSummary();
    if (snapshot !== undefined) {
      setSummary(snapshot);
    } else {
      // The cart may have changed between the server render and hydration.
      try {
        const saved = localStorage.getItem(changeKey);
        if (saved && JSON.parse(saved)[0] >= performance.timeOrigin) setSummary(undefined);
      } catch {
        // Storage is optional.
      }
    }
    const invalidate = () => {
      revision.current++;
      setSummary(undefined);
      setNotice(previous => typeof previous === "string" ? "" : previous);
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === changeKey) invalidate();
    };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      active.current = null;
      navigating.current = false;
      setPending(undefined);
      setNotice("");
      // Forward can revisit checkout without another click here.
      if (openedCheckout.current) {
        const start = ++revision.current;
        void cart.get().catch(() => {
          if (revision.current === start) setNotice("The cart could not be loaded. Please try again.");
        });
      }
    };
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", onStorage);
    };
  }, [cart, changeKey]);

  // Only lock the request. Stop can leave navigation pending in Firefox.
  async function run(action: Action, request: () => Promise<void>) {
    if (active.current) return;
    cancelCheckout();
    revision.current++;
    active.current = action;
    setPending(action);
    setNotice("");
    try {
      await request();
    } finally {
      if (active.current === action) {
        active.current = null;
        setPending(undefined);
      }
    }
  }

  const addItem: AddItem = async ({ id, name }, quantity = 1, options) => {
    if (!id) return;
    const values = options?.map(option => option.value).join(", ");
    const label = values ? `${name} (${values})` : name;
    const action: Action = { kind: "add", id, label };
    await run(action, async () => {
      const result = await cart.addItem({ product_id: id, quantity, options }).catch(() => undefined);
      if (active.current !== action) return;
      if (result && typeof result === "object" && "errors" in result) {
        const error = Object.values(result.errors ?? {}).map(field => field?.message).join(" ");
        setNotice(`${label} — ${error || "This item could not be added."}`);
        return;
      }
      const current = cart.getSummary();
      if (result && current?.item_quantity && current.id === result.id && current.item_quantity === result.item_quantity) {
        confirmAdd();
        return;
      }

      // A lost reply can hide a successful add. Read once and never replay the write.
      setSummary(undefined);
      await cart.get().catch(() => undefined);
      if (active.current === action) setNotice({ unconfirmed: label });
    });
  };

  function checkout() {
    const action: Action = { kind: "checkout" };
    return run(action, async () => {
      const start = revision.current;
      try {
        const full = await cart.get();
        if (active.current !== action) return;
        if (revision.current !== start) return setNotice("Your cart changed. Try checkout again.");
        if (full?.order_id || full?.status === "converted") return setNotice("This cart has already been checked out.");
        if (full === null || (full?.item_quantity === 0 && !full.items?.length)) return setNotice("Your cart is empty.");
        if (!full?.id || !full.item_quantity || !full.items?.length) {
          return setNotice("The cart could not be loaded. Please try again.");
        }
        if (cart.getSummary()?.id !== full.id) return setNotice("Your cart changed. Try checkout again.");
        const url = full.checkout_url && URL.canParse(full.checkout_url) ? new URL(full.checkout_url) : undefined;
        if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
          return setNotice("Checkout is unavailable. Please try again.");
        }
        window.location.assign(url.href);
        openedCheckout.current = true;
        navigating.current = true;
      } catch {
        if (active.current === action) setNotice("Checkout could not be opened. Please try again.");
      }
    });
  }

  function feedback() {
    if (pending?.kind === "checkout") return "Opening checkout…";
    if (pending?.kind === "add") return `Adding ${pending.label}…`;
    if (typeof notice === "string") return notice;
    const advice = count === undefined
      ? "The cart could not be checked. Reload the page before adding again."
      : "The add could not be confirmed. Check the updated cart count before adding again.";
    return `${notice.unconfirmed} — ${advice}`;
  }

  const value = {
    count, confirmedAdds, addItem, checkout,
    pending: !ready || Boolean(pending),
    addingId: pending?.kind === "add" ? pending.id : undefined,
    message: feedback(),
  };
  return (
    <SwellContext.Provider value={client}>
      <CartContext.Provider value={value}>{children}</CartContext.Provider>
    </SwellContext.Provider>
  );
}

export function useSwell() {
  const client = useContext(SwellContext);
  if (!client) throw new Error("useSwell() needs SwellProvider");
  return client;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart() needs SwellProvider");
  return cart;
}
