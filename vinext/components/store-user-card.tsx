import { SwellError } from "@swell/apps-sdk";
import Card from "@/components/card";
import { getBackend, getSwellContext } from "@/lib/swell";

export default async function StoreUserCard() {
  const context = await getSwellContext();
  const storeUser = context?.storeUser;
  let name: string | undefined;
  let message = "";

  // Identity comes from Swell's request context. The optional Backend read below
  // uses the app's permissions and cannot change whether the viewer is a store user.
  if (storeUser) {
    try {
      const backend = await getBackend();
      const user = await backend.get<{ name?: string }>(`/:users/${encodeURIComponent(storeUser.userId)}`, { fields: "name" });
      name = user?.name;
    } catch (error) {
      if (error instanceof SwellError && error.status === 403) {
        message = "This app has no permission to read your name.";
      } else {
        console.error("Store user name lookup failed", error);
        message = "Your name could not be loaded. Please try again.";
      }
    }
  }

  return (
    <Card title="Dashboard user" file="components/store-user-card.tsx">
      {storeUser ? (
        <p>
          Signed in as <span className="font-medium text-slate-950">{name || "a store user"}</span>.
          {message && ` ${message}`}
        </p>
      ) : context?.storefrontId ? (
        <p>You’re browsing as a shopper. In the dashboard, this card shows the signed-in user.</p>
      ) : (
        <>
          <p>You’re browsing as a visitor.</p>
          <p className="mt-2">
            Preview a dashboard user with{" "}
            <code className="whitespace-nowrap rounded bg-slate-900/5 px-1.5 py-0.5 text-[0.85em]">swell app dev --store-user</code>.
          </p>
        </>
      )}
    </Card>
  );
}
