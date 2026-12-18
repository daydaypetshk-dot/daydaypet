"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { SiteFooter } from "@/components/SiteFooterNotice";

type TransferInfo = {
  id: string;
  place_name: string;
  from_email: string;
  to_name: string;
  to_email: string;
  to_phone: string;
  status: string;
  confirm_expires_at?: string | null;
  completed_at?: string | null;
};

function ConfirmTransferInner() {
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<TransferInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setError("確認連結無效或缺少驗證參數。");
      setLoading(false);
      return;
    }
    fetch(`/api/merchant/transfers/confirm?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok || !j?.ok) throw new Error(j?.error || "找不到轉手申請");
        setInfo(j.item);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "讀取失敗"))
      .finally(() => setLoading(false));
  }, [token]);

  const submitDecision = async (decision: "confirm" | "decline") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/merchant/transfers/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, decision }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; status?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "操作失敗");
      setDoneMsg(
        decision === "confirm"
          ? "✅ 你已確認同意轉手！商戶管理權已正式移交新負責人，系統亦已寄電郵通知雙方。"
          : "已拒絕此轉手申請，你嘅商戶管理權維持不變。",
      );
      setInfo((prev) => (prev ? { ...prev, status: json.status || prev.status } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失敗");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="text-xs font-black text-emerald-700">🔄 日日寵商戶轉手確認</div>
        <h1 className="mt-2 text-2xl font-black text-slate-900">確認移交商戶管理權</h1>

        {loading ? (
          <div className="mt-6 text-base font-semibold text-slate-500">讀取轉手資料中…</div>
        ) : error ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
            {error}
          </div>
        ) : doneMsg ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-base font-bold text-emerald-900">
              {doneMsg}
            </div>
            <Link
              href="/merchant"
              className="inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white"
            >
              前往日日寵商戶中心
            </Link>
          </div>
        ) : info ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl bg-slate-50 p-4 text-sm font-semibold text-slate-800 space-y-1.5">
              <div>商戶名稱：<strong className="font-black text-slate-950">{info.place_name}</strong></div>
              <div>原負責人電郵：{info.from_email}</div>
              <div>新負責人姓名：{info.to_name}</div>
              <div>新負責人電郵：{info.to_email}</div>
              <div>新負責人電話：{info.to_phone}</div>
              {info.confirm_expires_at ? (
                <div className="text-xs text-slate-500">
                  確認連結有效期至：{new Date(info.confirm_expires_at).toLocaleString("zh-HK")}
                </div>
              ) : null}
            </div>

            {info.status === "pending_owner_confirm" ? (
              <>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
                  ⚠️ 確認同意後，「{info.place_name}」嘅商戶管理權會即時移交予 {info.to_name}（{info.to_email}），你嘅帳戶將不再擁有管理權。如非本人同意，請按「拒絕轉手」。
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitDecision("confirm")}
                    className="min-h-[48px] flex-1 rounded-2xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {busy ? "處理中…" : "✅ 確認同意轉手"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitDecision("decline")}
                    className="min-h-[48px] rounded-2xl bg-red-50 px-5 py-3 text-base font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                  >
                    ❌ 拒絕轉手
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-bold text-slate-700">
                目前狀態：{info.status === "completed" ? "✅ 已完成轉手" : info.status === "expired" ? "⏰ 確認連結已過期" : "❌ 已取消／已拒絕"}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </main>
  );
}

export default function ConfirmMerchantTransferPage() {
  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="none" />
      <Suspense fallback={<div className="p-10 text-center text-sm font-bold text-slate-500">載入中…</div>}>
        <ConfirmTransferInner />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
