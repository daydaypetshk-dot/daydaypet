import type { Metadata } from "next";
import "./globals.css";
import "leaflet/dist/leaflet.css";

import AppProviders from "./providers";

export const metadata: Metadata = {
  title: "日日寵 尋寵地圖 - 一站式毛孩走失協尋與香港寵物指南平台",
  description: "日日寵 尋寵地圖 - 香港一站式毛孩走失協尋、街坊即時目擊回報及寵物生活指南平台",
  openGraph: {
    title: "日日寵 尋寵地圖 - 一站式毛孩走失協尋與香港寵物指南平台",
    description: "香港一站式毛孩走失協尋、街坊即時目擊回報及寵物生活指南平台",
    locale: "zh_HK",
    type: "website",
    siteName: "日日寵",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-HK" suppressHydrationWarning className="h-full antialiased">
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
