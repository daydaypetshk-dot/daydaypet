"use client";

import { useCallback, useEffect, useState } from "react";

function getFeaturedExpiryIso(days = 30) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

type AdminClaimRow = {
  id: string;
  place_id: string;
  user_id: string;
  applicant_name: string;
  applicant_phone: string;
  applicant_email: string;
  business_proof_note: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
  guide_places?: {
    id: string;
    name: string;
    district: string;
    address: string;
  } | null;
};

type ClaimedPlaceRow = {
  id: string;
  name: string;
  district: string;
  address: string;
  merchant_id: string | null;
  business_status: string;
  plan_tier: "free" | "pro" | "featured";
  is_featured: boolean;
  featured_until: string | null;
  promo_title: string | null;
};

type AdminMerchantPanelProps = {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
};

/**
 * Admin tab for approving merchant claim applications and managing paid Pro / Featured monetization tiers.
 */
export default function AdminMerchantPanel({ visible, showToast }: AdminMerchantPanelProps) {
  const [claims, setClaims] = useState<AdminClaimRow[]>([]);
  const [claimedPlaces, setClaimedPlaces] = useState<ClaimedPlaceRow[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string>("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [editingClaimId, setEditingClaimId] = useState<string>("");
  const [editDraft, setEditDraft] = useState<{
    applicant_name: string;
    applicant_phone: string;
    applicant_email: string;
    business_proof_note: string;
  }>({
    applicant_name: "",
    applicant_phone: "",
    applicant_email: "",
    business_proof_note: "",
  });

  const reload = useCallback(() => setReloadNonce((n) => n + 1), []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch("/api/admin/merchant-claims", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          claims?: AdminClaimRow[];
          claimedPlaces?: ClaimedPlaceRow[];
          migrationPending?: boolean;
          error?: string;
        } | null;
        if (!res.ok) throw new Error(json?.error || "讀取商戶認領資料失敗");
        if (cancelled) return;
        setClaims(Array.isArray(json?.claims) ? json.claims : []);
        setClaimedPlaces(Array.isArray(json?.claimedPlaces) ? json.claimedPlaces : []);
        setMigrationPending(Boolean(json?.migrationPending));
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error && err.message ? err.message : "讀取商戶認領資料失敗");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, showToast, visible]);

  const startEditClaim = (c: AdminClaimRow) => {
    setEditingClaimId(c.id);
    setEditDraft({
      applicant_name: c.applicant_name || "",
      applicant_phone: c.applicant_phone || "",
      applicant_email: c.applicant_email || "",
      business_proof_note: c.business_proof_note || "",
    });
  };

  const handleSaveEditClaim = async (claimId: string) => {
    if (busyId) return;
    setBusyId(claimId);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_claim",
          claimId,
          ...editDraft,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存修改失敗");
      showToast("✅ 已更新認領申請資料（如更改電郵已同步更新綁定帳號）", "success");
      setEditingClaimId("");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "儲存修改失敗");
    } finally {
      setBusyId("");
    }
  };

  const handleDeleteClaim = async (claim: AdminClaimRow) => {
    if (busyId) return;
    const ok = window.confirm(`確定要永久刪除「${claim.guide_places?.name || claim.place_id}」嘅呢筆認領紀錄嗎？`);
    if (!ok) return;
    setBusyId(claim.id);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_claim", claimId: claim.id }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      showToast("🗑️ 已刪除認領紀錄", "success");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "刪除失敗");
    } finally {
      setBusyId("");
    }
  };

  const handleClaimAction = async (claim: AdminClaimRow, action: "approve_claim" | "reject_claim") => {
    if (busyId) return;
    const label = action === "approve_claim" ? "批准認領" : "拒絕申請";
    const ok = window.confirm(`確定要${label}「${claim.guide_places?.name || claim.place_id}」（申請人：${claim.applicant_name}）嗎？`);
    if (!ok) return;
    setBusyId(claim.id);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, claimId: claim.id }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || `${label}失敗`);
      showToast(`✅ 已${label}`, "success");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : `${label}失敗`);
    } finally {
      setBusyId("");
    }
  };

  const handleUpdateTier = async (place: ClaimedPlaceRow, nextTier: "free" | "pro" | "featured") => {
    if (busyId) return;
    setBusyId(place.id);
    try {
      const thirtyDaysLater = nextTier === "featured" ? getFeaturedExpiryIso(30) : null;
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_plan",
          placeId: place.id,
          plan_tier: nextTier,
          is_featured: nextTier === "featured",
          featured_until: thirtyDaysLater,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新商戶方案失敗");
      showToast(`✅ 已更新「${place.name}」為 ${nextTier.toUpperCase()} 方案`, "success");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "更新商戶方案失敗");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div
      className={[
        visible ? "" : "hidden",
        "mb-4 space-y-5 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-base font-black text-slate-900">🏪 商戶認領審批與變現方案管理</div>
          <div className="mt-1 text-xs font-semibold text-slate-500">
            審批診所／寵物商戶認領申請，並一鍵開通 Pro 優惠橫幅或 Featured 精選置頂方案
          </div>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={loading}
          className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
        >
          重新整理
        </button>
      </div>

      {migrationPending ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          尚未建立商戶認領與方案資料表，請先到 Supabase SQL Editor 執行 `supabase/migrations/046_pet_industries_and_merchant_portal.sql`。
        </div>
      ) : null}

      <div>
        <div className="text-sm font-black text-slate-900">📋 商戶認領申請列表（{claims.length}）</div>
        <div className="mt-3 space-y-2.5">
          {claims.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-500">
              目前未有商戶認領申請。
            </div>
          ) : (
            claims.map((c) => (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900">
                        {c.guide_places?.name || c.place_id}
                      </span>
                      <span
                        className={[
                          "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                          c.status === "approved"
                            ? "bg-emerald-50 text-emerald-700"
                            : c.status === "rejected"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-800",
                        ].join(" ")}
                      >
                        {c.status === "approved" ? "已批准" : c.status === "rejected" ? "已拒絕" : "待審批"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-600">
                      申請人：{c.applicant_name} · 📞 {c.applicant_phone} · ✉️ {c.applicant_email}
                    </div>
                    {c.business_proof_note ? (
                      <div className="mt-1 text-xs font-medium text-slate-500">
                        證明備註：{c.business_proof_note}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => (editingClaimId === c.id ? setEditingClaimId("") : startEditClaim(c))}
                      disabled={busyId === c.id}
                      className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {editingClaimId === c.id ? "取消編輯" : "✏️ 編輯資料"}
                    </button>
                    {c.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleClaimAction(c, "approve_claim")}
                          disabled={busyId === c.id}
                          className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          ✅ 批准認領
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleClaimAction(c, "reject_claim")}
                          disabled={busyId === c.id}
                          className="rounded-xl bg-amber-600 px-3 py-2 text-xs font-black text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          ✕ 拒絕
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleDeleteClaim(c)}
                      disabled={busyId === c.id}
                      className="rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      🗑️ 刪除
                    </button>
                  </div>
                </div>
                {editingClaimId === c.id ? (
                  <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-black text-slate-600">申請人姓名 *</label>
                        <input
                          type="text"
                          value={editDraft.applicant_name}
                          onChange={(e) => setEditDraft((prev) => ({ ...prev, applicant_name: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-black text-slate-600">聯絡電話 *</label>
                        <input
                          type="text"
                          value={editDraft.applicant_phone}
                          onChange={(e) => setEditDraft((prev) => ({ ...prev, applicant_phone: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-black text-slate-600">商戶電郵（同步綁定帳號）*</label>
                        <input
                          type="email"
                          value={editDraft.applicant_email}
                          onChange={(e) => setEditDraft((prev) => ({ ...prev, applicant_email: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-black text-slate-600">證明備註</label>
                      <input
                        type="text"
                        value={editDraft.business_proof_note}
                        onChange={(e) => setEditDraft((prev) => ({ ...prev, business_proof_note: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingClaimId("")}
                        className="rounded-xl bg-slate-200 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-300"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEditClaim(c.id)}
                        disabled={busyId === c.id}
                        className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {busyId === c.id ? "儲存中…" : "💾 儲存修改"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>

      <div>
        <div className="text-sm font-black text-slate-900">👑 已認證商戶與推廣方案（{claimedPlaces.length}）</div>
        <div className="mt-3 space-y-2.5">
          {claimedPlaces.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-500">
              目前尚未有已認證或付費置頂的商戶。
            </div>
          ) : (
            claimedPlaces.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4">
                <div>
                  <div className="text-sm font-black text-slate-900">{p.name}</div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-500">
                    {p.district} · 目前方案：
                    <span className="font-black text-slate-900">{(p.plan_tier || "free").toUpperCase()}</span>
                    {p.featured_until ? `（置頂至 ${p.featured_until.slice(0, 10)}）` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["free", "pro", "featured"] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void handleUpdateTier(p, tier)}
                      className={[
                        "rounded-xl px-3 py-1.5 text-xs font-black transition",
                        (p.plan_tier || "free") === tier
                          ? tier === "featured"
                            ? "bg-amber-500 text-slate-950"
                            : tier === "pro"
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                      ].join(" ")}
                    >
                      {tier === "featured" ? "👑 精選置頂 (30日)" : tier === "pro" ? "⭐ Pro 版" : "🆓 免費版"}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
