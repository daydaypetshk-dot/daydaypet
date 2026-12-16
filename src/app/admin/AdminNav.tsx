"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [twoFaEnabled, setTwoFaEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (pathname.startsWith("/admin/login")) return;
    let active = true;
    fetch("/api/auth/2fa", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.ok) {
          setTwoFaEnabled(Boolean(json.enabled));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  if (pathname.startsWith("/admin/login")) return null;

  const itemClass = (href: string) =>
    [
      "inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-black transition-colors",
      pathname.startsWith(href) ? "bg-red-600 text-white" : "bg-white text-slate-800 hover:bg-slate-100",
    ].join(" ");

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
        <div className="flex h-full w-full items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex items-center gap-2">
            <div className="rounded-2xl bg-slate-900 px-3 py-2 text-xs font-black text-white">日日寵 Admin</div>
            <div className="hidden items-center gap-1.5 lg:flex">
              <Link href="/admin/dashboard" className={itemClass("/admin/dashboard")}>
                📊 數據與審批看板
              </Link>
              <Link href="/admin/notifications" className={itemClass("/admin/notifications")}>
                🔔 通知紀錄中心
              </Link>
              <Link href="/admin/users" className={itemClass("/admin/users")}>
                👥 會員管理中心
              </Link>
              <Link href="/admin/articles" className={itemClass("/admin/articles")}>
                📚 寵物小知識
              </Link>
              <Link href="/admin/security" className={itemClass("/admin/security")}>
                🔐 雙重驗證
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 lg:hidden">
              <Link href="/admin/dashboard" className={itemClass("/admin/dashboard")} title="數據與審批">
                📊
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
              <Link href="/admin/security" className={itemClass("/admin/security")} title="雙重驗證">
                🔐
              </Link>
            </div>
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

      {/* Gentle non-blocking reminder if admin has not set up 2FA yet */}
      {twoFaEnabled === false && !pathname.startsWith("/admin/security") ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-950 sm:text-sm">
            <span>
              🔐 建議盡快為管理員後台開啟免費「雙重驗證（2FA）」（使用 Google Authenticator 等驗證 App，唔使 SMS）。
            </span>
            <Link
              href="/admin/security"
              className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-400"
            >
              立即設定雙重驗證 →
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}
