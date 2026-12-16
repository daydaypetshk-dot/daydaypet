"use client";

import { useCallback, useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

type Props = {
  role: "admin" | "merchant";
};

export default function TwoFactorSetupCard({ role }: Props) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [enrolledAt, setEnrolledAt] = useState<string | null>(null);
  const [backupCodesRemaining, setBackupCodesRemaining] = useState(0);

  const [setupQr, setSetupQr] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string>("");
  const [confirmCode, setConfirmCode] = useState("");
  const [oneTimeBackupCodes, setOneTimeBackupCodes] = useState<string[] | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        enabled?: boolean;
        enrolledAt?: string | null;
        backupCodesRemaining?: number;
      } | null;
      if (res.ok && json?.ok) {
        setEnabled(Boolean(json.enabled));
        setEnrolledAt(json.enrolledAt ?? null);
        setBackupCodesRemaining(json.backupCodesRemaining ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleStartSetup = async () => {
    setBusy(true);
    setErrorMsg("");
    setSuccessMsg("");
    setOneTimeBackupCodes(null);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setup" }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        qrDataUrl?: string;
        secret?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok || !json.qrDataUrl) {
        throw new Error(json?.error || "生成 QR code 失敗");
      }
      setSetupQr(json.qrDataUrl);
      setSetupSecret(json.secret || "");
      setConfirmCode("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "生成 QR code 失敗");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", code: confirmCode.trim() }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        backupCodes?: string[];
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "驗證失敗，請核對 6 位數字再試");
      }
      setSetupQr(null);
      setSetupSecret("");
      setConfirmCode("");
      setEnabled(true);
      setOneTimeBackupCodes(Array.isArray(json.backupCodes) ? json.backupCodes : []);
      setSuccessMsg("✅ 雙重驗證（2FA）已正式啟用！請立即抄低以下後備碼並妥善保存。");
      void reload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "驗證失敗");
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable", code: disableCode.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "停用失敗");
      }
      setEnabled(false);
      setDisableOpen(false);
      setDisableCode("");
      setOneTimeBackupCodes(null);
      setSuccessMsg("已停用雙重驗證（隨時可以重新設定）。");
      void reload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "停用失敗");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!oneTimeBackupCodes?.length) return;
    const text = [
      `【日日寵 DayDayPet ${role === "admin" ? "管理員後台" : "商戶中心"} 雙重驗證後備碼】`,
      "（每組只可用一次，請妥善保管切勿公開）",
      ...oneTimeBackupCodes,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBackup(true);
      window.setTimeout(() => setCopiedBackup(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleTestLogout = async () => {
    const supabase = supabaseBrowser();
    await supabase.auth.signOut();
    window.location.assign(role === "admin" ? "/admin/login" : "/merchant");
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-500 shadow-sm">
        載入雙重驗證狀態中…
      </div>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black text-slate-900">🔐 雙重驗證（2FA · 免費驗證 App）</h2>
            <span
              className={[
                "rounded-full px-3 py-1 text-xs font-black",
                enabled
                  ? "bg-emerald-100 text-emerald-800"
                  : role === "admin"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-slate-100 text-slate-600",
              ].join(" ")}
            >
              {enabled ? "✅ 已啟用保護" : role === "admin" ? "⚠️ 尚未設定（建議立即啟用）" : "未開啟（自選功能）"}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-600">
            {role === "admin"
              ? "啟用後，登入管理員後台除咗密碼之外，仲需要輸入手機免費驗證 App（如 Google Authenticator、Apple 密碼、Microsoft Authenticator）顯示嘅 6 位數字，唔使 SMS 零收費。"
              : "你可以自由選擇開啟雙重驗證，用手機免費驗證 App（如 Google Authenticator）保護商戶中心帳戶，唔使 SMS 零收費。"}
          </p>
        </div>
      </div>

      {errorMsg ? (
        <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          ❌ {errorMsg}
        </div>
      ) : null}

      {successMsg ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          {successMsg}
        </div>
      ) : null}

      {/* One-time backup codes display (SHOWN ONCE ONLY!) */}
      {oneTimeBackupCodes && oneTimeBackupCodes.length > 0 ? (
        <div className="mt-5 rounded-3xl border-2 border-amber-300 bg-amber-50/90 p-5">
          <div className="text-base font-black text-amber-950">
            🆘 一次性後備碼（只顯示這一次，請立即抄低收好！）
          </div>
          <p className="mt-1 text-xs font-semibold leading-relaxed text-amber-900">
            萬一唔見手機，可以喺登入驗證頁輸入以下任何一組後備碼入返帳戶（每組用完即失效）。離開或重新整理後系統無法再顯示明文，切勿公開俾其他人睇。
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {oneTimeBackupCodes.map((c) => (
              <div
                key={c}
                className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-center font-mono text-sm font-black tracking-wider text-slate-900"
              >
                {c}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyBackupCodes()}
              className="min-h-[44px] rounded-2xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800"
            >
              {copiedBackup ? "✅ 已複製全部 8 組後備碼" : "📋 一鍵複製後備碼"}
            </button>
            <button
              type="button"
              onClick={() => void handleTestLogout()}
              className="min-h-[44px] rounded-2xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
            >
              🚪 抄好喇，立即登出實測 2FA 登入
            </button>
          </div>
        </div>
      ) : null}

      {/* Setup Wizard */}
      {!enabled && !setupQr ? (
        <div className="mt-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartSetup()}
            className="min-h-[44px] rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
          >
            {busy ? "準備 QR code 中…" : "🔐 開始設定雙重驗證（顯示 QR Code）"}
          </button>
        </div>
      ) : null}

      {setupQr ? (
        <div className="mt-5 grid gap-5 rounded-3xl border border-slate-200 bg-slate-50/70 p-5 sm:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <img src={setupQr} alt="雙重驗證 QR Code" className="h-56 w-56" />
            <div className="mt-2 text-center text-xs font-semibold text-slate-500">
              用手機驗證 App（如 Google Authenticator）掃描
            </div>
            {setupSecret ? (
              <div className="mt-2 rounded-xl bg-slate-100 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-700">
                手動密鑰：{setupSecret}
              </div>
            ) : null}
          </div>

          <form onSubmit={(e) => void handleConfirmSetup(e)} className="flex flex-col justify-center space-y-3">
            <div className="text-sm font-black text-slate-900">第 1 步：用手機驗證 App 掃描左邊 QR Code</div>
            <div className="text-sm font-black text-slate-900">
              第 2 步：輸入 App 上面顯示嘅 6 位數字確認生效
            </div>
            <p className="text-xs font-semibold text-slate-500">
              未輸入正確 6 位數字前，雙重驗證唔會生效，絕不會鎖死你嘅帳號。
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              value={confirmCode}
              onChange={(e) => setConfirmCode(e.target.value)}
              placeholder="輸入 6 位數字（例如 123456）"
              className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-2.5 font-mono text-lg font-black tracking-[0.25em] text-slate-900"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? "驗證中…" : "✅ 確認並正式啟用"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupQr(null);
                  setSetupSecret("");
                }}
                className="min-h-[44px] rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
              >
                取消
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Enabled state info + optional disable */}
      {enabled ? (
        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <div>
              啟用時間：{enrolledAt ? enrolledAt.slice(0, 10) : "已啟用"} · 尚餘後備碼：
              <strong className="text-slate-900"> {backupCodesRemaining} 組</strong>
            </div>
            <div className="flex flex-wrap gap-2">
              {!disableOpen ? (
                <button
                  type="button"
                  onClick={() => setDisableOpen(true)}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200"
                >
                  {role === "admin" ? "重設／停用 2FA" : "停用雙重驗證"}
                </button>
              ) : null}
            </div>
          </div>

          {disableOpen ? (
            <form
              onSubmit={(e) => void handleDisable(e)}
              className="flex flex-wrap items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5"
            >
              <input
                type="text"
                required
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="輸入目前 6 位驗證碼或後備碼確認"
                className="min-h-[44px] min-w-[220px] flex-1 rounded-xl border border-rose-200 bg-white px-3 py-2 font-mono text-sm font-bold"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-60"
              >
                確認停用
              </button>
              <button
                type="button"
                onClick={() => {
                  setDisableOpen(false);
                  setDisableCode("");
                }}
                className="min-h-[44px] rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-600 ring-1 ring-slate-200"
              >
                取消
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
