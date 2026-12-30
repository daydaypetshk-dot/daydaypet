"use client";

import { useCallback, useEffect, useState } from "react";

type AdminSosOwnerClaimRow = {
  id: string;
  pet_id: string;
  user_id: string;
  claimant_role?: "owner" | "finder" | "witness";
  claimant_role_label?: string;
  applicant_email: string;
  applicant_name: string;
  contact_phone: string;
  proof_note: string;
  proof_image_url: string | null;
  status: "pending" | "approved" | "rejected" | "unbound";
  admin_note: string | null;
  appeal_count: number;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  unbound_at?: string | null;
  unbound_by?: string | null;
  unbound_reason?: string | null;
  unbind_history?: Array<{
    unbound_at: string;
    unbound_by: string;
    reason: string;
  }>;
  pet: {
    id: string;
    pet_name: string;
    pet_type?: string | null;
    breed: string | null;
    district: string | null;
    location?: string | null;
    manual_address?: string | null;
    image_url: string | null;
    status: string | null;
    user_id: string | null;
    case_type?: string | null;
  } | null;
};

const REJECT_PRESETS = [
  "證明相片／合照唔清晰，未能核實身份",
  "未能確認為毛孩主人或原帖發佈人",
  "聯絡資料或核實說明唔齊全",
  "其他（自訂原因）",
] as const;

function formatPetSpeciesLabel(petType?: string | null, breed?: string | null): string {
  const map: Record<string, string> = {
    cat: "貓",
    dog: "狗",
    bird: "雀鳥",
    other: "其他",
  };
  const sp = petType ? map[petType.toLowerCase()] || petType : "";
  if (sp && breed) return `${sp} · ${breed}`;
  return breed || sp || "未標註物種";
}

function formatHktTime(raw?: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
}

