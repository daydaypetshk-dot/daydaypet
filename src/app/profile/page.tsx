"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { DISTRICTS_HK } from "@/lib/pets/district";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState("全港");
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const hydrateFromUser = (u: User | null) => {
    const meta = (u?.user_metadata ?? {}) as Record<string, unknown>;
    setFullName(String(meta.full_name || meta.name || u?.email?.split("@")[0] || "").trim());
    setPhone(String(meta.phone || "").trim());
    setDistrict(String(meta.district || "全港").trim() || "全港");
  };

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        setUser(data.user ?? null);
        hydrateFromUser(data.user ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      hydrateFromUser(session?.user ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const supabase = supabaseBrowser();
      const { error } = await supabase.auth.updateUser({
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          district,
        },
      });
      if (error) throw new Error(error.message);
      setSaveFeedback({ tone: "success", text: "✅ 帳戶設定已儲存！" });
    } catch (err) {
      setSaveFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "儲存失敗，請稍後再試。",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="none" />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-black text-slate-900">👤 帳戶設定與我的功能</h1>
          <p className="mt-1 text-sm font-semibold text-slate-600">
            更新你嘅稱呼、聯絡電話、常駐分區，並快速進入你嘅尋寵報料、領養帖、二手帖、站內訊息及優惠券。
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
            <div className="mt-6 space-y-6">
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base font-black text-slate-900">個人基本資料</div>
                  <span className="text-xs font-semibold text-slate-500">{user.email}</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">稱呼／顯示名稱</span>
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="例如：陳小姐"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">聯絡電話（選填，不公開）</span>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="例如：9123 4567"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">常駐分區</span>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold"
                    >
                      {DISTRICTS_HK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {saveFeedback ? (
                  <div
                    className={[
                      "rounded-xl px-3.5 py-2 text-xs font-bold ring-1",
                      saveFeedback.tone === "success"
                        ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
                        : "bg-red-50 text-red-700 ring-red-200",
                    ].join(" ")}
                  >
                    {saveFeedback.text}
                  </div>
                ) : null}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {saving ? "儲存中…" : "💾 儲存帳戶設定"}
                  </button>
                </div>
              </form>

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
