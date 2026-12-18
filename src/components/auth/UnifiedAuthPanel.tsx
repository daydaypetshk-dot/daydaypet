"use client";

import { useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

type AuthMode = "password_login" | "password_signup" | "reset_password" | "magic_link";

type Props = {
  context?: "member" | "merchant";
  redirectTo?: string;
  onSuccessLogin?: () => void;
};

export default function UnifiedAuthPanel({ context = "member", redirectTo, onSuccessLogin }: Props) {
  const [mode, setMode] = useState<AuthMode>("password_login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const getRedirectUrl = () => {
    if (redirectTo) return redirectTo;
    if (typeof window === "undefined") return "/";
    return context === "merchant" ? `${window.location.origin}/merchant` : window.location.href;
  };

  const handleGoogleLogin = async () => {
    setNotice(null);
    const supabase = supabaseBrowser();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: getRedirectUrl() },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || loading) return;
    setLoading(true);
    setNotice(null);

    try {
      if (mode === "password_login") {
        if (!password) throw new Error("請輸入密碼。");
        const supabase = supabaseBrowser();
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          const msg = (error.message || "").toLowerCase();
          if (msg.includes("email not confirmed")) {
            throw new Error("你嘅電郵仲未確認，請打開收件匣點擊「日日寵 DayDayPet」寄出嘅確認連結。");
          }
          if (msg.includes("invalid login credentials")) {
            throw new Error("電郵或密碼唔正確。如果你之前只用過免密碼連結或 Google 登入，請按下方「設定／忘記密碼」先為現有帳戶設密碼。");
          }
          throw new Error(error.message);
        }
        setNotice({ tone: "success", text: "✅ 登入成功！正在進入..." });
        if (onSuccessLogin) {
          onSuccessLogin();
        } else {
          window.location.reload();
        }
        return;
      }

      if (mode === "password_signup") {
        if (password.length < 8) throw new Error("密碼最少需要 8 個字元。");
        if (password !== confirmPassword) throw new Error("兩次輸入嘅密碼唔一致，請再檢查。");
        const res = await fetch("/api/auth/password-signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmail,
            password,
            redirectTo: getRedirectUrl(),
          }),
        });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "註冊失敗，請稍後再試。");
        setNotice({
          tone: "success",
          text: `✅ 確認信已由「日日寵 DayDayPet」寄去 ${cleanEmail}！請去信箱點擊確認連結（收唔到請檢查垃圾郵件），確認後即正式開通並可用電郵＋密碼登入。`,
        });
        setPassword("");
        setConfirmPassword("");
        return;
      }

      if (mode === "reset_password") {
        const nextPath = context === "merchant" ? "/merchant" : "/";
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, next: nextPath }),
        });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "寄送重設密碼連結失敗，請稍後再試。");
        setNotice({
          tone: "success",
          text: `✅ 設定／重設密碼連結已由「日日寵 DayDayPet」寄去 ${cleanEmail}！請打開收件匣點擊連結即可設定新密碼。`,
        });
        return;
      }

      // magic_link
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          redirectTo: getRedirectUrl(),
          context,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "寄送登入連結失敗，請稍後再試。");
      setNotice({
        tone: "success",
        text: `✅ 免密碼登入連結已由「日日寵 DayDayPet」寄去 ${cleanEmail}！請打開收件匣（或垃圾郵件）點擊連結並按確認掣即可登入。`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "操作失敗，請稍後再試。",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 text-left">
      {/* Method 1: Google */}
      <div>
        <div className="mb-2 text-xs font-black text-slate-500">方法一：一鍵快速登入</div>
        <button
          type="button"
          onClick={() => void handleGoogleLogin()}
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-base font-black text-white shadow-sm transition hover:bg-slate-800"
        >
          <span>G</span>
          <span>使用 Google 帳戶登入</span>
        </button>
      </div>

      <div className="flex items-center gap-3 text-xs font-bold text-slate-400">
        <div className="h-px flex-1 bg-slate-200" />
        <span>或選擇以下電郵方式</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Method 2 & 3 Tabs */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
        <button
          type="button"
          onClick={() => {
            setMode("password_login");
            setNotice(null);
          }}
          className={[
            "min-h-[44px] rounded-xl px-3 py-2 text-sm font-black transition",
            mode !== "magic_link"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900",
          ].join(" ")}
        >
          🔑 電郵＋密碼
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("magic_link");
            setNotice(null);
          }}
          className={[
            "min-h-[44px] rounded-xl px-3 py-2 text-sm font-black transition",
            mode === "magic_link"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900",
          ].join(" ")}
        >
          ✉️ 電郵免密碼連結
        </button>
      </div>

      {/* Sub-mode switcher for Password */}
      {mode !== "magic_link" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("password_login");
              setNotice(null);
            }}
            className={[
              "rounded-full px-3 py-1.5 transition",
              mode === "password_login"
                ? "bg-emerald-100 text-emerald-900"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            ].join(" ")}
          >
            已有帳戶登入
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("password_signup");
              setNotice(null);
            }}
            className={[
              "rounded-full px-3 py-1.5 transition",
              mode === "password_signup"
                ? "bg-emerald-100 text-emerald-900"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            ].join(" ")}
          >
            新用戶註冊
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("reset_password");
              setNotice(null);
            }}
            className={[
              "rounded-full px-3 py-1.5 transition",
              mode === "reset_password"
                ? "bg-amber-100 text-amber-900"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            ].join(" ")}
          >
            設定／忘記密碼
          </button>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="text-sm font-black text-slate-700">電郵地址</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="例如：name@example.com"
            className="mt-1 min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500"
          />
        </label>

        {mode === "password_login" || mode === "password_signup" ? (
          <label className="block">
            <span className="text-sm font-black text-slate-700">
              密碼{mode === "password_signup" ? "（最少 8 個字元）" : ""}
            </span>
            <input
              type="password"
              required
              minLength={mode === "password_signup" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "password_signup" ? "設定最少 8 位密碼" : "輸入你的密碼"}
              className="mt-1 min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
        ) : null}

        {mode === "password_signup" ? (
          <label className="block">
            <span className="text-sm font-black text-slate-700">再輸入一次確認密碼</span>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次輸入相同密碼"
              className="mt-1 min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
        ) : null}

        {mode === "reset_password" ? (
          <p className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs font-bold leading-relaxed text-amber-900">
            現有用戶（包括曾用 Google、免密碼連結登入或撰稿帳戶）如果想設定或重設密碼，輸入電郵後按下方按鈕，去信箱撳連結即可設定新密碼。
          </p>
        ) : null}

        {mode === "magic_link" ? (
          <p className="rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-slate-600">
            唔使記密碼！輸入電郵後我哋會寄一封由「日日寵 DayDayPet」發出嘅登入信，撳入面嘅確認掣就即刻登入。
          </p>
        ) : null}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading
            ? "處理中..."
            : mode === "password_login"
              ? "🔑 立即登入"
              : mode === "password_signup"
                ? "📝 註冊並寄送電郵確認信"
                : mode === "reset_password"
                  ? "📧 寄送設定／重設密碼連結"
                  : "✉️ 寄送免密碼登入連結"}
        </button>
      </form>

      {notice ? (
        <div
          className={[
            "rounded-2xl px-4 py-3 text-sm font-bold leading-relaxed",
            notice.tone === "success"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border border-rose-200 bg-rose-50 text-rose-800",
          ].join(" ")}
        >
          {notice.text}
        </div>
      ) : null}
    </div>
  );
}
