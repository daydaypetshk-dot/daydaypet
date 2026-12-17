"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

function sanitizeNextPath(raw: string | null): string {
  const value = String(raw || "").trim();
  if (!value) return "/";
  // Only allow safe relative paths on this origin
  if (value.startsWith("/") && !value.startsWith("//")) {
    return value;
  }
  return "/";
}

export default function AuthConfirmClient() {
  const searchParams = useSearchParams();
  const tokenHash = (searchParams.get("token_hash") || "").trim();
  const typeParam = (searchParams.get("type") || "magiclink").trim();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleConfirmLogin = async () => {
    if (!tokenHash || verifying || done) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const supabase = supabaseBrowser();
      const otpType =
        typeParam === "signup" || typeParam === "recovery" || typeParam === "email"
          ? typeParam
          : "magiclink";

      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });

      if (error) {
        const lower = (error.message || "").toLowerCase();
        if (lower.includes("expired") || lower.includes("invalid")) {
          throw new Error("此登入連結已過期或已被使用，請返回重新索取最新登入連結。");
        }
        throw new Error(error.message || "驗證失敗，請返回重新索取登入連結。");
      }

      setDone(true);
      window.location.replace(nextPath);
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "驗證失敗，請稍後再試。");
      setVerifying(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFFDF9] px-4 py-10 text-slate-900">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-9">
        <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-3xl">
          🐾
        </div>
        <h1 className="text-2xl font-black text-slate-900">日日寵 DayDayPet</h1>
        <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600">
          {nextPath.startsWith("/merchant")
            ? "請點擊下方按鈕確認登入「日日寵商戶中心」。"
            : "請點擊下方按鈕確認安全登入你的日日寵帳戶。"}
        </p>

        {!tokenHash ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
              登入連結不完整，請返回重新索取登入驗證信。
            </div>
            <Link
              href={nextPath.startsWith("/merchant") ? "/merchant" : "/"}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-base font-black text-white hover:bg-slate-800"
            >
              返回日日寵
            </Link>
          </div>
        ) : done ? (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm font-bold text-emerald-800">
            ✅ 驗證成功！正在為你進入日日寵...
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <button
              type="button"
              onClick={() => void handleConfirmLogin()}
              disabled={verifying}
              className="inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-3.5 text-base font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {verifying ? "正在驗證登入..." : "確認登入日日寵 DayDayPet"}
            </button>

            {errorMsg ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold leading-relaxed text-rose-800">
                  {errorMsg}
                </div>
                <Link
                  href={nextPath.startsWith("/merchant") ? "/merchant" : "/"}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-100"
                >
                  返回重新索取登入連結
                </Link>
              </div>
            ) : (
              <p className="text-xs font-medium leading-relaxed text-slate-500">
                為防止電郵系統自動預先掃描令連結失效，請手動按一下上方按鈕完成登入。
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
