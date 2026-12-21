"use client";

import { useEffect, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import type { AdoptionAgencyRecord } from "@/app/api/adopt/agency/route";

type Props = {
  showToast: (text: string, tone?: "success" | "error") => void;
};

const STATUS_BADGES: Record<AdoptionRow["status"], { label: string; cls: string }> = {
  pending: { label: "⏳ 待審批", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "✅ 公開領養中", cls: "bg-emerald-100 text-emerald-800" },
  adopted: { label: "🏡 已搵到新家", cls: "bg-sky-100 text-sky-800" },
  rejected: { label: "❌ 未通過／已下架", cls: "bg-red-100 text-red-700" },
};

export default function AdminAdoptionsPanel({ showToast }: Props) {
  const [items, setItems] = useState<AdoptionRow[]>([]);
  const [agencies, setAgencies] = useState<AdoptionAgencyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<"all" | AdoptionRow["status"]>("all");
  const [rejectTarget, setRejectTarget] = useState<AdoptionRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [editTarget, setEditTarget] = useState<AdoptionRow | null>(null);
  const [editForm, setEditForm] = useState({ pet_name: "", breed: "", age_text: "", district: "", contact_info: "", story: "" });

  // Quick publish org post form
  const [petName, setPetName] = useState("");
  const [species, setSpecies] = useState<AdoptionRow["species"]>("cat");
  const [breed, setBreed] = useState("");
  const [ageText, setAgeText] = useState("");
  const [orgName, setOrgName] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [story, setStory] = useState("");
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
        setItems(Array.isArray(json.items) ? json.items : []);
        if (agJson?.ok && Array.isArray(agJson.items)) setAgencies(agJson.items);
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
  }, [reloadNonce, showToast]);

  const handleStatusChange = async (id: string, status: AdoptionRow["status"], adminNote?: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, ...(adminNote !== undefined ? { admin_note: adminNote } : {}) }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; emailNotified?: boolean } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(
        status === "rejected"
          ? json.emailNotified
            ? "已退回並以電郵通知發佈者"
            : "已退回並記錄原因"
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

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError("請先填寫原因（必填）。");
      return;
    }
    setRejectError("");
    const ok = await handleStatusChange(rejectTarget.id, "rejected", trimmed);
    if (ok) {
      setRejectTarget(null);
      setRejectReason("");
    }
  };

  const handleSaveAdminEdit = async () => {
    if (!editTarget || busyId) return;
    setBusyId(editTarget.id);
    try {
      const res = await fetch("/api/admin/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editTarget.id, ...editForm }),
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

  const handleQuickPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing) return;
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
          image_url: imageUrl,
          story,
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
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "發佈失敗", "error");
    } finally {
      setPublishing(false);
    }
  };

  const visibleItems = filter === "all" ? items : items.filter((i) => i.status === filter);
  const pendingCount = items.filter((i) => i.status === "pending").length;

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
      showToast(status === "approved" ? `✅ 已批核「${ag.org_name}」機構工作台權限` : `已標記「${ag.org_name}」未通過`, "success");
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6">
      {agencies.length > 0 ? (
        <div className="rounded-3xl border border-indigo-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-black text-slate-900">🏛️ 認證領養機構申請審批（{agencies.length}）</h2>
          <div className="mt-3 space-y-2.5">
            {agencies.map((ag) => (
              <div key={ag.id} className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-slate-900">{ag.org_name}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">
                      {ag.status === "approved" ? "✅ 已認證" : ag.status === "rejected" ? "❌ 未通過" : "⏳ 待批核"}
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
      {migrationPending ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          尚未建立 `pet_adoptions` 資料表，請先在 Supabase SQL Editor 執行 `supabase/migrations/047_pet_adoptions.sql`。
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
              直接把 SPCA / HKDR / LAP / 毛守 等機構待領養毛孩連同官網連結上架至 `/adopt`（免審批即時公開）。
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
            placeholder="機構名稱（如 SPCA / HKDR）"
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
            placeholder="🔗 機構領養申請連結 https://..."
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
          <div className="flex flex-wrap gap-1.5">
            {(["all", "pending", "approved", "adopted", "rejected"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={[
                  "rounded-full px-3 py-1 text-xs font-black",
                  filter === st ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                ].join(" ")}
              >
                {st === "all" ? `全部 (${items.length})` : STATUS_BADGES[st].label}
              </button>
            ))}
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
                        <span className="break-words text-base font-black text-slate-900">{item.pet_name}</span>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                          {item.organization_name || "由會員發佈"}
                        </span>
                      </div>
                      <p className="mt-1.5 break-words text-sm font-medium text-slate-600">{item.story}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500">
                        {item.external_apply_url ? (
                          <a
                            href={item.external_apply_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-rose-700 underline"
                          >
                            🔗 機構官網連結 ↗
                          </a>
                        ) : null}
                        {item.contact_info ? <span>📞 {item.contact_info}</span> : null}
                      </div>
                      {item.status === "rejected" && item.admin_note ? (
                        <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800">
                          原因：{item.admin_note}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:w-auto lg:shrink-0 lg:border-t-0 lg:pt-0">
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
                          contact_info: item.contact_info || "",
                          story: item.story || "",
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
                        onClick={() => void handleStatusChange(item.id, "approved")}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        ✅ 批准上架
                      </button>
                    ) : null}
                    {item.status !== "adopted" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleStatusChange(item.id, "adopted")}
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
                          setRejectError("");
                        }}
                        className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                      >
                        {item.status === "pending" ? "未通過（填原因）" : "下架（填原因）"}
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

      {editTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => { if (!busyId) setEditTarget(null); }}
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900">✏️ 編輯領養帖：{editTarget.pet_name}</h3>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">毛孩名字</span>
                  <input value={editForm.pet_name} onChange={(e) => setEditForm((f) => ({ ...f, pet_name: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">品種</span>
                  <input value={editForm.breed} onChange={(e) => setEditForm((f) => ({ ...f, breed: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">年齡</span>
                  <input value={editForm.age_text} onChange={(e) => setEditForm((f) => ({ ...f, age_text: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">地區</span>
                  <input value={editForm.district} onChange={(e) => setEditForm((f) => ({ ...f, district: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">聯絡方式</span>
                <input value={editForm.contact_info} onChange={(e) => setEditForm((f) => ({ ...f, contact_info: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">簡介與領養條件</span>
                <textarea rows={3} value={editForm.story} onChange={(e) => setEditForm((f) => ({ ...f, story: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700">取消</button>
              <button type="button" disabled={Boolean(busyId)} onClick={() => void handleSaveAdminEdit()} className="min-h-[44px] rounded-2xl bg-emerald-600 px-5 py-2 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-60">💾 儲存修改</button>
            </div>
          </div>
        </div>
      ) : null}

      {rejectTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adopt-reject-modal-title"
          onClick={() => {
            if (!busyId) setRejectTarget(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="adopt-reject-modal-title" className="text-lg font-black text-slate-900">
              {rejectTarget.status === "pending" ? "未通過領養帖" : "下架領養帖"}：{rejectTarget.pet_name}
            </h3>
            <p className="mt-1.5 text-sm font-semibold text-slate-600">
              原因會記錄喺系統並以電郵通知發佈者，請揀選或輸入清楚嘅原因。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                "資料不足，請補充毛孩背景、年齡或健康情況",
                "相片唔清晰，請重新上載清晰正面相",
                "涉嫌商業買賣或不符合領養條件",
                "重複發佈相同領養帖",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRejectReason(preset);
                    setRejectError("");
                  }}
                  className="min-h-[36px] rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-amber-50 hover:border-amber-300"
                >
                  {preset}
                </button>
              ))}
            </div>
            <label className="mt-4 block">
              <span className="text-sm font-black text-slate-800">退回原因（必填）</span>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError("");
                }}
                placeholder="請輸入退回原因，例如：請補充領養條件及清晰相片…"
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-900 outline-none focus:border-amber-500"
              />
            </label>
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
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200 disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmReject()}
                className="min-h-[44px] rounded-2xl bg-amber-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {busyId === rejectTarget.id
                  ? "處理中…"
                  : rejectTarget.status === "pending"
                    ? "確認未通過並通知用戶"
                    : "確認下架並通知用戶"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
