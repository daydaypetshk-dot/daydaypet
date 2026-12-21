"use client";

import { useCallback, useEffect, useState } from "react";

import type { CouponClaimRow, MerchantCouponRow } from "@/app/api/coupons/route";

type Props = {
  placeId: string;
  placeName: string;
  planTier: "free" | "pro" | "featured";
};

export default function MerchantCouponsManager({ placeId, placeName, planTier }: Props) {
  const [coupons, setCoupons] = useState<MerchantCouponRow[]>([]);
  const [claims, setClaims] = useState<CouponClaimRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // Create coupon form
  const [title, setTitle] = useState("");
  const [discountLabel, setDiscountLabel] = useState("");
  const [description, setDescription] = useState("");
  const [terms, setTerms] = useState("");
  const [totalQuota, setTotalQuota] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [creating, setCreating] = useState(false);

  // Redeem code input
  const [redeemCode, setRedeemCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  const reload = useCallback(async () => {
    if (!placeId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/coupons?placeId=${encodeURIComponent(placeId)}&manage=1`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        migrationPending?: boolean;
        coupons?: MerchantCouponRow[];
        claims?: CouponClaimRow[];
      } | null;
      if (res.ok && json?.ok) {
        setMigrationPending(Boolean(json.migrationPending));
        setCoupons(Array.isArray(json.coupons) ? json.coupons : []);
        setClaims(Array.isArray(json.claims) ? json.claims : []);
      }
    } finally {
      setLoading(false);
    }
  }, [placeId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place_id: placeId,
          title,
          discount_label: discountLabel,
          description,
          terms,
          total_quota: totalQuota ? Number(totalQuota) : null,
          expires_at: expiresAt || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        coupon?: MerchantCouponRow;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "發佈優惠券失敗");
      if (json.coupon) {
        setCoupons((prev) => [json.coupon!, ...prev.filter((c) => c.id !== json.coupon!.id)]);
      }
      setTitle("");
      setDiscountLabel("");
      setDescription("");
      setTerms("");
      setTotalQuota("");
      setExpiresAt("");
      setFeedback({ tone: "success", text: "✅ 優惠券已上架至「🎟️ 優惠券專區」！" });
      await reload();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "發佈失敗" });
    } finally {
      setCreating(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (redeeming || !redeemCode.trim()) return;
    setRedeeming(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/coupons/claim", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ place_id: placeId, claim_code: redeemCode.trim() }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        couponTitle?: string;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "確認使用失敗");
      setFeedback({
        tone: "success",
        text: `✅ 已確認使用！優惠碼 ${redeemCode.trim().toUpperCase()}（${json.couponTitle || "優惠券"}）已標記為已使用，不可重複使用。`,
      });
      setRedeemCode("");
      void reload();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "確認使用失敗" });
    } finally {
      setRedeeming(false);
    }
  };

  const toggleActive = async (coupon: MerchantCouponRow) => {
    const nextActive = !coupon.is_active;
    setFeedback(null);
    setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, is_active: nextActive } : c)));
    try {
      const res = await fetch("/api/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: coupon.id, place_id: placeId, is_active: nextActive }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新優惠券狀態失敗");
      setFeedback({
        tone: "success",
        text: nextActive ? `✅ 優惠券「${coupon.title}」已恢復派發！` : `✅ 優惠券「${coupon.title}」已暫停派發！`,
      });
      await reload();
    } catch (err) {
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, is_active: coupon.is_active } : c)));
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "更新狀態失敗" });
    }
  };

  return (
    <div className="rounded-3xl border border-amber-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-black text-slate-900">🎟️ 店舖優惠券與優惠碼管理 — {placeName}</h3>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            免費認證商戶亦可免費出券（基本列表顯示）；
            {planTier === "featured"
              ? "你嘅精選置頂方案專享「👑 優惠券全區置頂＋金色精選標記」！"
              : planTier === "pro"
                ? "你嘅 Pro 方案專享「⭐ 優惠券區優先曝光推廣」！"
                : "升級 Pro（HK$198/月）享優先曝光，或精選置頂（HK$398/月）享全區置頂＋金色精選標記！"}
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
          {loading ? "載入優惠券數據中…" : `已發 ${coupons.length} 款 · 領券 ${claims.length} 次`}
        </span>
      </div>

      {migrationPending ? (
        <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          請先執行 `supabase/migrations/056_merchant_coupons.sql` 啟用優惠券資料表。
        </div>
      ) : null}

      {feedback ? (
        <div
          className={[
            "mt-3 rounded-2xl px-3.5 py-2.5 text-xs font-bold ring-1",
            feedback.tone === "success"
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
              : "bg-red-50 text-red-700 ring-red-200",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Quick In-Store Redemption Box */}
      <form onSubmit={(e) => void handleRedeem(e)} className="mt-4 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 sm:flex-row">
        <input
          value={redeemCode}
          onChange={(e) => setRedeemCode(e.target.value)}
          placeholder="輸入客人出示嘅優惠碼（例如：DDP-8K4M29）"
          className="flex-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-xs font-bold uppercase text-slate-900"
        />
        <button
          type="submit"
          disabled={redeeming}
          className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
        >
          {redeeming ? "處理中…" : "✅ 確認到店使用"}
        </button>
      </form>

      {/* Issue New Coupon Form */}
      <form onSubmit={(e) => void handleCreate(e)} className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="text-xs font-black text-slate-800">＋ 發佈新優惠券（免費版可用 · 可設派發總數，派完自動停）</div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="優惠券標題 *（如：首次沖涼美容即減 $50）"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />
          <input
            required
            value={discountLabel}
            onChange={(e) => setDiscountLabel(e.target.value)}
            placeholder="優惠標籤 *（如：減 HK$50 / 9折 / 送小食）"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />
          <input
            type="number"
            min="1"
            value={totalQuota}
            onChange={(e) => setTotalQuota(e.target.value)}
            placeholder="派發總數量（例：100，派完自動停發；留空不限）"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />
        </div>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="優惠詳情簡介（選填）"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
        />
        <input
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          placeholder="使用條款（如：每人限用一張，需提前預約）"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-400 disabled:opacity-60"
          >
            {creating ? "發佈中…" : "🎟️ 立即發佈優惠券"}
          </button>
        </div>
      </form>

      {/* Active Coupons & Stats */}
      {!loading && coupons.length > 0 ? (
        <div className="mt-4 space-y-2.5">
          <div className="text-xs font-black text-slate-700">已發佈優惠券及數據</div>
          {coupons.map((c) => {
            const claimed = Number(c.claimed_count || 0);
            const redeemed = Number(c.redeemed_count || 0);
            const remaining = c.total_quota != null ? Math.max(0, c.total_quota - claimed) : null;
            const soldOut = remaining !== null && remaining <= 0;
            return (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-black text-slate-900">{c.title}</span>
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-black text-orange-800">
                      {c.discount_label}
                    </span>
                    {soldOut ? (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black text-rose-800">
                        已派完（自動停發）
                      </span>
                    ) : !c.is_active ? (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-black text-slate-700">
                        已暫停
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-800">
                        派發中
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={soldOut && !c.is_active}
                    onClick={() => void toggleActive(c)}
                    className="rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                  >
                    {soldOut ? "名額已滿" : c.is_active ? "暫停派發" : "重新上架"}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">已領取</div>
                    <div className="text-sm font-black text-slate-900">{claimed} 張</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">已使用</div>
                    <div className="text-sm font-black text-emerald-700">{redeemed} 張</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">剩餘名額</div>
                    <div className="text-sm font-black text-amber-700">
                      {remaining !== null ? `${remaining} 張` : "不限"}
                    </div>
                  </div>
                </div>
                {c.expires_at ? (
                  <div className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    有效期至：{c.expires_at}
                    {c.total_quota != null ? ` · 總派發上限：${c.total_quota} 張` : ""}
                  </div>
                ) : c.total_quota != null ? (
                  <div className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    總派發上限：{c.total_quota} 張
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {claims.length > 0 ? (
        <div className="mt-4 space-y-1.5">
          <div className="text-xs font-black text-slate-700">最近領券及使用記錄（最新 20 筆）</div>
          <div className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {claims.slice(0, 20).map((cl) => (
              <div key={cl.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-black text-slate-900">{cl.claim_code}</span>
                  <span className="font-semibold text-slate-600">
                    {cl.claimant_name || "日日寵會員"}{cl.claimant_phone ? ` (${cl.claimant_phone})` : ""}
                  </span>
                </div>
                <span
                  className={[
                    "rounded-full px-2 py-0.5 font-black",
                    cl.status === "redeemed"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900",
                  ].join(" ")}
                >
                  {cl.status === "redeemed" ? `✅ 已使用` : "🎟️ 待到店使用"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
