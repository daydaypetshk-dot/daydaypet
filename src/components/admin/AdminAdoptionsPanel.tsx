"use client";

import { useEffect, useMemo, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import type { AdoptionAgencyRecord } from "@/app/api/adopt/agency/route";
import type {
  AdoptionFeeItem,
  AdoptionFeeType,
  AdoptionReportRecord,
  AdoptionSourceOrgRecord,
} from "@/lib/adoptions/meta";

type Props = {
  showToast: (text: string, tone?: "success" | "error") => void;
  onPendingCountChange?: (count: number) => void;
};

const STATUS_BADGES: Record<AdoptionRow["status"], { label: string; cls: string }> = {
  pending: { label: "⏳ 待審批", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "✅ 公開領養中", cls: "bg-emerald-100 text-emerald-800" },
  adopted: { label: "🏡 已搵到新家", cls: "bg-sky-100 text-sky-800" },
  rejected: { label: "❌ 未通過／已落架", cls: "bg-red-100 text-red-700" },
};

function formatDateTimeHK(iso?: string | null): string {
  if (!iso) return "未覆查";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function daysSince(iso?: string | null): number {
  if (!iso) return 999;
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return 999;
  return Math.floor(ms / (24 * 60 * 60 * 1000));
}

export default function AdminAdoptionsPanel({ showToast, onPendingCountChange }: Props) {
  const [items, setItems] = useState<AdoptionRow[]>([]);
  const [agencies, setAgencies] = useState<AdoptionAgencyRecord[]>([]);
  const [sourceOrgs, setSourceOrgs] = useState<AdoptionSourceOrgRecord[]>([]);
  const [reports, setReports] = useState<AdoptionReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [sectionTab, setSectionTab] = useState<"listings" | "reports" | "orgs">("listings");
  const [filter, setFilter] = useState<"all" | AdoptionRow["status"]>("all");
  const [verifySort, setVerifySort] = useState<
    "created_desc" | "verified_asc" | "verified_desc" | "stale_7d"
  >("created_desc");

  // Reject / Takedown modal
  const [rejectTarget, setRejectTarget] = useState<AdoptionRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectMarkFake, setRejectMarkFake] = useState(false);
  const [rejectError, setRejectError] = useState("");

  // Edit modal
  const [editTarget, setEditTarget] = useState<AdoptionRow | null>(null);
  const [editForm, setEditForm] = useState<{
    pet_name: string;
    breed: string;
    age_text: string;
    district: string;
    organization_name: string;
    source_url: string;
    contact_info: string;
    story: string;
    fee_type: AdoptionFeeType;
    fee_items: AdoptionFeeItem[];
    fee_note: string;
  }>({
    pet_name: "",
    breed: "",
    age_text: "",
    district: "",
    organization_name: "",
    source_url: "",
    contact_info: "",
    story: "",
    fee_type: "free",
    fee_items: [],
    fee_note: "",
  });

  // Source Org verification modal
  const [verifyOrgTarget, setVerifyOrgTarget] = useState<{
    org_name: string;
    verified: boolean;
    registration_info: string;
    contact_email_confirmed: string;
    fake_warning: boolean;
    fake_warning_reason: string;
  } | null>(null);
  const [newOrgName, setNewOrgName] = useState("");

  // Quick publish org post form
  const [petName, setPetName] = useState("");
  const [species, setSpecies] = useState<AdoptionRow["species"]>("cat");
  const [breed, setBreed] = useState("");
  const [ageText, setAgeText] = useState("");
  const [orgName, setOrgName] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [story, setStory] = useState("");
  const [quickFeeType, setQuickFeeType] = useState<AdoptionFeeType>("free");
  const [quickFeeItems, setQuickFeeItems] = useState<AdoptionFeeItem[]>([{ item: "", amount: "" }]);
  const [publishing, setPublishing] = useState(false);

  const [reloadNonce, setReloadNonce] = useState(0);
  const triggerReload = () => setReloadNonce((n) => n + 1);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const [res, agRes] = await Promise.all([
          fetch("/api/admin/adoptions", { cache: "no-store" }),
          fetch("/api/admin/agencies", { cache: "no-store" }),
        ]);
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: AdoptionRow[];
          sourceOrgs?: AdoptionSourceOrgRecord[];
          reports?: AdoptionReportRecord[];
          pendingCount?: number;
          openReportCount?: number;
          migrationPending?: boolean;
          error?: string;
        } | null;
        const agJson = (await agRes.json().catch(() => null)) as {
          ok?: boolean;
          items?: AdoptionAgencyRecord[];
        } | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取領養清單失敗");
        setMigrationPending(Boolean(json.migrationPending));
        const nextItems = Array.isArray(json.items) ? json.items : [];
        const nextReports = Array.isArray(json.reports) ? json.reports : [];
        setItems(nextItems);
        setSourceOrgs(Array.isArray(json.sourceOrgs) ? json.sourceOrgs : []);
        setReports(nextReports);
        if (agJson?.ok && Array.isArray(agJson.items)) setAgencies(agJson.items);
        const totalBadge =
          (typeof json.pendingCount === "number"
            ? json.pendingCount
            : nextItems.filter((i) => i.status === "pending").length) +
          (typeof json.openReportCount === "number"
            ? json.openReportCount
            : nextReports.filter((r) => r.status === "open").length);
        onPendingCountChange?.(totalBadge);
      } catch (err) {
        if (!cancelled) showToast(err instanceof Error ? err.message : "讀取失敗", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, showToast, onPendingCountChange]);

  const handleStatusChange = async (
    item: AdoptionRow,
    status: AdoptionRow["status"],
    adminNote?: string,
    markSourceFake?: boolean,
  ) => {
    if (busyId) return false;

    if (status === "approved") {
      if (item.fee_type === "paid") {
        const validFeeItems = (item.fee_items || []).filter(
          (f) => String(f.item || "").trim() && String(f.amount || "").trim(),
        );
        if (validFeeItems.length === 0) {
          showToast(
            "❌ 此領養帖標示為「收費」，但未填寫收費項目及金額，未能批准上架。請先按「編輯」補齊收費明細。",
            "error",
          );
          return false;
        }
      }
      if (item.source_org_fake_warning) {
        const ok = window.confirm(
          `🚨 嚴重警示：來源機構「${item.organization_name || "未知"}」曾被查證涉及假領養（${item.source_org_fake_warning_reason || "假領養警示"}）！\n確定仍要批准此領養帖上架？`,
        );
        if (!ok) return false;
      } else if (!item.source_org_verified) {
        const ok = window.confirm(
          `⚠️ 提示：此來源機構「${item.organization_name || "未列明"}」尚未驗證。\n確認資料真確無誤，照常批准上領養牆？`,
        );
        if (!ok) return false;
      }
    }

    setBusyId(item.id);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          status,
          ...(adminNote !== undefined ? { admin_note: adminNote } : {}),
          ...(markSourceFake ? { mark_source_fake: true } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        emailNotified?: boolean;
        sourceOrgFlagged?: boolean;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(
        status === "rejected"
          ? json.sourceOrgFlagged
            ? "已落架並標記該來源機構為「假領養警示」"
            : json.emailNotified
              ? "已未通過／落架並以電郵通知發佈者"
              : "已未通過／落架並保留紀錄"
          : `已更新狀態為：${STATUS_BADGES[status].label}`,
        "success",
      );
      triggerReload();
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
      return false;
    } finally {
      setBusyId("");
    }
  };

  const handleTouchVerified = async (item: AdoptionRow) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          last_verified_at: new Date().toISOString(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新失敗");
      showToast(`✅ 已更新「${item.pet_name}」最後覆查日期`, "success");
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError("請先選擇或填寫原因（必填）。");
      return;
    }
    setRejectError("");
    const ok = await handleStatusChange(rejectTarget, "rejected", trimmed, rejectMarkFake);
    if (ok) {
      setRejectTarget(null);
      setRejectReason("");
      setRejectMarkFake(false);
    }
  };

  const handleSaveAdminEdit = async () => {
    if (!editTarget || busyId) return;
    setBusyId(editTarget.id);
    try {
      const cleanFeeItems =
        editForm.fee_type === "paid"
          ? editForm.fee_items.filter((f) => f.item.trim() || f.amount.trim())
          : [];
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editTarget.id,
          pet_name: editForm.pet_name,
          breed: editForm.breed,
          age_text: editForm.age_text,
          district: editForm.district,
          organization_name: editForm.organization_name,
          source_url: editForm.source_url,
          external_apply_url: editForm.source_url,
          contact_info: editForm.contact_info,
          story: editForm.story,
          fee_type: editForm.fee_type,
          fee_items: cleanFeeItems,
          fee_note: editForm.fee_note,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存失敗");
      showToast("✅ 已更新領養帖資料", "success");
      setEditTarget(null);
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "儲存失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (item: AdoptionRow) => {
    if (!window.confirm(`確定永久刪除「${item.pet_name}」的領養帖嗎？`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/adoptions?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      showToast("已刪除領養帖", "success");
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleResolveReport = async (
    report: AdoptionReportRecord,
    nextStatus: "resolved" | "dismissed",
  ) => {
    if (busyId) return;
    setBusyId(report.id);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resolve_report",
          report_id: report.id,
          report_status: nextStatus,
          resolution_note: nextStatus === "dismissed" ? "管理員查證後維持原狀" : "管理員已跟進處理",
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新舉報失敗");
      showToast(nextStatus === "dismissed" ? "已標記舉報為忽略" : "已標記舉報為已處理", "success");
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleSaveSourceOrg = async () => {
    if (!verifyOrgTarget || busyId) return;
    if (
      verifyOrgTarget.verified &&
      (!verifyOrgTarget.registration_info.trim() || !verifyOrgTarget.contact_email_confirmed.trim())
    ) {
      showToast("設為「已驗證機構」必須記錄機構登記資料及負責人電郵確認", "error");
      return;
    }
    setBusyId(verifyOrgTarget.org_name);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_source_org",
          org_name: verifyOrgTarget.org_name,
          verified: verifyOrgTarget.verified,
          registration_info: verifyOrgTarget.registration_info,
          contact_email_confirmed: verifyOrgTarget.contact_email_confirmed,
          fake_warning: verifyOrgTarget.fake_warning,
          fake_warning_reason: verifyOrgTarget.fake_warning_reason,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存機構狀態失敗");
      showToast(`✅ 已更新來源機構「${verifyOrgTarget.org_name}」設定`, "success");
      setVerifyOrgTarget(null);
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "儲存失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleQuickPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing) return;
    const cleanFeeItems =
      quickFeeType === "paid"
        ? quickFeeItems.filter((f) => f.item.trim() && f.amount.trim())
        : [];
    if (quickFeeType === "paid" && cleanFeeItems.length === 0) {
      showToast("收費領養帖必須填寫至少一項收費項目同金額", "error");
      return;
    }
    setPublishing(true);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_type: "organization",
          pet_name: petName,
          species,
          breed,
          age_text: ageText,
          organization_name: orgName,
          external_apply_url: externalUrl,
          source_url: externalUrl,
          image_url: imageUrl,
          story,
          fee_type: quickFeeType,
          fee_items: cleanFeeItems,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "發佈失敗");
      showToast(`🎉 已直接上架「${petName}」到領養牆！`, "success");
      setPetName("");
      setBreed("");
      setAgeText("");
      setOrgName("");
      setExternalUrl("");
      setImageUrl("");
      setStory("");
      setQuickFeeType("free");
      setQuickFeeItems([{ item: "", amount: "" }]);
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "發佈失敗", "error");
    } finally {
      setPublishing(false);
    }
  };

  const pendingCount = items.filter((i) => i.status === "pending").length;
  const openReports = reports.filter((r) => r.status === "open");

  const visibleItems = useMemo(() => {
    let list = filter === "all" ? [...items] : items.filter((i) => i.status === filter);
    if (verifySort === "stale_7d") {
      list = list.filter((i) => daysSince(i.last_verified_at) >= 7);
      list.sort(
        (a, b) =>
          (Date.parse(a.last_verified_at || "") || 0) -
          (Date.parse(b.last_verified_at || "") || 0),
      );
    } else if (verifySort === "verified_asc") {
      list.sort(
        (a, b) =>
          (Date.parse(a.last_verified_at || "") || 0) -
          (Date.parse(b.last_verified_at || "") || 0),
      );
    } else if (verifySort === "verified_desc") {
      list.sort(
        (a, b) =>
          (Date.parse(b.last_verified_at || "") || 0) -
          (Date.parse(a.last_verified_at || "") || 0),
      );
    }
    return list;
  }, [items, filter, verifySort]);

  // Combine sourceOrgs from settings + any org_name seen on items
  const allOrgNames = useMemo(() => {
    const map = new Map<string, AdoptionSourceOrgRecord>();
    for (const org of sourceOrgs) {
      map.set(org.org_name.trim().toLowerCase(), org);
    }
    for (const item of items) {
      const name = String(item.organization_name || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          org_key: key,
          org_name: name,
          verified: false,
          fake_warning: false,
          updated_at: item.created_at,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.org_name.localeCompare(b.org_name, "zh-HK"));
  }, [sourceOrgs, items]);

  const handleReviewAgency = async (ag: AdoptionAgencyRecord, status: "approved" | "rejected") => {
    if (busyId) return;
    setBusyId(ag.id);
    try {
      const res = await fetch("/api/admin/agencies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: ag.id,
          status,
          ...(status === "rejected" ? { admin_note: "未能核實機構資格，請補充資料再試" } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "操作失敗");
      showToast(
        status === "approved"
          ? `✅ 已批核「${ag.org_name}」機構工作台權限`
          : `已標記「${ag.org_name}」未通過`,
        "success",
      );
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <button
          type="button"
          onClick={() => setSectionTab("listings")}
          className={[
            "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition",
            sectionTab === "listings"
              ? "bg-slate-900 text-white"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100",
          ].join(" ")}
        >
          <span>❤️ 領養帖審批與管理</span>
          {pendingCount > 0 ? (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-white">
              {pendingCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setSectionTab("reports")}
          className={[
            "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition",
            sectionTab === "reports"
              ? "bg-slate-900 text-white"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100",
          ].join(" ")}
        >
          <span>🚩 用戶舉報處理</span>
          {openReports.length > 0 ? (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black text-white">
              {openReports.length}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setSectionTab("orgs")}
          className={[
            "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition",
            sectionTab === "orgs"
              ? "bg-slate-900 text-white"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100",
          ].join(" ")}
        >
          <span>🏛️ 來源機構驗證與警示（{allOrgNames.length}）</span>
        </button>
      </div>

      {migrationPending ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          尚未建立 `pet_adoptions` 資料表，請先在 Supabase SQL Editor 執行 `supabase/migrations/047_pet_adoptions.sql`。
        </div>
      ) : null}

      {/* SECTION 2: USER REPORTS */}
      {sectionTab === "reports" ? (
        <div className="rounded-3xl border border-red-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-slate-900">
                🚩 領養帖用戶舉報（未處理 {openReports.length} ／ 全部 {reports.length}）
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                用戶舉報無需留個人資料；管理員查證後可直接落架並標記來源機構假領養警示。
              </p>
            </div>
          </div>

          {reports.length === 0 ? (
            <div className="py-10 text-center text-sm font-semibold text-slate-500">暫無用戶舉報紀錄</div>
          ) : (
            <div className="mt-4 space-y-3">
              {reports.map((rep) => {
                const targetPost = items.find((i) => i.id === rep.adoption_id);
                return (
                  <div
                    key={rep.id}
                    className={[
                      "flex flex-col gap-3 rounded-2xl border p-4 lg:flex-row lg:items-center lg:justify-between",
                      rep.status === "open"
                        ? "border-red-200 bg-red-50/40"
                        : "border-slate-200 bg-slate-50/60",
                    ].join(" ")}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{rep.pet_name}</span>
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-black text-red-800">
                          {rep.reason_label}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                          {rep.organization_name || "未列明來源"}
                        </span>
                        <span
                          className={[
                            "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                            rep.status === "open"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-emerald-100 text-emerald-800",
                          ].join(" ")}
                        >
                          {rep.status === "open"
                            ? "⏳ 待查證"
                            : rep.status === "dismissed"
                              ? "已忽略"
                              : "✅ 已處理"}
                        </span>
                      </div>
                      {rep.note ? (
                        <div className="text-xs font-semibold text-slate-700">補充：{rep.note}</div>
                      ) : null}
                      <div className="text-[11px] font-semibold text-slate-500">
                        舉報時間：{formatDateTimeHK(rep.created_at)}
                        {rep.resolution_note ? ` · 處理備註：${rep.resolution_note}` : ""}
                      </div>
                    </div>

                    {rep.status === "open" ? (
                      <div className="flex flex-wrap gap-2">
                        {targetPost && targetPost.status !== "rejected" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(targetPost);
                              setRejectReason(rep.reason_label);
                              setRejectMarkFake(rep.reason === "suspected_fake");
                              setRejectError("");
                            }}
                            className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-black text-white hover:bg-red-700"
                          >
                            🛑 查證落架（填原因）
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleResolveReport(rep, "resolved")}
                          className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          ✅ 標記已處理
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleResolveReport(rep, "dismissed")}
                          className="rounded-xl bg-slate-200 px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-300 disabled:opacity-60"
                        >
                          忽略
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* SECTION 3: SOURCE ORGS VERIFICATION & FAKE WARNINGS */}
      {sectionTab === "orgs" ? (
        <div className="rounded-3xl border border-indigo-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">🏛️ 來源機構驗證與假領養警示</h2>
              <p className="text-xs font-semibold text-slate-500">
                驗證基準：機構登記資料＋負責人電郵確認（確認記錄留後台）。前台只會為「已驗證機構」顯示標記。
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="新增機構名稱…"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newOrgName.trim();
                  if (!clean) return;
                  setVerifyOrgTarget({
                    org_name: clean,
                    verified: true,
                    registration_info: "",
                    contact_email_confirmed: "",
                    fake_warning: false,
                    fake_warning_reason: "",
                  });
                  setNewOrgName("");
                }}
                className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white hover:bg-indigo-700"
              >
                ➕ 新增／驗證
              </button>
            </div>
          </div>

          {allOrgNames.length === 0 ? (
            <div className="py-10 text-center text-sm font-semibold text-slate-500">暫無來源機構紀錄</div>
          ) : (
            <div className="mt-4 space-y-3">
              {allOrgNames.map((org) => (
                <div
                  key={org.org_key}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900">{org.org_name}</span>
                      {org.verified ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-black text-emerald-800">
                          ✅ 已驗證機構
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                          未驗證
                        </span>
                      )}
                      {org.fake_warning ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-black text-red-800">
                          🚨 假領養警示
                        </span>
                      ) : null}
                    </div>
                    {org.verified ? (
                      <div className="text-xs font-semibold text-slate-600">
                        登記資料：{org.registration_info || "—"} · 負責人電郵確認：{org.contact_email_confirmed || "—"}
                        {org.verified_at ? ` · 確認時間：${formatDateTimeHK(org.verified_at)}` : ""}
                      </div>
                    ) : null}
                    {org.fake_warning ? (
                      <div className="text-xs font-bold text-red-700">
                        警示原因：{org.fake_warning_reason || "查證涉及假領養"}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setVerifyOrgTarget({
                        org_name: org.org_name,
                        verified: org.verified,
                        registration_info: org.registration_info || "",
                        contact_email_confirmed: org.contact_email_confirmed || "",
                        fake_warning: org.fake_warning,
                        fake_warning_reason: org.fake_warning_reason || "",
                      })
                    }
                    className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:bg-slate-800"
                  >
                    ⚙️ 管理驗證／警示
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* SECTION 1: LISTINGS */}
      {sectionTab === "listings" ? (
        <>
          {agencies.length > 0 ? (
            <div className="rounded-3xl border border-indigo-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-black text-slate-900">
                🏛️ 認證領養機構申請審批（{agencies.length}）
              </h2>
              <div className="mt-3 space-y-2.5">
                {agencies.map((ag) => (
                  <div
                    key={ag.id}
                    className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{ag.org_name}</span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">
                          {ag.status === "approved"
                            ? "✅ 已認證"
                            : ag.status === "rejected"
                              ? "❌ 未通過"
                              : "⏳ 待批核"}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-600">
                        聯絡人：{ag.contact_name} · 📞 {ag.contact_phone} · ✉️ {ag.user_email}
                      </div>
                      {ag.note ? <div className="mt-0.5 text-xs text-slate-500">{ag.note}</div> : null}
                    </div>
                    {ag.status === "pending" ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === ag.id}
                          onClick={() => void handleReviewAgency(ag, "approved")}
                          className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          ✅ 批准開通工作台
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ag.id}
                          onClick={() => void handleReviewAgency(ag, "rejected")}
                          className="rounded-xl bg-amber-100 px-3.5 py-2 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                        >
                          未通過
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Quick Admin Org Adoption Post Publisher */}
          <form
            onSubmit={(e) => void handleQuickPublish(e)}
            className="rounded-3xl border border-rose-200/80 bg-rose-50/40 p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-slate-900">➕ 管理員快速上架機構領養 POST</h2>
                <p className="text-xs font-semibold text-slate-600">
                  直接把 SPCA / HKDR / LAP / 毛守 等機構待領養毛孩連同原帖連結上架至 `/adopt`。
                </p>
              </div>
              <a
                href="/adopt"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
              >
                開啟領養牆預覽 ↗
              </a>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                value={petName}
                onChange={(e) => setPetName(e.target.value)}
                placeholder="毛孩名字 *"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <select
                value={species}
                onChange={(e) => setSpecies(e.target.value as AdoptionRow["species"])}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="cat">🐱 貓咪</option>
                <option value="dog">🐶 狗狗</option>
                <option value="rabbit">🐰 兔仔</option>
                <option value="bird">🦜 雀鳥</option>
                <option value="other">🐾 其他寵物</option>
              </select>
              <input
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="來源機構名稱（如 SPCA / HKDR）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="品種（如 唐貓、唐狗）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                value={ageText}
                onChange={(e) => setAgeText(e.target.value)}
                placeholder="年齡（如 約 1 歲）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="毛孩相片網址 https://..."
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="🔗 原帖／機構連結 https://..."
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                required
                value={story}
                onChange={(e) => setStory(e.target.value)}
                placeholder="簡介與領養條件 *"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white/80 p-3 ring-1 ring-rose-100">
              <span className="text-xs font-black text-slate-700">領養費：</span>
              <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                <input
                  type="radio"
                  name="quick-fee-type"
                  checked={quickFeeType === "free"}
                  onChange={() => setQuickFeeType("free")}
                />
                免費
              </label>
              <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                <input
                  type="radio"
                  name="quick-fee-type"
                  checked={quickFeeType === "paid"}
                  onChange={() => setQuickFeeType("paid")}
                />
                收費（必須列明項目及金額）
              </label>
              {quickFeeType === "paid" ? (
                <div className="mt-2 w-full space-y-2">
                  {quickFeeItems.map((fi, idx) => (
                    <div key={idx} className="flex flex-wrap gap-2">
                      <input
                        value={fi.item}
                        onChange={(e) =>
                          setQuickFeeItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, item: e.target.value } : x)),
                          )
                        }
                        placeholder="項目（如 絕育費）"
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                      />
                      <input
                        value={fi.amount}
                        onChange={(e) =>
                          setQuickFeeItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)),
                          )
                        }
                        placeholder="金額（如 HK$800）"
                        className="w-36 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                      />
                      {quickFeeItems.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setQuickFeeItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-xl bg-red-50 px-2.5 py-1 text-xs font-black text-red-700"
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setQuickFeeItems((prev) => [...prev, { item: "", amount: "" }])}
                    className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-black text-slate-700"
                  >
                    ➕ 加一項收費
                  </button>
                </div>
              ) : null}
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                disabled={publishing}
                className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-black text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
              >
                {publishing ? "上架中…" : "立即公開上架"}
              </button>
            </div>
          </form>

          {/* Review queue */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">❤️ 領養帖審批與管理</h2>
                {pendingCount > 0 ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-800">
                    {pendingCount} 則待審批
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={verifySort}
                  onChange={(e) => setVerifySort(e.target.value as typeof verifySort)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-800"
                >
                  <option value="created_desc">排序：最新入庫優先</option>
                  <option value="verified_asc">排序：最耐未覆查優先</option>
                  <option value="verified_desc">排序：最近覆查優先</option>
                  <option value="stale_7d">篩選：超過 7 日未覆查</option>
                </select>
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "pending", "approved", "adopted", "rejected"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setFilter(st)}
                      className={[
                        "rounded-full px-3 py-1 text-xs font-black",
                        filter === st
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                      ].join(" ")}
                    >
                      {st === "all" ? `全部 (${items.length})` : STATUS_BADGES[st].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loading ? (
              <div className="py-10 text-center text-sm font-semibold text-slate-500">載入中…</div>
            ) : visibleItems.length === 0 ? (
              <div className="py-10 text-center text-sm font-semibold text-slate-500">暫無領養帖記錄</div>
            ) : (
              <div className="mt-4 space-y-3">
                {visibleItems.map((item) => {
                  const badge = STATUS_BADGES[item.status] ?? STATUS_BADGES.pending;
                  const feeMissing =
                    item.fee_type === "paid" &&
                    !(item.fee_items || []).some((f) => f.item?.trim() && f.amount?.trim());
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 lg:flex-row lg:items-start lg:justify-between"
                    >
                      <div className="flex w-full min-w-0 flex-1 items-start gap-3">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.pet_name}
                            className="h-16 w-16 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-2xl">
                            🐾
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="break-words text-base font-black text-slate-900">
                              {item.pet_name}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                              來源：{item.organization_name || "由會員發佈"}
                            </span>
                            {item.source_org_verified ? (
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-black text-emerald-800">
                                ✅ 已驗證機構
                              </span>
                            ) : (
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                                ⚠️ 未驗證來源
                              </span>
                            )}
                          </div>

                          {item.source_org_fake_warning ? (
                            <div className="mt-2 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-black text-red-800">
                              🚨 來源警示：此機構曾被查證涉及假領養（
                              {item.source_org_fake_warning_reason || "請嚴格核實"}）
                            </div>
                          ) : null}

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold">
                            {item.fee_type === "paid" ? (
                              <span
                                className={[
                                  "rounded-lg px-2.5 py-0.5",
                                  feeMissing
                                    ? "bg-red-100 text-red-800"
                                    : "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
                                ].join(" ")}
                              >
                                {feeMissing
                                  ? "⚠️ 收費帖未填收費項目（批准會被系統擋住）"
                                  : `💰 收費：${(item.fee_items || [])
                                      .map((f) => `${f.item} ${f.amount}`)
                                      .join("、")}`}
                              </span>
                            ) : (
                              <span className="rounded-lg bg-emerald-50 px-2.5 py-0.5 text-emerald-800">
                                💚 領養費：免費
                              </span>
                            )}
                            <span className="text-slate-500">
                              🕒 最後覆查：{formatDateTimeHK(item.last_verified_at)}
                            </span>
                          </div>

                          <p className="mt-1.5 break-words text-sm font-medium text-slate-600">
                            {item.story}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500">
                            {item.source_url || item.external_apply_url ? (
                              <a
                                href={item.source_url || item.external_apply_url || "#"}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-rose-700 underline"
                              >
                                🔗 原帖連結 ↗
                              </a>
                            ) : null}
                            {item.contact_info ? <span>📞 {item.contact_info}</span> : null}
                          </div>
                          {item.status === "rejected" && (item.admin_note || item.takedown_record) ? (
                            <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800">
                              落架／未通過原因：{item.takedown_record?.reason || item.admin_note}
                              {item.takedown_record?.taken_down_at
                                ? `（${formatDateTimeHK(item.takedown_record.taken_down_at)} · ${item.takedown_record.taken_down_by}）`
                                : ""}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:w-auto lg:shrink-0 lg:border-t-0 lg:pt-0">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleTouchVerified(item)}
                          className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                        >
                          🔄 標記今日已覆查
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => {
                            setEditTarget(item);
                            setEditForm({
                              pet_name: item.pet_name || "",
                              breed: item.breed || "",
                              age_text: item.age_text || "",
                              district: item.district || "",
                              organization_name: item.organization_name || "",
                              source_url: item.source_url || item.external_apply_url || "",
                              contact_info: item.contact_info || "",
                              story: item.story || "",
                              fee_type: item.fee_type || "free",
                              fee_items:
                                item.fee_items && item.fee_items.length > 0
                                  ? item.fee_items
                                  : [{ item: "", amount: "" }],
                              fee_note: item.fee_note || "",
                            });
                          }}
                          className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-200 disabled:opacity-60"
                        >
                          ✏️ 編輯
                        </button>
                        {item.status !== "approved" ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleStatusChange(item, "approved")}
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                          >
                            ✅ 批准上架
                          </button>
                        ) : null}
                        {item.status !== "adopted" ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleStatusChange(item, "adopted")}
                            className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-black text-white hover:bg-sky-700 disabled:opacity-60"
                          >
                            🏡 標記已領養
                          </button>
                        ) : null}
                        {item.status !== "rejected" ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectReason(item.admin_note || "");
                              setRejectMarkFake(false);
                              setRejectError("");
                            }}
                            className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                          >
                            {item.status === "pending" ? "未通過（填原因）" : "落架（填原因）"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleDelete(item)}
                          className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          刪除
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Edit Modal */}
      {editTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!busyId) setEditTarget(null);
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">✏️ 編輯領養帖：{editTarget.pet_name}</h3>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">毛孩名字</span>
                  <input
                    value={editForm.pet_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, pet_name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">來源機構</span>
                  <input
                    value={editForm.organization_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, organization_name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">品種</span>
                  <input
                    value={editForm.breed}
                    onChange={(e) => setEditForm((f) => ({ ...f, breed: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">年齡</span>
                  <input
                    value={editForm.age_text}
                    onChange={(e) => setEditForm((f) => ({ ...f, age_text: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">原帖連結</span>
                <input
                  value={editForm.source_url}
                  onChange={(e) => setEditForm((f) => ({ ...f, source_url: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">聯絡方式</span>
                <input
                  value={editForm.contact_info}
                  onChange={(e) => setEditForm((f) => ({ ...f, contact_info: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-4 text-xs font-black text-slate-800">
                  <span>領養費：</span>
                  <label className="inline-flex items-center gap-1">
                    <input
                      type="radio"
                      checked={editForm.fee_type === "free"}
                      onChange={() => setEditForm((f) => ({ ...f, fee_type: "free" }))}
                    />
                    免費
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input
                      type="radio"
                      checked={editForm.fee_type === "paid"}
                      onChange={() => setEditForm((f) => ({ ...f, fee_type: "paid" }))}
                    />
                    收費
                  </label>
                </div>
                {editForm.fee_type === "paid" ? (
                  <div className="mt-2 space-y-2">
                    {editForm.fee_items.map((fi, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input
                          value={fi.item}
                          onChange={(e) =>
                            setEditForm((f) => ({
                              ...f,
                              fee_items: f.fee_items.map((x, i) =>
                                i === idx ? { ...x, item: e.target.value } : x,
                              ),
                            }))
                          }
                          placeholder="項目（如 絕育費）"
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <input
                          value={fi.amount}
                          onChange={(e) =>
                            setEditForm((f) => ({
                              ...f,
                              fee_items: f.fee_items.map((x, i) =>
                                i === idx ? { ...x, amount: e.target.value } : x,
                              ),
                            }))
                          }
                          placeholder="金額（如 HK$800）"
                          className="w-32 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditForm((f) => ({
                              ...f,
                              fee_items: f.fee_items.filter((_, i) => i !== idx),
                            }))
                          }
                          className="rounded-xl bg-red-50 px-2 text-xs font-black text-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditForm((f) => ({
                          ...f,
                          fee_items: [...f.fee_items, { item: "", amount: "" }],
                        }))
                      }
                      className="rounded-xl bg-white px-3 py-1 text-xs font-black text-slate-700 ring-1 ring-slate-200"
                    >
                      ➕ 加一項收費
                    </button>
                  </div>
                ) : null}
              </div>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">簡介與領養條件</span>
                <textarea
                  rows={3}
                  value={editForm.story}
                  onChange={(e) => setEditForm((f) => ({ ...f, story: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleSaveAdminEdit()}
                className="min-h-[44px] rounded-2xl bg-emerald-600 px-5 py-2 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                💾 儲存修改
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Reject / Takedown Modal */}
      {rejectTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!busyId) setRejectTarget(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">
              {rejectTarget.status === "pending" ? "未通過領養帖" : "落架領養帖"}：{rejectTarget.pet_name}
            </h3>
            <p className="mt-1.5 text-sm font-semibold text-slate-600">
              請揀選或填寫原因，後台會保留落架／未通過紀錄。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                "懷疑假領養",
                "收費唔清／未列明收費項目",
                "動物已領養",
                "資料不足，請補充毛孩背景或聯絡方法",
                "相片唔清晰",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRejectReason(preset);
                    setRejectError("");
                    if (preset.includes("假領養")) setRejectMarkFake(true);
                  }}
                  className="min-h-[36px] rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-amber-300 hover:bg-amber-50"
                >
                  {preset}
                </button>
              ))}
            </div>
            <label className="mt-4 block">
              <span className="text-sm font-black text-slate-800">原因（必填）</span>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError("");
                }}
                placeholder="請輸入原因…"
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-900 outline-none focus:border-amber-500"
              />
            </label>
            {rejectTarget.organization_name ? (
              <label className="mt-3 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50/70 p-3 text-xs font-bold text-red-900">
                <input
                  type="checkbox"
                  checked={rejectMarkFake}
                  onChange={(e) => setRejectMarkFake(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  🚨 同時將來源機構「{rejectTarget.organization_name}」加上「假領養警示」標記（日後審批該來源新帖會顯示警告）
                </span>
              </label>
            ) : null}
            {rejectError ? (
              <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                {rejectError}
              </div>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setRejectTarget(null)}
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmReject()}
                className="min-h-[44px] rounded-2xl bg-amber-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {busyId === rejectTarget.id ? "處理中…" : "確認執行"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Source Org Verification Modal */}
      {verifyOrgTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!busyId) setVerifyOrgTarget(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">
              🏛️ 管理來源機構：{verifyOrgTarget.org_name}
            </h3>
            <div className="mt-4 space-y-3">
              <label className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-sm font-black text-emerald-950">
                <input
                  type="checkbox"
                  checked={verifyOrgTarget.verified}
                  onChange={(e) =>
                    setVerifyOrgTarget((v) => (v ? { ...v, verified: e.target.checked } : v))
                  }
                />
                <span>✅ 設為「已驗證機構」（前台領養帖顯示已驗證標記）</span>
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">
                  機構登記資料（例如 88 牌／社團登記編號／官網）
                </span>
                <input
                  value={verifyOrgTarget.registration_info}
                  onChange={(e) =>
                    setVerifyOrgTarget((v) => (v ? { ...v, registration_info: e.target.value } : v))
                  }
                  placeholder="例如：稅務局第 88 條慈善機構編號 91/xxxxx"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">負責人電郵確認紀錄</span>
                <input
                  value={verifyOrgTarget.contact_email_confirmed}
                  onChange={(e) =>
                    setVerifyOrgTarget((v) =>
                      v ? { ...v, contact_email_confirmed: e.target.value } : v,
                    )
                  }
                  placeholder="例如：info@org.hk（2027-01-02 已電郵確認）"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <label className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50/70 p-3 text-sm font-black text-red-900">
                <input
                  type="checkbox"
                  checked={verifyOrgTarget.fake_warning}
                  onChange={(e) =>
                    setVerifyOrgTarget((v) => (v ? { ...v, fake_warning: e.target.checked } : v))
                  }
                />
                <span>🚨 假領養警示標記（審批該來源新帖時顯示警示）</span>
              </label>
              {verifyOrgTarget.fake_warning ? (
                <label className="block">
                  <span className="text-xs font-bold text-red-700">警示原因</span>
                  <input
                    value={verifyOrgTarget.fake_warning_reason}
                    onChange={(e) =>
                      setVerifyOrgTarget((v) =>
                        v ? { ...v, fake_warning_reason: e.target.value } : v,
                      )
                    }
                    placeholder="例如：2027-01-02 查證屬假領養"
                    className="mt-1 w-full rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold"
                  />
                </label>
              ) : null}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyOrgTarget(null)}
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleSaveSourceOrg()}
                className="min-h-[44px] rounded-2xl bg-indigo-600 px-5 py-2 text-sm font-black text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                💾 儲存設定
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
