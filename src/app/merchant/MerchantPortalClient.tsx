"use client";

import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";

import Link from "next/link";
import { useEffect, useState } from "react";

import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import MerchantAnalyticsCard from "@/components/merchant/MerchantAnalyticsCard";
import MerchantCouponsManager from "@/components/merchant/MerchantCouponsManager";
import MerchantEshopManager from "@/components/merchant/MerchantEshopManager";
import MerchantTransferRequestModal from "@/components/merchant/MerchantTransferRequestModal";
import { buildGoogleMapsPlaceUrl, parseGuidePlaceMetadata } from "@/lib/pets/guide-utils";
import { supabaseBrowser } from "@/lib/supabase/browser";

type MerchantPlace = {
  id: string;
  name: string;
  district: string;
  address: string;
  opening_hours: string | null;
  image_url: string | null;
  image_urls: string[];
  metadata: unknown;
  business_status?: "unclaimed" | "claimed";
  plan_tier?: "free" | "pro" | "featured";
  is_featured?: boolean;
  featured_until?: string | null;
  promo_title?: string | null;
  promo_description?: string | null;
};

type ClaimItem = {
  id: string;
  place_id: string;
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

type PlaceEditDraft = {
  opening_hours: string;
  phone: string;
  website: string;
  booking_url: string;
  editorial_summary: string;
  is_24h_emergency: boolean;
  specialist_services: string;
  pet_types_supported: string;
  promo_title: string;
  promo_description: string;
};

function buildDraft(place: MerchantPlace): PlaceEditDraft {
  const meta = parseGuidePlaceMetadata(place.metadata);
  return {
    opening_hours: place.opening_hours || "",
    phone: meta.phone,
    website: meta.website,
    booking_url: meta.bookingUrl,
    editorial_summary: meta.editorialSummary,
    is_24h_emergency: meta.is24hEmergency,
    specialist_services: meta.specialistServices.join("、"),
    pet_types_supported: meta.petTypesSupported.join("、"),
    promo_title: place.promo_title || "",
    promo_description: place.promo_description || "",
  };
}

export default function MerchantPortalClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [places, setPlaces] = useState<MerchantPlace[]>([]);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"places" | "claims" | "plans">("places");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>("");
  const [draft, setDraft] = useState<PlaceEditDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [newStoreOpen, setNewStoreOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [appealClaim, setAppealClaim] = useState<ClaimItem | null>(null);
  const [appealNote, setAppealNote] = useState("");
  const [appealProofPath, setAppealProofPath] = useState("");
  const [appealUploading, setAppealUploading] = useState(false);
  const [appealSubmitting, setAppealSubmitting] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [sendingMagicLink, setSendingMagicLink] = useState(false);
  const [magicLinkNotice, setMagicLinkNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [fpsCopied, setFpsCopied] = useState(false);

  const handleCopyFpsId = async () => {
    try {
      await navigator.clipboard.writeText("135397883");
      setFpsCopied(true);
      window.setTimeout(() => setFpsCopied(false), 2500);
    } catch {
      setToast({ tone: "success", text: "轉數快 FPS 識別碼：135397883" });
    }
  };

  useEffect(() => {
    let cancelled = false;
    const supabase = supabaseBrowser();

    const loadAll = async () => {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (cancelled) return;
        const user = userData.user;
        setSignedInEmail(user?.email ?? (user ? "已登入會員" : null));
        setAuthChecked(true);
        if (!user) {
          setLoading(false);
          return;
        }

        const [placesRes, claimsRes] = await Promise.all([
          fetch("/api/merchant/places", { cache: "no-store" }),
          fetch("/api/merchant/claims", { cache: "no-store" }),
        ]);
        const placesJson = (await placesRes.json().catch(() => null)) as { places?: MerchantPlace[] } | null;
        const claimsJson = (await claimsRes.json().catch(() => null)) as { items?: ClaimItem[] } | null;
        if (cancelled) return;

        const nextPlaces = Array.isArray(placesJson?.places) ? placesJson.places : [];
        setPlaces(nextPlaces);
        setClaims(Array.isArray(claimsJson?.items) ? claimsJson.items : []);
        if (nextPlaces.length > 0) {
          setSelectedPlaceId((prev) => {
            const target = nextPlaces.find((p) => p.id === prev) ?? nextPlaces[0];
            setDraft(buildDraft(target));
            return target.id;
          });
        }
        if (typeof window !== "undefined" && window.location.hash === "#pricing") {
          setActiveTab("plans");
          window.setTimeout(() => {
            document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 120);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const selectedPlace = places.find((p) => p.id === selectedPlaceId) ?? null;

  const handleSelectPlace = (place: MerchantPlace) => {
    setSelectedPlaceId(place.id);
    setDraft(buildDraft(place));
    setToast(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlace || !draft || saving) return;
    setSaving(true);
    setToast(null);
    const isPaidTier =
      selectedPlace.plan_tier === "pro" ||
      selectedPlace.plan_tier === "featured" ||
      selectedPlace.is_featured === true;

    try {
      const payload: Record<string, unknown> = {
        placeId: selectedPlace.id,
        opening_hours: draft.opening_hours,
        phone: draft.phone,
        website: draft.website,
        booking_url: draft.booking_url,
        editorial_summary: draft.editorial_summary,
        is_24h_emergency: draft.is_24h_emergency,
        specialist_services: draft.specialist_services,
        pet_types_supported: draft.pet_types_supported,
      };
      if (isPaidTier) {
        payload.promo_title = draft.promo_title;
        payload.promo_description = draft.promo_description;
      }

      const res = await fetch("/api/merchant/places", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存商戶資料失敗");
      setToast({ tone: "success", text: "✅ 商戶資料已更新並即時同步到前台地圖！" });
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setToast({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "儲存商戶資料失敗",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGoogleLogin = async () => {
    const supabase = supabaseBrowser();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/merchant` },
    });
  };

  const handleEmailMagicLinkLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = loginEmail.trim().toLowerCase();
    if (!email || sendingMagicLink) return;
    setSendingMagicLink(true);
    setMagicLinkNotice(null);
    try {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          redirectTo: `${window.location.origin}/merchant`,
          context: "merchant",
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "寄送登入連結失敗，請稍後再試");
      setMagicLinkNotice({
        tone: "success",
        text: `✅ 登入驗證連結已由「日日寵 DayDayPet」寄去 ${email}！請打開收件匣（如未見到請檢查垃圾郵件）點擊連結即可直接進入商戶中心。`,
      });
    } catch (err) {
      setMagicLinkNotice({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "寄送登入連結失敗，請稍後再試",
      });
    } finally {
      setSendingMagicLink(false);
    }
  };

  const tierLabel = (place: MerchantPlace) => {
    if (place.plan_tier === "featured" || place.is_featured) return "👑 精選置頂推廣版";
    if (place.plan_tier === "pro") return "⭐ Pro 專業商戶版";
    return "FREE 免費認證版";
  };

  const buildUpgradeWhatsAppHref = (planName: string, isRenewal = false) => {
    const storeName = selectedPlace?.name || places[0]?.name || "商戶";
    const actionWord = isRenewal ? "續費" : "升級";
    const msg = `你好，我係${storeName}，想${actionWord}日日寵${planName}方案，請問點付款？`;
    return `https://wa.me/85293597785?text=${encodeURIComponent(msg)}`;
  };

  const getExpiryInfo = (place: MerchantPlace | null) => {
    if (!place) return null;
    const isPaid = place.plan_tier === "pro" || place.plan_tier === "featured" || place.is_featured === true;
    if (!isPaid || !place.featured_until) return { isPaid, dateStr: null, daysLeft: null, isExpiringSoon: false, isExpired: false };
    const expiryDate = new Date(place.featured_until);
    if (Number.isNaN(expiryDate.getTime())) return { isPaid, dateStr: null, daysLeft: null, isExpiringSoon: false, isExpired: false };
    const dateStr = expiryDate.toISOString().slice(0, 10);
    const diffMs = expiryDate.getTime() - Date.now();
    const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
    return {
      isPaid,
      dateStr,
      daysLeft,
      isExpiringSoon: daysLeft >= 0 && daysLeft <= 7,
      isExpired: daysLeft < 0,
    };
  };

  const selectedExpiry = getExpiryInfo(selectedPlace);

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="none" />
      <GuideSubmissionModal
        open={newStoreOpen}
        onClose={() => setNewStoreOpen(false)}
        initialMode="merchant_new_place"
        onSubmitted={(msg) => setToast({ tone: "success", text: msg })}
      />

      <main className="mx-auto max-w-6xl px-4 py-6">
        {!authChecked || loading ? (
          <div className="rounded-3xl bg-white p-8 text-center text-sm font-semibold text-slate-500 shadow-sm ring-1 ring-slate-200">
            載入商戶中心資料中…
          </div>
        ) : !signedInEmail ? (
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="mx-auto max-w-xl rounded-3xl border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50/70 p-7 text-center shadow-lg sm:p-8">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-800">
                <span>🎉 免費入駐 · 無須預先開帳號</span>
              </div>
              <h1 className="mt-3 text-2xl font-black text-slate-900">免費申請商戶入駐日日寵</h1>
              <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600">
                無論你係獸醫診所、寵物店、美容、餐廳、酒店、攝影、善終、訓練、Pet Taxi 定上門服務，只需 2 分鐘填寫基本資料即可免費申請上架，讓全港毛孩家長輕鬆搵到你。
              </p>
              <button
                type="button"
                onClick={() => setNewStoreOpen(true)}
                className="mt-6 w-full rounded-2xl bg-orange-500 px-6 py-4 text-base font-black text-white shadow-md shadow-orange-200/80 transition hover:bg-orange-600"
              >
                ＋ 立即免費申請商戶入駐（免開帳號）
              </button>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-500">
                <span>
                  已經喺地圖見到你間舖？{" "}
                  <Link href="/?mode=life" className="font-black text-emerald-700 underline underline-offset-2 hover:text-emerald-800">
                    前往寵物指南搜尋並免費認領 →
                  </Link>
                </span>
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(true)}
                  className="font-black text-amber-800 underline underline-offset-2 hover:text-amber-900"
                >
                  🔄 已認領商戶轉手／更改負責人
                </button>
              </div>
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
              <div className="text-center">
                <div className="text-lg font-black text-slate-900">商戶登入／查詢認領進度</div>
                <p className="mt-1 text-sm font-semibold text-slate-500">
                  用認領或申請時填寫嘅電郵登入，即可管理店舖資料、上架產品、發佈優惠券及回覆評論。
                </p>
              </div>
              <div className="mx-auto mt-5 max-w-md">
                <UnifiedAuthPanel context="merchant" />
              </div>
            </div>

            {/* Public transparent 3-tier pricing showcase */}
            <section id="pricing" className="scroll-mt-24 pt-4">
              <div className="text-center">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-700 ring-1 ring-emerald-200">
                  <span>💎 透明收費 · 唔抽佣 · 唔使年付</span>
                </div>
                <h2 className="mt-2.5 text-xl font-black text-slate-900">商戶入駐與推廣方案</h2>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  先免費認證上架體驗，隨時按月彈性升級，經轉數快 FPS 開通（無隱藏收費）
                </p>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-xs font-black text-slate-500">FREE · 基本免費方案</div>
                  <div className="mt-1 flex items-center gap-2 text-lg font-black text-slate-900">
                    <span className="inline-flex items-center rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-black tracking-wide text-emerald-800">
                      FREE
                    </span>
                    <span>免費認證商戶</span>
                  </div>
                  <div className="mt-2 text-2xl font-black text-slate-900">
                    HK$0 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                  </div>
                  <div className="mt-1 text-xs font-bold text-slate-600">最多上架 5 件產品 · 唔抽佣</div>
                  <ul className="mt-3 flex-1 space-y-1.5 text-sm font-semibold text-slate-700">
                    <li>✅ 獲得「已認證商戶」徽章</li>
                    <li>✅ 自助更新營業時間、電話、網站與簡介</li>
                    <li>✅ 官方名義回覆用戶評論</li>
                    <li>✅ 可發佈商戶優惠券（基本列表顯示）</li>
                    <li>✅ 最多上架 5 件產品／服務</li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => setNewStoreOpen(true)}
                    className="mt-5 min-h-[44px] w-full rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white transition hover:bg-slate-800"
                  >
                    立即免費入駐
                  </button>
                </div>

                <div className="flex flex-col rounded-3xl border-2 border-emerald-500 bg-white p-5 shadow-md">
                  <div className="text-xs font-black text-emerald-600">PRO · 進階推廣方案</div>
                  <div className="mt-1 text-lg font-black text-slate-900">⭐ Pro 專業商戶版</div>
                  <div className="mt-2 text-2xl font-black text-emerald-700">
                    HK$198 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                  </div>
                  <div className="mt-1 text-xs font-bold text-emerald-700">最多上架 30 件產品 · 唔抽佣・唔使年付</div>
                  <ul className="mt-3 flex-1 space-y-1.5 text-sm font-semibold text-slate-700">
                    <li>✅ 包含免費版全部功能</li>
                    <li>✅ 🛍️ E-Shop 櫥窗（最多 30 件產品）</li>
                    <li>✅ 🎁 會員優惠橫幅＋優先顯示</li>
                    <li>✅ 網上預約掣、服務標籤</li>
                    <li>✅ 🎟️ 優惠券區優先曝光推廣（高於免費版）</li>
                  </ul>
                  <a
                    href="https://wa.me/85293597785?text=%E4%BD%A0%E5%A5%BD%EF%BC%8C%E6%88%91%E6%83%B3%E6%9F%A5%E8%A9%A2%E6%97%A5%E6%97%A5%E5%AF%B5%20Pro%20%E5%B0%88%E6%A5%AD%E5%95%86%E6%88%B6%E7%89%88%EF%BC%88HK%24198%2F%E6%9C%88%EF%BC%89%E6%96%B9%E6%A1%88%E3%80%82"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-black text-white transition hover:bg-emerald-700"
                  >
                    💬 WhatsApp 查詢／升級
                  </a>
                </div>

                <div className="flex flex-col rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-amber-50/70 to-white p-5 shadow-md">
                  <div className="text-xs font-black text-amber-700">FEATURED · 列表置頂方案</div>
                  <div className="mt-1 text-lg font-black text-slate-900">👑 精選置頂推廣版</div>
                  <div className="mt-2 text-2xl font-black text-amber-700">
                    HK$398 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                  </div>
                  <div className="mt-1 text-xs font-bold text-amber-800">無限件產品上架 · 唔抽佣・唔使年付</div>
                  <ul className="mt-3 flex-1 space-y-1.5 text-sm font-semibold text-slate-700">
                    <li>✅ 包含 Pro 專業版全部功能</li>
                    <li>✅ 🛍️ E-Shop 無限件產品上架</li>
                    <li>✅ 🔝 分區／分類列表最頂端優先排序</li>
                    <li>✅ 🎟️ 優惠券全區置頂＋金色精選標記（高於免費／Pro 版）</li>
                    <li>✅ 👑 金色「精選推薦商戶」徽章</li>
                  </ul>
                  <a
                    href="https://wa.me/85293597785?text=%E4%BD%A0%E5%A5%BD%EF%BC%8C%E6%88%91%E6%83%B3%E6%9F%A5%E8%A9%A2%E6%97%A5%E6%97%A5%E5%AF%B5%E7%B2%BE%E9%81%B8%E7%BD%AE%E9%A0%82%E6%8E%A8%E5%BB%A3%E7%89%88%EF%BC%88HK%24398%2F%E6%9C%88%EF%BC%89%E6%96%B9%E6%A1%88%E3%80%82"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-amber-500 px-4 py-2.5 text-center text-sm font-black text-slate-950 transition hover:bg-amber-400"
                  >
                    💬 WhatsApp 查詢／升級
                  </a>
                </div>
              </div>
              <p className="mt-3 text-center text-xs font-semibold text-slate-600">
                🧾 收據及生效說明：經轉數快 FPS 付款並傳送截圖核實後，一般於 <strong>1 個工作天內開通生效</strong>（有效期由開通日起計 30 日），並由營運公司 <strong>hkmamishop</strong> 發出電子收據。不設自動扣款，詳情見{" "}
                <Link href="/terms" className="font-black text-emerald-700 underline">
                  使用條款
                </Link>
                。
              </p>
            </section>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("places")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-sm font-black transition",
                  activeTab === "places"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                🏥 我管理的商戶（{places.length}）
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("claims")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-sm font-black transition",
                  activeTab === "claims"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                🧾 我的認領申請（{claims.length}）
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("plans")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-sm font-black transition",
                  activeTab === "plans"
                    ? "bg-amber-500 text-slate-950 shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                👑 商戶推廣與收費方案
              </button>
              <button
                type="button"
                onClick={() => setTransferModalOpen(true)}
                className="rounded-2xl bg-amber-50 px-4 py-2.5 text-sm font-black text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100"
              >
                🔄 申請商戶轉手／更改負責人
              </button>
            </div>

            {selectedPlace && selectedExpiry && (selectedExpiry.isExpiringSoon || selectedExpiry.isExpired) ? (
              <div
                className={[
                  "mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm",
                  selectedExpiry.isExpired
                    ? "border-rose-300 bg-rose-50 text-rose-950"
                    : "border-amber-300 bg-amber-50 text-amber-950",
                ].join(" ")}
              >
                <div className="min-w-0 flex-1 text-xs font-bold leading-relaxed sm:text-sm">
                  {selectedExpiry.isExpired ? (
                    <span>
                      ⚠️ <strong>方案到期提醒</strong>：「{selectedPlace.name}」目前嘅{" "}
                      <strong>{tierLabel(selectedPlace)}</strong> 已於{" "}
                      <strong className="font-mono">{selectedExpiry.dateStr}</strong> 到期，請盡快續費以保持置頂及優惠曝光！
                    </span>
                  ) : (
                    <span>
                      ⏰ <strong>續費提醒</strong>：「{selectedPlace.name}」目前嘅{" "}
                      <strong>{tierLabel(selectedPlace)}</strong> 將於{" "}
                      <strong>{selectedExpiry.daysLeft === 0 ? "今日" : `${selectedExpiry.daysLeft} 日後`}</strong>（
                      <span className="font-mono">{selectedExpiry.dateStr}</span>）到期！
                    </span>
                  )}
                </div>
                <a
                  href={buildUpgradeWhatsAppHref(
                    selectedPlace.plan_tier === "featured" || selectedPlace.is_featured
                      ? "精選置頂推廣版"
                      : "Pro 專業商戶版",
                    true,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-emerald-700"
                >
                  💬 WhatsApp 聯絡續費
                </a>
              </div>
            ) : null}

            {activeTab === "places" ? (
              places.length === 0 ? (
                <div className="mt-5 rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
                  <div className="text-2xl">🐾</div>
                  <div className="mt-2 text-base font-black text-slate-900">你目前尚未綁定任何已認證商戶</div>
                  <p className="mt-2 text-sm font-semibold text-slate-600">
                    請先到前台「🐾 香港寵物指南」搜尋你的診所或商戶，打開詳情彈窗並點擊底部「🏪 申請免費認領」；管理員核實批准後即可在此自助管理。
                  </p>
                  <Link
                    href="/?mode=life"
                    className="mt-5 inline-flex rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                  >
                    前往寵物指南認領商戶 →
                  </Link>
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
                  <div className="space-y-2.5">
                    {places.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPlace(p)}
                        className={[
                          "w-full rounded-2xl border p-4 text-left transition",
                          selectedPlaceId === p.id
                            ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-200"
                            : "border-slate-200 bg-white hover:border-slate-300",
                        ].join(" ")}
                      >
                        <div className="text-sm font-black text-slate-900">{p.name}</div>
                        <div className="mt-1 text-xs font-semibold text-slate-500">{p.district}</div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-slate-700 ring-1 ring-slate-200">
                            {tierLabel(p)}
                          </span>
                          {(p.plan_tier === "pro" || p.plan_tier === "featured" || p.is_featured) && p.featured_until ? (
                            <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                              到期 {p.featured_until.slice(0, 10)}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    ))}
                  </div>

                  {selectedPlace && draft ? (
                    <div className="space-y-6">
                      <MerchantAnalyticsCard
                        key={`analytics-${selectedPlace.id}`}
                        placeId={selectedPlace.id}
                        placeName={selectedPlace.name}
                      />

                      <form
                        onSubmit={(e) => void handleSaveProfile(e)}
                        className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h2 className="text-xl font-black text-slate-900">{selectedPlace.name}</h2>
                            <div className="mt-1 text-xs font-semibold text-slate-500">
                              📍 {selectedPlace.district} · {selectedPlace.address}
                            </div>
                          </div>
                          <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-800 ring-1 ring-amber-200">
                            {tierLabel(selectedPlace)}
                          </span>
                        </div>

                        {toast ? (
                          <div
                            className={[
                              "rounded-2xl px-4 py-3 text-xs font-bold ring-1",
                              toast.tone === "success"
                                ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                : "bg-red-50 text-red-700 ring-red-200",
                            ].join(" ")}
                          >
                            {toast.text}
                          </div>
                        ) : null}

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">聯絡電話</div>
                            <input
                              value={draft.phone}
                              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="例如：2549 2330"
                            />
                          </label>
                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">官方網站</div>
                            <input
                              value={draft.website}
                              onChange={(e) => setDraft({ ...draft, website: e.target.value })}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="https://..."
                            />
                          </label>
                          <label className="block md:col-span-2">
                            <div className="text-xs font-bold text-slate-600">網上預約連結（Booking URL）</div>
                            <input
                              value={draft.booking_url}
                              onChange={(e) => setDraft({ ...draft, booking_url: e.target.value })}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="https://... 或 WhatsApp 預約連結"
                            />
                          </label>
                          <label className="block md:col-span-2">
                            <div className="text-xs font-bold text-slate-600">開放時間</div>
                            <textarea
                              value={draft.opening_hours}
                              onChange={(e) => setDraft({ ...draft, opening_hours: e.target.value })}
                              rows={2}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="星期一至日 09:00 - 21:00（或 24 小時營業）"
                            />
                          </label>
                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">專科／特色服務（以頓號或逗號分隔）</div>
                            <input
                              value={draft.specialist_services}
                              onChange={(e) => setDraft({ ...draft, specialist_services: e.target.value })}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="例如：24小時急症、骨科、牙科、珍禽異獸"
                            />
                          </label>
                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">服務動物種類（以頓號或逗號分隔）</div>
                            <input
                              value={draft.pet_types_supported}
                              onChange={(e) => setDraft({ ...draft, pet_types_supported: e.target.value })}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="例如：貓、狗、雀鳥、兔仔"
                            />
                          </label>
                          <label className="block md:col-span-2">
                            <div className="text-xs font-bold text-slate-600">商戶／診所簡介</div>
                            <textarea
                              value={draft.editorial_summary}
                              onChange={(e) => setDraft({ ...draft, editorial_summary: e.target.value })}
                              rows={3}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold"
                              placeholder="介紹診所／商戶特色、設備、收費透明度或交通指引…"
                            />
                          </label>
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={draft.is_24h_emergency}
                            onChange={(e) => setDraft({ ...draft, is_24h_emergency: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-red-600"
                          />
                          <span>🚑 提供 24 小時急症服務</span>
                        </label>

                        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-sm font-black text-amber-950">
                              🎁 日日寵會員專屬優惠橫幅（Pro／精選置頂方案專屬）
                            </div>
                            {selectedPlace.plan_tier !== "pro" &&
                            selectedPlace.plan_tier !== "featured" &&
                            !selectedPlace.is_featured ? (
                              <button
                                type="button"
                                onClick={() => setActiveTab("plans")}
                                className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400"
                              >
                                查看升級方案 →
                              </button>
                            ) : null}
                          </div>
                          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                            <input
                              value={draft.promo_title}
                              onChange={(e) => setDraft({ ...draft, promo_title: e.target.value })}
                              disabled={
                                selectedPlace.plan_tier !== "pro" &&
                                selectedPlace.plan_tier !== "featured" &&
                                !selectedPlace.is_featured
                              }
                              placeholder="優惠標題（例：首次身體檢查 85 折）"
                              className="w-full rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm font-semibold disabled:bg-slate-100 disabled:text-slate-400"
                            />
                            <input
                              value={draft.promo_description}
                              onChange={(e) => setDraft({ ...draft, promo_description: e.target.value })}
                              disabled={
                                selectedPlace.plan_tier !== "pro" &&
                                selectedPlace.plan_tier !== "featured" &&
                                !selectedPlace.is_featured
                              }
                              placeholder="優惠詳情（例：預約時出示日日寵頁面即享優惠）"
                              className="w-full rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm font-semibold disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={saving}
                            className="rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {saving ? "儲存中…" : "💾 儲存商戶資料"}
                          </button>
                        </div>
                      </form>

                      <MerchantEshopManager
                        key={selectedPlace.id}
                        placeId={selectedPlace.id}
                        placeName={selectedPlace.name}
                        planTier={selectedPlace.plan_tier ?? "free"}
                        defaultPhone={draft.phone}
                      />

                      <MerchantCouponsManager
                        key={`coupons-${selectedPlace.id}`}
                        placeId={selectedPlace.id}
                        placeName={selectedPlace.name}
                        planTier={selectedPlace.plan_tier ?? "free"}
                      />

                      <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                        <div className="text-xs font-bold text-slate-500">
                          商戶權限提示：你可以以「{selectedPlace.name}」官方名義公開回覆每一則評論，但為保障平台公信力，商戶無法自行刪除或修改用戶評論。
                        </div>
                        <GuidePlaceReviewsSection
                          key={`reviews-${selectedPlace.id}`}
                          placeId={selectedPlace.id}
                          placeName={selectedPlace.name}
                          googleMapsHref={buildGoogleMapsPlaceUrl(selectedPlace)}
                          googleRating={parseGuidePlaceMetadata(selectedPlace.metadata).rating}
                          googleReviewCount={parseGuidePlaceMetadata(selectedPlace.metadata).reviewCount}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            ) : activeTab === "claims" ? (
              <div className="mt-5 space-y-3 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                <div className="text-base font-black text-slate-900">🧾 我的商戶認領申請紀錄</div>
                {claims.length === 0 ? (
                  <div className="rounded-2xl bg-slate-50 p-6 text-center text-sm font-semibold text-slate-500">
                    暫時未有任何認領申請紀錄。
                  </div>
                ) : (
                  claims.map((c) => (
                    <div key={c.id} className="rounded-2xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-black text-slate-900">
                          {c.guide_places?.name || c.place_id}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={[
                              "rounded-full px-3 py-1 text-xs font-black",
                              c.status === "approved"
                                ? "bg-emerald-50 text-emerald-700"
                                : c.status === "rejected"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-amber-50 text-amber-800",
                            ].join(" ")}
                          >
                            {c.status === "approved" ? "🟢 已批准" : c.status === "rejected" ? "🔴 未通過／已拒絕" : "🟠 審批中"}
                          </span>
                          {c.status === "rejected" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAppealClaim(c);
                                setAppealNote("");
                                setAppealProofPath("");
                              }}
                              className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-400"
                            >
                              📝 補資料申訴
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-500">
                        聯絡人：{c.applicant_name} · {c.applicant_phone} · {c.applicant_email}
                      </div>
                      {c.admin_note ? (
                        <div
                          className={[
                            "mt-2 rounded-xl px-3 py-2 text-xs font-bold",
                            c.status === "rejected"
                              ? "border border-red-200 bg-red-50 text-red-800"
                              : "bg-slate-50 text-slate-700",
                          ].join(" ")}
                        >
                          {c.status === "rejected" ? "拒絕原因：" : "管理員備註："}
                          {c.admin_note}
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div id="pricing" className="mt-5 scroll-mt-24 space-y-5">
                {/* Current plan + expiry summary */}
                {selectedPlace ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div>
                      <div className="text-xs font-bold text-slate-500">目前管理店舖：{selectedPlace.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-slate-900">
                          目前方案：{tierLabel(selectedPlace)}
                        </span>
                        {selectedExpiry?.isPaid ? (
                          <span className="rounded-full bg-amber-100 px-3 py-0.5 font-mono text-xs font-black text-amber-900">
                            📅 到期日：{selectedExpiry.dateStr || "未設定"}
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-bold text-slate-600">
                            基本免費方案
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* 3-step upgrade guide + FPS details */}
                <div className="rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 p-5 shadow-sm">
                  <div className="text-sm font-black text-slate-900">🚀 簡單 3 步升級開通（轉數快 FPS・免信用卡・零手續費）</div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-white p-3.5 ring-1 ring-slate-200/80">
                      <div className="text-xs font-black text-emerald-700">第 1 步 · WhatsApp 聯絡</div>
                      <div className="mt-1 text-xs font-semibold text-slate-600">
                        點擊下方方案嘅「WhatsApp 聯絡升級」，系統會自動填好你嘅店名同所選方案。
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white p-3.5 ring-1 ring-slate-200/80">
                      <div className="text-xs font-black text-emerald-700">第 2 步 · 轉數快 FPS 付款</div>
                      <div className="mt-1 text-xs font-semibold text-slate-600">
                        以轉數快識別碼 <strong className="font-mono text-slate-900">135397883</strong> 付款，備註填店名，付款後截圖 WhatsApp 傳去 93597785 確認。
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white p-3.5 ring-1 ring-slate-200/80">
                      <div className="text-xs font-black text-emerald-700">第 3 步 · 1 個工作天內開通</div>
                      <div className="mt-1 text-xs font-semibold text-slate-600">
                        管理員確認收款後，一般於 1 個工作天內正式開通並設定到期日。
                      </div>
                    </div>
                  </div>

                  {/* FPS Payment Card */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-white p-4">
                    <div className="space-y-1 text-xs font-semibold text-slate-700">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">
                          💳 轉數快 FPS
                        </span>
                        <span className="text-sm font-black text-slate-900">
                          識別碼：<span className="font-mono text-emerald-700">135397883</span>
                        </span>
                      </div>
                      <div>
                        收款人顯示：<strong className="text-slate-900">hkmamishop（日日寵營運公司）</strong>
                      </div>
                      <div className="text-slate-600">
                        付款時請喺備註填店名，付款後截圖 WhatsApp 傳去{" "}
                        <a
                          href="https://wa.me/85293597785"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-black text-emerald-700 underline underline-offset-2"
                        >
                          93597785
                        </a>{" "}
                        確認，管理員確認收款後 1 個工作天內開通。
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyFpsId()}
                      className="shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-slate-800"
                    >
                      {fpsCopied ? "✅ 已複製 135397883" : "📋 複製識別碼"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                  <div className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                    <div className="text-xs font-black text-slate-500">FREE · 基本免費方案</div>
                    <div className="mt-1 flex items-center gap-2 text-xl font-black text-slate-900">
                      <span className="inline-flex items-center rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-black tracking-wide text-emerald-800">
                        FREE
                      </span>
                      <span>免費認證商戶</span>
                    </div>
                    <div className="mt-2 text-2xl font-black text-slate-900">
                      HK$0 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-slate-500">最多上架 5 件產品 · 唔抽佣・唔使年付</div>
                    <ul className="mt-4 flex-1 space-y-2 text-sm font-semibold text-slate-700">
                      <li>✅ 獲得「已認證商戶」徽章</li>
                      <li>✅ 自助更新營業時間、電話、網站與簡介</li>
                      <li>✅ 以診所／商戶官方名義回覆用戶評論</li>
                      <li>✅ 🎟️ 可發佈商戶優惠券（基本列表顯示）</li>
                      <li>✅ 🛍️ 免費上架最多 5 件產品／服務</li>
                    </ul>
                    <div className="mt-6 rounded-2xl bg-slate-100 px-4 py-3 text-center text-xs font-black text-slate-500">
                      {selectedPlace && !selectedExpiry?.isPaid ? "✅ 目前使用中" : "基本免費方案"}
                    </div>
                  </div>

                  <div className="flex flex-col rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
                    <div className="text-xs font-black text-emerald-600">PRO · 進階推廣方案</div>
                    <div className="mt-1 text-xl font-black text-slate-900">⭐ Pro 專業商戶版</div>
                    <div className="mt-2 text-2xl font-black text-emerald-700">
                      HK$198 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-emerald-700">最多上架 30 件產品 · 唔抽佣・唔使年付</div>
                    <ul className="mt-4 flex-1 space-y-2 text-sm font-semibold text-slate-700">
                      <li>✅ 包含免費版所有功能</li>
                      <li>✅ 🛍️ 商戶 E-Shop 櫥窗（最多 30 件產品／套餐，WhatsApp 落單或導流自家網店）</li>
                      <li>✅ 🎁 專屬「會員優惠橫幅」吸引預約轉化</li>
                      <li>✅ 優先顯示、網上預約掣與服務標籤</li>
                      <li>✅ 🎟️ 優惠券區優先曝光推廣（高於免費版）</li>
                    </ul>
                    <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
                      <a
                        href={buildUpgradeWhatsAppHref("Pro 專業商戶版（HK$198/月）")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full rounded-2xl bg-emerald-600 px-4 py-3 text-center text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
                      >
                        💬 WhatsApp 聯絡升級
                      </a>
                      <p className="text-[11px] font-semibold leading-relaxed text-slate-500">
                        💳 轉數快 FPS 識別碼 <strong className="font-mono text-slate-700">135397883</strong>（hkmamishop），備註填店名，付款後截圖 WhatsApp 傳去 93597785 確認，管理員確認收款後 1 個工作天內開通。
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-amber-50/70 to-white p-6 shadow-md">
                    <div className="text-xs font-black text-amber-700">FEATURED · 列表置頂方案</div>
                    <div className="mt-1 text-xl font-black text-slate-900">👑 精選置頂推廣版</div>
                    <div className="mt-2 text-2xl font-black text-amber-700">
                      HK$398 <span className="text-xs font-semibold text-slate-500">/ 月</span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-amber-800">無限件產品上架 · 唔抽佣・唔使年付</div>
                    <ul className="mt-4 flex-1 space-y-2 text-sm font-semibold text-slate-700">
                      <li>✅ 包含 Pro 版全部功能</li>
                      <li>✅ 🛍️ 商戶 E-Shop 無限件產品／服務上架</li>
                      <li>✅ 🔝 分區及分類列表「置頂優先排序」</li>
                      <li>✅ 🎟️ 優惠券全區置頂＋金色精選標記（高於免費／Pro 版）</li>
                      <li>✅ 👑 金色「精選推薦商戶」徽章搶眼曝光</li>
                    </ul>
                    <div className="mt-6 space-y-2 border-t border-amber-100 pt-4">
                      <a
                        href={buildUpgradeWhatsAppHref("精選置頂推廣版（HK$398/月）")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full rounded-2xl bg-amber-500 px-4 py-3 text-center text-sm font-black text-slate-950 shadow-sm transition hover:bg-amber-400"
                      >
                        💬 WhatsApp 聯絡升級
                      </a>
                      <p className="text-[11px] font-semibold leading-relaxed text-slate-500">
                        💳 轉數快 FPS 識別碼 <strong className="font-mono text-slate-700">135397883</strong>（hkmamishop），備註填店名，付款後截圖 WhatsApp 傳去 93597785 確認，管理員確認收款後 1 個工作天內開通。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        <section className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white px-5 py-4 text-xs font-bold text-slate-600 shadow-sm">
          <span>🏢 日日寵 DayDayPet（hkmamishop）｜屯門澤豐花園商場地庫 LG30 號舖</span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://wa.me/85293597785"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
            >
              WhatsApp：9359 7785
            </a>
            <Link href="/about" className="text-slate-700 underline underline-offset-2 hover:text-slate-900">
              🐾 關於我們 →
            </Link>
          </div>
        </section>
      </main>
      <MerchantTransferRequestModal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        myPlaces={places.map((p) => ({ id: p.id, name: p.name, district: p.district || "全港" }))}
      />

      {appealClaim ? (
        <div
          className="fixed inset-0 z-[1550] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          onClick={() => setAppealClaim(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-slate-900">📝 補資料申訴 — {appealClaim.guide_places?.name || "商戶"}</h3>
            {appealClaim.admin_note ? (
              <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
                上次拒絕原因：{appealClaim.admin_note}
              </div>
            ) : null}
            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="text-xs font-black text-slate-700">補充說明／申訴資料 *</span>
                <textarea
                  rows={3}
                  value={appealNote}
                  onChange={(e) => setAppealNote(e.target.value)}
                  placeholder="請說明補充資料（例如：已重拍清晰商業登記證、店舖電話或負責人資料）…"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                />
              </label>
              <div>
                <span className="block text-xs font-black text-slate-700">補交證明文件圖片（選填）</span>
                <div className="mt-1 flex items-center gap-2">
                  <label className="cursor-pointer rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
                    {appealUploading ? "上載中…" : "📎 上載補充證明"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setAppealUploading(true);
                        try {
                          const fd = new FormData();
                          fd.append("file", f);
                          const res = await fetch("/api/merchant/proof-upload", { method: "POST", body: fd });
                          const json = (await res.json().catch(() => null)) as { ok?: boolean; path?: string; error?: string } | null;
                          if (!res.ok || !json?.ok || !json.path) throw new Error(json?.error || "上載失敗");
                          setAppealProofPath(json.path);
                        } catch (err) {
                          setToast({ tone: "error", text: err instanceof Error ? err.message : "證明上載失敗" });
                        } finally {
                          setAppealUploading(false);
                        }
                      }}
                    />
                  </label>
                  {appealProofPath ? (
                    <span className="text-xs font-bold text-emerald-700">✅ 已上載補充證明</span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAppealClaim(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="button"
                disabled={appealSubmitting || appealUploading || appealNote.trim().length < 3}
                onClick={async () => {
                  setAppealSubmitting(true);
                  try {
                    const res = await fetch("/api/merchant/claims", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        claimId: appealClaim.id,
                        appealNote: appealNote.trim(),
                        proofPath: appealProofPath || undefined,
                      }),
                    });
                    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
                    if (!res.ok || !json?.ok) throw new Error(json?.error || "提交申訴失敗");
                    setClaims((prev) =>
                      prev.map((item) =>
                        item.id === appealClaim.id
                          ? { ...item, status: "pending", admin_note: "【申請人已提交申訴補件，待重新審核】" }
                          : item,
                      ),
                    );
                    setAppealClaim(null);
                    setToast({ tone: "success", text: "✅ 申訴及補充資料已送返後台待處理，管理員會盡快重新審核！" });
                  } catch (err) {
                    setToast({ tone: "error", text: err instanceof Error ? err.message : "提交申訴失敗" });
                  } finally {
                    setAppealSubmitting(false);
                  }
                }}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-400 disabled:opacity-50"
              >
                {appealSubmitting ? "提交中…" : "📨 提交申訴重新審核"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
