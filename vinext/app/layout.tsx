import type { Metadata } from "next";
import { SwellProvider } from "@/components/swell-provider";
import { getStorefrontCartSeed } from "@swell/apps-sdk";
import { getPublicConfig, getSwellContext } from "@/lib/swell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Swell app",
  description: "A Swell app built with vinext",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [config, context] = await Promise.all([getPublicConfig(), getSwellContext()]);

  return (
    <html lang="en">
      <body>
        {context && config ? (
          <SwellProvider
            key={JSON.stringify([config, context.environmentId])}
            config={config}
            initialCart={getStorefrontCartSeed(context)}
          >
            {children}
          </SwellProvider>
        ) : children}
      </body>
    </html>
  );
}
