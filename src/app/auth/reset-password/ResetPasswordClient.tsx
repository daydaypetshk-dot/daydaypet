"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

export default function ResetPasswordClient() {
  const searchParams = useSearchParams();
  const nextRaw = searchParams.get("next") || "/";
  const nextPath = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (password.length < 8) {
      setFeedback({ tone: "error", text: "密碼最少需要 8 個字元。" });
      return;
    }
    if (password !== confirm) {
      setFeedback({ tone: "error", text: "兩次輸入嘅密碼唔一致，請重新檢查。" });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = supabaseBrowser();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
      setFeedback({
        tone: "success",
        text: "✅ 密碼已經設定完成！你之後可以用電郵同呢組密碼直接登入日日寵。正在跳轉...",
      });
      window.setTimeout(() => {
        window.location.replace(nextPath);
      }, 1200);
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error && err.message
            ? `設定失敗：${err.message}（請確認你係透過最新驗證信進入此頁）`
            : "設定失敗，請重新索取重設密碼連結。",
      });
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFFDF9] px-4 py-10 text-slate-900">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-3xl">
            🔑
          </div>
          <h1 className="text-2xl font-black text-slate-900">設定新密碼</h1>
          <p className="mt-2 text-base font-medium leading-relaxed text-slate-600">
            輸入你想使用嘅新密碼（最少 8 個字元），設定後即可以電郵＋密碼登入日日寵。
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-left">
            <span className="text-sm font-black text-slate-700">新密碼（最少 8 位）</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="輸入新密碼"
              className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-left">
            <span className="text-sm font-black text-slate-700">再輸入一次確認密碼</span>
            <input
              type="password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="再次輸入相同密碼"
              className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>

          {feedback ? (
            <div
              className={[
                "rounded-2xl px-4 py-3 text-sm font-bold leading-relaxed",
                feedback.tone === "success"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border border-rose-200 bg-rose-50 text-rose-800",
              ].join(" ")}
            >
              {feedback.text}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-3.5 text-base font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? "儲存密碼中..." : "確認並儲存新密碼"}
          </button>

          <div className="pt-1 text-center">
            <Link href={nextPath} className="text-sm font-bold text-slate-500 hover:text-slate-800">
              返回日日寵
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
