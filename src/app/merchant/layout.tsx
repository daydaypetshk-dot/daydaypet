import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "日日寵商戶｜商戶管理中心",
  manifest: "/manifest-merchant.webmanifest",
  appleWebApp: {
    capable: true,
    title: "日日寵商戶",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icon-merchant-192.png?v=1", sizes: "192x192", type: "image/png" },
      { url: "/icon-merchant-512.png?v=1", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon-merchant.png?v=1", sizes: "180x180", type: "image/png" }],
  },
};

export default function MerchantLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
