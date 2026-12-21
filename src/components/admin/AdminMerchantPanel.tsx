"use client";

import { useCallback, useEffect, useState } from "react";
import AdminMerchantTransfersSection from "@/components/admin/AdminMerchantTransfersSection";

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
  signed_proof_url?: string | null;
  is_private_proof?: boolean;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  guide_places?: {
    id: string;
    name: string;
    district: string;
    address: string;
    business_status?: string;
    metadata?: Record<string, unknown> | null;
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

type VerifyChecks = {
  docMatch: boolean;
  publicPhoneConfirmed: boolean;
  emailLinked: boolean;
};

function parseProofNote(raw: string) {
  const text = String(raw || "");
  const isDispute = text.includes("[申訴奪回認領]");
  const proofTypeMatch = text.match(/\[證明類型\]\s*([^\n]+)/);
  const proofPathMatch = text.match(/\[證明檔案\]\s*(claims\/[^\s\n]+)/);
  const proofImgMatch = text.match(/\[證明圖片\]\s*(https?:\/\/[^\s\n]+)/);
  const extraMatch = text.match(/\[補充說明\]\s*([\s\S]+)/);
  const hasStructured = Boolean(proofTypeMatch || proofPathMatch || proofImgMatch || isDispute || text.includes("[商戶認領]"));
  const plainNote = !hasStructured ? text.trim() : (extraMatch?.[1] || "").trim();
  return {
    isDispute,
    proofType: proofTypeMatch?.[1]?.trim() || null,
    proofPath: proofPathMatch?.[1]?.trim() || null,
    legacyPublicUrl: proofImgMatch?.[1]?.trim() || null,
    plainNote,
  };
}

function buildPublicPhoneWhatsApp(phone: string, message: string): string | null {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  const full = digits.length === 8 ? `852${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

/**
 * Admin tab for verifying & approving merchant claim / dispute applications and managing paid tiers.
 */
export default function AdminMerchantPanel({ visible, showToast }: AdminMerchantPanelProps) {
  const [claims, setClaims] = useState<AdminClaimRow[]>([]);
  const [claimedPlaces, setClaimedPlaces] = useState<ClaimedPlaceRow[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string>("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [checksByClaimId, setChecksByClaimId] = useState<Record<string, VerifyChecks>>({});
  const [postApproveNotify, setPostApproveNotify] = useState<{
    placeName: string;
    publicPhone: string | null;
    waUrl: string | null;
  } | null>(null);
  const [editingClaimId, setEditingClaimId] = useState<string>("");
  const [expiryDateByPlaceId, setExpiryDateByPlaceId] = useState<Record<string, string>>({});
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: "emerald" | "amber" | "red";
    onConfirm: () => void;
  } | null>(null);
  const [rejectModalClaim, setRejectModalClaim] = useState<AdminClaimRow | null>(null);
  const [rejectReasonPreset, setRejectReasonPreset] = useState<string>("證明文件唔清晰");
  const [rejectCustomNote, setRejectCustomNote] = useState<string>("");
  const [reviewsList, setReviewsList] = useState<
    Array<{
      id: string;
      place_id: string;
      place_name: string;
      place_district: string;
      author_name: string;
      rating: number;
      content: string;
      is_hidden: boolean;
      merchant_reply: string | null;
      created_at: string;
    }>
  >([]);
  const [reviewsSearch, setReviewsSearch] = useState("");
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [editDraft, setEditDraft] = useState({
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

  const toggleCheck = (claimId: string, field: keyof VerifyChecks) => {
    setChecksByClaimId((prev) => {
      const cur = prev[claimId] ?? { docMatch: false, publicPhoneConfirmed: false, emailLinked: false };
      return { ...prev, [claimId]: { ...cur, [field]: !cur[field] } };
    });
  };

  const isAllChecked = (claimId: string) => {
    const cur = checksByClaimId[claimId];
    return Boolean(cur?.docMatch && cur?.publicPhoneConfirmed && cur?.emailLinked);
  };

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
      setClaims((prev) =>
        prev.map((row) =>
          row.id === claimId
            ? {
                ...row,
                applicant_name: editDraft.applicant_name.trim(),
                applicant_phone: editDraft.applicant_phone.trim(),
                applicant_email: editDraft.applicant_email.trim().toLowerCase(),
                business_proof_note: editDraft.business_proof_note.trim(),
              }
            : row,
        ),
      );
      showToast("✅ 已更新認領申請資料（如更改電郵已同步更新綁定帳號）", "success");
      setEditingClaimId("");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "儲存修改失敗");
    } finally {
      setBusyId("");
    }
  };

  const executeDeleteClaim = async (claim: AdminClaimRow) => {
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

  const handleDeleteClaim = (claim: AdminClaimRow) => {
    if (busyId) return;
    setConfirmDialog({
      title: "確定永久刪除認領紀錄？",
      message: `即將永久刪除「${claim.guide_places?.name || claim.place_id}」（申請人：${claim.applicant_name}）嘅認領申請紀錄，此操作無法復原。`,
      confirmLabel: "🗑️ 確認刪除",
      tone: "red",
      onConfirm: () => {
        setConfirmDialog(null);
        void executeDeleteClaim(claim);
      },
    });
  };

  const executeClaimAction = async (
    claim: AdminClaimRow,
    action: "approve_claim" | "reject_claim",
    label: string,
    overrideNote?: string,
  ) => {
    setBusyId(claim.id);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          claimId: claim.id,
          ...(overrideNote !== undefined ? { adminNote: overrideNote } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        publicPhone?: string | null;
        notifyWhatsAppUrl?: string | null;
        emailNotified?: boolean;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || `${label}失敗`);
      showToast(
        action === "reject_claim"
          ? json.emailNotified
            ? "✅ 已拒絕申請，原因已記錄並電郵通知申請人"
            : "✅ 已拒絕申請並記錄原因"
          : `✅ 已${label}並留底審批紀錄`,
        "success",
      );
      if (action === "approve_claim") {
        setPostApproveNotify({
          placeName: claim.guide_places?.name || "該商戶",
          publicPhone: json.publicPhone ?? null,
          waUrl: json.notifyWhatsAppUrl ?? null,
        });
      }
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : `${label}失敗`);
    } finally {
      setBusyId("");
    }
  };

  const handleClaimAction = (claim: AdminClaimRow, action: "approve_claim" | "reject_claim") => {
    if (busyId) return;
    if (action === "reject_claim") {
      setRejectModalClaim(claim);
      setRejectReasonPreset("證明文件唔清晰");
      setRejectCustomNote("");
      return;
    }
    const parsed = parseProofNote(claim.business_proof_note);
    if (!isAllChecked(claim.id)) {
      showToast("請先逐項勾選 3 項核實清單，確認無冒認後再批准認領。");
      return;
    }
    const label = parsed.isDispute ? "核實並轉移商戶認領" : "批准認領";
    setConfirmDialog({
      title: `確認${label}？`,
      message: `店舖：${claim.guide_places?.name || claim.place_id}\n申請人：${claim.applicant_name}（${claim.applicant_email}）\n批准後系統會自動綁定商戶帳號並記錄審批留底。`,
      confirmLabel: `✅ 確認${label}`,
      tone: "emerald",
      onConfirm: () => {
        setConfirmDialog(null);
        void executeClaimAction(claim, action, label);
      },
    });
  };

  const handleConfirmRejectClaim = () => {
    if (!rejectModalClaim) return;
    const customTrim = rejectCustomNote.trim();
    if (rejectReasonPreset === "其他" && !customTrim) {
      showToast("選擇「其他」時請填寫具體拒絕原因。");
      return;
    }
    const finalReason =
      rejectReasonPreset === "其他"
        ? customTrim
        : customTrim
          ? `${rejectReasonPreset}（${customTrim}）`
          : rejectReasonPreset;
    const targetClaim = rejectModalClaim;
    setRejectModalClaim(null);
    void executeClaimAction(targetClaim, "reject_claim", "拒絕申請", finalReason);
  };

  const formatTierDisplay = (tier: "free" | "pro" | "featured") =>
    tier === "featured"
      ? "👑 精選置頂推廣版（HK$398／月）"
      : tier === "pro"
        ? "⭐ Pro 專業商戶版（HK$198／月）"
        : "FREE 免費認證版（HK$0）";

  const computePlanExpiryIso = (
    place: ClaimedPlaceRow,
    nextTier: "free" | "pro" | "featured",
    customDateStr?: string,
  ): string | null => {
    if (nextTier === "free") return null;
    const pickedDate = (customDateStr ?? expiryDateByPlaceId[place.id] ?? "").trim();
    if (pickedDate && /^\d{4}-\d{2}-\d{2}$/.test(pickedDate)) {
      return `${pickedDate}T23:59:59+08:00`;
    }
    if (place.featured_until) {
      return place.featured_until;
    }
    return getFeaturedExpiryIso(30);
  };

  const executeUpdateTier = async (
    place: ClaimedPlaceRow,
    nextTier: "free" | "pro" | "featured",
    expiryIso: string | null,
  ) => {
    if (busyId) return;
    setBusyId(place.id);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_plan",
          placeId: place.id,
          plan_tier: nextTier,
          is_featured: nextTier === "featured",
          featured_until: expiryIso,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        emailNotified?: boolean;
        inAppNotified?: boolean;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新商戶方案失敗");
      const dateLabel = expiryIso ? `（到期日：${expiryIso.slice(0, 10)}）` : "";
      const notifyNote =
        json.emailNotified && json.inAppNotified
          ? "，已自動寄電郵及發送站內通知予商戶"
          : json.emailNotified
            ? "，已自動寄電郵通知商戶"
            : json.inAppNotified
              ? "，已發送站內通知予商戶"
              : "";
      showToast(`✅ 已更新「${place.name}」為 ${nextTier.toUpperCase()} 方案${dateLabel}${notifyNote}`, "success");
      reload();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "更新商戶方案失敗");
    } finally {
      setBusyId("");
    }
  };

  const requestUpdateTier = (
    place: ClaimedPlaceRow,
    nextTier: "free" | "pro" | "featured",
    mode: "upgrade" | "downgrade" | "expiry",
    customDateStr?: string,
  ) => {
    if (busyId) return;
    const expiryIso = computePlanExpiryIso(place, nextTier, customDateStr);
    const expiryDisplay = expiryIso ? expiryIso.slice(0, 10) : "不適用（免費方案無到期日）";
    const todayHk = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const title =
      mode === "downgrade"
        ? "⚠️ 確認降級至 FREE 免費版"
        : mode === "expiry"
          ? "📅 確認更改商戶方案到期日"
          : "💳 核對付款並確認開通商戶方案";

    const confirmLabel =
      mode === "downgrade"
        ? "確認降級至 FREE"
        : mode === "expiry"
          ? "確認更新到期日"
          : "✅ 確認已收付款，開通";

    const message = [
      `商戶名稱：${place.name}`,
      `新方案：${formatTierDisplay(nextTier)}`,
      `生效日期：${todayHk}`,
      `到期日期：${expiryDisplay}`,
      "",
      mode === "upgrade"
        ? "請先核對已收到商戶 FPS／付款憑證。確認後會即時開通，並自動寄電郵及發送站內通知予商戶負責人。"
        : "確認後會即時生效，並自動寄電郵及發送站內通知予商戶負責人。",
    ].join("\n");

    setConfirmDialog({
      title,
      message,
      confirmLabel,
      tone: mode === "downgrade" ? "red" : "emerald",
      onConfirm: () => {
        setConfirmDialog(null);
        void executeUpdateTier(place, nextTier, expiryIso);
      },
    });
  };

  const loadAdminReviews = useCallback(async (q = "") => {
    setReviewsLoading(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await fetch(`/api/admin/reviews${qs}`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: typeof reviewsList;
      } | null;
      if (res.ok && json?.ok && Array.isArray(json.items)) {
        setReviewsList(json.items);
      }
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminReviews();
  }, [loadAdminReviews]);

  const handleRequestDeletePlace = (place: ClaimedPlaceRow) => {
    if (busyId) return;
    setConfirmDialog({
      title: "🗑️ 永久刪除商戶／指南地點？",
      message: [
        `即將永久刪除：「${place.name}」（${place.district}）`,
        "",
        "此操作會同時永久清走：",
        "• 公開商戶／指南專頁（唔會再公開顯示）",
        "• 所有 E-Shop 商品及免費試食",
        "• 所有優惠券及領券紀錄",
        "• 所有用戶評論及商戶回覆",
        "• 認領申請紀錄",
        "",
        "此操作無法復原，確定永久刪除？",
      ].join("\n"),
      confirmLabel: "🗑️ 確認永久刪除商戶",
      tone: "red",
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          setBusyId(place.id);
          try {
            const res = await fetch(`/api/admin/guide-places?id=${encodeURIComponent(place.id)}`, {
              method: "DELETE",
            });
            const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除商戶失敗");
            showToast(`✅ 已永久刪除「${place.name}」連同相關商品、優惠券及評論`, "success");
            reload();
            void loadAdminReviews(reviewsSearch);
          } catch (err) {
            showToast(err instanceof Error ? err.message : "刪除商戶失敗");
          } finally {
            setBusyId("");
          }
        })();
      },
    });
  };

  const handleRequestDeleteReview = (rev: (typeof reviewsList)[number]) => {
    if (busyId) return;
    setConfirmDialog({
      title: "🗑️ 確認刪除用戶評論（連商戶回覆）？",
      message: [
        `商戶／地點：${rev.place_name}`,
        `評論用戶：${rev.author_name}（${rev.rating}★）`,
        `評論內容：${rev.content.slice(0, 120)}`,
        ...(rev.merchant_reply ? [`商戶回覆：${rev.merchant_reply.slice(0, 80)}`] : []),
        "",
        "刪除後將永久移除此評論及商戶回覆，無法復原。",
      ].join("\n"),
      confirmLabel: "🗑️ 確認永久刪除評論",
      tone: "red",
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          setBusyId(rev.id);
          try {
            const res = await fetch(`/api/admin/reviews?id=${encodeURIComponent(rev.id)}`, {
              method: "DELETE",
            });
            const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除評論失敗");
            setReviewsList((prev) => prev.filter((item) => item.id !== rev.id));
            showToast(`✅ 已永久刪除「${rev.place_name}」嘅用戶評論`, "success");
          } catch (err) {
            showToast(err instanceof Error ? err.message : "刪除評論失敗");
          } finally {
            setBusyId("");
          }
        })();
      },
    });
  };

  const handleUnclaimPlace = async (place: ClaimedPlaceRow) => {
    if (busyId) return;
    if (!window.confirm(`確定要取消「${place.name}」嘅商戶認領權嗎？取消後會即時以電郵通知原有商戶負責人。`)) return;
    setBusyId(place.id);
    try {
      const res = await fetch("/api/admin/merchant-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unclaim_place", placeId: place.id }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; emailNotified?: boolean } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "取消認領失敗");
      showToast(
        json.emailNotified ? "✅ 已取消認領並以電郵通知原商戶負責人" : "✅ 已取消商戶認領",
        "success",
      );
      reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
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
      <AdminMerchantTransfersSection visible={visible} showToast={showToast} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-base font-black text-slate-900">
            <span>🏪 商戶認領審批與變現方案管理</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              🛡️ 防冒認核實版 · {(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7)}
            </span>
          </div>
          <div className="mt-1 text-xs font-semibold text-slate-500">
            核實證明文件與店舖公開電話後批准認領（自動留底管理員審批紀錄），並管理 Pro / Featured 推廣方案
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
              FREE 免費認證 HK$0（最多 5 件產品）
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800 ring-1 ring-emerald-200">
              ⭐ Pro HK$198/月（最多 30 件）
            </span>
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-900 ring-1 ring-amber-200">
              👑 精選置頂 HK$398/月（無限件）
            </span>
            <span className="text-slate-400">· 唔抽佣・唔使年付</span>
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

      {postApproveNotify ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-sm">
          <div className="min-w-0 flex-1 text-xs font-bold leading-relaxed text-emerald-950">
            <div>
              🔔 <strong>安全防冒認提示</strong>：「{postApproveNotify.placeName}」已完成認領！建議即刻通知店舖原本嘅公開電話
              {postApproveNotify.publicPhone ? `（${postApproveNotify.publicPhone}）` : ""}，確保真負責人知情。
            </div>
          </div>
          <div className="flex items-center gap-2">
            {postApproveNotify.waUrl ? (
              <a
                href={postApproveNotify.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
              >
                📲 一鍵 WhatsApp 通知店舖原電話
              </a>
            ) : (
              <span className="text-xs font-bold text-slate-500">（指南條目未有公開電話）</span>
            )}
            <button
              type="button"
              onClick={() => setPostApproveNotify(null)}
              className="rounded-xl bg-white px-2.5 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200"
            >
              關閉
            </button>
          </div>
        </div>
      ) : null}

      {migrationPending ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          尚未建立商戶認領與方案資料表，請先到 Supabase SQL Editor 執行 `supabase/migrations/046_pet_industries_and_merchant_portal.sql`。
        </div>
      ) : null}

      <div>
        <div className="text-sm font-black text-slate-900">📋 商戶認領與申訴列表（{claims.length}）</div>
        <div className="mt-3 space-y-3">
          {claims.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-500">
              目前未有商戶認領申請。
            </div>
          ) : (
            claims.map((c) => {
              const parsed = parseProofNote(c.business_proof_note);
              const publicPhone = String(c.guide_places?.metadata?.phone ?? "").trim();
              const verifyWaUrl = buildPublicPhoneWhatsApp(
                publicPhone,
                `你好，這裡是「日日寵 DayDayPet」管理團隊。我哋收到「${c.guide_places?.name || "貴店"}」嘅商戶認領申請（申請人：${c.applicant_name}），想同你確認係咪貴店本人申請？`,
              );
              const postWaUrl = buildPublicPhoneWhatsApp(
                publicPhone,
                `你好，這裡是「日日寵 DayDayPet」。你嘅店舖「${c.guide_places?.name || "貴店"}」已於日日寵完成商戶認領，如非你本人申請，請即聯絡我哋處理，多謝！`,
              );
              const checks = checksByClaimId[c.id] ?? {
                docMatch: false,
                publicPhoneConfirmed: false,
                emailLinked: false,
              };
              const allChecked = checks.docMatch && checks.publicPhoneConfirmed && checks.emailLinked;

              return (
                <div
                  key={c.id}
                  className={[
                    "rounded-2xl border p-4",
                    parsed.isDispute
                      ? "border-rose-300 bg-rose-50/40"
                      : "border-slate-200 bg-slate-50/50",
                  ].join(" ")}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {c.guide_places?.name || c.place_id}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-black text-slate-700">
                          {`${parsed.isDispute ? "DSP" : "CLM"}-${String(c.id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`}
                        </span>
                        {parsed.isDispute ? (
                          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-black text-white">
                            🚨 申訴奪回認領
                          </span>
                        ) : null}
                        <span
                          className={[
                            "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                            c.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : c.status === "rejected"
                                ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                                : "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
                          ].join(" ")}
                        >
                          {c.status === "approved" ? "已批准" : c.status === "rejected" ? "已拒絕" : "待審批"}
                        </span>
                        {parsed.proofType ? (
                          <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800 ring-1 ring-sky-200">
                            📎 {parsed.proofType}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1.5 text-xs font-semibold text-slate-700">
                        申請人：{c.applicant_name} · 📞 {c.applicant_phone} · ✉️ {c.applicant_email}
                      </div>

                      {c.guide_places?.address ? (
                        <div className="mt-1 text-xs font-medium text-slate-500">
                          📍 指南地址：{c.guide_places.district} · {c.guide_places.address}
                        </div>
                      ) : null}

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
                        <span>🏪 指南原本公開電話：</span>
                        {publicPhone ? (
                          <>
                            <a
                              href={`tel:${publicPhone.replace(/[^\d+]/g, "")}`}
                              className="font-black text-emerald-700 underline underline-offset-2"
                            >
                              {publicPhone}
                            </a>
                            {verifyWaUrl && c.status === "pending" ? (
                              <a
                                href={verifyWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-800 hover:bg-emerald-200"
                              >
                                💬 WhatsApp 公開電話核實
                              </a>
                            ) : null}
                            {postWaUrl && c.status === "approved" ? (
                              <a
                                href={postWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg bg-sky-100 px-2 py-0.5 text-[11px] font-black text-sky-800 hover:bg-sky-200"
                              >
                                📲 WhatsApp 通知原公開電話
                              </a>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-slate-400">未有公開電話（請以證明文件／官網核實）</span>
                        )}
                      </div>

                      {(() => {
                        const previewUrl = c.signed_proof_url || parsed.legacyPublicUrl;
                        if (previewUrl) {
                          return (
                            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
                              <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
                                <img
                                  src={previewUrl}
                                  alt="商戶證明文件"
                                  className="h-16 w-24 rounded-lg bg-slate-100 object-contain p-0.5 ring-1 ring-black/10 transition hover:opacity-90"
                                />
                              </a>
                              <div className="min-w-0 flex-1 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5 font-black text-slate-800">
                                  <span>已上載證明圖片（{parsed.proofType || "證明文件"}）</span>
                                  {c.is_private_proof ? (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 ring-1 ring-emerald-200">
                                      🔒 私人加密桶（10分鐘簽名預覽）
                                    </span>
                                  ) : null}
                                </div>
                                <a
                                  href={previewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-0.5 inline-block font-bold text-sky-700 underline underline-offset-2"
                                >
                                  🔍 按此開啟原圖核對公司名及地址 →
                                </a>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="mt-2 inline-block rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                            ⚠️ 此舊申請未附證明圖片，請務必致電指南公開電話核實
                          </div>
                        );
                      })()}

                      {parsed.plainNote ? (
                        <div className="mt-1.5 text-xs font-medium text-slate-600">
                          備註：{parsed.plainNote}
                        </div>
                      ) : null}

                      {c.admin_note ? (
                        <div className="mt-2 rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-bold text-slate-700 whitespace-pre-wrap">
                          🗂️ {c.admin_note}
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
                            disabled={busyId === c.id || !allChecked}
                            title={!allChecked ? "請先完成下方 3 項核實清單再批准" : ""}
                            className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                          >
                            {parsed.isDispute ? "✅ 核實並轉移綁定" : "✅ 批准認領"}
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

                  {/* Mandatory 3-point anti-impersonation verification checklist for pending claims */}
                  {c.status === "pending" ? (
                    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                      <div className="text-xs font-black text-amber-950">
                        🛡️ 管理員防冒認核實清單（必須逐項確認後方可按「{parsed.isDispute ? "核實並轉移綁定" : "批准認領"}」）：
                      </div>
                      <div className="mt-2 space-y-1.5 text-xs font-semibold text-slate-800">
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={checks.docMatch}
                            onChange={() => toggleCheck(c.id, "docMatch")}
                            className="mt-0.5 h-4 w-4 accent-emerald-600"
                          />
                          <span>證明文件公司名／地址同指南條目吻合</span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={checks.publicPhoneConfirmed}
                            onChange={() => toggleCheck(c.id, "publicPhoneConfirmed")}
                            className="mt-0.5 h-4 w-4 accent-emerald-600"
                          />
                          <span>
                            已致電／WhatsApp 指南入面嘅公開電話（唔係申請人填寫嘅號碼），對方確認係佢哋申請
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={checks.emailLinked}
                            onChange={() => toggleCheck(c.id, "emailLinked")}
                            className="mt-0.5 h-4 w-4 accent-emerald-600"
                          />
                          <span>申請電郵同店舖有關連（公司電郵，或已用文件補足核實）</span>
                        </label>
                      </div>
                    </div>
                  ) : null}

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
                        <textarea
                          rows={2}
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
              );
            })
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
            claimedPlaces.map((p) => {
              const currentDateVal =
                expiryDateByPlaceId[p.id] ?? (p.featured_until ? p.featured_until.slice(0, 10) : "");
              const currentTier: "free" | "pro" | "featured" =
                p.plan_tier === "featured" || p.is_featured
                  ? "featured"
                  : p.plan_tier === "pro"
                    ? "pro"
                    : "free";
              return (
                <div key={p.id} className="space-y-3 rounded-2xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{p.name}</span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-700">
                          {p.district}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
                          {currentTier === "featured"
                            ? "👑 Featured 精選置頂"
                            : currentTier === "pro"
                              ? "⭐ Pro 專業版"
                              : "FREE 免費認證"}
                        </span>
                        {p.featured_until ? (
                          <span className="rounded-full bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] font-black text-sky-800 ring-1 ring-sky-200">
                            📅 到期：{p.featured_until.slice(0, 10)}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs font-medium text-slate-500">{p.address}</div>
                      {p.promo_title ? (
                        <div className="mt-1 text-xs font-bold text-amber-800">🎁 會員優惠：{p.promo_title}</div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => requestUpdateTier(p, "free", "downgrade", "")}
                        className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200 disabled:opacity-60"
                      >
                        FREE 免費版（$0）
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => requestUpdateTier(p, "pro", "upgrade")}
                        className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-black text-white hover:bg-sky-700 disabled:opacity-60"
                      >
                        ⭐ Pro（$198/月）
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => requestUpdateTier(p, "featured", "upgrade")}
                        className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                      >
                        👑 精選置頂（$398/月）
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleUnclaimPlace(p)}
                        className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                      >
                        取消認領（通知商戶）
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleRequestDeletePlace(p)}
                        className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
                      >
                        🗑️ 永久刪除商戶
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                    <label className="text-xs font-bold text-slate-600">📅 設定方案到期日：</label>
                    <input
                      type="date"
                      value={currentDateVal}
                      onChange={(e) =>
                        setExpiryDateByPlaceId((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                    />
                    <button
                      type="button"
                      disabled={busyId === p.id || currentTier === "free" || !currentDateVal}
                      onClick={() => requestUpdateTier(p, currentTier, "expiry", currentDateVal)}
                      title={currentTier === "free" ? "請先開通 Pro 或精選置頂方案" : ""}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      💾 儲存到期日
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Platform Reviews Management (Admin Delete Any Review + Merchant Reply) */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900">
              💬 評價管理（共 {reviewsList.length} 則 · 可刪除任何用戶評論連商戶回覆）
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              支援以商戶名稱、用戶名或評論內容搜尋；管理員可永久刪除測試評論或違規評價（連同商戶回覆一併移除）。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={reviewsSearch}
              onChange={(e) => setReviewsSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void loadAdminReviews(reviewsSearch);
              }}
              placeholder="搜尋商戶名、QA、用戶名…"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            />
            <button
              type="button"
              onClick={() => void loadAdminReviews(reviewsSearch)}
              className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-800"
            >
              🔍 搜尋
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {reviewsLoading ? (
            <div className="rounded-2xl bg-slate-50 p-5 text-center text-xs font-semibold text-slate-500">
              載入評論紀錄中…
            </div>
          ) : reviewsList.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 p-5 text-center text-xs font-semibold text-slate-500">
              暫時未有符合條件的評論紀錄。
            </div>
          ) : (
            reviewsList.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-black text-slate-900">🏪 {rev.place_name}</span>
                    {rev.place_district ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                        {rev.place_district}
                      </span>
                    ) : null}
                    <span className="font-black text-amber-600">{"★".repeat(Math.max(1, Math.min(5, rev.rating)))}</span>
                    <span className="font-semibold text-slate-500">
                      {rev.author_name} · {rev.created_at ? new Date(rev.created_at).toLocaleDateString("zh-HK") : ""}
                    </span>
                    {rev.is_hidden ? (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">
                        已隱藏
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs font-medium text-slate-800 whitespace-pre-wrap">{rev.content}</div>
                  {rev.merchant_reply ? (
                    <div className="rounded-xl bg-emerald-50/70 px-3 py-1.5 text-[11px] font-semibold text-emerald-900">
                      商戶回覆：{rev.merchant_reply}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={busyId === rev.id}
                  onClick={() => handleRequestDeleteReview(rev)}
                  className="shrink-0 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
                >
                  🗑️ 刪除評論
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {rejectModalClaim ? (
        <div
          className="fixed inset-0 z-[1550] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          onClick={() => setRejectModalClaim(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-slate-900">✕ 拒絕商戶認領申請（必須填寫原因）</h3>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              店舖：{rejectModalClaim.guide_places?.name || rejectModalClaim.place_id} · 申請人：
              {rejectModalClaim.applicant_name}
            </p>
            <div className="mt-4 space-y-2">
              <div className="text-xs font-black text-slate-700">請選擇拒絕原因 *</div>
              {["證明文件唔清晰", "未能確認係商戶負責人", "資料唔齊", "其他"].map((reason) => (
                <label
                  key={reason}
                  className={[
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition",
                    rejectReasonPreset === reason
                      ? "border-red-400 bg-red-50 text-red-900"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  ].join(" ")}
                >
                  <input
                    type="radio"
                    name="claim-reject-reason"
                    checked={rejectReasonPreset === reason}
                    onChange={() => setRejectReasonPreset(reason)}
                    className="h-4 w-4 accent-red-600"
                  />
                  <span>{reason === "其他" ? "其他（請喺下方輸入自訂原因）" : reason}</span>
                </label>
              ))}
            </div>
            <div className="mt-3">
              <label className="text-xs font-black text-slate-700">
                {rejectReasonPreset === "其他" ? "自訂拒絕原因 *" : "補充說明（選填，會一併顯示及寄電郵予申請人）"}
              </label>
              <textarea
                rows={3}
                value={rejectCustomNote}
                onChange={(e) => setRejectCustomNote(e.target.value)}
                placeholder={
                  rejectReasonPreset === "其他"
                    ? "請說明具體拒絕原因…"
                    : "例如：請補交較清晰嘅商業登記證副本或店面招牌合照…"
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-500">
              確認拒絕後，申請人會於商戶中心見到上述原因並收到電郵通知，亦可按「補資料申訴」重新提交。
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalClaim(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="button"
                disabled={rejectReasonPreset === "其他" && !rejectCustomNote.trim()}
                onClick={handleConfirmRejectClaim}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
              >
                確認拒絕並通知申請人
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {confirmDialog ? (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-slate-900">{confirmDialog.title}</h3>
            <p className="mt-2 whitespace-pre-line text-xs font-semibold leading-relaxed text-slate-600">
              {confirmDialog.message}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className={[
                  "rounded-xl px-4 py-2 text-xs font-black text-white shadow-sm",
                  confirmDialog.tone === "emerald"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : confirmDialog.tone === "amber"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-red-600 hover:bg-red-700",
                ].join(" ")}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
