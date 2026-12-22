"use client";

import { useCallback, useEffect, useState } from "react";

import {
  PET_SERVICE_CATEGORIES,
  PET_SERVICE_CATEGORY_MAP,
  type PetServiceCategory,
  type PetServiceItem,
} from "@/lib/services/constants";

type AdminServicesPanelProps = {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
};

const EMPTY_FORM = {
  id: "",
  category: "insurance" as PetServiceCategory,
  name: "",
  tagline: "",
  description: "",
  service_areas: "全港適用",
  highlights: "",
  price_note: "",
  phone: "",
  whatsapp: "",
  website_url: "",
  image_url: "",
  is_featured: false,
  is_active: true,
  sort_order: 100,
};

export default function AdminServicesPanel({ visible, showToast }: AdminServicesPanelProps) {
  const [items, setItems] = useState<PetServiceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [filterCategory, setFilterCategory] = useState<"all" | PetServiceCategory>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/services", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        items?: PetServiceItem[];
        migrationPending?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "載入寵物服務失敗");
      setMigrationPending(Boolean(json.migrationPending));
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "載入寵物服務失敗", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) {
      void loadServices();
    }
  }, [visible, loadServices]);

  if (!visible) return null;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (item: PetServiceItem) => {
    setForm({
      id: item.id,
      category: item.category,
      name: item.name,
      tagline: item.tagline ?? "",
      description: item.description ?? "",
      service_areas: (item.service_areas || []).join(", "),
      highlights: (item.highlights || []).join(", "),
      price_note: item.price_note ?? "",
      phone: item.phone ?? "",
      whatsapp: item.whatsapp ?? "",
      website_url: item.website_url ?? "",
      image_url: item.image_url ?? "",
      is_featured: item.is_featured,
      is_active: item.is_active,
      sort_order: item.sort_order ?? 100,
    });
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      showToast("請填寫服務商或服務名稱", "error");
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/admin/services", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          category: form.category,
          name: form.name.trim(),
          tagline: form.tagline.trim(),
          description: form.description.trim(),
          service_areas: form.service_areas,
          highlights: form.highlights,
          price_note: form.price_note.trim(),
          phone: form.phone.trim(),
          whatsapp: form.whatsapp.trim(),
          website_url: form.website_url.trim(),
          image_url: form.image_url.trim(),
          is_featured: form.is_featured,
          is_active: form.is_active,
          sort_order: Number(form.sort_order) || 100,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "儲存失敗");
      showToast(isEdit ? "已更新寵物服務" : "已新增寵物服務", "success");
      setFormOpen(false);
      await loadServices();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "儲存失敗", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: PetServiceItem, field: "is_active" | "is_featured") => {
    setBusyId(item.id);
    try {
      const res = await fetch("/api/admin/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, [field]: !item[field] }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "更新失敗");
      showToast("已更新狀態", "success");
      await loadServices();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (item: PetServiceItem) => {
    if (!window.confirm(`確定永久刪除「${item.name}」？`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/services?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "刪除失敗");
      showToast("已刪除寵物服務", "success");
      await loadServices();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const visibleItems =
    filterCategory === "all" ? items : items.filter((item) => item.category === filterCategory);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-900">🧭 寵物服務名錄管理（非實體門市）</h2>
          <p className="mt-1 text-xs text-slate-500">
            管理獨立頁面 <code className="font-bold text-sky-700">/services</code> 顯示嘅寵物保險、寵物 Call 車、上門保姆、上門美容／訓練、寵物移民等服務。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadServices()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            重新整理
          </button>
          <button
            type="button"
            onClick={openCreate}
            disabled={migrationPending}
            className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
          >
            ＋ 新增寵物服務
          </button>
        </div>
      </div>

      {migrationPending && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          尚未建立 <code>pet_services</code> 資料表。請先喺 Supabase SQL Editor 執行{" "}
          <code>supabase/migrations/053_pet_services_directory.sql</code>，之後再按「重新整理」。
        </div>
      )}

      {/* 分類篩選 */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilterCategory("all")}
          className={[
            "rounded-full px-3.5 py-1.5 text-xs font-bold",
            filterCategory === "all"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
          ].join(" ")}
        >
          全部 ({items.length})
        </button>
        {PET_SERVICE_CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setFilterCategory(cat.key)}
            className={[
              "rounded-full px-3.5 py-1.5 text-xs font-bold",
              filterCategory === cat.key
                ? "bg-sky-600 text-white"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            {cat.icon} {cat.shortLabel} ({items.filter((i) => i.category === cat.key).length})
          </button>
        ))}
      </div>

      {/* 列表 */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">載入中...</div>
        ) : visibleItems.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            暫時未有寵物服務資料，按右上角「＋ 新增寵物服務」即可開始建立。
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleItems.map((item) => {
              const cat = PET_SERVICE_CATEGORY_MAP[item.category] ?? PET_SERVICE_CATEGORY_MAP.other;
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700">
                        {cat.icon} {cat.shortLabel}
                      </span>
                      <span className="font-black text-slate-900">{item.name}</span>
                      {item.is_featured && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          ⭐ 精選置頂
                        </span>
                      )}
                      {!item.is_active && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                          已下架
                        </span>
                      )}
                    </div>
                    {item.tagline && (
                      <p className="mt-1 text-xs font-semibold text-slate-700">{item.tagline}</p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      {item.price_note && <span>💰 {item.price_note}</span>}
                      {item.whatsapp && <span>💬 WA: {item.whatsapp}</span>}
                      {item.phone && <span>📞 {item.phone}</span>}
                      {item.website_url && <span>🌐 官網連結已設</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggle(item, "is_featured")}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {item.is_featured ? "取消精選" : "設為精選"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggle(item, "is_active")}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {item.is_active ? "下架" : "重新上架"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEdit(item)}
                      className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      編輯
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(item)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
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

      {/* 新增 / 編輯 Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                {form.id ? "編輯寵物服務" : "新增寵物服務"}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">服務分類 *</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value as PetServiceCategory }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {PET_SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat.key} value={cat.key}>
                      {cat.icon} {cat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">服務商 / 服務名稱 *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="例如：OneDegree 寵物保險 / 毛孩專車 Pet Taxi"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">一句簡介（副標題）</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm((prev) => ({ ...prev, tagline: e.target.value }))}
                  placeholder="例如：全港 24 小時點對點寵物接送・可陪睇急診"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">詳細介紹</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="介紹服務內容、適用寵物、預約流程或保障重點..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  服務範圍（以逗號分隔）
                </label>
                <input
                  type="text"
                  value={form.service_areas}
                  onChange={(e) => setForm((prev) => ({ ...prev, service_areas: e.target.value }))}
                  placeholder="全港適用 / 港島, 九龍, 新界"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">收費／學費參考（選填，可隨時修改）</label>
                <input
                  type="text"
                  value={form.price_note}
                  onChange={(e) => setForm((prev) => ({ ...prev, price_note: e.target.value }))}
                  placeholder="例如：月費 HK$168 起 / 單程 HK$180 起"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  重點資料（以逗號分隔，頭 2–3 項顯示喺服務卡彩色橫額下面；請只填官方已核實資料）
                </label>
                <input
                  type="text"
                  value={form.highlights}
                  onChange={(e) => setForm((prev) => ({ ...prev, highlights: e.target.value }))}
                  placeholder="例如：免墊底費, 不限獸醫診所, 支援貓狗異寵"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">WhatsApp 號碼</label>
                <input
                  type="text"
                  value={form.whatsapp}
                  onChange={(e) => setForm((prev) => ({ ...prev, whatsapp: e.target.value }))}
                  placeholder="例如：91234567"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">聯絡電話</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="例如：2345 6789"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">官方網站 / 報價連結</label>
                <input
                  type="url"
                  value={form.website_url}
                  onChange={(e) => setForm((prev) => ({ ...prev, website_url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">封面圖片網址（選填）</label>
                <input
                  type="url"
                  value={form.image_url}
                  onChange={(e) => setForm((prev) => ({ ...prev, image_url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">排序權重（越小越前）</label>
                <input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 100 }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center gap-4 pt-5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
                  />
                  ⭐ 精選推薦置頂
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  />
                  上架顯示
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-black text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
              >
                {saving ? "儲存中..." : "儲存服務"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
