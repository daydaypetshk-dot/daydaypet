import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "leaflet/dist/leaflet.css";

import MobileInstallAndPushPrompts from "@/components/MobileInstallAndPushPrompts";
import AppProviders from "./providers";

export const metadata: Metadata = {
  title: "日日寵 DayDayPet｜香港 SOS 尋寵地圖・寵物指南・領養與市集",
  description: "香港一站式免費毛孩平台：1 分鐘生成 SOS 尋寵海報、209 個康文署公園與暫閉通告、24 小時急症獸醫、寵物友善商場守則、持牌酒店、領養牆與寵物市集。",
  manifest: "/manifest-main.webmanifest",
  appleWebApp: {
    capable: true,
    title: "日日寵",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "日日寵 DayDayPet｜香港 SOS 尋寵地圖・寵物指南・領養與市集",
    description: "1 分鐘免費整尋寵海報，查全港 520+ 公園、24 小時獸醫、寵物友善商場入場守則、持牌酒店與上門服務。",
    locale: "zh_HK",
    type: "website",
    siteName: "日日寵 DayDayPet",
    images: [{ url: "/logo.png", alt: "日日寵 DayDayPet" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "日日寵 DayDayPet｜香港 SOS 尋寵地圖・寵物指南",
    description: "1 分鐘免費整尋寵海報，查全港 520+ 公園、24 小時獸醫、寵物友善商場入場守則、持牌酒店與上門服務。",
    images: ["/logo.png"],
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
        <AppProviders>
          {children}
          <MobileInstallAndPushPrompts />
        </AppProviders>
        <Analytics />
      </body>
    </html>
  );
}
