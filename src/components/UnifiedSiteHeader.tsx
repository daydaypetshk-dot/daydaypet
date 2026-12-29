"use client";

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useSiteLogo } from "@/lib/site-logo/client";
import { supabaseBrowser } from "@/lib/supabase/browser";

type NavKey = "sos" | "life" | "services" | "adopt" | "shop" | "articles" | "none";

type Props = {
  activeNav?: NavKey;
};

const ACTIVE_BG: Record<Exclude<NavKey, "none">, string> = {
  sos: "bg-red-600 text-white shadow",
  life: "bg-emerald-600 text-white shadow",
  services: "bg-sky-600 text-white shadow",
  adopt: "bg-rose-600 text-white shadow",
  shop: "bg-orange-500 text-white shadow",
  articles: "bg-emerald-600 text-white shadow",
};

export default function UnifiedSiteHeader({ activeNav = "none" }: Props) {
  const { effectiveLogoUrl } = useSiteLogo();
  const [user, setUser] = useState<User | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [desktopMoreMenuOpen, setDesktopMoreMenuOpen] = useState(false);
  const [pushLabel, setPushLabel] = useState("全港守護中");
  const [pmUnreadCount, setPmUnreadCount] = useState(0);
  const [pmToast, setPmToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    let prevUnread = -1;
    const pollPmUnread = async () => {
      try {
        const { data: sd } = await supabase.auth.getSession();
        const token = sd?.session?.access_token;
        if (!token) return;
        const r = await fetch("/api/pm/conversations", {
          cache: "no-store",
          credentials: "include",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) return;
        const j = (await r.json().catch(() => null)) as { ok?: boolean; totalUnread?: number } | null;
        if (!active || !j?.ok) return;
        const nextUnread = Number(j.totalUnread || 0);
        if (prevUnread >= 0 && nextUnread > prevUnread) {
          setPmToast("💬 你收到新站內訊息！點擊立即查看");
          window.setTimeout(() => {
            if (active) setPmToast(null);
          }, 6000);
        }
        prevUnread = nextUnread;
        setPmUnreadCount(nextUnread);
      } catch {}
    };

    supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user ?? null);
      if (active && data.user) void pollPmUnread();
    });
    const pollInterval = window.setInterval(() => {
      if (active) void pollPmUnread();
    }, 25_000);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });

    if (typeof window !== "undefined" && "Notification" in window) {
      if (window.Notification.permission === "granted") {
        setPushLabel("全港守護中");
      } else if (window.Notification.permission === "denied") {
        setPushLabel("通知已關閉");
      } else {
        setPushLabel("開啟通知");
      }
    }

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      subscription.unsubscribe();
    };
  }, []);

  const handleNotificationClick = async () => {
    if (typeof window === "undefined") return;
    const notifApi = (window as unknown as { Notification?: typeof Notification }).Notification;
    if (!notifApi) {
      window.location.assign("/?mode=sos");
      return;
    }
    if (notifApi.permission === "default") {
      try {
        const res = await notifApi.requestPermission();
        setPushLabel(res === "granted" ? "通知：已開啟" : "通知：已關閉");
      } catch {
        window.location.assign("/?mode=sos");
      }
      return;
    }
    window.location.assign("/?mode=sos");
  };

  const handleSignOut = async () => {
    const supabase = supabaseBrowser();
    await supabase.auth.signOut();
    setAccountMenuOpen(false);
    setUser(null);
  };

  const currentUserLabel =
    String(
      (user?.user_metadata as Record<string, unknown> | undefined)?.full_name ||
        (user?.user_metadata as Record<string, unknown> | undefined)?.name ||
        user?.email?.split("@")[0] ||
        "會員",
    ).trim() || "會員";
  const currentUserAvatar = String(
    (user?.user_metadata as Record<string, unknown> | undefined)?.avatar_url ||
      (user?.user_metadata as Record<string, unknown> | undefined)?.picture ||
      "",
  ).trim();

  const desktopTabClass = (key: Exclude<NavKey, "none">) =>
    [
      "whitespace-nowrap rounded-2xl px-2.5 py-2 text-center text-[13px] font-black transition 2xl:px-3.5 2xl:py-2.5 2xl:text-sm",
      activeNav === key
        ? ACTIVE_BG[key]
        : "bg-transparent text-slate-700 hover:bg-white/80",
    ].join(" ");

  const mobileTabClass = (key: Exclude<NavKey, "none">) =>
    [
      "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full px-2 py-2 text-xs font-bold shadow-sm transition",
      activeNav === key
        ? ACTIVE_BG[key]
        : "bg-slate-100 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200/80",
    ].join(" ");

  return (
    <header className="sticky top-0 z-40 border-b border-gray-100 bg-white">
      {/* 電腦版 Header (>=1280px)：與主頁完全一致嘅單行三欄佈局，1536px 以下自動收合次要選單至「更多」 */}
      <div className="hidden h-24 w-full items-center justify-between gap-4 px-5 xl:flex 2xl:h-28 2xl:gap-6 2xl:px-6">
        <Link href="/" className="flex shrink-0 items-center justify-start">
          <img
            key={effectiveLogoUrl}
            src={effectiveLogoUrl}
            alt="日日寵"
            className="h-16 w-auto object-contain 2xl:h-20"
            loading="eager"
          />
        </Link>

        <div className="ml-2 flex min-w-0 flex-1 items-center justify-center">
          <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1">
            <Link href="/?mode=sos" className={desktopTabClass("sos")}>
              🚨 走失尋寵地圖
            </Link>
            <Link href="/?mode=life" className={desktopTabClass("life")}>
              🐾 寵物指南地圖
            </Link>
            <Link href="/services" className={desktopTabClass("services")}>
              🚗 保險/Call車/上門/網店
            </Link>
            <Link href="/adopt" className={desktopTabClass("adopt")}>
              ❤️ 寵物領養
            </Link>
            <Link
              href="/shop"
              className={["hidden 2xl:inline-flex", desktopTabClass("shop")].join(" ")}
            >
              🛍️ 寵物市集
            </Link>
            <Link
              href="/articles"
              className={["hidden 2xl:inline-flex", desktopTabClass("articles")].join(" ")}
            >
              📚 寵物小知識
            </Link>

            <div className="relative 2xl:hidden">
              <button
                type="button"
                onClick={() => setDesktopMoreMenuOpen((prev) => !prev)}
                aria-expanded={desktopMoreMenuOpen}
                className={[
                  "whitespace-nowrap rounded-2xl px-3 py-2 text-center text-[13px] font-black transition",
                  activeNav === "shop" || activeNav === "articles"
                    ? "bg-slate-900 text-white shadow"
                    : "bg-transparent text-slate-700 hover:bg-white/80",
                ].join(" ")}
              >
                ⋯ 更多 ▾
              </button>
              {desktopMoreMenuOpen ? (
                <div className="absolute right-0 top-12 z-[1500] w-44 overflow-hidden rounded-2xl bg-white py-1 shadow-2xl ring-1 ring-black/10">
                  <Link
                    href="/shop"
                    onClick={() => setDesktopMoreMenuOpen(false)}
                    className="block px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    🛍️ 寵物市集
                  </Link>
                  <Link
                    href="/articles"
                    onClick={() => setDesktopMoreMenuOpen(false)}
                    className="block px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    📚 寵物小知識
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 2xl:gap-3">
          <button
            type="button"
            onClick={() => void handleNotificationClick()}
            className="relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-slate-100 px-3 py-2.5 text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
          >
            <span className="text-base">🔔</span>
            <span className="text-xs font-black">{pushLabel}</span>
            {pmUnreadCount > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-black text-white shadow">
                {pmUnreadCount > 99 ? "99+" : pmUnreadCount}
              </span>
            ) : null}
          </button>

          <Link
            href="/merchant"
            className="shrink-0 whitespace-nowrap rounded-2xl bg-amber-50 px-3 py-2.5 text-sm font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
          >
            🏪 商戶入駐
          </Link>

          {!user ? (
            <Link
              href="/?mode=sos&login=1"
              className="shrink-0 whitespace-nowrap rounded-2xl bg-slate-900 px-3.5 py-2.5 text-sm font-black text-white shadow-sm ring-1 ring-slate-900/10 hover:bg-slate-800"
              aria-label="登入或註冊"
            >
              👤 登入
            </Link>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="relative flex items-center gap-2 rounded-2xl bg-slate-100 px-2.5 py-2 text-sm font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                {pmUnreadCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-black text-white shadow">
                    {pmUnreadCount > 99 ? "99+" : pmUnreadCount}
                  </span>
                ) : null}
                {currentUserAvatar ? (
                  <img
                    src={currentUserAvatar}
                    alt={currentUserLabel}
                    className="h-8 w-8 rounded-full object-cover ring-2 ring-white"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-black text-slate-700">
                    {currentUserLabel.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="max-w-[96px] truncate text-xs font-black text-slate-800">
                  {currentUserLabel}
                </span>
              </button>
              {accountMenuOpen ? (
                <div className="absolute right-0 top-12 z-[1500] max-h-[calc(100svh-84px)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <div className="text-xs font-black text-slate-900">{currentUserLabel}</div>
                    <div className="mt-1 truncate text-[11px] font-semibold text-slate-500">
                      {user.email || "已登入會員"}
                    </div>
                  </div>
                  <Link
                    href="/messages"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex w-full items-center justify-between border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-sky-800 hover:bg-sky-50/70"
                  >
                    <span>💬 站內訊息</span>
                    {pmUnreadCount > 0 ? (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-black text-white">
                        {pmUnreadCount}
                      </span>
                    ) : null}
                  </Link>
                  <Link
                    href="/?mode=sos"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                  >
                    🪪 我的毛孩護照
                  </Link>
                  <Link
                    href="/?mode=sos&my_sos=1"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    🐾 我的尋寵報料
                  </Link>
                  <Link
                    href="/adopt?tab=mine"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-rose-800 hover:bg-rose-50/70"
                  >
                    ❤️ 我的領養帖
                  </Link>
                  <Link
                    href="/shop?tab=secondhand&mine=1"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                  >
                    ♻️ 我的二手帖
                  </Link>
                  <Link
                    href="/coupons"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    🎟️ 我的優惠券
                  </Link>
                  <Link
                    href="/profile"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    👤 帳戶設定
                  </Link>
                  <Link
                    href="/merchant"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-amber-800 hover:bg-amber-50/70"
                  >
                    🏪 商戶管理中心
                  </Link>
                  <Link
                    href="/auth/reset-password"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-700 hover:bg-slate-50"
                  >
                    🔑 設定／更改密碼
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                  >
                    🚪 登出帳號
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* 手機及平板版 Header (<1280px)：精簡高度，與主頁一致 */}
      <div className="flex w-full flex-col gap-1.5 px-3 py-1.5 sm:px-5 xl:hidden">
        <div className="flex w-full items-center justify-between">
          <Link href="/" className="flex shrink-0 items-center justify-start">
            <img
              key={`m-${effectiveLogoUrl}`}
              src={effectiveLogoUrl}
              alt="日日寵"
              className="h-10 w-auto object-contain"
              loading="eager"
            />
          </Link>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleNotificationClick()}
              className="relative inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-2xl bg-slate-100 px-2.5 text-xs font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              aria-label="開啟通知"
            >
              <span className="text-sm">🔔</span>
              <span>通知</span>
              {pmUnreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white">
                  {pmUnreadCount > 99 ? "99+" : pmUnreadCount}
                </span>
              ) : null}
            </button>

            <Link
              href="/merchant"
              className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-2xl bg-amber-50 px-2.5 text-xs font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
            >
              <span>🏪</span>
              <span>商戶</span>
            </Link>

            {!user ? (
              <Link
                href="/?mode=sos&login=1"
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-2xl bg-slate-900 px-2.5 text-xs font-black text-white shadow-sm ring-1 ring-slate-900/10"
                aria-label="登入或註冊"
              >
                <span>👤</span>
                <span>登入</span>
              </Link>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="relative flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-slate-100 px-2 text-xs font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
                >
                  {pmUnreadCount > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white">
                      {pmUnreadCount > 99 ? "99+" : pmUnreadCount}
                    </span>
                  ) : null}
                  {currentUserAvatar ? (
                    <img
                      src={currentUserAvatar}
                      alt={currentUserLabel}
                      className="h-6 w-6 rounded-full object-cover ring-2 ring-white"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-black text-slate-700">
                      {currentUserLabel.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <span>我的</span>
                </button>
                {accountMenuOpen ? (
                  <div className="absolute right-0 top-12 z-[1500] max-h-[calc(100svh-80px)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
                    <div className="border-b border-slate-100 px-4 py-3">
                      <div className="text-xs font-black text-slate-900">{currentUserLabel}</div>
                      <div className="mt-1 truncate text-[11px] font-semibold text-slate-500">
                        {user.email || "已登入會員"}
                      </div>
                    </div>
                    <Link
                      href="/messages"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex w-full items-center justify-between border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-sky-800 hover:bg-sky-50/70"
                    >
                      <span>💬 站內訊息</span>
                      {pmUnreadCount > 0 ? (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-black text-white">
                          {pmUnreadCount}
                        </span>
                      ) : null}
                    </Link>
                    <Link
                      href="/?mode=sos"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                    >
                      🪪 我的毛孩護照
                    </Link>
                    <Link
                      href="/?mode=sos&my_sos=1"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                    >
                      🐾 我的尋寵報料
                    </Link>
                    <Link
                      href="/adopt?tab=mine"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-rose-800 hover:bg-rose-50/70"
                    >
                      ❤️ 我的領養帖
                    </Link>
                    <Link
                      href="/shop?tab=secondhand&mine=1"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                    >
                      ♻️ 我的二手帖
                    </Link>
                    <Link
                      href="/coupons"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                    >
                      🎟️ 我的優惠券
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-800 hover:bg-slate-50"
                    >
                      👤 帳戶設定
                    </Link>
                    <Link
                      href="/merchant"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-amber-800 hover:bg-amber-50/70"
                    >
                      🏪 商戶管理中心
                    </Link>
                    <Link
                      href="/auth/reset-password"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-700 hover:bg-slate-50"
                    >
                      🔑 設定／更改密碼
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="w-full px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                    >
                      🚪 登出帳號
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div className="grid w-full grid-cols-3 gap-1 sm:grid-cols-6">
          <Link href="/?mode=sos" className={mobileTabClass("sos")}>
            <span className="sm:hidden">🚨 尋寵</span>
            <span className="hidden sm:inline">🚨 走失尋寵</span>
          </Link>
          <Link href="/?mode=life" className={mobileTabClass("life")}>
            <span className="sm:hidden">🐾 地圖</span>
            <span className="hidden sm:inline">🐾 寵物指南地圖</span>
          </Link>
          <Link href="/services" className={mobileTabClass("services")}>
            <span className="sm:hidden">🚗 服務/網店</span>
            <span className="hidden sm:inline">🚗 保險/Call車/上門/網店</span>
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
      {pmToast ? (
        <Link
          href="/messages"
          onClick={() => setPmToast(null)}
          className="fixed bottom-5 right-5 z-[9999] flex items-center gap-2 rounded-2xl bg-sky-600 px-4 py-3 text-sm font-black text-white shadow-2xl ring-2 ring-white transition hover:bg-sky-700"
        >
          <span>{pmToast}</span>
        </Link>
      ) : null}
    </header>
  );
}