export default function AdminSosOwnerClaimsSection({
  showToast,
  onApproved,
  standalone = false,
  onPendingCountChange,
}: {
  showToast: (msg: string, tone?: "error" | "success") => void;
  onApproved?: () => void;
  standalone?: boolean;
  onPendingCountChange?: (count: number) => void;
}) {
  const [claims, setClaims] = useState<AdminSosOwnerClaimRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(standalone);
  const [busyId, setBusyId] = useState("");
  const [rejectTarget, setRejectTarget] = useState<AdminSosOwnerClaimRow | null>(null);
  const [rejectPreset, setRejectPreset] = useState<string>(REJECT_PRESETS[0]);
  const [rejectCustom, setRejectCustom] = useState("");
  const [unbindTarget, setUnbindTarget] = useState<AdminSosOwnerClaimRow | null>(null);
  const [unbindReason, setUnbindReason] = useState("");

  const loadClaims = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/sos-owner-claims", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        claims?: AdminSosOwnerClaimRow[];
      };
      if (res.ok && Array.isArray(json.claims)) {
        setClaims(json.claims);
        const pending = json.claims.filter((c) => c.status === "pending").length;
        onPendingCountChange?.(pending);
        if (standalone || pending > 0) {
          setExpanded(true);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange, standalone]);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const pendingCount = claims.filter((c) => c.status === "pending").length;

  const handleApprove = async (claim: AdminSosOwnerClaimRow) => {
    const isRebind = claim.status === "unbound";
    if (
      !window.confirm(
        `確定${isRebind ? "重新批准並綁定" : "批准"}「${claim.applicant_name}」（${claim.applicant_email}）認領個案「${claim.pet?.pet_name || claim.pet_id}」？\n\n批准後個案會立即綁定至該會員帳戶，主人可自行編輯及標記已尋回。`,
      )
    ) {
      return;
    }
    setBusyId(claim.id);
    try {
      const res = await fetch("/api/admin/sos-owner-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", claimId: claim.id }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "批准失敗");
      showToast("✅ 已批准認領並綁定主人帳戶，已發送電郵通知", "success");
      await loadClaims();
      onApproved?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "批准失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const finalReason =
      rejectPreset === "其他（自訂原因）" ? rejectCustom.trim() : rejectPreset;
    if (!finalReason) {
      showToast("請填寫拒絕原因", "error");
      return;
    }
    setBusyId(rejectTarget.id);
    try {
      const res = await fetch("/api/admin/sos-owner-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject",
          claimId: rejectTarget.id,
          reason: finalReason,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "拒絕失敗");
      showToast("已拒絕認領申請並電郵通知申請人（附原因及申訴連結）", "success");
      setRejectTarget(null);
      setRejectCustom("");
      await loadClaims();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "拒絕失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmUnbind = async () => {
    if (!unbindTarget) return;
    const cleanReason = unbindReason.trim();
    if (!cleanReason) {
      showToast("取消綁定必須填寫原因", "error");
      return;
    }
    setBusyId(unbindTarget.id);
    try {
      const res = await fetch("/api/admin/sos-owner-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unbind",
          claimId: unbindTarget.id,
          reason: cleanReason,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "取消綁定失敗");
      showToast("🔓 已取消個案綁定並記錄原因", "success");
      setUnbindTarget(null);
      setUnbindReason("");
      await loadClaims();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "取消綁定失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  if (!standalone && claims.length === 0 && !loading) {
    return null;
  }

  const isExpanded = standalone || expanded;

  return (
    <div
      className={
        standalone
          ? "rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5"
          : "mb-4 rounded-3xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {standalone ? (
          <div className="flex flex-wrap items-center gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-black text-slate-900">
                  🙋 自動收錄 SOS 個案・認領審批
                </span>
                {pendingCount > 0 ? (
                  <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white">
                    {pendingCount} 宗待審批
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                    共 {claims.length} 宗紀錄
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-500">
                核實主人／拾獲人／目擊者身份並綁定自動收錄 SOS 個案
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2 text-left"
          >
            <span className="text-base font-black text-amber-950">
              🙋 自動收錄 SOS 個案・認領審批
            </span>
            {pendingCount > 0 ? (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white">
                {pendingCount} 宗待審批
              </span>
            ) : (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                共 {claims.length} 宗紀錄
              </span>
            )}
          </button>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadClaims()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {loading ? "讀取中…" : "重新整理"}
          </button>
          {!standalone ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded-xl bg-amber-200/80 px-3 py-1.5 text-xs font-black text-amber-950"
            >
              {expanded ? "收起" : "展開查看"}
            </button>
          ) : null}
        </div>
      </div>

      {isExpanded ? (
        <div className="mt-4 space-y-4">
          {claims.length === 0 && !loading ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm font-semibold text-slate-500">
              暫時未有任何 SOS 個案認領紀錄。
            </div>
          ) : null}
          {claims.map((c) => {
            const caseUrl = `/sos/${encodeURIComponent(c.pet_id)}`;
            const petTitle = c.pet?.pet_name || "（個案已刪除或未能讀取）";
            const speciesText = formatPetSpeciesLabel(c.pet?.pet_type, c.pet?.breed);
            const regionText = [c.pet?.district, c.pet?.location || c.pet?.manual_address]
              .filter(Boolean)
              .join(" · ");

            return (
              <div
                key={c.id}
                className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm space-y-3"
              >
                {/* Target SOS Case Verification Block */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {c.pet?.image_url ? (
                      <a
                        href={caseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200"
                        title="開啟個案頁核對"
                      >
                        <img
                          src={c.pet.image_url}
                          alt={petTitle}
                          className="h-full w-full object-cover"
                        />
                      </a>
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-xs font-bold text-slate-500">
                        無相
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] font-extrabold text-slate-500">
                        📋 被認領個案
                      </div>
                      <div className="truncate text-sm font-black text-slate-900">
                        {petTitle}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-slate-600">
                        <span>🐾 {speciesText}</span>
                        <span>·</span>
                        <span>📍 {regionText || "未填地區"}</span>
                      </div>
                    </div>
                  </div>

                  <a
                    href={caseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-black text-sky-800 hover:bg-sky-100"
                  >
                    🔗 查看個案頁 ↗
                  </a>
                </div>

                {/* Applicant & Proof Info */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-black text-sky-900">
                        申請身份：{c.claimant_role_label || (c.claimant_role === "finder" ? "拾獲人" : c.claimant_role === "witness" ? "目擊者" : "主人")}
                      </span>
                      <span
                        className={[
                          "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                          c.status === "pending"
                            ? "bg-amber-100 text-amber-900"
                            : c.status === "approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : c.status === "unbound"
                                ? "bg-slate-200 text-slate-800"
                                : "bg-rose-100 text-rose-800",
                        ].join(" ")}
                      >
                        {c.status === "pending"
                          ? c.appeal_count > 0
                            ? `📝 申訴重審（第 ${c.appeal_count} 次）`
                            : "待審批"
                          : c.status === "approved"
                            ? "已批准綁定"
                            : c.status === "unbound"
                              ? "已取消綁定"
                              : "未通過"}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-700">
                      申請人：{c.applicant_name}（{c.applicant_email || "無電郵"}）｜電話：{c.contact_phone}
                    </div>
                    <div className="whitespace-pre-line rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
                      {c.proof_note}
                    </div>
                    {c.admin_note && c.status === "rejected" ? (
                      <div className="text-xs font-bold text-rose-700">拒絕原因：{c.admin_note}</div>
                    ) : null}
                    {c.status === "unbound" && c.unbound_reason ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-xs text-slate-700">
                        <div className="font-black text-slate-900">
                          🔓 取消綁定紀錄（{c.unbound_by || "admin"} · {formatHktTime(c.unbound_at)}）
                        </div>
                        <div className="mt-0.5 font-semibold">原因：{c.unbound_reason}</div>
                      </div>
                    ) : null}
                  </div>

                  {c.proof_image_url ? (
                    <a
                      href={c.proof_image_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 overflow-hidden rounded-xl ring-1 ring-slate-200"
                      title="點擊放大查看證明相片"
                    >
                      <img
                        src={c.proof_image_url}
                        alt="申請人證明相片"
                        className="h-20 w-20 object-cover"
                      />
                    </a>
                  ) : null}
                </div>

                {/* Action buttons */}
                {c.status === "pending" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleApprove(c)}
                      className="min-h-[40px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      ✅ 批准並綁定帳戶
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => {
                        setRejectTarget(c);
                        setRejectPreset(REJECT_PRESETS[0]);
                        setRejectCustom("");
                      }}
                      className="min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      ✕ 拒絕（填原因）
                    </button>
                  </div>
                ) : c.status === "approved" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => {
                        setUnbindTarget(c);
                        setUnbindReason("");
                      }}
                      className="min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      🔓 取消綁定（填原因）
                    </button>
                  </div>
                ) : c.status === "unbound" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleApprove(c)}
                      className="min-h-[40px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      🔄 重新批准綁定
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Reject Modal */}
      {rejectTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">拒絕 SOS 個案認領申請</h3>
            <p className="mt-1 text-xs text-slate-600">
              個案：{rejectTarget.pet?.pet_name || rejectTarget.pet_id}｜申請人：{rejectTarget.applicant_name}
            </p>
            <div className="mt-4 space-y-2">
              {REJECT_PRESETS.map((preset) => (
                <label
                  key={preset}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <input
                    type="radio"
                    name="sos-claim-reject-reason"
                    checked={rejectPreset === preset}
                    onChange={() => setRejectPreset(preset)}
                  />
                  <span>{preset}</span>
                </label>
              ))}
              {rejectPreset === "其他（自訂原因）" ? (
                <textarea
                  rows={3}
                  value={rejectCustom}
                  onChange={(e) => setRejectCustom(e.target.value)}
                  placeholder="請輸入具體原因，將連同申訴指示電郵通知申請人..."
                  className="mt-2 w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              ) : null}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[42px] rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => void handleConfirmReject()}
                className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-60"
              >
                確認拒絕並通知申請人
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Unbind Modal (required reason) */}
      {unbindTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setUnbindTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">🔓 取消個案綁定</h3>
            <p className="mt-1 text-xs text-slate-600">
              個案：{unbindTarget.pet?.pet_name || unbindTarget.pet_id}｜現有綁定帳戶：{unbindTarget.applicant_name}
            </p>
            <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              取消後，該會員將唔再擁有此個案嘅編輯／結案權限；後台會保留取消人、時間及原因紀錄。
            </p>
            <label className="mt-3 block">
              <div className="text-xs font-black text-slate-700">取消綁定原因（必填）</div>
              <textarea
                rows={3}
                value={unbindReason}
                onChange={(e) => setUnbindReason(e.target.value)}
                placeholder="例如：誤批個案、核實後發現非同一隻毛孩、申請人要求撤回…"
                className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnbindTarget(null)}
                className="min-h-[42px] rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700"
              >
                返回
              </button>
              <button
                type="button"
                disabled={busyId === unbindTarget.id || !unbindReason.trim()}
                onClick={() => void handleConfirmUnbind()}
                className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
              >
                確認取消綁定
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
