"use client";

import Link from "next/link";

import { useSiteLogo } from "@/lib/site-logo/client";

type Props = {
  activeNav?: "sos" | "life" | "services" | "adopt" | "shop" | "articles" | "none";
};

export default function UnifiedSiteHeader({ activeNav = "none" }: Props) {
  const { effectiveLogoUrl } = useSiteLogo();

  const desktopTabClass = (key: NonNullable<Props["activeNav"]>) =>
    [
      "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-center text-sm font-black transition",
      activeNav === key
        ? "bg-orange-500 text-white shadow"
        : "bg-transparent text-slate-700 hover:bg-white/80",
    ].join(" ");

  const mobileTabClass = (key: NonNullable<Props["activeNav"]>) =>
    [
      "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full px-1.5 py-2 text-xs font-bold shadow-sm transition",
      activeNav === key
        ? "bg-orange-500 text-white"
        : "bg-slate-100 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200/80",
    ].join(" ");

  return (
    <header className="sticky top-0 z-30 border-b border-gray-100 bg-white">
      {/* Desktop Header (>=1280px) */}
      <div className="relative hidden h-28 w-full items-center justify-between px-6 xl:flex">
        <Link href="/" className="flex shrink-0 items-center justify-start">
          <img
            key={effectiveLogoUrl}
            src={effectiveLogoUrl}
            alt="日日寵 DayDayPet"
            className="h-24 w-auto object-contain"
            loading="eager"
          />
        </Link>

        <div className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1">
            <Link href="/?mode=sos" className={desktopTabClass("sos")}>
              🚨 走失尋寵地圖
            </Link>
            <Link href="/?mode=life" className={desktopTabClass("life")}>
              🐾 寵物指南地圖
            </Link>
            <Link href="/services" className={desktopTabClass("services")}>
              🚗 保險・Call車・上門
            </Link>
            <Link href="/adopt" className={desktopTabClass("adopt")}>
              ❤️ 寵物領養
            </Link>
            <Link href="/shop" className={desktopTabClass("shop")}>
              🛍️ 寵物市集
            </Link>
            <Link href="/articles" className={desktopTabClass("articles")}>
              📚 寵物小知識
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/merchant"
            className="rounded-2xl bg-orange-500 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-orange-600"
          >
            🏪 商戶入駐
          </Link>
        </div>
      </div>

      {/* Mobile & Tablet Header (<1280px) */}
      <div className="flex w-full flex-col gap-2 px-3 py-2 sm:px-5 xl:hidden">
        <div className="flex w-full items-center justify-between">
          <Link href="/" className="flex shrink-0 items-center">
            <img
              key={`m-${effectiveLogoUrl}`}
              src={effectiveLogoUrl}
              alt="日日寵 DayDayPet"
              className="h-12 w-auto object-contain"
              loading="eager"
            />
          </Link>
          <Link
            href="/merchant"
            className="rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-black text-white shadow-sm hover:bg-orange-600"
          >
            🏪 商戶入駐
          </Link>
        </div>

        <div className="grid w-full grid-cols-3 gap-1.5 sm:grid-cols-6">
          <Link href="/?mode=sos" className={mobileTabClass("sos")}>
            <span className="sm:hidden">🚨 尋寵</span>
            <span className="hidden sm:inline">🚨 走失尋寵</span>
          </Link>
          <Link href="/?mode=life" className={mobileTabClass("life")}>
            <span className="sm:hidden">🐾 地圖</span>
            <span className="hidden sm:inline">🐾 寵物指南</span>
          </Link>
          <Link href="/services" className={mobileTabClass("services")}>
            <span className="sm:hidden">🚗 上門</span>
            <span className="hidden sm:inline">🚗 保險・上門</span>
          </Link>
          <Link href="/adopt" className={mobileTabClass("adopt")}>
            <span className="sm:hidden">❤️ 領養</span>
            <span className="hidden sm:inline">❤️ 寵物領養</span>
          </Link>
          <Link href="/shop" className={mobileTabClass("shop")}>
            <span className="sm:hidden">🛍️ 市集</span>
            <span className="hidden sm:inline">🛍️ 寵物市集</span>
          </Link>
          <Link href="/articles" className={mobileTabClass("articles")}>
            <span className="sm:hidden">📚 小知識</span>
            <span className="hidden sm:inline">📚 寵物小知識</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
