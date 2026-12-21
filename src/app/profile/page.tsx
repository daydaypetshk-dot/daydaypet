"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) setUser(data.user ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      if (active) setUser(session?.user ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const displayName =
    String(
      (user?.user_metadata as Record<string, unknown> | undefined)?.full_name ||
        (user?.user_metadata as Record<string, unknown> | undefined)?.name ||
        user?.email?.split("@")[0] ||
        "日日寵會員",
    ).trim() || "日日寵會員";

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="none" />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-black text-slate-900">👤 我的日日寵帳戶</h1>
          <p className="mt-1 text-sm font-semibold text-slate-600">
            管理你嘅尋寵報料、領養帖、二手帖、站內訊息、已領優惠券及帳戶安全。
          </p>

          {loading ? (
            <div className="mt-6 rounded-2xl bg-slate-50 p-6 text-center text-sm font-semibold text-slate-500">
              載入帳戶資料中…
            </div>
          ) : !user ? (
            <div className="mt-6">
              <UnifiedAuthPanel context="member" />
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="text-base font-black text-slate-900">{displayName}</div>
                <div className="mt-0.5 text-sm font-semibold text-slate-600">{user.email}</div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Link
                  href="/messages"
                  className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 text-sm font-black text-sky-900 transition hover:bg-sky-100/70"
                >
                  💬 站內訊息收件箱 →
                </Link>
                <Link
                  href="/?openMyReports=1"
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-black text-slate-800 transition hover:bg-slate-50"
                >
                  🐾 我的尋寵報料 →
                </Link>
                <Link
                  href="/adopt?tab=mine"
                  className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 text-sm font-black text-rose-900 transition hover:bg-rose-100/60"
                >
                  ❤️ 我的領養帖 →
                </Link>
                <Link
                  href="/shop?tab=secondhand&mine=1"
                  className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm font-black text-emerald-900 transition hover:bg-emerald-100/60"
                >
                  ♻️ 我的二手帖 →
                </Link>
                <Link
                  href="/coupons"
                  className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-sm font-black text-amber-900 transition hover:bg-amber-100/60"
                >
                  🎟️ 我已領取的優惠券 →
                </Link>
                <Link
                  href="/merchant"
                  className="rounded-2xl border border-orange-200 bg-orange-50/50 p-4 text-sm font-black text-orange-900 transition hover:bg-orange-100/60"
                >
                  🏪 商戶管理中心 →
                </Link>
                <Link
                  href="/auth/reset-password"
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-black text-slate-700 transition hover:bg-slate-100 sm:col-span-2"
                >
                  🔑 設定／更改登入密碼 →
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
