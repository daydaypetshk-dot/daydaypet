"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type { SecondhandItemRow } from "@/app/api/secondhand/route";
import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import StartPmButton from "@/components/pm/StartPmButton";
import { DISTRICTS_HK } from "@/lib/pets/district";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

const ITEM_CATEGORIES = [
  "全部用品",
  "籠具 / 推車",
  "貓砂盆 / 貓樹",
  "糧食 / 零食（未開封）",
  "玩具 / 衣服",
  "清潔 / 護理用品",
  "其他用品",
] as const;

const CONDITIONS = ["全新未開封", "9成新", "8成新", "正常使用痕跡"] as const;
const TRADE_METHODS = ["港鐵站面交", "順豐到付", "面交 / 順豐皆可", "自取"] as const;

function buildWhatsAppHref(item: SecondhandItemRow) {
  const digits = String(item.whatsapp_number || "").replace(/\D/g, "");
  if (!digits) return "";
  const fullNumber = digits.length === 8 ? `852${digits}` : digits;
  const priceText = item.is_free ? "免費轉贈" : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`;
  const msg = `你好！我喺「日日寵 DayDayPet 二手市集」見到你發佈嘅【${item.title}】（${priceText}），想查詢仲有冇，唔該晒！`;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(msg)}`;
}

export default function SecondhandMarketSection() {
  const [items, setItems] = useState<SecondhandItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [categoryFilter, setCategoryFilter] = useState("全部用品");
  const [districtFilter, setDistrictFilter] = useState("all");
  const [onlyFree, setOnlyFree] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"approved" | "sold" | "mine">("approved");

  const searchParams = useSearchParams();
  const mineParam = searchParams.get("mine");

  useEffect(() => {
    if (mineParam === "1") {
      setStatusFilter("mine");
    }
  }, [mineParam]);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedItem, setSelectedItem] = useState<SecondhandItemRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Publish form state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("籠具 / 推車");
  const [condition, setCondition] = useState<string>("9成新");
  const [isFree, setIsFree] = useState(false);
  const [priceHkd, setPriceHkd] = useState("");
  const [district, setDistrict] = useState("全港");
  const [tradeMethod, setTradeMethod] = useState<string>("港鐵站面交");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [rulesAgreed, setRulesAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [inlineLoginOpen, setInlineLoginOpen] = useState(false);

  // Restore & persist secondhand form draft so logging in never loses filled fields
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("daydaypet_secondhand_draft_v1");
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, any>;
      if (d.title) setTitle(d.title);
      if (d.category) setCategory(d.category);
      if (d.condition) setCondition(d.condition);
      if (typeof d.isFree === "boolean") setIsFree(d.isFree);
      if (d.priceHkd) setPriceHkd(d.priceHkd);
      if (d.district) setDistrict(d.district);
      if (d.tradeMethod) setTradeMethod(d.tradeMethod);
      if (d.whatsappNumber) setWhatsappNumber(d.whatsappNumber);
      if (d.contactInfo) setContactInfo(d.contactInfo);
      if (d.description) setDescription(d.description);
      if (d.imageUrl) setImageUrl(d.imageUrl);
    } catch {}
  }, []);

  useEffect(() => {
    if (!createOpen) return;
    try {
      window.localStorage.setItem(
        "daydaypet_secondhand_draft_v1",
        JSON.stringify({
          title, category, condition, isFree, priceHkd, district,
          tradeMethod, whatsappNumber, contactInfo, description, imageUrl,
        }),
      );
    } catch {}
  }, [createOpen, title, category, condition, isFree, priceHkd, district, tradeMethod, whatsappNumber, contactInfo, description, imageUrl]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const qs = new URLSearchParams();
        if (statusFilter === "mine") qs.set("mine", "1");
        else qs.set("status", statusFilter);

        const res = await fetch(`/api/secondhand?${qs.toString()}`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          migrationPending?: boolean;
          items?: SecondhandItemRow[];
          viewerUserId?: string | null;
          error?: string;
        } | null;

        if (cancelled) return;
        if (res.status === 401) {
          setItems([]);
          setErrorMsg("請先返回首頁登入會員，即可查看你發佈的二手物品。");
          setLoading(false);
          return;
        }
        if (!res.ok || !json?.ok) throw new Error(json?.error || "載入二手區失敗");
        setErrorMsg(null);
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
        setViewerUserId(json.viewerUserId ?? null);
      } catch (err) {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : "載入失敗");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [statusFilter, reloadNonce]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "全部用品" && item.category !== categoryFilter) return false;
      if (districtFilter !== "all" && item.district !== districtFilter) return false;
      if (onlyFree && !item.is_free) return false;
      if (q) {
        const hay = [item.title, item.category, item.condition, item.district, item.description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryFilter, districtFilter, onlyFree, searchQuery]);

  const handleImageFile = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFormError(null);
    try {
      const url = await uploadPetImage(supabaseBrowser(), file, { folder: "secondhand" });
      if (url) setImageUrl(url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "相片上載失敗");
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!editingId && !rulesAgreed) {
      setFormError("請先勾選確認遵守二手區規則（嚴禁活體動物及處方藥物）。");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      try {
        const { data: sessionData } = await supabaseBrowser().auth.getSession();
        if (sessionData?.session?.access_token) {
          headers.Authorization = `Bearer ${sessionData.session.access_token}`;
        }
      } catch {}
      const res = await fetch("/api/secondhand", {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          title,
          category,
          condition,
          is_free: isFree,
          price_hkd: isFree ? 0 : Number(priceHkd),
          district,
          trade_method: tradeMethod,
          whatsapp_number: whatsappNumber,
          contact_info: contactInfo,
          description,
          image_url: imageUrl,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        autoApproved?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || (editingId ? "儲存修改失敗" : "發佈失敗"));

      const wasEditing = Boolean(editingId);
      setCreateOpen(false);
      setEditingId(null);
      setTitle("");
      setPriceHkd("");
      setIsFree(false);
      setWhatsappNumber("");
      setContactInfo("");
      setDescription("");
      setImageUrl("");
      showToast(
        wasEditing
          ? "✅ 已儲存二手物品修改！"
          : json.autoApproved
            ? "🎉 二手物品已即時公開上架！"
            : "✅ 已提交二手物品！管理員審批通過後將公開顯示。",
      );
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "發佈失敗");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditItem = (item: SecondhandItemRow) => {
    setEditingId(item.id);
    setTitle(item.title || "");
    setCategory(item.category || "其他用品");
    setCondition(item.condition || "9成新");
    setIsFree(Boolean(item.is_free));
    setPriceHkd(String(item.price_hkd || ""));
    setDistrict(item.district || "全港");
    setTradeMethod(item.trade_method || "港鐵站面交");
    setWhatsappNumber(item.whatsapp_number || "");
    setContactInfo(item.contact_info || "");
    setDescription(item.description || "");
    setImageUrl(item.image_url || "");
    setRulesAgreed(true);
    setFormError(null);
    setSelectedItem(null);
    setCreateOpen(true);
  };

  const handleDeleteOwnItem = async (item: SecondhandItemRow) => {
    if (busyId) return;
    if (!window.confirm(`確定永久刪除「${item.title}」嗎？`)) return;
    setBusyId(item.id);
    try {
      const headers: Record<string, string> = {};
      try {
        const { data: sessionData } = await supabaseBrowser().auth.getSession();
        if (sessionData?.session?.access_token) {
          headers.Authorization = `Bearer ${sessionData.session.access_token}`;
        }
      } catch {}
      const res = await fetch(`/api/secondhand?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        credentials: "include",
        headers,
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      showToast("🗑️ 已刪除二手物品");
      setSelectedItem(null);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBusyId("");
    }
  };

  const handleToggleSold = async (item: SecondhandItemRow) => {
    if (busyId) return;
    const nextStatus = item.status === "sold" ? "approved" : "sold";
    setBusyId(item.id);
    try {
      const res = await fetch("/api/secondhand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(nextStatus === "sold" ? "✅ 已標記為已售出／已贈出" : "已重新開放出售");
      setSelectedItem(null);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div>
      {toast ? (
        <div className="mb-4 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-lg">
          {toast}
        </div>
      ) : null}

      {migrationPending ? (
        <div className="mb-5 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
          二手區資料表 `secondhand_items` 尚未建立，請先到 Supabase Dashboard → SQL Editor 執行{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">
            supabase/migrations/049_secondhand_market.sql
          </code>
          。
        </div>
      ) : null}

      {/* Secondhand top action strip */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/80 via-white to-orange-50/50 p-5 shadow-sm">
        <div>
          <div className="text-base font-black text-slate-900">♻️ 二手閒置用品 · 免費愛心轉贈</div>
          <p className="mt-0.5 text-sm font-medium text-slate-600">
            毛孩大個咗唔啱用嘅籠、寵物車、貓樹或未開封糧食，歡迎平讓或免費送俾有需要嘅家庭！
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "mine" ? "approved" : "mine"))}
            className={[
              "rounded-2xl px-4 py-2.5 text-sm font-black transition",
              statusFilter === "mine"
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            📋 我的二手帖
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
          >
            ＋ 發佈二手 / 免費贈送
          </button>
        </div>
      </div>

      {/* Filters */}
      <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {ITEM_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={[
                "rounded-full px-3.5 py-2 text-sm font-bold transition",
                categoryFilter === cat
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200",
              ].join(" ")}
            >
              {cat}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnlyFree((prev) => !prev)}
            className={[
              "rounded-full px-3.5 py-2 text-sm font-bold transition",
              onlyFree
                ? "bg-orange-500 text-white shadow-sm"
                : "bg-orange-50 text-orange-800 ring-1 ring-orange-200 hover:bg-orange-100",
            ].join(" ")}
          >
            🎁 只看免費贈送
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700"
          >
            <option value="all">全港地區</option>
            {DISTRICTS_HK.filter((d) => d !== "全港").map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "approved" | "sold" | "mine")}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700"
          >
            <option value="approved">♻️ 出售／贈送中</option>
            <option value="sold">✅ 已售出／已贈出</option>
            <option value="mine">📋 我的發佈</option>
          </select>

          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋寵物車、籠、貓樹…"
            className="w-48 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
          />
        </div>
      </section>

      {errorMsg ? (
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
          {errorMsg}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm font-bold text-slate-500">
          載入二手用品中…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-emerald-200 bg-white p-12 text-center">
          <div className="text-4xl">♻️</div>
          <div className="mt-2 text-lg font-black text-slate-900">暫時未有符合條件的二手寵物用品</div>
          <div className="mt-1.5 text-sm font-semibold text-slate-600">
            屋企有閒置籠具、寵物推車或未開封糧食？立即免費發佈轉讓或贈送俾其他毛孩家庭！
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-5 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
          >
            ＋ 發佈第一件二手物品
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const waHref = buildWhatsAppHref(item);
            return (
              <article
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-emerald-50/70 text-5xl">
                      ♻️
                    </div>
                  )}
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {item.is_free ? (
                      <span className="rounded-full bg-orange-500 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                        🎁 免費贈送
                      </span>
                    ) : null}
                    <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-black text-slate-800 shadow-sm">
                      {item.condition}
                    </span>
                    {item.status === "sold" ? (
                      <span className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                        ✅ 已售出
                      </span>
                    ) : item.status === "pending" ? (
                      <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                        ⏳ 審批中
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-500">
                    <span>{item.category}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                      {item.district} · {item.trade_method}
                    </span>
                  </div>

                  <h2 className="mt-2 text-lg font-black text-slate-900">{item.title}</h2>

                  <p className="mt-1.5 line-clamp-2 flex-1 text-sm font-medium leading-relaxed text-slate-600">
                    {item.description}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                    <span className="text-xl font-black text-emerald-700">
                      {item.is_free ? "🎁 免費" : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`}
                    </span>
                    {waHref && item.status !== "sold" ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
                      >
                        💬 WhatsApp 聯絡
                      </a>
                    ) : (
                      <span className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700">
                        查看詳情 →
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedItem ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">{selectedItem.title}</h2>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">
                  {selectedItem.category} · {selectedItem.condition} · {selectedItem.district} ·{" "}
                  {selectedItem.trade_method}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {selectedItem.image_url ? (
                <div className="relative flex h-[280px] max-h-[45vh] w-full items-center justify-center overflow-hidden bg-slate-900/5 sm:h-[340px]">
                  <img
                    src={selectedItem.image_url}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                  />
                  <img
                    src={selectedItem.image_url}
                    alt={selectedItem.title}
                    className="relative z-10 h-full w-full object-contain"
                  />
                </div>
              ) : null}

              <div className="p-5 sm:p-6">
              <div className="text-2xl font-black text-emerald-700">
                {selectedItem.is_free
                  ? "🎁 免費轉贈"
                  : `HK$${Number(selectedItem.price_hkd).toLocaleString("en-HK")}`}
              </div>

              <div className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm font-medium leading-relaxed whitespace-pre-wrap text-slate-800">
                {selectedItem.description}
              </div>

              <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
                <div className="text-xs font-black text-sky-900">🛡️ 私隱保護聯絡</div>
                <p className="mt-1 text-xs font-semibold text-sky-800">
                  為保障買賣雙方私隱，賣家電郵及完整電話唔會公開顯示。請使用下方站內私訊聯絡賣家。
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {selectedItem.user_id && selectedItem.user_id !== viewerUserId && selectedItem.status !== "sold" ? (
                  <StartPmButton
                    sourceType="secondhand"
                    sourceId={selectedItem.id}
                    sourceTitle={selectedItem.title}
                    sourceUrl="/shop"
                    ownerUserId={selectedItem.user_id}
                    ownerLabel={selectedItem.seller_name || "賣家"}
                    buttonLabel="💬 聯絡賣家（站內私訊）"
                    className="min-h-[44px] flex-1 rounded-2xl bg-sky-600 px-5 py-3 text-center text-sm font-black text-white shadow-sm hover:bg-sky-700"
                  />
                ) : null}

                {buildWhatsAppHref(selectedItem) && selectedItem.status !== "sold" ? (
                  <a
                    href={buildWhatsAppHref(selectedItem)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-5 py-3 text-center text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                  >
                    💬 WhatsApp 聯絡賣家
                  </a>
                ) : null}

                {viewerUserId && selectedItem.user_id === viewerUserId ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === selectedItem.id}
                      onClick={() => openEditItem(selectedItem)}
                      className="rounded-2xl bg-slate-100 px-4 py-3 text-xs font-black text-slate-800 hover:bg-slate-200 disabled:opacity-60"
                    >
                      ✏️ 編輯物品
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selectedItem.id}
                      onClick={() => void handleToggleSold(selectedItem)}
                      className="rounded-2xl bg-slate-900 px-4 py-3 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {selectedItem.status === "sold" ? "重新開放出售" : "✅ 標記已售出／已贈出"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selectedItem.id}
                      onClick={() => void handleDeleteOwnItem(selectedItem)}
                      className="rounded-2xl bg-red-50 px-4 py-3 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                    >
                      🗑️ 刪除
                    </button>
                  </>
                ) : null}
              </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Publish Secondhand Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">＋ 發佈二手寵物用品 / 免費轉贈</h2>
                <p className="text-xs font-semibold text-slate-500">
                  會員免費發佈，審批通過後即公開上架至日日寵二手市集
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => void handlePublish(e)}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6"
            >
              {!viewerUserId ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left">
                  <div className="text-sm font-black text-amber-950">
                    🔑 提示：發佈二手物品需要先登入會員
                  </div>
                  <p className="mt-1 text-xs font-semibold leading-relaxed text-amber-900">
                    你可以先登入再填表，或者填住先——你輸入嘅內容會自動暫存，登入後自動還原，唔使重填。
                  </p>
                  <button
                    type="button"
                    onClick={() => setInlineLoginOpen((prev) => !prev)}
                    className="mt-2.5 inline-flex min-h-[44px] items-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-amber-700"
                  >
                    {inlineLoginOpen ? "收起登入表單" : "🔑 立即喺度登入（保留已填草稿）"}
                  </button>
                  {inlineLoginOpen ? (
                    <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-amber-200">
                      <UnifiedAuthPanel
                        context="member"
                        onSuccessLogin={() => {
                          setInlineLoginOpen(false);
                          window.location.reload();
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-black text-slate-700">物品名稱 *</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：95%新 摺疊寵物推車 / 全新未開封貓糧 2kg"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">分類</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    {ITEM_CATEGORIES.filter((c) => c !== "全部用品").map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">新舊程度</label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-orange-50/70 px-4 py-3">
                <label className="flex items-center gap-2 text-sm font-black text-orange-900">
                  <input
                    type="checkbox"
                    checked={isFree}
                    onChange={(e) => setIsFree(e.target.checked)}
                  />
                  🎁 免費愛心贈送（HK$0）
                </label>
                {!isFree ? (
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={priceHkd}
                    onChange={(e) => setPriceHkd(e.target.value)}
                    placeholder="售價 HK$ *"
                    className="w-40 rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-sm font-bold"
                  />
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black text-slate-700">交收地區</label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    <option value="全港">全港</option>
                    {DISTRICTS_HK.filter((d) => d !== "全港").map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">交收方式</label>
                  <select
                    value={tradeMethod}
                    onChange={(e) => setTradeMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    {TRADE_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">WhatsApp 聯絡電話</label>
                  <input
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="例如：9123 4567"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">其他聯絡（IG / Carousell）</label>
                  <input
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="選填，如 IG @pet_lover"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">📷 物品實拍相片</label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
                    {uploading ? "上載中…" : "選擇相片上載"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleImageFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="或直接貼上相片網址 https://..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </div>
                {imageUrl ? (
                  <img src={imageUrl} alt="預覽" className="mt-2 h-24 w-24 rounded-xl object-cover" />
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">物品狀況及交收說明 *</label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="例如：用過兩次已徹底消毒、尺寸 60x45cm、平日夜晚荃灣線交收…"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <label className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs font-bold text-amber-900">
                <input
                  type="checkbox"
                  checked={rulesAgreed}
                  onChange={(e) => setRulesAgreed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>本人確認此為合法寵物用品或未開封合規糧食，絕不涉及活體動物買賣、處方藥物或違禁品。</span>
              </label>

              {formError ? (
                <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 ring-1 ring-red-200">
                  {formError}
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploading}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  {submitting ? "提交中…" : "提交發佈"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
