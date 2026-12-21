"use client";

import { useEffect, useState } from "react";

import type { MerchantProductRow } from "@/app/api/merchant/products/route";
import type { FreeSampleClaim } from "@/lib/shop/free-samples";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Props = {
  placeId: string;
  placeName: string;
  planTier: "free" | "pro" | "featured";
  defaultPhone?: string;
};

export default function MerchantEshopManager({
  placeId,
  placeName,
  planTier,
  defaultPhone = "",
}: Props) {
  const isUnlocked = true;
  const maxAllowed = planTier === "featured" ? null : planTier === "pro" ? 30 : 5;

  const [items, setItems] = useState<MerchantProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState("");

  // New product form
  const [title, setTitle] = useState("");
  const [priceHkd, setPriceHkd] = useState("");
  const [originalPriceHkd, setOriginalPriceHkd] = useState("");
  const [badgeText, setBadgeText] = useState("日日寵會員價");
  const [whatsappNumber, setWhatsappNumber] = useState(defaultPhone);
  const [purchaseUrl, setPurchaseUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [description, setDescription] = useState("");
  const [sampleQuota, setSampleQuota] = useState("");
  const [sampleExpiresAt, setSampleExpiresAt] = useState("");
  const [sampleClaims, setSampleClaims] = useState<FreeSampleClaim[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isFreeSampleDraft =
    badgeText.includes("試食") ||
    title.includes("試食") ||
    (priceHkd === "0" && (badgeText.includes("免費") || title.includes("免費")));

  useEffect(() => {
    if (!placeId) return;
    let cancelled = false;
    const run = async () => {
      try {
        const [res, sampleRes] = await Promise.all([
          fetch(`/api/merchant/products?placeId=${encodeURIComponent(placeId)}&manage=1`, {
            cache: "no-store",
          }),
          fetch(`/api/shop/sample-claim?placeId=${encodeURIComponent(placeId)}`, {
            cache: "no-store",
          }).catch(() => null),
        ]);
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: MerchantProductRow[];
          migrationPending?: boolean;
          error?: string;
        } | null;
        const sampleJson = sampleRes
          ? ((await sampleRes.json().catch(() => null)) as { ok?: boolean; claims?: FreeSampleClaim[] } | null)
          : null;
        if (cancelled) return;
        if (res.ok && json?.ok) {
          setMigrationPending(Boolean(json.migrationPending));
          setItems(Array.isArray(json.items) ? json.items : []);
        }
        if (sampleJson?.ok && Array.isArray(sampleJson.claims)) {
          setSampleClaims(sampleJson.claims);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [placeId, reloadNonce]);

  const handleImageFile = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const url = await uploadPetImage(supabaseBrowser(), file, { folder: "merchant-products" });
      if (url) setImageUrl(url);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "相片上載失敗",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/merchant/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place_id: placeId,
          title,
          price_hkd: Number(priceHkd),
          original_price_hkd: originalPriceHkd ? Number(originalPriceHkd) : null,
          badge_text: badgeText,
          whatsapp_number: whatsappNumber,
          purchase_url: purchaseUrl,
          image_url: imageUrl,
          description,
          sample_quota: isFreeSampleDraft && sampleQuota ? Number(sampleQuota) : null,
          sample_expires_at: isFreeSampleDraft && sampleExpiresAt ? sampleExpiresAt : null,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        item?: MerchantProductRow;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "新增商品失敗");
      if (json.item) {
        setItems((prev) => [json.item!, ...prev.filter((p) => p.id !== json.item!.id)]);
      }
      setTitle("");
      setPriceHkd("");
      setOriginalPriceHkd("");
      setPurchaseUrl("");
      setImageUrl("");
      setDescription("");
      setSampleQuota("");
      setSampleExpiresAt("");
      setFeedback({ tone: "success", text: "✅ 商品已上架至店舖 E-Shop 櫥窗！" });
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "新增失敗",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: MerchantProductRow) => {
    if (busyId) return;
    const nextActive = !item.is_active;
    setBusyId(item.id);
    setFeedback(null);
    setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, is_active: nextActive } : p)));
    try {
      const res = await fetch("/api/merchant/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: nextActive }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      setFeedback({
        tone: "success",
        text: nextActive ? `✅ 「${item.title}」已重新上架！` : `✅ 「${item.title}」已暫停顯示（已下架）！`,
      });
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, is_active: item.is_active } : p)));
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "更新失敗" });
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (item: MerchantProductRow) => {
    if (!window.confirm(`確定刪除「${item.title}」嗎？`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/merchant/products?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "刪除失敗" });
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="rounded-3xl border border-orange-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-black text-slate-900">
            🛍️ 商戶 E-Shop 商品／服務櫥窗 — {placeName}
          </h3>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            上架熱門商品、體檢／美容套餐或日日寵會員價，用戶可一鍵 WhatsApp 落單或跳轉自家網店購買。
          </p>
        </div>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-800">
          {loading
            ? "載入商品數量中…"
            : planTier === "featured"
              ? `已上架 ${items.length} 件（精選置頂 · 無限額度）`
              : planTier === "pro"
                ? `已上架 ${items.length} / ${maxAllowed} 件（Pro 方案）`
                : `已上架 ${items.length} / ${maxAllowed} 件（免費認證版）`}
        </span>
      </div>

      {migrationPending ? (
        <div className="mt-4 rounded-2xl bg-amber-50 p-3.5 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          資料表 `merchant_products` 尚未建立，請先執行 `supabase/migrations/048_merchant_eshop_products.sql`。
        </div>
      ) : null}

      {planTier === "free" ? (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs font-semibold text-amber-900">
          你目前為 <strong className="font-black">免費認證商戶（HK$0／月）</strong>，可免費上架最多{" "}
          <strong className="font-black">5 件產品</strong>（唔抽佣）。需要上架更多？升級{" "}
          <strong className="font-black">Pro 專業商戶版（HK$198／月，最多 30 件）</strong> 或{" "}
          <strong className="font-black">精選置頂推廣版（HK$398／月，無限件＋列表置頂）</strong>，唔使年付！
        </div>
      ) : null}

      {isUnlocked ? (
        <>
          {feedback ? (
            <div
              className={[
                "mt-4 rounded-2xl px-3.5 py-2.5 text-xs font-bold ring-1",
                feedback.tone === "success"
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-red-200",
              ].join(" ")}
            >
              {feedback.text}
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleCreate(e)}
            className="mt-4 space-y-3 rounded-2xl border border-orange-100 bg-orange-50/40 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black text-orange-900">＋ 新增上架商品 / 服務套餐</div>
              <button
                type="button"
                onClick={() => {
                  setPriceHkd("0");
                  setBadgeText("🥣 免費試食");
                  if (!description.includes("主要成分")) {
                    setDescription(
                      "📋 主要成分：\n⚠️ 過敏提示：（請列明雞肉／穀物／乳製品等常見致敏原）\n🐾 適用對象與領取方式：",
                    );
                  }
                }}
                className="rounded-xl bg-amber-100 px-3 py-1 text-[11px] font-black text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-200"
              >
                🥣 一鍵套用「免費試食」成分／過敏範本
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="商品／套餐名稱 *（如：年度貓狗體檢套餐）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                required
                type="number"
                min="0"
                step="1"
                value={priceHkd}
                onChange={(e) => setPriceHkd(e.target.value)}
                placeholder="售價 HK$ *（如：680）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                min="0"
                step="1"
                value={originalPriceHkd}
                onChange={(e) => setOriginalPriceHkd(e.target.value)}
                placeholder="原價 HK$（選填，作劃線對比）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="標籤（如：日日寵會員價）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="接單 WhatsApp 電話（如：9123 4567）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
              <input
                type="url"
                value={purchaseUrl}
                onChange={(e) => setPurchaseUrl(e.target.value)}
                placeholder="自家網店購買連結 https://...（選填）"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                {uploading ? "上載中…" : "📷 上載商品相片"}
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
                placeholder="或直接貼上商品圖片網址 https://..."
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>

            {isFreeSampleDraft ? (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-black text-amber-900">
                    🥣 免費試食名額（必填／派完自動停）
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={sampleQuota}
                    onChange={(e) => setSampleQuota(e.target.value)}
                    placeholder="例如：50（留空表示不限名額）"
                    className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-black text-amber-900">
                    📅 試食領取到期日（過期自動停）
                  </label>
                  <input
                    type="date"
                    value={sampleExpiresAt}
                    onChange={(e) => setSampleExpiresAt(e.target.value)}
                    className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold"
                  />
                </div>
              </div>
            ) : null}

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="商品／服務內容簡介、適用對象或條款…"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting || uploading}
                className="rounded-xl bg-orange-500 px-5 py-2 text-xs font-black text-white shadow-sm hover:bg-orange-600 disabled:opacity-60"
              >
                {submitting ? "上架中…" : "立即上架到 E-Shop"}
              </button>
            </div>
          </form>

          {/* Product list */}
          <div className="mt-4 space-y-2.5">
            {loading ? (
              <div className="py-4 text-center text-xs font-semibold text-slate-500">載入商品中…</div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 py-5 text-center text-xs font-semibold text-slate-500">
                暫未有上架商品，立即喺上方新增第一件商品或服務套餐！
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        className="h-14 w-14 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-xl">
                        🛍️
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-black text-slate-900">{item.title}</span>
                        <span className="text-xs font-black text-orange-600">
                          HK${Number(item.price_hkd).toLocaleString("en-HK")}
                        </span>
                        {!item.is_active ? (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">
                            已下架
                          </span>
                        ) : null}
                        {item.sample_quota != null ? (
                          (() => {
                            const usedCount = sampleClaims.filter((c) => c.product_id === item.id).length;
                            const left = Math.max(0, item.sample_quota - usedCount);
                            return (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                                🥣 試食已領 {usedCount}／剩餘 {left} 份
                                {item.sample_expires_at ? ` · 截 ${item.sample_expires_at}` : ""}
                              </span>
                            );
                          })()
                        ) : item.sample_expires_at ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                            🥣 試食截 {item.sample_expires_at}
                          </span>
                        ) : null}
                      </div>
                      {item.description ? (
                        <div className="mt-0.5 truncate text-xs font-medium text-slate-500">
                          {item.description}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleToggleActive(item)}
                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200"
                    >
                      {item.is_active ? "暫停顯示" : "重新上架"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDelete(item)}
                      className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100"
                    >
                      刪除
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {sampleClaims.length > 0 ? (
            <div className="mt-4 space-y-1.5">
              <div className="text-xs font-black text-amber-900">
                🥣 免費試食會員領取記錄（共 {sampleClaims.length} 筆）
              </div>
              <div className="max-h-48 divide-y divide-amber-100 overflow-y-auto rounded-2xl border border-amber-200 bg-amber-50/40">
                {sampleClaims.slice(0, 30).map((cl) => (
                  <div key={cl.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-amber-900">{cl.claim_code}</span>
                      <span className="font-bold text-slate-800">{cl.product_title}</span>
                      <span className="font-semibold text-slate-600">
                        {cl.user_name}（{cl.user_email}）
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {new Date(cl.claimed_at).toLocaleString("zh-HK", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
