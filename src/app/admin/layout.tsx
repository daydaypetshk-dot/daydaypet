import type { Metadata } from "next";
import type { ReactNode } from "react";

import AdminNav from "./AdminNav";

export const metadata: Metadata = {
  title: "日日寵後台｜管理員控制中心",
  manifest: "/manifest-admin.webmanifest",
  appleWebApp: {
    capable: true,
    title: "日日寵後台",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icon-admin-192.png?v=1", sizes: "192x192", type: "image/png" },
      { url: "/icon-admin-512.png?v=1", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon-admin.png?v=1", sizes: "180x180", type: "image/png" }],
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100svh] bg-gradient-to-b from-slate-50 to-white">
      <AdminNav />
      {children}
    </div>
  );
}
