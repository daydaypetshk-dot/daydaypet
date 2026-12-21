"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [twoFaEnabled, setTwoFaEnabled] = useState<boolean | null>(null);

  // Check 2FA status and enforce mandatory 2FA for ALL admin accounts
  useEffect(() => {
    if (pathname.startsWith("/admin/login")) return;
    let active = true;
    fetch("/api/auth/2fa", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.ok) return;
        const enabled = Boolean(json.enabled);
        setTwoFaEnabled(enabled);
        if (!enabled && !pathname.startsWith("/admin/security")) {
          router.replace("/admin/security?required=1");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname, router]);

  // Keep admin Supabase session alive proactively so it never expires after ~4 minutes of dashboard work
  useEffect(() => {
    if (pathname.startsWith("/admin/login")) return;
    const supabase = supabaseBrowser();
    const keepAlive = () => {
      void supabase.auth.refreshSession().catch(() => {});
    };
    const intervalId = window.setInterval(keepAlive, 3 * 60_000);
    window.addEventListener("focus", keepAlive);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", keepAlive);
    };
  }, [pathname]);

  if (pathname.startsWith("/admin/login")) return null;

  const itemClass = (href: string) =>
    [
      "inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-sm font-black transition-colors",
      pathname.startsWith(href) ? "bg-red-600 text-white" : "bg-white text-slate-800 hover:bg-slate-100",
    ].join(" ");

  const forceReloadLatest = async () => {
    try {
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
    } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set("_v", String(Date.now()));
    window.location.replace(u.toString());
  };

  const signOut = async () => {
    try {
      const supabase = supabaseBrowser();
      await supabase.auth.signOut();
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  };

  return (
    <>
      <div className="sticky top-0 z-[80] h-16 w-full border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="flex h-full w-full items-center justify-between gap-2 px-4 md:px-6">
          <div className="flex items-center gap-2">
            <div className="rounded-2xl bg-slate-900 px-3 py-2 text-xs font-black text-white">日日寵後台</div>
            <div className="hidden items-center gap-1 xl:flex">
              <Link href="/admin/dashboard" className={itemClass("/admin/dashboard")}>
                📊 審批看板
              </Link>
              <Link href="/admin/coupons" className={itemClass("/admin/coupons")}>
                🎟️ 優惠券管理
              </Link>
              <Link href="/admin/notifications" className={itemClass("/admin/notifications")}>
                🔔 通知紀錄
              </Link>
              <Link href="/admin/users" className={itemClass("/admin/users")}>
                👥 會員管理
              </Link>
              <Link href="/admin/articles" className={itemClass("/admin/articles")}>
                📚 寵物小知識
              </Link>
              <Link href="/admin/security" className={itemClass("/admin/security")}>
                🔐 兩步驗證
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 xl:hidden">
              <Link href="/admin/dashboard" className={itemClass("/admin/dashboard")} title="審批看板">
                📊
              </Link>
              <Link href="/admin/coupons" className={itemClass("/admin/coupons")} title="優惠券管理">
                🎟️
              </Link>
              <Link href="/admin/notifications" className={itemClass("/admin/notifications")} title="通知紀錄">
                🔔
              </Link>
              <Link href="/admin/users" className={itemClass("/admin/users")} title="會員管理">
                👥
              </Link>
              <Link href="/admin/articles" className={itemClass("/admin/articles")} title="寵物小知識">
                📚
              </Link>
              <Link href="/admin/security" className={itemClass("/admin/security")} title="兩步驗證">
                🔐
              </Link>
            </div>
            <button
              type="button"
              onClick={() => void forceReloadLatest()}
              title="清除快取並強制重新載入最新後台版本"
              className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100"
            >
              🔄 <span className="hidden sm:inline">強制更新</span>
              <span className="hidden font-mono text-[10px] text-slate-400 md:inline">
                {(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "latest").slice(0, 7)}
              </span>
            </button>
            <a
              href="/?mode=life"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            >
              🌐 預覽前台 ↗
            </a>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-900 hover:bg-slate-200"
            >
              登出
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory blocking gate for any admin who has not completed 2FA setup yet */}
      {twoFaEnabled === false && !pathname.startsWith("/admin/security") ? (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/90 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-3xl">
              🔐
            </div>
            <h2 className="text-xl font-black text-slate-900">管理員必須先設定兩步驗證</h2>
            <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600">
              為保障後台資料安全，所有管理員帳戶必須先開啟免費「兩步驗證（使用手機驗證 App）」先可以進入後台，唔可以跳過。
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <Link
                href="/admin/security?required=1"
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-sm hover:bg-emerald-700"
              >
                🔐 立即前往設定兩步驗證 →
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200"
              >
                登出帳戶
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
