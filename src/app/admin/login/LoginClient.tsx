"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

export default function LoginClient() {
  const searchParams = useSearchParams();
  const nextPath = useMemo(() => searchParams.get("next") || "/admin/dashboard", [searchParams]);
  const reason = useMemo(() => searchParams.get("reason") || "", [searchParams]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [require2fa, setRequire2fa] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    if (require2fa && !totpCode.trim()) return;
    if (submitting) return;
    setSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const loginRes = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          ...(require2fa ? { totpCode: totpCode.trim() } : {}),
        }),
      });
      const loginJson = (await loginRes.json().catch(() => null)) as {
        ok?: boolean;
        require2fa?: boolean;
        error?: string;
      } | null;

      if (loginJson?.require2fa && !loginJson.ok) {
        setRequire2fa(true);
        if (loginJson.error) {
          throw new Error(loginJson.error);
        }
        return;
      }

      if (!loginRes.ok || !loginJson?.ok) {
        throw new Error(loginJson?.error || "登入失敗，請檢查帳號密碼。");
      }

      const supabase = supabaseBrowser();
      await supabase.auth.getSession();

      const maxAttempts = 5;
      let lastStatus: number | undefined;
      let lastJson: { ok?: boolean; error?: string; reason?: string } | null | undefined = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const authCheck = await fetch("/api/admin/auth-check", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
        }).catch(() => null);

        lastStatus = authCheck?.status;
        lastJson = (await authCheck?.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          reason?: string;
        } | null;

        if (authCheck?.ok && lastJson?.ok) break;
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 200));
        }
      }

      if (!lastJson?.ok) {
        alert(lastJson?.error || `登入後權限檢查失敗（HTTP ${lastStatus ?? "ERR"}）`);
        return;
      }

      window.location.assign(nextPath);
    } catch (err) {
      const raw = err instanceof Error && err.message ? err.message : "登入失敗，請檢查帳號密碼。";
      alert(raw);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      suppressHydrationWarning
      className="min-h-[100svh] bg-gradient-to-b from-slate-50 to-white px-4 py-10"
    >
      <div className="mx-auto w-full max-w-md">
        <div className="rounded-3xl bg-white p-7 shadow-xl ring-1 ring-black/5">
          <div className="text-center">
            <div className="text-2xl font-black text-slate-900">日日寵 Admin</div>
            <div className="mt-1 text-sm font-semibold text-slate-500">
              {require2fa ? "🔐 雙重驗證（第 2 步）" : "管理員登入"}
            </div>
          </div>

          {reason ? (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
              {reason === "not_admin"
                ? "你已登入，但目前帳號未被標記為 Admin（403）。"
                : "未登入或 Session 未同步（401），請重新登入。"}
            </div>
          ) : null}

          <form suppressHydrationWarning onSubmit={onSubmit} className="mt-6 space-y-4">
            {!require2fa ? (
              <>
                <label className="block">
                  <div className="text-sm font-bold text-slate-700">電子郵件</div>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    autoComplete="email"
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none ring-0 focus:border-slate-400"
                    placeholder="admin@example.com"
                  />
                </label>

                <label className="block">
                  <div className="text-sm font-bold text-slate-700">密碼</div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none ring-0 focus:border-slate-400"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="shrink-0 rounded-2xl bg-slate-100 px-3 py-3 text-sm font-bold text-slate-800"
                    >
                      {showPassword ? "隱藏" : "顯示"}
                    </button>
                  </div>
                </label>
              </>
            ) : (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="text-sm font-black text-emerald-950">
                  密碼已確認！請輸入手機驗證 App 顯示嘅 6 位數字
                </div>
                <p className="text-xs font-semibold text-emerald-900">
                  如暫時冇手機喺手，亦可直接輸入你抄低嘅 8 位後備碼（例如 XXXX-XXXX）。
                </p>
                <input
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  placeholder="輸入 6 位數字或後備碼"
                  className="w-full rounded-2xl border border-emerald-300 bg-white px-4 py-3 text-center font-mono text-lg font-black tracking-[0.2em] text-slate-900 outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    setRequire2fa(false);
                    setTotpCode("");
                  }}
                  className="text-xs font-bold text-slate-600 underline hover:text-slate-900"
                >
                  ← 返回修改帳號密碼
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={[
                "min-h-[44px] w-full rounded-2xl bg-red-600 px-4 py-3 text-base font-black text-white shadow-lg",
                submitting ? "opacity-70" : "",
              ].join(" ")}
            >
              {submitting ? "驗證中…" : require2fa ? "✅ 確認驗證碼並登入" : "登入"}
            </button>
          </form>

          <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-xs font-semibold text-slate-600">
            未登入將無法進入 /admin/dashboard
          </div>
        </div>
      </div>
    </div>
  );
}
