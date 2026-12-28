"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type { ShopProductItem } from "@/app/api/shop/route";
import type { FreeSampleClaim } from "@/lib/shop/free-samples";
import StartPmButton from "@/components/pm/StartPmButton";
import SecondhandMarketSection from "@/components/shop/SecondhandMarketSection";
import { trackGuidePlaceEvent } from "@/lib/analytics/track-place";
import { DISTRICTS_HK } from "@/lib/pets/district";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { useSiteLogo } from "@/lib/site-logo/client";

type CategoryChip = {
  id: string;
  name: string;
  icon: string;
};

function isFreeSampleItem(item: ShopProductItem) {
  const badge = String(item.badge_text || "");
  const title = String(item.title || "");
  if (badge.includes("免費試食") || badge.includes("試食")) return true;
  if (Number(item.price_hkd) === 0 && (title.includes("試食") || title.includes("樣品") || title.includes("sample"))) {
    return true;
  }
  return false;
}

function buildWhatsAppOrderHref(item: ShopProductItem) {
  const rawPhone = item.whatsapp_number || item.place.phone;
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  const fullNumber = digits.length === 8 ? `852${digits}` : digits;
  const priceLabel =
    Number(item.price_hkd) === 0
      ? "免費試食"
      : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`;
  const text = `你好！我喺「日日寵 DayDayPet 寵物市集」見到「${item.place.name}」嘅【${item.title}】（${priceLabel}），想查詢／落單，唔該晒！`;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}

export default function ShopPageClient() {
  const { effectiveLogoUrl } = useSiteLogo();
  const [marketTab, setMarketTab] = useState<"eshop" | "samples" | "secondhand">("eshop");

  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  useEffect(() => {
    if (tabParam === "secondhand" || tabParam === "samples" || tabParam === "eshop") {
      setMarketTab(tabParam);
    }
  }, [tabParam]);
  const [selectedProduct, setSelectedProduct] = useState<ShopProductItem | null>(null);
  const [items, setItems] = useState<ShopProductItem[]>([]);
  const [categories, setCategories] = useState<CategoryChip[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);

  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [selectedDistrict, setSelectedDistrict] = useState("all");
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [mySampleClaims, setMySampleClaims] = useState<FreeSampleClaim[]>([]);
  const [claimingSampleId, setClaimingSampleId] = useState("");
  const [sampleFeedback, setSampleFeedback] = useState<{
    tone: "success" | "info" | "error";
    text: string;
    code?: string;
    needLogin?: boolean;
  } | null>(null);

  const loadMySampleClaims = async () => {
    try {
      const res = await fetch("/api/shop/sample-claim", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        claims?: FreeSampleClaim[];
      } | null;
      if (json?.ok && Array.isArray(json.claims)) {
        setMySampleClaims(json.claims);
      }
    } catch {
      // Ignore unauthenticated errors
    }
  };

  useEffect(() => {
    void loadMySampleClaims();
  }, []);

  const handleClaimFreeSample = async (item: ShopProductItem) => {
    if (claimingSampleId) return;
    setClaimingSampleId(item.id);
    setSampleFeedback(null);
    try {
      const res = await fetch("/api/shop/sample-claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: item.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        alreadyClaimed?: boolean;
        claim?: FreeSampleClaim;
        claimedCount?: number;
        remaining?: number | null;
        message?: string;
        error?: string;
      } | null;
      if (res.status === 401) {
        setSampleFeedback({
          tone: "error",
          text: json?.error || "請先登入會員，即可免費領取試食。",
          needLogin: true,
        });
        return;
      }
      if (!res.ok || !json?.ok || !json.claim) {
        setSampleFeedback({ tone: "error", text: json?.error || "領取試食失敗，請稍後再試。" });
        return;
      }
      setSampleFeedback({
        tone: json.alreadyClaimed ? "info" : "success",
        text: json.alreadyClaimed
          ? `你已領取過「${item.title}」，以下為你原有領取編碼：`
          : `🎉 成功領取「${item.title}」！請保存領取編碼並聯絡商戶安排取貨：`,
        code: json.claim.claim_code,
      });
      setItems((prev) =>
        prev.map((p) =>
          p.id === item.id
            ? {
                ...p,
                sample_claimed_count: json.claimedCount ?? p.sample_claimed_count,
                sample_remaining: json.remaining !== undefined ? json.remaining : p.sample_remaining,
              }
            : p,
        ),
      );
      setSelectedProduct((prev) =>
        prev && prev.id === item.id
          ? {
              ...prev,
              sample_claimed_count: json.claimedCount ?? prev.sample_claimed_count,
              sample_remaining: json.remaining !== undefined ? json.remaining : prev.sample_remaining,
            }
          : prev,
      );
      await loadMySampleClaims();
    } finally {
      setClaimingSampleId("");
    }
  };

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch("/api/shop", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          migrationPending?: boolean;
          items?: ShopProductItem[];
          categories?: CategoryChip[];
        } | null;
        if (!cancelled && res.ok && json?.ok) {
          setMigrationPending(Boolean(json.migrationPending));
          setItems(Array.isArray(json.items) ? json.items : []);
          setCategories(Array.isArray(json.categories) ? json.categories : []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const freeSampleItems = useMemo(() => items.filter(isFreeSampleItem), [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (marketTab === "samples" && !isFreeSampleItem(item)) return false;
      if (selectedCategoryId !== "all" && item.place.category_id !== selectedCategoryId) return false;
      if (selectedDistrict !== "all" && item.place.district !== selectedDistrict) return false;
      if (onlyFeatured && !item.isFeaturedPriority) return false;
      if (q) {
        const hay = [
          item.title,
          item.description,
          item.badge_text,
          item.place.name,
          item.place.district,
          item.place.category_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, marketTab, selectedCategoryId, selectedDistrict, onlyFeatured, searchQuery]);

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-slate-900">
      <UnifiedSiteHeader activeNav="shop" />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {migrationPending ? (
          <div className="mb-5 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
            商戶商品資料表 `merchant_products` 尚未建立，請先到 Supabase Dashboard → SQL Editor 執行{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">
              supabase/migrations/048_merchant_eshop_products.sql
            </code>
            。
          </div>
        ) : null}

        {/* Warm Hero */}
        <section className="mb-6 rounded-3xl border border-orange-200/70 bg-gradient-to-r from-[#FFF3E6] via-[#FFF9F2] to-[#ECFDF5] p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-4 py-1.5 text-sm font-black text-orange-900 ring-1 ring-orange-200/80">
                🛍️ 日日寵認證商戶 E-Shop · 精選商戶置頂推薦
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                香港寵物精選商品與服務套餐
              </h1>
              <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
                匯集香港認證獸醫體檢、寵物用品、美容寄宿及專車套餐，睇中可直接 WhatsApp 聯絡商戶落單或前往官方網店購買。
              </p>
            </div>
            <Link
              href="/merchant"
              className="rounded-2xl bg-orange-500 px-5 py-3 text-sm font-black text-white shadow-md shadow-orange-200/70 transition hover:-translate-y-0.5 hover:bg-orange-600"
            >
              🏪 我是商戶 · 上架商品
            </Link>
          </div>
        </section>

        {/* 3-Tab Market Switcher: Merchant E-Shop / Free Samples / Secondhand */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1.5 shadow-inner">
            <button
              type="button"
              onClick={() => setMarketTab("eshop")}
              className={[
                "rounded-xl px-4 py-2.5 text-sm font-black transition sm:px-5",
                marketTab === "eshop"
                  ? "bg-orange-500 text-white shadow-sm"
                  : "text-slate-700 hover:bg-white/80",
              ].join(" ")}
            >
              🏪 商戶精選 E-Shop
            </button>
            <button
              type="button"
              onClick={() => setMarketTab("samples")}
              className={[
                "rounded-xl px-4 py-2.5 text-sm font-black transition sm:px-5",
                marketTab === "samples"
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "text-slate-700 hover:bg-white/80",
              ].join(" ")}
            >
              🥣 免費試食試用區{freeSampleItems.length > 0 ? `（${freeSampleItems.length}）` : ""}
            </button>
            <button
              type="button"
              onClick={() => setMarketTab("secondhand")}
              className={[
                "rounded-xl px-4 py-2.5 text-sm font-black transition sm:px-5",
                marketTab === "secondhand"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-700 hover:bg-white/80",
              ].join(" ")}
            >
              ♻️ 二手閒置 / 免費轉贈
            </button>
          </div>
          <Link
            href="/coupons"
            className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-black text-amber-900 shadow-sm transition hover:bg-amber-100"
          >
            🎟️ 商戶優惠券專區 →
          </Link>
        </div>

        {marketTab === "secondhand" ? (
          <SecondhandMarketSection />
        ) : (
          <>
            {marketTab === "samples" ? (
              <section className="mb-6 rounded-3xl border border-amber-300 bg-gradient-to-br from-amber-50 via-white to-orange-50/70 p-5 shadow-sm sm:p-6">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="max-w-3xl">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
                      <span>🥣</span>
                      <span>日日寵 · 品牌免費試食試用區</span>
                    </div>
                    <h2 className="mt-2.5 text-lg font-black text-slate-900 sm:text-xl">
                      先試岩口味先買大包！所有試食均須標明成分及過敏提示
                    </h2>
                    <div className="mt-2.5 rounded-2xl border border-amber-200 bg-white/90 p-3.5 text-xs font-semibold leading-relaxed text-slate-700">
                      <span className="font-black text-amber-900">⚠️ 成分與過敏安全提示：</span>
                      所有上架之免費試食裝均須由合作品牌清楚列明「主要成分」及「致敏原／過敏提示」。毛孩試食新糧或小食前，建議先從極少量開始並觀察腸胃及皮膚反應；如毛孩有已知食物敏感或長期病患，請先諮詢獸醫意見。
                    </div>
                  </div>
                  <div className="shrink-0">
                    <a
                      href="https://wa.me/85293597785?text=%E4%BD%A0%E5%A5%BD%EF%BC%8C%E6%88%91%E4%BF%82%E5%AF%B5%E7%89%A9%E5%93%81%E7%89%8C%EF%BC%8F%E5%95%86%E6%88%B6%EF%BC%8C%E6%83%B3%E6%9F%A5%E8%A9%A2%E6%96%BC%E6%97%A5%E6%97%A5%E5%AF%B5%E5%B8%82%E9%9B%86%E4%B8%8A%E6%9E%B6%E3%80%8C%E5%85%8D%E8%B2%BB%E8%A9%A6%E9%A3%9F%E3%80%8D%E5%90%88%E4%BD%9C%E3%80%82"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-black text-white shadow-sm transition hover:bg-slate-800"
                    >
                      🤝 品牌查詢試食上架合作
                    </a>
                  </div>
                </div>
                {freeSampleItems.length === 0 && !loading ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-amber-300 bg-white/80 p-5 text-center">
                    <div className="text-2xl">🥣✨</div>
                    <div className="mt-1.5 text-sm font-black text-slate-900">
                      免費試食合作品牌陸續傾談上架中！
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-600">
                      傾妥合作品牌並核實成分與過敏標示後會第一時間上架。歡迎寵物糧食／天然零食品牌 WhatsApp 9359 7785 洽談合作！
                    </p>
                  </div>
                ) : null}

                {mySampleClaims.length > 0 ? (
                  <div className="mt-4 rounded-2xl border border-emerald-200 bg-white p-4">
                    <div className="text-xs font-black text-emerald-900">
                      🎁 我的免費試食領取記錄（共 {mySampleClaims.length} 份）
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {mySampleClaims.map((cl) => (
                        <div
                          key={cl.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-black text-slate-900">{cl.product_title}</div>
                            <div className="truncate text-[11px] font-semibold text-slate-600">
                              {cl.place_name} ·{" "}
                              {new Date(cl.claimed_at).toLocaleDateString("zh-HK")}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-black text-emerald-800 ring-1 ring-emerald-200">
                            {cl.claim_code}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {sampleFeedback ? (
                  <div
                    className={[
                      "mt-4 rounded-2xl p-3.5 text-xs font-bold ring-1",
                      sampleFeedback.tone === "success"
                        ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
                        : sampleFeedback.tone === "info"
                          ? "bg-amber-50 text-amber-900 ring-amber-200"
                          : "bg-red-50 text-red-700 ring-red-200",
                    ].join(" ")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{sampleFeedback.text}</span>
                      {sampleFeedback.code ? (
                        <span className="rounded-lg bg-white px-3 py-1 font-mono text-sm font-black text-orange-600 ring-1 ring-orange-200">
                          {sampleFeedback.code}
                        </span>
                      ) : null}
                      {sampleFeedback.needLogin ? (
                        <Link
                          href={`/login?next=${encodeURIComponent("/shop?tab=samples")}`}
                          className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white"
                        >
                          前往登入 →
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}
        {/* Filter bar */}
        <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategoryId("all")}
              className={[
                "rounded-full px-4 py-2 text-sm font-bold transition",
                selectedCategoryId === "all"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200",
              ].join(" ")}
            >
              全部商品
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={[
                  "rounded-full px-4 py-2 text-sm font-bold transition",
                  selectedCategoryId === cat.id
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                ].join(" ")}
              >
                {cat.icon} {cat.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlyFeatured((prev) => !prev)}
              className={[
                "rounded-full px-4 py-2 text-sm font-bold transition",
                onlyFeatured
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100",
              ].join(" ")}
            >
              👑 只看精選置頂
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700"
            >
              <option value="all">全港地區</option>
              {DISTRICTS_HK.filter((d) => d !== "全港").map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋商品、套餐、店名…"
              className="w-52 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
            />
          </div>
        </section>

        {/* Product Grid */}
        {loading ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm font-bold text-slate-500">
            載入商戶商品中…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-orange-200 bg-white p-12 text-center">
            <div className="text-4xl">🛍️</div>
            <div className="mt-2 text-lg font-black text-slate-900">
              {searchQuery.trim() ? `找不到符合「${searchQuery.trim()}」的商品` : "暫時未有上架商品或服務套餐"}
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-600">
              {searchQuery.trim()
                ? "請嘗試其他關鍵字或清除搜尋條件瀏覽全部商品。"
                : "免費認證商戶最多可上架 5 件商品、Pro（HK$198／月）最多 30 件、精選置頂（HK$398／月）無限件並享市集置頂曝光！"}
            </div>
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="mt-5 inline-flex rounded-xl bg-slate-900 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-slate-800"
              >
                清除搜尋條件
              </button>
            ) : (
              <Link
                href="/merchant"
                className="mt-5 inline-flex rounded-xl bg-orange-500 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-orange-600"
              >
                🏪 前往商戶管理中心上架
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const waHref = buildWhatsAppOrderHref(item);
              const hasDiscount =
                item.original_price_hkd != null &&
                Number(item.original_price_hkd) > Number(item.price_hkd);

              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedProduct(item)}
                  className={[
                    "flex cursor-pointer flex-col overflow-hidden rounded-3xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                    item.isFeaturedPriority
                      ? "border-amber-300 ring-2 ring-amber-200/70"
                      : "border-slate-200 hover:border-orange-300",
                  ].join(" ")}
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-orange-50/70 text-5xl">
                        {item.place.category_icon || "🛍️"}
                      </div>
                    )}

                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {item.isFeaturedPriority ? (
                        <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 shadow-sm">
                          👑 精選置頂
                        </span>
                      ) : null}
                      {item.badge_text ? (
                        <span className="rounded-full bg-orange-500 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                          {item.badge_text}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-500">
                      <span className="truncate">
                        {item.place.category_icon} {item.place.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                        {item.place.district}
                      </span>
                    </div>

                    <h2 className="mt-2 text-lg font-black text-slate-900">{item.title}</h2>

                    {item.description ? (
                      <p className="mt-1.5 line-clamp-2 flex-1 text-sm font-medium leading-relaxed text-slate-600">
                        {item.description}
                      </p>
                    ) : (
                      <div className="flex-1" />
                    )}

                    <div className="mt-4 flex flex-wrap items-baseline gap-2">
                      <span className="text-xl font-black text-orange-600">
                        {Number(item.price_hkd) === 0 && isFreeSampleItem(item)
                          ? "免費試食"
                          : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`}
                      </span>
                      {hasDiscount ? (
                        <span className="text-sm font-semibold text-slate-400 line-through">
                          HK${Number(item.original_price_hkd).toLocaleString("en-HK")}
                        </span>
                      ) : null}
                    </div>

                    {isFreeSampleItem(item) && (item.sample_quota != null || item.sample_expires_at) ? (
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold text-amber-900">
                        {item.sample_quota != null ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5">
                            {item.sample_remaining != null && item.sample_remaining <= 0
                              ? "名額已滿"
                              : `剩餘 ${item.sample_remaining ?? item.sample_quota} / ${item.sample_quota} 份`}
                          </span>
                        ) : null}
                        {item.sample_expires_at ? (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                            到期日：{item.sample_expires_at}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div
                      className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isFreeSampleItem(item) ? (
                        (() => {
                          const existing = mySampleClaims.find((c) => c.product_id === item.id);
                          const isExpired = Boolean(
                            item.sample_expires_at && item.sample_expires_at < new Date().toISOString().slice(0, 10),
                          );
                          const isFull = item.sample_remaining != null && item.sample_remaining <= 0;
                          return (
                            <button
                              type="button"
                              disabled={claimingSampleId === item.id || (!existing && (isExpired || isFull))}
                              onClick={() => void handleClaimFreeSample(item)}
                              className="min-h-[40px] flex-1 rounded-xl bg-amber-500 px-3.5 py-2 text-center text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-500"
                            >
                              {claimingSampleId === item.id
                                ? "領取中…"
                                : existing
                                  ? `✅ 已領取（${existing.claim_code}）`
                                  : isExpired
                                    ? "活動已過期"
                                    : isFull
                                      ? "名額已滿"
                                      : "🎁 立即免費領取"}
                            </button>
                          );
                        })()
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(item)}
                        className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-black text-slate-800 transition hover:bg-slate-200"
                      >
                        🔍 查看詳情
                      </button>
                      {item.purchase_url ? (
                        <a
                          href={item.purchase_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackGuidePlaceEvent(item.place_id, "shop_click")}
                          className="flex-1 rounded-xl bg-orange-500 px-3.5 py-2.5 text-center text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                        >
                          🛒 前往網店購買 ↗
                        </a>
                      ) : null}
                      {waHref ? (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackGuidePlaceEvent(item.place_id, "whatsapp_order")}
                          className="flex-1 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-center text-xs font-black text-white shadow-sm transition hover:bg-emerald-700"
                        >
                          💬 WhatsApp 落單
                        </a>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
          </>
        )}
      </main>

      {selectedProduct ? (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-2xl ring-1 ring-black/10"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedProduct.image_url ? (
              <div className="relative flex h-[280px] max-h-[45vh] w-full items-center justify-center overflow-hidden bg-slate-900/5 sm:h-[340px]">
                <img
                  src={selectedProduct.image_url}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                />
                <img
                  src={selectedProduct.image_url}
                  alt={selectedProduct.title}
                  className="relative z-10 h-full w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label="關閉商品詳情"
                  className="absolute right-3 top-3 z-20 rounded-full bg-white/90 px-3 py-1.5 text-xs font-black text-slate-800 shadow-md hover:bg-white"
                >
                  ✕ 關閉
                </button>
                <div className="absolute left-3 top-3 z-20 flex flex-wrap gap-1.5">
                  {selectedProduct.isFeaturedPriority ? (
                    <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 shadow-sm">
                      👑 精選置頂
                    </span>
                  ) : null}
                  {selectedProduct.badge_text ? (
                    <span className="rounded-full bg-orange-500 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                      {selectedProduct.badge_text}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap gap-1.5">
                  {selectedProduct.isFeaturedPriority ? (
                    <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 shadow-sm">
                      👑 精選置頂
                    </span>
                  ) : null}
                  {selectedProduct.badge_text ? (
                    <span className="rounded-full bg-orange-500 px-2.5 py-1 text-xs font-black text-white shadow-sm">
                      {selectedProduct.badge_text}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label="關閉商品詳情"
                  className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-200"
                >
                  ✕ 關閉
                </button>
              </div>
            )}

            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500">
                <Link
                  href={`/guide/${selectedProduct.place_id}`}
                  className="inline-flex items-center gap-1 font-black text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                >
                  <span>{selectedProduct.place.category_icon}</span>
                  <span>{selectedProduct.place.name}</span>
                  <span>→</span>
                </Link>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                  {selectedProduct.place.district}
                </span>
              </div>

              <h2 className="mt-2 text-xl font-black text-slate-900">{selectedProduct.title}</h2>

              <div className="mt-3 flex items-baseline gap-2.5">
                <span className="text-2xl font-black text-orange-600">
                  HK${Number(selectedProduct.price_hkd).toLocaleString("en-HK")}
                </span>
                {selectedProduct.original_price_hkd != null &&
                Number(selectedProduct.original_price_hkd) > Number(selectedProduct.price_hkd) ? (
                  <span className="text-sm font-semibold text-slate-400 line-through">
                    HK${Number(selectedProduct.original_price_hkd).toLocaleString("en-HK")}
                  </span>
                ) : null}
              </div>

              {selectedProduct.description ? (
                <div className="mt-4 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-sm font-medium leading-relaxed text-slate-700">
                  {selectedProduct.description}
                </div>
              ) : null}

              {isFreeSampleItem(selectedProduct) ? (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-amber-900">
                    <span>🥣 免費試食領取詳情</span>
                    <div className="flex flex-wrap gap-2">
                      {selectedProduct.sample_quota != null ? (
                        <span>
                          剩餘 {selectedProduct.sample_remaining ?? selectedProduct.sample_quota} /{" "}
                          {selectedProduct.sample_quota} 份
                        </span>
                      ) : (
                        <span>名額供應中</span>
                      )}
                      {selectedProduct.sample_expires_at ? (
                        <span>· 截止 {selectedProduct.sample_expires_at}</span>
                      ) : null}
                    </div>
                  </div>
                  {(() => {
                    const existing = mySampleClaims.find((c) => c.product_id === selectedProduct.id);
                    const isExpired = Boolean(
                      selectedProduct.sample_expires_at &&
                        selectedProduct.sample_expires_at < new Date().toISOString().slice(0, 10),
                    );
                    const isFull =
                      selectedProduct.sample_remaining != null && selectedProduct.sample_remaining <= 0;
                    return (
                      <div className="mt-3">
                        <button
                          type="button"
                          disabled={claimingSampleId === selectedProduct.id || (!existing && (isExpired || isFull))}
                          onClick={() => void handleClaimFreeSample(selectedProduct)}
                          className="min-h-[44px] w-full rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-500"
                        >
                          {claimingSampleId === selectedProduct.id
                            ? "領取中…"
                            : existing
                              ? `✅ 你已領取此試食（編碼：${existing.claim_code}）`
                              : isExpired
                                ? "試食活動已過期"
                                : isFull
                                  ? "名額已滿"
                                  : "🎁 立即免費領取試食"}
                        </button>
                      </div>
                    );
                  })()}
                  {sampleFeedback ? (
                    <div className="mt-2.5 rounded-xl bg-white p-2.5 text-xs font-bold text-slate-800 ring-1 ring-amber-200">
                      <div>{sampleFeedback.text}</div>
                      {sampleFeedback.code ? (
                        <div className="mt-1 font-mono text-base font-black text-orange-600">
                          {sampleFeedback.code}
                        </div>
                      ) : null}
                      {sampleFeedback.needLogin ? (
                        <Link
                          href={`/login?next=${encodeURIComponent("/shop?tab=samples")}`}
                          className="mt-2 inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-black text-white"
                        >
                          立即登入會員 →
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-2.5">
                {selectedProduct.place.merchant_id ? (
                  <StartPmButton
                    sourceType="merchant_product"
                    sourceId={selectedProduct.id}
                    sourceTitle={selectedProduct.title}
                    sourceUrl="/shop"
                    ownerUserId={selectedProduct.place.merchant_id}
                    ownerLabel={selectedProduct.place.name}
                    buttonLabel="💬 聯絡商戶（站內私訊）"
                    className="min-h-[44px] flex-1 rounded-2xl bg-sky-600 px-4 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-sky-700"
                  />
                ) : null}
                {selectedProduct.purchase_url ? (
                  <a
                    href={selectedProduct.purchase_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackGuidePlaceEvent(selectedProduct.place_id, "shop_click")}
                    className="flex-1 rounded-2xl bg-orange-500 px-4 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-orange-600"
                  >
                    🛒 前往網店購買 ↗
                  </a>
                ) : null}
                {buildWhatsAppOrderHref(selectedProduct) ? (
                  <a
                    href={buildWhatsAppOrderHref(selectedProduct) || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackGuidePlaceEvent(selectedProduct.place_id, "whatsapp_order")}
                    className="flex-1 rounded-2xl bg-emerald-600 px-4 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    💬 WhatsApp 落單查詢
                  </a>
                ) : null}
                <Link
                  href={`/guide/${selectedProduct.place_id}`}
                  className="w-full rounded-2xl bg-slate-100 px-4 py-2.5 text-center text-xs font-black text-slate-700 transition hover:bg-slate-200"
                >
                  🏪 查看商戶檔案及地址 →
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <SiteFooter />
    </div>
  );
}
