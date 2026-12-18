"use client";

import { useEffect, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";

type Props = {
  showToast: (text: string, tone?: "success" | "error") => void;
};

const STATUS_BADGES: Record<AdoptionRow["status"], { label: string; cls: string }> = {
  pending: { label: "⏳ 待審批", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "✅ 公開領養中", cls: "bg-emerald-100 text-emerald-800" },
  adopted: { label: "🏡 已搵到新家", cls: "bg-sky-100 text-sky-800" },
  rejected: { label: "❌ 已退回", cls: "bg-red-100 text-red-700" },
};

export default function AdminAdoptionsPanel({ showToast }: Props) {
  const [items, setItems] = useState<AdoptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<"all" | AdoptionRow["status"]>("all");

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
        const res = await fetch("/api/admin/adoptions", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: AdoptionRow[];
          migrationPending?: boolean;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取領養清單失敗");
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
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
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(`已更新狀態為：${STATUS_BADGES[status].label}`, "success");
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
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

  return (
    <div className="space-y-6">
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
                  className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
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
                        <span className="text-sm font-black text-slate-900">{item.pet_name}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                          {item.organization_name || "由會員發佈"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-600">{item.story}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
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
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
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
                          const reason = window.prompt(
                            `請輸入退回「${item.pet_name}」嘅原因（必填，例如：資料不足、相片唔清晰、涉及商業買賣）：`,
                          );
                          if (reason === null) return;
                          const trimmed = reason.trim();
                          if (!trimmed) {
                            showToast("退回前必須填寫原因。", "error");
                            return;
                          }
                          if (!window.confirm(`確定要退回「${item.pet_name}」？\n原因：${trimmed}`)) return;
                          void handleStatusChange(item.id, "rejected", trimmed);
                        }}
                        className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                      >
                        退回（填原因）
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
    </div>
  );
}
