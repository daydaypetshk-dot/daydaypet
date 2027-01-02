"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { DivIcon } from "leaflet";

import AiPostParserBox from "@/components/admin/AiPostParserBox";
import AdminAdoptionsPanel from "@/components/admin/AdminAdoptionsPanel";
import AdminBackupPanel from "@/components/admin/AdminBackupPanel";
import AdminGuideSubmissionsPanel from "@/components/admin/AdminGuideSubmissionsPanel";
import AdminMerchantPanel from "@/components/admin/AdminMerchantPanel";
import AdminPmReportsPanel from "@/components/admin/AdminPmReportsPanel";
import AdminProductsPanel from "@/components/admin/AdminProductsPanel";
import AdminSosApprovedShareModal from "@/components/admin/AdminSosApprovedShareModal";
import AdminSosOwnerClaimsSection from "@/components/admin/AdminSosOwnerClaimsSection";
import AdminPassportStatsCard from "@/components/admin/AdminPassportStatsCard";
import AdminTrafficCard from "@/components/admin/AdminTrafficCard";
import AdminSecondhandPanel from "@/components/admin/AdminSecondhandPanel";
import AdminServicesPanel from "@/components/admin/AdminServicesPanel";
import GooglePlacesImportPanel from "@/components/admin/GooglePlacesImportPanel";
import AppToast from "@/components/AppToast";
import { OTHER_ENCYCLOPEDIA_BREEDS } from "@/lib/pets/breed-match";
import {
  CONTACT_IDENTITY_OPTIONS,
  getCaseIdentityCategoryLabel,
  getDefaultCaseTypeForIdentity,
  getContactIdentityLabel,
  needsSourceLink,
  normalizeContactIdentity,
  syncIdentityWithCaseType,
} from "@/lib/pets/contact-identity";
import { getDisplayAddress, isInvalidLocationText } from "@/lib/pets/display";
import { DISTRICTS_HK, reverseGeocodeDistrict } from "@/lib/pets/district";
import { geocodeAddressWithNominatim, geocodeHongKongAddress } from "@/lib/pets/geocoding";
import { uploadPetImage, validatePetImageFile, fileToDataUrl } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { PetInsert, PetRow, PetStatus, PetTimelineItem } from "@/lib/pets/db";

type TabKey = PetStatus;
type AdminMapFocus = {
  center: [number, number];
  zoom?: number;
};
type BoardItems = Record<"approved" | "pending" | "resolved", PetRow[]>;
type WhatsAppBridgeStatus = {
  enabled: boolean;
  state: string;
  qrDataUrl: string | null;
  accountLabel: string | null;
  lastError: string | null;
  notice: string | null;
  updatedAt: string | null;
};
type WhatsAppBridgeQrResponse = {
  qr?: string;
  error?: string;
};
type SystemSettingsForm = {
  admin_whatsapp_number: string;
  template_admin_notification: string;
  template_citizen_approved: string;
  site_logo_url: string;
};

type BreedPetType = "cat" | "dog" | "bird" | "other";
type PetBreedAdminRow = {
  id: string;
  pet_type: BreedPetType;
  breed_name: string;
  sort_order: number;
};

type GuideCategoryAdminRow = {
  id: string;
  name: string;
  icon: string;
  sort_order: number;
};

type GuideSubcategoryAdminRow = {
  id: string;
  category_id: string;
  name: string;
  sort_order: number;
};

type GuidePlaceAdminRow = {
  id: string;
  category_id: string;
  subcategory_id: string;
  subcategory_ids: string[];
  name: string;
  district: string;
  address: string;
  opening_hours: string | null;
  plus_code: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  image_urls: string[];
  facility_tag_ids: string[];
  has_grass: boolean;
  has_wash_station: boolean;
  has_fencing: boolean;
  has_parking: boolean;
  metadata?: unknown;
};

type StagedPlaceStatus = "pending" | "approved" | "rejected";
type StagedPlaceAdminRow = GuidePlaceAdminRow & {
  status: StagedPlaceStatus;
  source: string;
  metadata: unknown;
  created_at: string;
  updated_at: string;
};

type GuidePlaceFormState = {
  category_id: string;
  subcategory_ids: string[];
  name: string;
  district: string;
  address: string;
  opening_hours: string;
  phone: string;
  latitude: string;
  longitude: string;
  image_url: string;
  image_urls: string[];
  facility_tag_ids: string[];
  has_grass: boolean;
  has_wash_station: boolean;
  has_fencing: boolean;
  has_parking: boolean;
  is_temporarily_closed: boolean;
  temporary_notice: string;
  temporary_notice_until: string;
};

type VetScraperRunResult = {
  imported: number;
  validPlaces: number;
  candidates: number;
  district: string;
  keyword: string;
  query?: string;
  mode?: string;
  queryAttempts?: Array<{ query: string; candidates: number }>;
  failures: Array<Record<string, unknown>>;
  languageWarnings: Array<Record<string, unknown>>;
};

type FacilityTagAdminRow = {
  id: string;
  name: string;
  icon: string;
  legacy_key: string | null;
  match_keywords: string[];
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type GuidePlaceFacilityTagOption = Pick<FacilityTagAdminRow, "id" | "name" | "icon" | "legacy_key" | "is_active" | "sort_order">;

type DashboardViewTab =
  | "board"
  | "sos-claims"
  | "sos-breeds"
  | "guide-categories"
  | "facility-tags"
  | "staged-places"
  | "scraper-jobs"
  | "guide-places"
  | "merchants"
  | "products"
  | "adoptions"
  | "secondhand"
  | "pm-reports"
  | "services"
  | "submissions"
  | "system";

const DEFAULT_SYSTEM_SETTINGS: SystemSettingsForm = {
  admin_whatsapp_number: "你的管理員預設電話",
  template_admin_notification:
    "【日日寵】有新報料喇！毛孩：${pet_name}，特徵：${description}。請即入後台審批：${admin_url}",
  template_citizen_approved:
    "你好，我哋係日日寵 DayDayPet（香港寵物平台 www.daydaypethk.com）。我哋見到你喺 Facebook 群組嘅走失帖，已經幫你將個案放上尋寵地圖，方便附近街坊幫手留意：${pet_url}。如果資料有錯、已經搵返，或者想下架，覆返呢個訊息話我哋知就得。希望毛孩快啲返屋企 🙏",
  site_logo_url: "",
};

const GUIDE_CATEGORY_ICON_OPTIONS = ["🩺", "🌳", "🛒", "✂️", "🌈", "🎓", "🍴", "📖", "🐾"];
const HONG_KONG_18_DISTRICTS = [
  "中西區",
  "灣仔區",
  "東區",
  "南區",
  "油尖旺區",
  "深水埗區",
  "九龍城區",
  "黃大仙區",
  "觀塘區",
  "荃灣區",
  "葵青區",
  "沙田區",
  "西貢區",
  "大埔區",
  "北區",
  "元朗區",
  "屯門區",
  "離島區",
] as const;
const VET_SCRAPER_KEYWORD_OPTIONS = [
  { value: "veterinary clinic", label: "veterinary clinic", hint: "獸醫診所" },
  { value: "animal hospital", label: "animal hospital", hint: "動物醫院" },
  { value: "24 hour emergency vet", label: "24 hour emergency vet", hint: "24小時急診" },
  { value: "cat clinic", label: "cat clinic", hint: "貓科專科" },
  { value: "__custom__", label: "自訂", hint: "Custom" },
] as const;
const GUIDE_PLACE_DISTRICTS = DISTRICTS_HK.filter((district) => district !== "全港");
const PUBLIC_WHATSAPP_BRIDGE_URL = (() => {
  const raw = String(
    process.env.NEXT_PUBLIC_WHATSAPP_BRIDGE_URL || process.env.NEXT_PUBLIC_WHATSAPP_SERVICE_URL || "",
  ).trim();
  return raw.replace(/\/+$/, "");
})();

const createEmptyGuidePlaceForm = (): GuidePlaceFormState => ({
  category_id: "",
  subcategory_ids: [],
  name: "",
  district: GUIDE_PLACE_DISTRICTS[0] || "西貢區",
  address: "",
  opening_hours: "",
  phone: "",
  latitude: "",
  longitude: "",
  image_url: "",
  image_urls: [],
  facility_tag_ids: [],
  has_grass: false,
  has_wash_station: false,
  has_fencing: false,
  has_parking: false,
  is_temporarily_closed: false,
  temporary_notice: "",
  temporary_notice_until: "",
});

const normalizeGuideSubcategoryIds = (value: unknown): string[] => {
  const items = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return Array.from(new Set(items.map((item) => String(item ?? "").trim()).filter(Boolean)));
};

const resolveGuideSubcategoryIds = (selectedIds: string[], options: GuideSubcategoryAdminRow[]) => {
  const optionIdSet = new Set(options.map((row) => row.id));
  const filtered = normalizeGuideSubcategoryIds(selectedIds).filter((id) => optionIdSet.has(id));
  if (filtered.length > 0) return filtered;
  return options[0]?.id ? [options[0].id] : [];
};

const normalizeTimelineItems = (input: unknown): PetTimelineItem[] => {
  if (!Array.isArray(input)) return [];
  return (input as any[])
    .map((t) => ({
      ...(typeof t?.id === "string" && t.id ? { id: t.id } : {}),
      time: typeof t?.time === "string" ? t.time : "",
      text: typeof t?.text === "string" ? t.text : "",
      ...(typeof t?.imageUrl === "string" && t.imageUrl ? { imageUrl: t.imageUrl } : {}),
      ...(typeof t?.externalId === "string" && t.externalId ? { externalId: t.externalId } : {}),
      ...(typeof t?.source === "string" && t.source ? { source: t.source } : {}),
      ...(typeof t?.reporterPhone === "string" && t.reporterPhone.trim()
        ? { reporterPhone: t.reporterPhone.trim() }
        : {}),
      ...(typeof t?.reporterEmail === "string" && t.reporterEmail.trim()
        ? { reporterEmail: t.reporterEmail.trim().toLowerCase() }
        : {}),
    }))
    .filter((t) => t.time.trim() && t.text.trim());
};

function normalizeImageUrlList(value: unknown) {
  if (!value) return [];
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,，、|]/g) : [];
  return items
    .map((item) => String(item ?? "").trim())
    .filter((item) => /^https?:\/\//i.test(item));
}

function getPrimaryImageUrl(image_urls: string[]) {
  return image_urls.find(Boolean) || "";
}

const AdminMiniMap = dynamic(() => import("@/components/AdminMiniMap"), {
  ssr: false,
});

function parseOptionalCoordinate(value: string) {
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeCsvList(value: string) {
  return value
    .split(/[,，、|/]/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseLeafletCoordinate(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function parseIsoToLocalParts(value: string): { date: string; hour: string; minute: string; second: string } | null {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const hour = pad2(d.getHours());
  const minute = pad2(d.getMinutes());
  const second = pad2(d.getSeconds());
  return { date, hour, minute, second };
}

function buildIsoFromLocalParts(date: string, hour: string, minute: string, second = "00") {
  if (!date) return "";
  const d = new Date(`${date}T${hour}:${minute}:${second}`);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toISOString();
}

function formatHongKongDateTime(value: string) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return value;
  const datePart = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const h = d.getHours();
  const m = d.getMinutes();
  const s = d.getSeconds();
  if (m === 0) {
    if (h === 9 && s === 1) return `${datePart} 朝早`;
    if (h === 12 && s === 2) return `${datePart} 中午`;
    if (h === 15 && s === 3) return `${datePart} 下午`;
    if (h === 20 && s === 4) return `${datePart} 晚上`;
    if (h === 2 && s === 5) return `${datePart} 凌晨`;
    if (h === 0 && s === 6) return `${datePart}（時間不詳）`;
  }
  return `${datePart} ${pad2(h)}:${pad2(m)}`;
}

function buildAdminEditIcon(Lmod: typeof import("leaflet")): DivIcon {
  return Lmod.divIcon({
    className: "dp-div-icon",
    html: `
      <div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#dc2626;border:3px solid #ffffff;box-shadow:0 10px 24px rgba(220,38,38,0.35);color:#ffffff;font-size:16px;line-height:1;">
        📍
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const supabase = useMemo(() => supabaseBrowser(), []);

  const ensureChannelSubscribed = async (channelName: string) => {
    const ch = supabase.channel(channelName);
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Realtime subscribe timeout")), 2200);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          window.clearTimeout(timer);
          resolve();
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          window.clearTimeout(timer);
          reject(new Error(`Realtime subscribe failed: ${status}`));
        }
      });
    });
    return ch;
  };

  const broadcastDistrictEvent = async (
    district: string | null | undefined,
    event: "NEW_CASE" | "NEW_SIGHTING",
    payload: Record<string, unknown>,
  ) => {
    const resolved = (district || "").trim() || "全港";
    const targets = new Set<string>(["district:all"]);
    if (resolved !== "全港") targets.add(`district:${resolved}`);
    const channels: Awaited<ReturnType<typeof ensureChannelSubscribed>>[] = [];
    try {
      for (const name of targets) {
        const ch = await ensureChannelSubscribed(name);
        channels.push(ch);
        await ch.send({ type: "broadcast", event, payload });
      }
    } finally {
      for (const ch of channels) {
        supabase.removeChannel(ch);
      }
    }
  };

  const [tab, setTab] = useState<TabKey>("approved");
  const [activeDashboardTab, setActiveDashboardTab] = useState<DashboardViewTab>("board");
  const [pendingSosClaimsCount, setPendingSosClaimsCount] = useState(0);
  const [pendingAdoptionsCount, setPendingAdoptionsCount] = useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showManualEntryForm, setShowManualEntryForm] = useState(false);
  const [uploadingCardImageId, setUploadingCardImageId] = useState<string | null>(null);
  const [showQuickSosForm, setShowQuickSosForm] = useState(false);
  const [quickSosSourceUrl, setQuickSosSourceUrl] = useState("");
  const [quickSosPetType, setQuickSosPetType] = useState("狗");
  const [quickSosCaseType, setQuickSosCaseType] = useState<"lost" | "found_rescued" | "spotted_unrescued">("lost");
  const [quickSosPetName, setQuickSosPetName] = useState("");
  const [quickSosLocation, setQuickSosLocation] = useState("");
  const [quickSosPhone, setQuickSosPhone] = useState("");
  const [quickSosImageUrl, setQuickSosImageUrl] = useState("");
  const [uploadingQuickSosImage, setUploadingQuickSosImage] = useState(false);
  const [savingQuickSos, setSavingQuickSos] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedPetIds, setSelectedPetIds] = useState<string[]>([]);
  const [adminSosSearch, setAdminSosSearch] = useState("");
  const [rejectedPets, setRejectedPets] = useState<Array<{
    id: string;
    user_id: string | null;
    user_email: string | null;
    pet_name: string;
    district: string | null;
    location: string;
    lost_time: string;
    features: string;
    phone: string;
    image_url: string;
    rejection_reason: string;
    rejected_at: string;
    rejected_by: string;
  }>>([]);
  const [rejectModalPet, setRejectModalPet] = useState<PetRow | null>(null);
  const [rejectReasonCode, setRejectReasonCode] = useState<string>("duplicate");
  const [rejectCustomReason, setRejectCustomReason] = useState<string>("");
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  const loadRejectedPets = async () => {
    try {
      const res = await fetch("/api/admin/reject-pet", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; items?: any[] } | null;
      if (res.ok && json?.ok && Array.isArray(json.items)) {
        setRejectedPets(json.items);
      }
    } catch {}
  };

  useEffect(() => {
    void loadRejectedPets();
    void (async () => {
      try {
        const res = await fetch("/api/admin/adoptions", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          pendingCount?: number;
          openReportCount?: number;
        } | null;
        if (res.ok && json?.ok) {
          setPendingAdoptionsCount((json.pendingCount || 0) + (json.openReportCount || 0));
        }
      } catch {
        // non-blocking
      }
    })();
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const tabParam = (sp.get("tab") || "").trim().toLowerCase();
    const caseParam = (sp.get("case") || "").trim();
    if (tabParam === "sos-claims" || tabParam === "claims") {
      setActiveDashboardTab("sos-claims");
    } else if (tabParam === "merchant-claims" || tabParam === "merchants") {
      setActiveDashboardTab("merchants");
    } else if (tabParam === "guide-submissions" || tabParam === "submissions") {
      setActiveDashboardTab("submissions");
    } else if (tabParam === "adoption" || tabParam === "adoptions") {
      setActiveDashboardTab("adoptions");
    } else if (tabParam === "secondhand") {
      setActiveDashboardTab("secondhand");
    } else if (tabParam === "settings" || tabParam === "system" || tabParam === "backup") {
      setActiveDashboardTab("system");
    } else if (tabParam === "pending" || tabParam === "approved" || tabParam === "resolved" || tabParam === "rejected") {
      setActiveDashboardTab("board");
      setTab(tabParam as TabKey);
    }
    if (caseParam) {
      setActiveDashboardTab("board");
      void (async () => {
        try {
          const res = await fetch(`/api/admin/pets?id=${encodeURIComponent(caseParam)}`, {
            cache: "no-store",
          });
          const json = (await res.json().catch(() => null)) as {
            ok?: boolean;
            pet?: PetRow | null;
          } | null;
          if (res.ok && json?.ok && json.pet) {
            const pet = json.pet;
            const petStatus = String(pet.status || "").toLowerCase();
            const targetTab: TabKey =
              tabParam === "pending" || tabParam === "approved" || tabParam === "resolved" || tabParam === "rejected"
                ? (tabParam as TabKey)
                : petStatus === "resolved" || petStatus === "reunited"
                  ? "resolved"
                  : petStatus === "pending"
                    ? "pending"
                    : "approved";
            setTab(targetTab);
            void loadList(targetTab, 1, "");
            openEditModal(pet);
          } else {
            showToast("搵唔到該宗個案，可能已被刪除或編號無效。");
          }
        } catch {
          showToast("載入指定個案失敗，請稍後重試。");
        }
      })();
    }
  }, []);

  const submitRejectPet = async () => {
    if (!rejectModalPet || rejectSubmitting) return;
    if (rejectReasonCode === "custom" && !rejectCustomReason.trim()) {
      showToast("請輸入自訂未通過原因。");
      return;
    }
    setRejectSubmitting(true);
    try {
      const res = await fetch("/api/admin/reject-pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: rejectModalPet.id,
          reasonCode: rejectReasonCode,
          customReason: rejectCustomReason.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; emailed?: boolean } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "操作失敗");
      setBoardItems((prev) => ({
        approved: prev.approved.filter((p) => p.id !== rejectModalPet.id),
        pending: prev.pending.filter((p) => p.id !== rejectModalPet.id),
        resolved: prev.resolved.filter((p) => p.id !== rejectModalPet.id),
      }));
      setRejectModalPet(null);
      setRejectCustomReason("");
      void loadRejectedPets();
      showToast(
        json.emailed
          ? "✅ 已標記為「未通過」，並已透過日日寵電郵通知用戶原因。"
          : "✅ 已標記為「未通過」並留底紀錄（該用戶無電郵）。",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗");
    } finally {
      setRejectSubmitting(false);
    }
  };

  const deleteSightingEntry = async (petId: string, sightingId?: string, index?: number) => {
    const ok = window.confirm("確定要即時刪除此目擊時間軸紀錄嗎？");
    if (!ok) return;
    try {
      const res = await fetch(`/api/pets/${encodeURIComponent(petId)}/timeline`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sightingId ? { sightingId } : { index }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; timeline?: PetTimelineItem[]; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除目擊失敗");
      setBoardItems((prev) => ({
        approved: prev.approved.map((p) => (p.id === petId ? { ...p, timeline: json.timeline ?? [] } : p)),
        pending: prev.pending.map((p) => (p.id === petId ? { ...p, timeline: json.timeline ?? [] } : p)),
        resolved: prev.resolved.map((p) => (p.id === petId ? { ...p, timeline: json.timeline ?? [] } : p)),
      }));
      showToast("🗑️ 已即時刪除該條目擊紀錄。");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除目擊失敗");
    }
  };
  const [bulkDeletingPets, setBulkDeletingPets] = useState(false);
  const [bulkApprovingPets, setBulkApprovingPets] = useState(false);
  const [boardItems, setBoardItems] = useState<BoardItems>({
    approved: [],
    pending: [],
    resolved: [],
  });
  const [boardCounts, setBoardCounts] = useState<{ approved: number; pending: number; resolved: number }>({
    approved: 0,
    pending: 0,
    resolved: 0,
  });
  const [boardPage, setBoardPage] = useState(1);
  const [boardTotal, setBoardTotal] = useState(0);
  const [rejectedPage, setRejectedPage] = useState(1);
  const [approvedSharePet, setApprovedSharePet] = useState<PetRow | null>(null);
  const [form, setForm] = useState<PetInsert>({
    user_id: null,
    pet_name: "",
    pet_type: "cat",
    breed: null,
    location: "",
    manual_address: null,
    district: null,
    lost_time: new Date().toISOString(),
    features: "",
    phone: "",
    enable_privacy: true,
    image_url: "",
    source_url: `daydaypet://admin/${Date.now()}`,
    source_type: "owner",
    source_link: null,
    case_type: "lost",
    status: "approved",
    latitude: 22.3193,
    longitude: 114.1694,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [editingPet, setEditingPet] = useState<PetRow | null>(null);
  const [editingTimeline, setEditingTimeline] = useState<PetTimelineItem[]>([]);
  const [editingSaving, setEditingSaving] = useState(false);
  const [editingUploadingImage, setEditingUploadingImage] = useState(false);
  const [editingSearchingAddress, setEditingSearchingAddress] = useState(false);
  const [editingAddressSearchQuery, setEditingAddressSearchQuery] = useState("");
  const [editingMapFocus, setEditingMapFocus] = useState<AdminMapFocus | null>(null);
  const [leafletModule, setLeafletModule] = useState<typeof import("leaflet") | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<"error" | "success">("error");
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppBridgeStatus | null>(null);
  const [petBreeds, setPetBreeds] = useState<PetBreedAdminRow[]>([]);
  const [petBreedsFilter, setPetBreedsFilter] = useState<"all" | BreedPetType>("all");
  const [loadingPetBreeds, setLoadingPetBreeds] = useState(false);
  const [addingPetBreed, setAddingPetBreed] = useState(false);
  const [deletingPetBreedId, setDeletingPetBreedId] = useState("");
  const [editingPetBreedId, setEditingPetBreedId] = useState("");
  const [savingPetBreedId, setSavingPetBreedId] = useState("");
  const [petBreedForm, setPetBreedForm] = useState<{ pet_type: BreedPetType; breed_name: string; sort_order: string }>(
    {
      pet_type: "dog",
      breed_name: "",
      sort_order: "100",
    },
  );
  const [petBreedEditForm, setPetBreedEditForm] = useState<{ breed_name: string }>({
    breed_name: "",
  });
  const [guideCategories, setGuideCategories] = useState<GuideCategoryAdminRow[]>([]);
  const [guideSubcategories, setGuideSubcategories] = useState<GuideSubcategoryAdminRow[]>([]);
  const [loadingGuideCategories, setLoadingGuideCategories] = useState(false);
  const [loadingGuideSubcategories, setLoadingGuideSubcategories] = useState(false);
  const [addingGuideCategory, setAddingGuideCategory] = useState(false);
  const [addingGuideSubcategory, setAddingGuideSubcategory] = useState(false);
  const [deletingGuideCategoryId, setDeletingGuideCategoryId] = useState("");
  const [deletingGuideSubcategoryId, setDeletingGuideSubcategoryId] = useState("");
  const [editingGuideCategoryId, setEditingGuideCategoryId] = useState("");
  const [editingGuideSubcategoryId, setEditingGuideSubcategoryId] = useState("");
  const [savingGuideCategoryId, setSavingGuideCategoryId] = useState("");
  const [savingGuideSubcategoryId, setSavingGuideSubcategoryId] = useState("");
  const [guideCategoryForm, setGuideCategoryForm] = useState<{ name: string; icon: string; sort_order: string }>({
    name: "",
    icon: "🩺",
    sort_order: "100",
  });
  const [guideSubcategoryForm, setGuideSubcategoryForm] = useState<{ category_id: string; name: string; sort_order: string }>({
    category_id: "",
    name: "",
    sort_order: "100",
  });
  const [guideCategoryEditForm, setGuideCategoryEditForm] = useState<{ name: string; icon: string }>({
    name: "",
    icon: "🩺",
  });
  const [guideSubcategoryEditForm, setGuideSubcategoryEditForm] = useState<{ category_id: string; name: string }>({
    category_id: "",
    name: "",
  });
  const [facilityTags, setFacilityTags] = useState<FacilityTagAdminRow[]>([]);
  const [loadingFacilityTags, setLoadingFacilityTags] = useState(false);
  const [addingFacilityTag, setAddingFacilityTag] = useState(false);
  const [deletingFacilityTagId, setDeletingFacilityTagId] = useState("");
  const [editingFacilityTagId, setEditingFacilityTagId] = useState("");
  const [savingFacilityTagId, setSavingFacilityTagId] = useState("");
  const [facilityTagForm, setFacilityTagForm] = useState<{ name: string; icon: string; sort_order: string; match_keywords: string }>({
    name: "",
    icon: "🏷️",
    sort_order: "100",
    match_keywords: "",
  });
  const [facilityTagEditForm, setFacilityTagEditForm] = useState<{
    name: string;
    icon: string;
    sort_order: string;
    match_keywords: string;
    is_active: boolean;
  }>({
    name: "",
    icon: "🏷️",
    sort_order: "100",
    match_keywords: "",
    is_active: true,
  });
  const [guidePlaces, setGuidePlaces] = useState<GuidePlaceAdminRow[]>([]);
  const [loadingGuidePlaces, setLoadingGuidePlaces] = useState(false);
  const [guidePlaceSearchInput, setGuidePlaceSearchInput] = useState("");
  const [guidePlaceSearch, setGuidePlaceSearch] = useState("");
  const [guidePlacePage, setGuidePlacePage] = useState(1);
  const [guidePlaceTotal, setGuidePlaceTotal] = useState(0);
  const [stagedPlaces, setStagedPlaces] = useState<StagedPlaceAdminRow[]>([]);
  const [loadingStagedPlaces, setLoadingStagedPlaces] = useState(false);
  const [stagedPlaceSearchInput, setStagedPlaceSearchInput] = useState("");
  const [stagedPlaceSearch, setStagedPlaceSearch] = useState("");
  const [stagedPlacePage, setStagedPlacePage] = useState(1);
  const [stagedPlaceTotal, setStagedPlaceTotal] = useState(0);
  const [approvingStagedPlaceId, setApprovingStagedPlaceId] = useState("");
  const [rejectingStagedPlaceId, setRejectingStagedPlaceId] = useState("");
  const [editingStagedPlaceId, setEditingStagedPlaceId] = useState("");
  const [savingStagedPlaceId, setSavingStagedPlaceId] = useState("");
  const [selectedStagedPlaceIds, setSelectedStagedPlaceIds] = useState<string[]>([]);
  const [batchProcessingStaged, setBatchProcessingStaged] = useState<"approve" | "delete" | null>(null);
  const [addingGuidePlace, setAddingGuidePlace] = useState(false);
  const [deletingGuidePlaceId, setDeletingGuidePlaceId] = useState("");
  const [editingGuidePlaceId, setEditingGuidePlaceId] = useState("");
  const [savingGuidePlaceId, setSavingGuidePlaceId] = useState("");
  const [uploadingGuidePlaceImage, setUploadingGuidePlaceImage] = useState(false);
  const [uploadingGuidePlaceEditImage, setUploadingGuidePlaceEditImage] = useState(false);
  const [uploadingStagedPlaceImage, setUploadingStagedPlaceImage] = useState(false);
  const [guidePlaceCreateModalOpen, setGuidePlaceCreateModalOpen] = useState(false);
  const [guidePlaceCreateModalNonce, setGuidePlaceCreateModalNonce] = useState(0);
  const [locatingGuidePlaceForm, setLocatingGuidePlaceForm] = useState(false);
  const [locatingGuidePlaceEditForm, setLocatingGuidePlaceEditForm] = useState(false);
  const [locatingStagedPlaceEditForm, setLocatingStagedPlaceEditForm] = useState(false);
  const [searchingGuidePlaceFormAddress, setSearchingGuidePlaceFormAddress] = useState(false);
  const [searchingGuidePlaceEditFormAddress, setSearchingGuidePlaceEditFormAddress] = useState(false);
  const [searchingStagedPlaceEditFormAddress, setSearchingStagedPlaceEditFormAddress] = useState(false);
  const [guidePlaceFormAddressSearchQuery, setGuidePlaceFormAddressSearchQuery] = useState("");
  const [guidePlaceEditFormAddressSearchQuery, setGuidePlaceEditFormAddressSearchQuery] = useState("");
  const [stagedPlaceEditFormAddressSearchQuery, setStagedPlaceEditFormAddressSearchQuery] = useState("");
  const [guidePlaceFormMapFocus, setGuidePlaceFormMapFocus] = useState<{ center: [number, number]; zoom: number } | null>(null);
  const [guidePlaceEditFormMapFocus, setGuidePlaceEditFormMapFocus] = useState<{ center: [number, number]; zoom: number } | null>(null);
  const [stagedPlaceEditFormMapFocus, setStagedPlaceEditFormMapFocus] = useState<{ center: [number, number]; zoom: number } | null>(null);
  const [importingGuideParks, setImportingGuideParks] = useState(false);
  const [runningVetScraper, setRunningVetScraper] = useState(false);
  const [vetScraperForm, setVetScraperForm] = useState({
    district: "灣仔區",
    keyword: "veterinary clinic",
    customKeyword: "",
  });
  const [vetScraperResult, setVetScraperResult] = useState<VetScraperRunResult | null>(null);
  const [selectedGuidePlaceIds, setSelectedGuidePlaceIds] = useState<string[]>([]);
  const [bulkDeletingGuidePlaces, setBulkDeletingGuidePlaces] = useState(false);
  const [guidePlaceForm, setGuidePlaceForm] = useState<GuidePlaceFormState>(createEmptyGuidePlaceForm());
  const [guidePlaceEditForm, setGuidePlaceEditForm] = useState<GuidePlaceFormState>(createEmptyGuidePlaceForm());
  const [guidePlaceFacilityTagQuickAddForm, setGuidePlaceFacilityTagQuickAddForm] = useState<{
    name: string;
    icon: string;
    sort_order: string;
    match_keywords: string;
  }>({ name: "", icon: "🏷️", sort_order: "100", match_keywords: "" });
  const [addingGuidePlaceFacilityTagQuickAdd, setAddingGuidePlaceFacilityTagQuickAdd] = useState(false);
  const [stagedPlaceEditForm, setStagedPlaceEditForm] = useState<GuidePlaceFormState>(createEmptyGuidePlaceForm());
  const [stagedPlaceVetMetaForm, setStagedPlaceVetMetaForm] = useState<{
    is_24h_emergency: boolean;
    specialist_services: string;
    booking_url: string;
    pet_types_supported: string;
  }>({
    is_24h_emergency: false,
    specialist_services: "",
    booking_url: "",
    pet_types_supported: "",
  });
  const [systemSettings, setSystemSettings] = useState<SystemSettingsForm>(DEFAULT_SYSTEM_SETTINGS);
  const [loadingSystemSettings, setLoadingSystemSettings] = useState(false);
  const [savingSystemSettings, setSavingSystemSettings] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string>("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const formTimeParts = useMemo(() => {
    return parseIsoToLocalParts(form.lost_time) ?? parseIsoToLocalParts(new Date().toISOString())!;
  }, [form.lost_time]);

  const editingTimeParts = useMemo(() => {
    if (!editingPet) return null;
    return parseIsoToLocalParts(editingPet.lost_time) ?? parseIsoToLocalParts(new Date().toISOString())!;
  }, [editingPet?.lost_time]);

  const safeEditingTimeParts = editingTimeParts ?? { date: "", hour: "00", minute: "00", second: "00" };
  const showToast = (message: string, tone: "error" | "success" = "error") => {
    setToastMessage(message);
    setToastTone(tone);
    window.clearTimeout((showToast as typeof showToast & { timer?: number }).timer);
    (showToast as typeof showToast & { timer?: number }).timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  const items = tab === "rejected" ? [] : boardItems[tab];

  const GUIDE_PLACES_PAGE_SIZE = 20;
  const STAGED_PLACES_PAGE_SIZE = 20;

  const fetchListByStatus = async (status: TabKey, page = 1, q = "") => {
    if (status === "rejected") {
      return {
        items: [] as PetRow[],
        total: 0,
        counts: null as null | { approved: number; pending: number; resolved: number },
      };
    }
    const qs = new URLSearchParams({ status, page: String(page), limit: "20" });
    if (q.trim()) qs.set("q", q.trim());
    const res = await fetch(`/api/admin/pets?${qs.toString()}`, { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      items?: PetRow[];
      total?: number;
      counts?: { approved: number; pending: number; resolved: number };
      error?: string;
    } | null;
    if (!res.ok || !json?.ok) {
      throw new Error(json?.error || "讀取案件失敗（請確認登入狀態）");
    }
    return {
      items: (json.items ?? []) as PetRow[],
      total: Number(json.total ?? (json.items?.length ?? 0)),
      counts: json.counts ?? null,
    };
  };

  const loadList = async (nextTab = tab, page = 1, q = "") => {
    if (nextTab === "rejected") return;
    setLoadingList(true);
    try {
      const result = await fetchListByStatus(nextTab, page, q);
      setBoardItems((prev) => ({
        ...prev,
        [nextTab]: result.items,
      }));
      setBoardPage(page);
      setBoardTotal(result.total);
      setSelectedPetIds([]);
      if (result.counts) setBoardCounts(result.counts);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取資料失敗";
      showToast(msg);
    } finally {
      setLoadingList(false);
    }
  };

  const refreshAllBoards = async (nextActiveTab: TabKey = tab) => {
    setTab(nextActiveTab);
    if (nextActiveTab === "rejected") {
      setRejectedPage(1);
      await loadRejectedPets();
      return;
    }
    await loadList(nextActiveTab, boardPage, adminSosSearch);
  };

  useEffect(() => {
    const sp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const t = (sp?.get("tab") || "").trim().toLowerCase();
    const initialBoardTab: TabKey =
      t === "pending" || t === "approved" || t === "resolved" || t === "rejected" ? (t as TabKey) : "pending";
    setTab(initialBoardTab);
    void loadList(initialBoardTab, 1, "");
  }, []);

  useEffect(() => {
    setRejectedPage(1);
    if (tab === "rejected") return;
    const timer = window.setTimeout(() => {
      void loadList(tab, 1, adminSosSearch);
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminSosSearch]);

  useEffect(() => {
    if (activeDashboardTab === "guide-places" && guidePlaces.length === 0) {
      void loadGuidePlaces();
    }
    if (activeDashboardTab === "staged-places" && stagedPlaces.length === 0) {
      void loadStagedPlaces();
    }
  }, [activeDashboardTab]);

  useEffect(() => {
    let active = true;
    const loadWhatsappStatus = async () => {
      try {
        if (!PUBLIC_WHATSAPP_BRIDGE_URL) {
          console.log("[AdminDashboard][WhatsApp] 未讀取到 NEXT_PUBLIC_WHATSAPP_BRIDGE_URL");
          return;
        }

        const statusUrl = `${PUBLIC_WHATSAPP_BRIDGE_URL}/api/status`;
        console.log("[AdminDashboard][WhatsApp] 準備發出請求");
        console.log("[AdminDashboard][WhatsApp] 讀取到的 URL：", PUBLIC_WHATSAPP_BRIDGE_URL);
        console.log("[AdminDashboard][WhatsApp] 狀態請求 URL：", statusUrl);

        const res = await fetch(statusUrl, { method: "GET", cache: "no-store" });
        const data = (await res.json()) as WhatsAppBridgeStatus & { error?: string };
        console.log("[AdminDashboard][WhatsApp] 狀態請求已發出，HTTP：", res.status, data);
        if (!res.ok) throw new Error(data.error || "讀取 WhatsApp 狀態失敗");

        if (!data.qrDataUrl && data.state === "qr_ready") {
          const qrUrl = `${PUBLIC_WHATSAPP_BRIDGE_URL}/api/qr`;
          console.log("[AdminDashboard][WhatsApp] 狀態未附 qrDataUrl，改為請求：", qrUrl);
          const qrRes = await fetch(qrUrl, { method: "GET", cache: "no-store" });
          const qrJson = (await qrRes.json()) as WhatsAppBridgeQrResponse;
          console.log("[AdminDashboard][WhatsApp] QR 請求結果：", qrRes.status, qrJson);
          if (qrRes.ok && typeof qrJson.qr === "string" && qrJson.qr.trim()) {
            data.qrDataUrl = await QRCode.toDataURL(qrJson.qr, { margin: 1, width: 320 });
          }
        }

        if (active) setWhatsappStatus(data);
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : "讀取 WhatsApp 狀態失敗";
        console.log("[AdminDashboard][WhatsApp] 請求失敗：", message);
        setWhatsappStatus({
          enabled: false,
          state: "error",
          qrDataUrl: null,
          accountLabel: null,
          lastError: message,
          notice: null,
          updatedAt: new Date().toISOString(),
        });
      }
    };
    void loadWhatsappStatus();
    const timer = window.setInterval(() => {
      void loadWhatsappStatus();
    }, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadSystemSettings = async () => {
      setLoadingSystemSettings(true);
      try {
        const res = await fetch("/api/admin/system-settings", { method: "GET", cache: "no-store" });
        const data = (await res.json()) as {
          error?: string;
          settings?: Record<keyof SystemSettingsForm, { value: string }>;
        };
        if (!res.ok) throw new Error(data.error || "讀取系統設定失敗");
        if (!active || !data.settings) return;
        setSystemSettings({
          admin_whatsapp_number:
            data.settings.admin_whatsapp_number?.value ?? DEFAULT_SYSTEM_SETTINGS.admin_whatsapp_number,
          template_admin_notification:
            data.settings.template_admin_notification?.value ??
            DEFAULT_SYSTEM_SETTINGS.template_admin_notification,
          template_citizen_approved:
            data.settings.template_citizen_approved?.value ??
            DEFAULT_SYSTEM_SETTINGS.template_citizen_approved,
          site_logo_url:
            data.settings.site_logo_url?.value ?? DEFAULT_SYSTEM_SETTINGS.site_logo_url,
        });
        setLogoPreviewUrl(data.settings.site_logo_url?.value?.trim() || "");
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : "讀取系統設定失敗";
        showToast(message);
      } finally {
        if (active) setLoadingSystemSettings(false);
      }
    };
    void loadSystemSettings();
    return () => {
      active = false;
    };
  }, []);

  const getBreedOptionsForType = (petType: string | null | undefined): PetBreedAdminRow[] => {
    const t = petType === "dog" || petType === "bird" || petType === "other" ? petType : "cat";
    const matched = petBreeds.filter((b) => b.pet_type === t);
    if (matched.length > 0 || t !== "other") return matched;
    return OTHER_ENCYCLOPEDIA_BREEDS.map((name, idx) => ({
      id: `other-fallback-${idx + 1}`,
      pet_type: "other" as const,
      breed_name: name,
      sort_order: name.includes("其他") ? 99 : idx + 1,
    }));
  };

  const loadPetBreeds = async () => {
    setLoadingPetBreeds(true);
    try {
      const res = await fetch(`/api/admin/pet-breeds`, { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: PetBreedAdminRow[]; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "讀取品種資料失敗");
      setPetBreeds(Array.isArray(json?.items) ? json!.items! : []);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取品種資料失敗";
      showToast(msg);
      setPetBreeds([]);
    } finally {
      setLoadingPetBreeds(false);
    }
  };

  useEffect(() => {
    void loadPetBreeds();
  }, []);

  const filteredPetBreeds = useMemo(() => {
    if (petBreedsFilter === "all") return petBreeds;
    return petBreeds.filter((row) => row.pet_type === petBreedsFilter);
  }, [petBreeds, petBreedsFilter]);

  const createPetBreed = async () => {
    if (addingPetBreed) return;
    const pet_type = petBreedForm.pet_type;
    const breed_name = petBreedForm.breed_name.trim();
    const sort_order = Number.isFinite(Number(petBreedForm.sort_order)) ? Number(petBreedForm.sort_order) : 100;
    if (!breed_name) {
      showToast("請輸入品種名稱。");
      return;
    }
    setAddingPetBreed(true);
    try {
      const res = await fetch("/api/admin/pet-breeds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pet_type, breed_name, sort_order }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: PetBreedAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "新增品種失敗");
      setPetBreedForm((prev) => ({ ...prev, breed_name: "" }));
      await loadPetBreeds();
      showToast("✅ 已新增品種", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增品種失敗";
      showToast(msg);
    } finally {
      setAddingPetBreed(false);
    }
  };

  const deletePetBreed = async (row: PetBreedAdminRow) => {
    if (deletingPetBreedId) return;
    const ok = window.confirm(`確定要刪除品種「${row.breed_name}」嗎？此操作不可逆。`);
    if (!ok) return;
    setDeletingPetBreedId(row.id);
    try {
      const res = await fetch(`/api/admin/pet-breeds?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "刪除品種失敗");
      await loadPetBreeds();
      showToast("🗑️ 已刪除品種", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "刪除品種失敗";
      showToast(msg);
    } finally {
      setDeletingPetBreedId("");
    }
  };

  const startEditPetBreed = (row: PetBreedAdminRow) => {
    setEditingPetBreedId(row.id);
    setPetBreedEditForm({ breed_name: row.breed_name });
  };

  const cancelEditPetBreed = () => {
    setEditingPetBreedId("");
    setPetBreedEditForm({ breed_name: "" });
  };

  const savePetBreedEdit = async (row: PetBreedAdminRow) => {
    if (savingPetBreedId) return;
    const breed_name = petBreedEditForm.breed_name.trim();
    if (!breed_name) {
      showToast("請輸入品種名稱。");
      return;
    }
    setSavingPetBreedId(row.id);
    try {
      const res = await fetch("/api/admin/pet-breeds", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          breed_name,
          pet_type: row.pet_type,
          sort_order: row.sort_order,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: PetBreedAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "更新品種失敗");
      await loadPetBreeds();
      cancelEditPetBreed();
      showToast("✅ 已更新品種名稱", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新品種失敗";
      showToast(msg);
    } finally {
      setSavingPetBreedId("");
    }
  };

  const loadGuideCategories = async () => {
    setLoadingGuideCategories(true);
    try {
      const res = await fetch("/api/admin/guide-categories", { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: GuideCategoryAdminRow[]; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "讀取指南大分類失敗");
      setGuideCategories(Array.isArray(json?.items) ? json.items : []);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取指南大分類失敗";
      showToast(msg);
      setGuideCategories([]);
    } finally {
      setLoadingGuideCategories(false);
    }
  };

  const loadGuideSubcategories = async () => {
    setLoadingGuideSubcategories(true);
    try {
      const res = await fetch("/api/admin/guide-subcategories", { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: GuideSubcategoryAdminRow[]; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "讀取指南子分類失敗");
      setGuideSubcategories(Array.isArray(json?.items) ? json.items : []);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取指南子分類失敗";
      showToast(msg);
      setGuideSubcategories([]);
    } finally {
      setLoadingGuideSubcategories(false);
    }
  };

  const refreshGuideTaxonomy = async () => {
    await Promise.all([loadGuideCategories(), loadGuideSubcategories()]);
  };

  useEffect(() => {
    void refreshGuideTaxonomy();
  }, []);

  const loadFacilityTags = async () => {
    setLoadingFacilityTags(true);
    try {
      const res = await fetch("/api/admin/facility-tags", { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: FacilityTagAdminRow[]; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "讀取設施標籤失敗");
      setFacilityTags(Array.isArray(json?.items) ? json.items : []);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取設施標籤失敗";
      showToast(msg);
      setFacilityTags([]);
    } finally {
      setLoadingFacilityTags(false);
    }
  };

  useEffect(() => {
    void loadFacilityTags();
  }, []);

  const createFacilityTag = async () => {
    if (addingFacilityTag) return;
    const name = facilityTagForm.name.trim();
    const icon = facilityTagForm.icon.trim();
    const sort_order = Number.isFinite(Number(facilityTagForm.sort_order)) ? Number(facilityTagForm.sort_order) : 100;
    const match_keywords = facilityTagForm.match_keywords;
    if (!name) {
      showToast("請輸入標籤名稱。");
      return;
    }
    setAddingFacilityTag(true);
    try {
      const res = await fetch("/api/admin/facility-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, icon, sort_order, match_keywords, is_active: true }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: FacilityTagAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "新增設施標籤失敗");
      setFacilityTagForm((prev) => ({ ...prev, name: "" }));
      await loadFacilityTags();
      showToast("✅ 已新增設施標籤", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增設施標籤失敗";
      showToast(msg);
    } finally {
      setAddingFacilityTag(false);
    }
  };

  const startEditFacilityTag = (row: FacilityTagAdminRow) => {
    setEditingFacilityTagId(row.id);
    setFacilityTagEditForm({
      name: row.name,
      icon: row.icon || "🏷️",
      sort_order: String(row.sort_order),
      match_keywords: Array.isArray(row.match_keywords) ? row.match_keywords.join(",") : "",
      is_active: row.is_active !== false,
    });
  };

  const cancelEditFacilityTag = () => {
    setEditingFacilityTagId("");
    setFacilityTagEditForm({ name: "", icon: "🏷️", sort_order: "100", match_keywords: "", is_active: true });
  };

  const saveFacilityTagEdit = async (row: FacilityTagAdminRow) => {
    if (savingFacilityTagId) return;
    const name = facilityTagEditForm.name.trim();
    const icon = facilityTagEditForm.icon.trim();
    const sort_order = Number.isFinite(Number(facilityTagEditForm.sort_order)) ? Number(facilityTagEditForm.sort_order) : 100;
    const match_keywords = facilityTagEditForm.match_keywords;
    if (!name) {
      showToast("請輸入標籤名稱。");
      return;
    }
    setSavingFacilityTagId(row.id);
    try {
      const res = await fetch("/api/admin/facility-tags", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          name,
          icon,
          sort_order,
          match_keywords,
          is_active: facilityTagEditForm.is_active,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: FacilityTagAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "更新設施標籤失敗");
      await loadFacilityTags();
      cancelEditFacilityTag();
      showToast("✅ 已更新設施標籤", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新設施標籤失敗";
      showToast(msg);
    } finally {
      setSavingFacilityTagId("");
    }
  };

  const hideFacilityTag = async (row: FacilityTagAdminRow) => {
    if (deletingFacilityTagId) return;
    const ok = window.confirm(`確定要隱藏標籤「${row.icon || "🏷️"} ${row.name}」嗎？`);
    if (!ok) return;
    setDeletingFacilityTagId(row.id);
    try {
      const res = await fetch(`/api/admin/facility-tags?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: FacilityTagAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "隱藏設施標籤失敗");
      await loadFacilityTags();
      showToast("✅ 已隱藏設施標籤", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "隱藏設施標籤失敗";
      showToast(msg);
    } finally {
      setDeletingFacilityTagId("");
    }
  };

  useEffect(() => {
    setGuideSubcategoryForm((prev) => {
      if (guideCategories.length === 0) {
        return prev.category_id ? { ...prev, category_id: "" } : prev;
      }
      if (guideCategories.some((row) => row.id === prev.category_id)) return prev;
      return { ...prev, category_id: guideCategories[0].id };
    });
    setGuidePlaceForm((prev) => {
      if (guideCategories.length === 0) {
        return prev.category_id || prev.subcategory_ids.length > 0 ? { ...prev, category_id: "", subcategory_ids: [] } : prev;
      }
      const resolvedCategoryId =
        guideCategories.some((row) => row.id === prev.category_id) ? prev.category_id : guideCategories[0].id;
      const subcategoryOptions = guideSubcategories.filter((row) => row.category_id === resolvedCategoryId);
      const resolvedSubcategoryIds = resolveGuideSubcategoryIds(prev.subcategory_ids, subcategoryOptions);
      return {
        ...prev,
        category_id: resolvedCategoryId,
        subcategory_ids: resolvedSubcategoryIds,
      };
    });
  }, [guideCategories]);

  useEffect(() => {
    setGuidePlaceForm((prev) => {
      if (!prev.category_id) return prev.subcategory_ids.length > 0 ? { ...prev, subcategory_ids: [] } : prev;
      const options = guideSubcategories.filter((row) => row.category_id === prev.category_id);
      const nextSubcategoryIds = resolveGuideSubcategoryIds(prev.subcategory_ids, options);
      if (JSON.stringify(nextSubcategoryIds) === JSON.stringify(prev.subcategory_ids)) return prev;
      return { ...prev, subcategory_ids: nextSubcategoryIds };
    });
    setGuidePlaceEditForm((prev) => {
      if (!prev.category_id) return prev.subcategory_ids.length > 0 ? { ...prev, subcategory_ids: [] } : prev;
      const options = guideSubcategories.filter((row) => row.category_id === prev.category_id);
      const nextSubcategoryIds = resolveGuideSubcategoryIds(prev.subcategory_ids, options);
      if (JSON.stringify(nextSubcategoryIds) === JSON.stringify(prev.subcategory_ids)) return prev;
      return { ...prev, subcategory_ids: nextSubcategoryIds };
    });
    setStagedPlaceEditForm((prev) => {
      if (!prev.category_id) return prev.subcategory_ids.length > 0 ? { ...prev, subcategory_ids: [] } : prev;
      const options = guideSubcategories.filter((row) => row.category_id === prev.category_id);
      const nextSubcategoryIds = resolveGuideSubcategoryIds(prev.subcategory_ids, options);
      if (JSON.stringify(nextSubcategoryIds) === JSON.stringify(prev.subcategory_ids)) return prev;
      return { ...prev, subcategory_ids: nextSubcategoryIds };
    });
  }, [guideSubcategories]);

  const guideSubcategoriesWithCategory = useMemo(() => {
    return guideSubcategories.map((row) => {
      const parent = guideCategories.find((category) => category.id === row.category_id) ?? null;
      return {
        ...row,
        category_name: parent?.name ?? "未分類",
        category_icon: parent?.icon ?? "📖",
      };
    });
  }, [guideCategories, guideSubcategories]);

  const guidePlaceSubcategoryOptions = useMemo(() => {
    const categoryId = guidePlaceForm.category_id;
    if (!categoryId) return [];
    return guideSubcategories.filter((row) => row.category_id === categoryId);
  }, [guidePlaceForm.category_id, guideSubcategories]);

  const guidePlaceEditSubcategoryOptions = useMemo(() => {
    const categoryId = guidePlaceEditForm.category_id;
    if (!categoryId) return [];
    return guideSubcategories.filter((row) => row.category_id === categoryId);
  }, [guidePlaceEditForm.category_id, guideSubcategories]);

  const guidePlaceFacilityTags = useMemo(() => {
    return facilityTags
      .filter((row) => row.is_active)
      .slice()
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return a.name.localeCompare(b.name);
      }) as GuidePlaceFacilityTagOption[];
  }, [facilityTags]);

  const guidePlaceFacilityTagMap = useMemo(() => {
    return new Map(guidePlaceFacilityTags.map((row) => [row.id, row]));
  }, [guidePlaceFacilityTags]);

  const guidePlaceEditFacilityTagIdSet = useMemo(() => {
    return new Set(Array.isArray(guidePlaceEditForm.facility_tag_ids) ? guidePlaceEditForm.facility_tag_ids : []);
  }, [guidePlaceEditForm.facility_tag_ids]);

  const editingGuidePlaceRow = useMemo(() => {
    if (!editingGuidePlaceId) return null;
    return guidePlaces.find((row) => row.id === editingGuidePlaceId) ?? null;
  }, [editingGuidePlaceId, guidePlaces]);

  const stagedPlaceEditSubcategoryOptions = useMemo(() => {
    const categoryId = stagedPlaceEditForm.category_id;
    if (!categoryId) return [];
    return guideSubcategories.filter((row) => row.category_id === categoryId);
  }, [stagedPlaceEditForm.category_id, guideSubcategories]);

  const toggleGuidePlaceFormSubcategory = (subcategoryId: string) => {
    setGuidePlaceForm((prev) => {
      const current = normalizeGuideSubcategoryIds(prev.subcategory_ids);
      const next = current.includes(subcategoryId) ? current.filter((id) => id !== subcategoryId) : [...current, subcategoryId];
      return { ...prev, subcategory_ids: next };
    });
  };

  const toggleGuidePlaceEditSubcategory = (subcategoryId: string) => {
    setGuidePlaceEditForm((prev) => {
      const current = normalizeGuideSubcategoryIds(prev.subcategory_ids);
      const next = current.includes(subcategoryId) ? current.filter((id) => id !== subcategoryId) : [...current, subcategoryId];
      return { ...prev, subcategory_ids: next };
    });
  };

  const toggleStagedPlaceEditSubcategory = (subcategoryId: string) => {
    setStagedPlaceEditForm((prev) => {
      const current = normalizeGuideSubcategoryIds(prev.subcategory_ids);
      const next = current.includes(subcategoryId) ? current.filter((id) => id !== subcategoryId) : [...current, subcategoryId];
      return { ...prev, subcategory_ids: next };
    });
  };

  const selectedGuidePlaceIdSet = useMemo(() => {
    return new Set(selectedGuidePlaceIds);
  }, [selectedGuidePlaceIds]);

  const guidePlaceTotalPages = useMemo(() => {
    const pages = Math.ceil(guidePlaceTotal / GUIDE_PLACES_PAGE_SIZE);
    return pages > 0 ? pages : 1;
  }, [guidePlaceTotal]);

  const stagedPlaceTotalPages = useMemo(() => {
    const pages = Math.ceil(stagedPlaceTotal / STAGED_PLACES_PAGE_SIZE);
    return pages > 0 ? pages : 1;
  }, [stagedPlaceTotal]);

  useEffect(() => {
    if (guidePlacePage <= guidePlaceTotalPages) return;
    setGuidePlacePage(guidePlaceTotalPages);
  }, [guidePlacePage, guidePlaceTotalPages]);

  useEffect(() => {
    if (stagedPlacePage <= stagedPlaceTotalPages) return;
    setStagedPlacePage(stagedPlaceTotalPages);
  }, [stagedPlacePage, stagedPlaceTotalPages]);

  const loadStagedPlaces = async (options?: { page?: number; search?: string }) => {
    const page = options?.page ?? stagedPlacePage;
    const search = options?.search ?? stagedPlaceSearch;
    setLoadingStagedPlaces(true);
    try {
      const params = new URLSearchParams();
      params.set("status", "pending");
      params.set("page", String(page));
      params.set("pageSize", String(STAGED_PLACES_PAGE_SIZE));
      if (search) params.set("q", search);

      const res = await fetch(`/api/admin/staged-places?${params.toString()}`, { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { items?: StagedPlaceAdminRow[]; total?: number; page?: number; pageSize?: number; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "讀取待審核地點失敗");

      const nextItems = Array.isArray(json?.items) ? json.items : [];
      const nextTotal = typeof json?.total === "number" && Number.isFinite(json.total) ? json.total : nextItems.length;
      setStagedPlaces(nextItems);
      setStagedPlaceTotal(nextTotal);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取待審核地點失敗";
      showToast(msg);
      setStagedPlaces([]);
      setStagedPlaceTotal(0);
    } finally {
      setLoadingStagedPlaces(false);
    }
  };

  const loadGuidePlaces = async (options?: { page?: number; search?: string }) => {
    const page = options?.page ?? guidePlacePage;
    const search = options?.search ?? guidePlaceSearch;
    setLoadingGuidePlaces(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(GUIDE_PLACES_PAGE_SIZE));
      if (search) params.set("q", search);

      const res = await fetch(`/api/admin/guide-places?${params.toString()}`, { method: "GET", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { items?: GuidePlaceAdminRow[]; total?: number; page?: number; pageSize?: number; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "讀取指南地點失敗");
      const nextItems = Array.isArray(json?.items) ? json.items : [];
      const nextTotal = typeof json?.total === "number" && Number.isFinite(json.total) ? json.total : nextItems.length;
      setGuidePlaces(nextItems);
      setGuidePlaceTotal(nextTotal);
      setSelectedGuidePlaceIds((prev) => {
        if (prev.length === 0) return prev;
        const idSet = new Set(nextItems.map((row) => row.id));
        const nextSelected = prev.filter((id) => idSet.has(id));
        return nextSelected.length === prev.length ? prev : nextSelected;
      });
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "讀取指南地點失敗";
      showToast(msg);
      setGuidePlaces([]);
      setGuidePlaceTotal(0);
      setSelectedGuidePlaceIds([]);
    } finally {
      setLoadingGuidePlaces(false);
    }
  };

  const applyGuidePlaceSearch = async () => {
    const nextSearch = guidePlaceSearchInput.trim();
    setGuidePlaceSearch(nextSearch);
    setGuidePlacePage(1);
    await loadGuidePlaces({ page: 1, search: nextSearch });
  };

  const applyStagedPlaceSearch = async () => {
    const nextSearch = stagedPlaceSearchInput.trim();
    setStagedPlaceSearch(nextSearch);
    setStagedPlacePage(1);
    await loadStagedPlaces({ page: 1, search: nextSearch });
  };

  const goToGuidePlacePage = async (nextPage: number) => {
    const clamped = Math.min(guidePlaceTotalPages, Math.max(1, nextPage));
    setGuidePlacePage(clamped);
    await loadGuidePlaces({ page: clamped });
  };

  const goToStagedPlacePage = async (nextPage: number) => {
    const clamped = Math.min(stagedPlaceTotalPages, Math.max(1, nextPage));
    setStagedPlacePage(clamped);
    await loadStagedPlaces({ page: clamped });
  };

  const handleGuidePlaceImageUpload = async (files?: FileList | File[]) => {
    const list = Array.from(files ?? []).filter(Boolean);
    if (list.length === 0) return;
    try {
      setUploadingGuidePlaceImage(true);
      const uploaded: string[] = [];
      for (const file of list) {
        validatePetImageFile(file);
        const publicUrl = await uploadPetImage(supabase, file, {
          folder: "guide-places",
          bucket: "guide-photos",
        });
        uploaded.push(publicUrl);
      }
      setGuidePlaceForm((prev) => {
        const image_urls = [...prev.image_urls, ...uploaded];
        return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
      });
      showToast(`📸 已成功上傳 ${uploaded.length} 張指南地點相片`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "指南地點相片上傳失敗";
      showToast(msg);
    } finally {
      setUploadingGuidePlaceImage(false);
    }
  };

  const handleGuidePlaceEditImageUpload = async (files?: FileList | File[]) => {
    const list = Array.from(files ?? []).filter(Boolean);
    if (list.length === 0) return;
    try {
      setUploadingGuidePlaceEditImage(true);
      const uploaded: string[] = [];
      for (const file of list) {
        validatePetImageFile(file);
        const publicUrl = await uploadPetImage(supabase, file, {
          folder: "guide-places",
          bucket: "guide-photos",
        });
        uploaded.push(publicUrl);
      }
      setGuidePlaceEditForm((prev) => {
        const image_urls = [...prev.image_urls, ...uploaded];
        return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
      });
      showToast(`📸 已成功更新 ${uploaded.length} 張指南地點相片`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "指南地點相片上傳失敗";
      showToast(msg);
    } finally {
      setUploadingGuidePlaceEditImage(false);
    }
  };

  const removeGuidePlaceFormImageAt = (index: number) => {
    setGuidePlaceForm((prev) => {
      const image_urls = prev.image_urls.filter((_, idx) => idx !== index);
      return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
    });
  };

  const removeGuidePlaceEditFormImageAt = (index: number) => {
    setGuidePlaceEditForm((prev) => {
      const image_urls = prev.image_urls.filter((_, idx) => idx !== index);
      return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
    });
  };

  const handleStagedPlaceEditImageUpload = async (files?: FileList | File[]) => {
    const list = Array.from(files ?? []).filter(Boolean);
    if (list.length === 0) return;
    try {
      setUploadingStagedPlaceImage(true);
      const uploaded: string[] = [];
      for (const file of list) {
        validatePetImageFile(file);
        const publicUrl = await uploadPetImage(supabase, file, {
          folder: "guide-places",
          bucket: "guide-photos",
        });
        uploaded.push(publicUrl);
      }
      setStagedPlaceEditForm((prev) => {
        const image_urls = [...prev.image_urls, ...uploaded];
        return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
      });
      showToast(`📸 已為待審核地點上傳 ${uploaded.length} 張相片`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "待審核地點相片上傳失敗";
      showToast(msg);
    } finally {
      setUploadingStagedPlaceImage(false);
    }
  };

  const removeStagedPlaceEditFormImageAt = (index: number) => {
    setStagedPlaceEditForm((prev) => {
      const image_urls = prev.image_urls.filter((_, idx) => idx !== index);
      return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
    });
  };

  const handleGuidePlaceFormUseCurrentLocation = () => {
    if (locatingGuidePlaceForm) return;
    if (!navigator.geolocation) {
      showToast("你的裝置不支援定位。");
      return;
    }
    setLocatingGuidePlaceForm(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGuidePlaceForm((prev) => ({
          ...prev,
          latitude: String(pos.coords.latitude),
          longitude: String(pos.coords.longitude),
        }));
        setGuidePlaceFormMapFocus({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 17 });
        setLocatingGuidePlaceForm(false);
        showToast("📍 已帶入目前定位", "success");
      },
      () => {
        setLocatingGuidePlaceForm(false);
        showToast("無法取得目前定位，請改用地圖選點或手動輸入座標。");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleGuidePlaceEditFormUseCurrentLocation = () => {
    if (locatingGuidePlaceEditForm) return;
    if (!navigator.geolocation) {
      showToast("你的裝置不支援定位。");
      return;
    }
    setLocatingGuidePlaceEditForm(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGuidePlaceEditForm((prev) => ({
          ...prev,
          latitude: String(pos.coords.latitude),
          longitude: String(pos.coords.longitude),
        }));
        setGuidePlaceEditFormMapFocus({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 17 });
        setLocatingGuidePlaceEditForm(false);
        showToast("📍 已帶入目前定位", "success");
      },
      () => {
        setLocatingGuidePlaceEditForm(false);
        showToast("無法取得目前定位，請改用地圖選點或手動輸入座標。");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleStagedPlaceEditFormUseCurrentLocation = () => {
    if (locatingStagedPlaceEditForm) return;
    if (!navigator.geolocation) {
      showToast("你的裝置不支援定位。");
      return;
    }
    setLocatingStagedPlaceEditForm(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStagedPlaceEditForm((prev) => ({
          ...prev,
          latitude: String(pos.coords.latitude),
          longitude: String(pos.coords.longitude),
        }));
        setStagedPlaceEditFormMapFocus({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 17 });
        setLocatingStagedPlaceEditForm(false);
        showToast("📍 已帶入目前定位", "success");
      },
      () => {
        setLocatingStagedPlaceEditForm(false);
        showToast("無法取得目前定位，請改用地圖選點或手動輸入座標。");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleGuidePlaceFormAddressSearch = async () => {
    if (searchingGuidePlaceFormAddress) return;
    const query = guidePlaceFormAddressSearchQuery.trim() || guidePlaceForm.address.trim();
    if (!query) {
      showToast("請先輸入要搜尋的地址。");
      return;
    }
    try {
      setSearchingGuidePlaceFormAddress(true);
      const result = await geocodeAddressWithNominatim(query);
      if (!result) {
        showToast("找不到該地址，請改用地圖落針。");
        return;
      }
      setGuidePlaceForm((prev) => ({
        ...prev,
        latitude: result.lat.toFixed(6),
        longitude: result.lng.toFixed(6),
      }));
      setGuidePlaceFormMapFocus({ center: [result.lat, result.lng], zoom: 17 });
      showToast("📍 已根據地址搜尋自動定位", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "地址搜尋失敗，請稍後再試。";
      showToast(msg);
    } finally {
      setSearchingGuidePlaceFormAddress(false);
    }
  };

  const handleGuidePlaceEditFormAddressSearch = async () => {
    if (searchingGuidePlaceEditFormAddress) return;
    const query = guidePlaceEditFormAddressSearchQuery.trim() || guidePlaceEditForm.address.trim();
    if (!query) {
      showToast("請先輸入要搜尋的地址。");
      return;
    }
    try {
      setSearchingGuidePlaceEditFormAddress(true);
      const result = await geocodeAddressWithNominatim(query);
      if (!result) {
        showToast("找不到該地址，請改用地圖落針。");
        return;
      }
      setGuidePlaceEditForm((prev) => ({
        ...prev,
        latitude: result.lat.toFixed(6),
        longitude: result.lng.toFixed(6),
      }));
      setGuidePlaceEditFormMapFocus({ center: [result.lat, result.lng], zoom: 17 });
      showToast("📍 已根據地址搜尋自動定位", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "地址搜尋失敗，請稍後再試。";
      showToast(msg);
    } finally {
      setSearchingGuidePlaceEditFormAddress(false);
    }
  };

  const handleStagedPlaceEditFormAddressSearch = async () => {
    if (searchingStagedPlaceEditFormAddress) return;
    const query = stagedPlaceEditFormAddressSearchQuery.trim() || stagedPlaceEditForm.address.trim();
    if (!query) {
      showToast("請先輸入要搜尋的地址。");
      return;
    }
    try {
      setSearchingStagedPlaceEditFormAddress(true);
      const result = await geocodeAddressWithNominatim(query);
      if (!result) {
        showToast("找不到該地址，請改用地圖落針。");
        return;
      }
      setStagedPlaceEditForm((prev) => ({
        ...prev,
        latitude: result.lat.toFixed(6),
        longitude: result.lng.toFixed(6),
      }));
      setStagedPlaceEditFormMapFocus({ center: [result.lat, result.lng], zoom: 17 });
      showToast("📍 已根據地址搜尋自動定位", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "地址搜尋失敗，請稍後再試。";
      showToast(msg);
    } finally {
      setSearchingStagedPlaceEditFormAddress(false);
    }
  };

  const handleGuidePlaceFormMapPick = ({ lat, lng }: { lat: number; lng: number }) => {
    setGuidePlaceForm((prev) => ({
      ...prev,
      latitude: String(lat),
      longitude: String(lng),
    }));
    setGuidePlaceFormMapFocus({ center: [lat, lng], zoom: 17 });
    showToast("📍 已成功在地圖上落針", "success");
  };

  const handleGuidePlaceEditFormMapPick = ({ lat, lng }: { lat: number; lng: number }) => {
    setGuidePlaceEditForm((prev) => ({
      ...prev,
      latitude: String(lat),
      longitude: String(lng),
    }));
    setGuidePlaceEditFormMapFocus({ center: [lat, lng], zoom: 17 });
    showToast("📍 已成功在地圖上落針", "success");
  };

  const handleStagedPlaceEditFormMapPick = ({ lat, lng }: { lat: number; lng: number }) => {
    setStagedPlaceEditForm((prev) => ({
      ...prev,
      latitude: String(lat),
      longitude: String(lng),
    }));
    setStagedPlaceEditFormMapFocus({ center: [lat, lng], zoom: 17 });
    showToast("📍 已成功在地圖上落針", "success");
  };

  const handleImportParks = async () => {
    if (importingGuideParks) return;
    const ok = window.confirm("確定立即從政府 Open Data 匯入寵物共享公園 / 寵物公園資料到「待審核」嗎？");
    if (!ok) return;
    setImportingGuideParks(true);
    try {
      const res = await fetch("/api/admin/import-parks", { method: "POST" });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; imported?: number; withImages?: number; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "匯入政府公園失敗");
      await loadStagedPlaces();
      setActiveDashboardTab("staged-places");
      showToast(`🏞️ 已匯入 ${json?.imported ?? 0} 個公園到待審核，當中 ${json?.withImages ?? 0} 個已抓取相片`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "匯入政府公園失敗";
      showToast(msg);
    } finally {
      setImportingGuideParks(false);
    }
  };

  const jumpToStagedPlacesReview = async () => {
    setActiveDashboardTab("staged-places");
    setStagedPlacePage(1);
    setStagedPlaceSearchInput("");
    setStagedPlaceSearch("");
    await loadStagedPlaces();
  };

  const handleRunVetScraper = async () => {
    if (runningVetScraper) return;
    const district = vetScraperForm.district.trim();
    const keyword =
      vetScraperForm.keyword === "__custom__" ? vetScraperForm.customKeyword.trim() : vetScraperForm.keyword.trim();
    if (!district) {
      showToast("請輸入地區。");
      return;
    }
    if (!keyword) {
      showToast("請輸入關鍵字。");
      return;
    }

    setRunningVetScraper(true);
    setVetScraperResult(null);

    try {
      const res = await fetch("/api/admin/run-vet-scraper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ district, keyword }),
      });
      const json = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            imported?: number;
            validPlaces?: number;
            candidates?: number;
            district?: string;
            keyword?: string;
            query?: string;
            mode?: string;
            queryAttempts?: Array<{ query: string; candidates: number }>;
            failures?: Array<Record<string, unknown>>;
            languageWarnings?: Array<Record<string, unknown>>;
            error?: string;
          }
        | null;
      if (!res.ok) throw new Error(json?.error || "執行獸醫爬蟲失敗");

      const result: VetScraperRunResult = {
        imported: Number(json?.imported ?? 0),
        validPlaces: Number(json?.validPlaces ?? 0),
        candidates: Number(json?.candidates ?? 0),
        district: String(json?.district ?? district),
        keyword: String(json?.keyword ?? keyword),
        query: typeof json?.query === "string" ? json.query : "",
        mode: typeof json?.mode === "string" ? json.mode : "",
        queryAttempts: Array.isArray(json?.queryAttempts) ? json.queryAttempts : [],
        failures: Array.isArray(json?.failures) ? json.failures : [],
        languageWarnings: Array.isArray(json?.languageWarnings) ? json.languageWarnings : [],
      };

      setVetScraperResult(result);
      await loadStagedPlaces();
      showToast(`✅ 已新增 ${result.imported} 筆數據至 待審批地點暫存表`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "執行獸醫爬蟲失敗";
      showToast(msg);
    } finally {
      setRunningVetScraper(false);
    }
  };

  const createGuideCategory = async () => {
    if (addingGuideCategory) return;
    const name = guideCategoryForm.name.trim();
    const icon = guideCategoryForm.icon.trim();
    const sort_order = Number.isFinite(Number(guideCategoryForm.sort_order)) ? Number(guideCategoryForm.sort_order) : 100;
    if (!name) {
      showToast("請輸入指南大分類名稱。");
      return;
    }
    if (!icon) {
      showToast("請選擇 Emoji 圖標。");
      return;
    }
    setAddingGuideCategory(true);
    try {
      const res = await fetch("/api/admin/guide-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, icon, sort_order }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: GuideCategoryAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "新增指南大分類失敗");
      setGuideCategoryForm((prev) => ({ ...prev, name: "" }));
      await refreshGuideTaxonomy();
      showToast("✅ 已新增指南大分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增指南大分類失敗";
      showToast(msg);
    } finally {
      setAddingGuideCategory(false);
    }
  };

  const deleteGuideCategory = async (row: GuideCategoryAdminRow) => {
    if (deletingGuideCategoryId) return;
    const ok = window.confirm(`確定要刪除大分類「${row.icon} ${row.name}」嗎？其底下子分類亦會一併刪除。`);
    if (!ok) return;
    setDeletingGuideCategoryId(row.id);
    try {
      const res = await fetch(`/api/admin/guide-categories?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "刪除指南大分類失敗");
      await refreshGuideTaxonomy();
      showToast("🗑️ 已刪除指南大分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "刪除指南大分類失敗";
      showToast(msg);
    } finally {
      setDeletingGuideCategoryId("");
    }
  };

  const startEditGuideCategory = (row: GuideCategoryAdminRow) => {
    setEditingGuideCategoryId(row.id);
    setGuideCategoryEditForm({ name: row.name, icon: row.icon });
  };

  const cancelEditGuideCategory = () => {
    setEditingGuideCategoryId("");
    setGuideCategoryEditForm({ name: "", icon: "🩺" });
  };

  const saveGuideCategoryEdit = async (row: GuideCategoryAdminRow) => {
    if (savingGuideCategoryId) return;
    const name = guideCategoryEditForm.name.trim();
    const icon = guideCategoryEditForm.icon.trim();
    if (!name) {
      showToast("請輸入指南大分類名稱。");
      return;
    }
    if (!icon) {
      showToast("請選擇 Emoji 圖標。");
      return;
    }
    setSavingGuideCategoryId(row.id);
    try {
      const res = await fetch("/api/admin/guide-categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          name,
          icon,
          sort_order: row.sort_order,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; item?: GuideCategoryAdminRow; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "更新指南大分類失敗");
      await refreshGuideTaxonomy();
      cancelEditGuideCategory();
      showToast("✅ 已更新指南大分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新指南大分類失敗";
      showToast(msg);
    } finally {
      setSavingGuideCategoryId("");
    }
  };

  const createGuideSubcategory = async () => {
    if (addingGuideSubcategory) return;
    const category_id = guideSubcategoryForm.category_id.trim();
    const name = guideSubcategoryForm.name.trim();
    const sort_order = Number.isFinite(Number(guideSubcategoryForm.sort_order)) ? Number(guideSubcategoryForm.sort_order) : 100;
    if (!category_id) {
      showToast("請先建立至少一個指南大分類。");
      return;
    }
    if (!name) {
      showToast("請輸入指南子分類名稱。");
      return;
    }
    setAddingGuideSubcategory(true);
    try {
      const res = await fetch("/api/admin/guide-subcategories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_id, name, sort_order }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; item?: GuideSubcategoryAdminRow; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "新增指南子分類失敗");
      setGuideSubcategoryForm((prev) => ({ ...prev, name: "" }));
      await loadGuideSubcategories();
      showToast("✅ 已新增指南子分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增指南子分類失敗";
      showToast(msg);
    } finally {
      setAddingGuideSubcategory(false);
    }
  };

  const deleteGuideSubcategory = async (row: GuideSubcategoryAdminRow) => {
    if (deletingGuideSubcategoryId) return;
    const parent = guideCategories.find((item) => item.id === row.category_id);
    const ok = window.confirm(
      `確定要刪除子分類「${parent?.icon ?? "📖"} ${parent?.name ?? "未分類"} / ${row.name}」嗎？此操作不可逆。`,
    );
    if (!ok) return;
    setDeletingGuideSubcategoryId(row.id);
    try {
      const res = await fetch(`/api/admin/guide-subcategories?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "刪除指南子分類失敗");
      await loadGuideSubcategories();
      showToast("🗑️ 已刪除指南子分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "刪除指南子分類失敗";
      showToast(msg);
    } finally {
      setDeletingGuideSubcategoryId("");
    }
  };

  const startEditGuideSubcategory = (row: GuideSubcategoryAdminRow) => {
    setEditingGuideSubcategoryId(row.id);
    setGuideSubcategoryEditForm({
      category_id: row.category_id,
      name: row.name,
    });
  };

  const cancelEditGuideSubcategory = () => {
    setEditingGuideSubcategoryId("");
    setGuideSubcategoryEditForm({ category_id: "", name: "" });
  };

  const saveGuideSubcategoryEdit = async (row: GuideSubcategoryAdminRow) => {
    if (savingGuideSubcategoryId) return;
    const category_id = guideSubcategoryEditForm.category_id.trim();
    const name = guideSubcategoryEditForm.name.trim();
    if (!category_id) {
      showToast("請選擇所屬大分類。");
      return;
    }
    if (!name) {
      showToast("請輸入子分類名稱。");
      return;
    }
    setSavingGuideSubcategoryId(row.id);
    try {
      const res = await fetch("/api/admin/guide-subcategories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          category_id,
          name,
          sort_order: row.sort_order,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; item?: GuideSubcategoryAdminRow; error?: string }
        | null;
      if (!res.ok) throw new Error(json?.error || "更新指南子分類失敗");
      await refreshGuideTaxonomy();
      cancelEditGuideSubcategory();
      showToast("✅ 已更新指南子分類", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新指南子分類失敗";
      showToast(msg);
    } finally {
      setSavingGuideSubcategoryId("");
    }
  };

  const openGuidePlaceCreateModal = () => {
    setGuidePlaceForm(createEmptyGuidePlaceForm());
    setGuidePlaceFormMapFocus(null);
    setGuidePlaceFormAddressSearchQuery("");
    setSearchingGuidePlaceFormAddress(false);
    setLocatingGuidePlaceForm(false);
    setGuidePlaceCreateModalNonce((prev) => prev + 1);
    setGuidePlaceCreateModalOpen(true);
  };

  const closeGuidePlaceCreateModal = () => {
    if (addingGuidePlace || uploadingGuidePlaceImage || locatingGuidePlaceForm || searchingGuidePlaceFormAddress) return;
    setGuidePlaceCreateModalOpen(false);
  };

  const createGuidePlace = async () => {
    if (addingGuidePlace) return;
    const category_id = guidePlaceForm.category_id.trim();
    const subcategory_ids = normalizeGuideSubcategoryIds(guidePlaceForm.subcategory_ids);
    const name = guidePlaceForm.name.trim();
    const district = guidePlaceForm.district.trim();
    const address = guidePlaceForm.address.trim();
    if (!category_id) {
      showToast("請先選擇指南大分類。");
      return;
    }
    if (subcategory_ids.length === 0) {
      showToast("請至少選擇一個指南子分類。");
      return;
    }
    if (!name) {
      showToast("請輸入地點名稱。");
      return;
    }
    if (!district) {
      showToast("請選擇地區。");
      return;
    }
    if (!address) {
      showToast("請輸入詳細地址。");
      return;
    }
    setAddingGuidePlace(true);
    try {
      const res = await fetch("/api/admin/guide-places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id,
          subcategory_ids,
          name,
          district,
          address,
          opening_hours: guidePlaceForm.opening_hours.trim() || null,
          latitude: parseOptionalCoordinate(guidePlaceForm.latitude),
          longitude: parseOptionalCoordinate(guidePlaceForm.longitude),
          image_url: getPrimaryImageUrl(guidePlaceForm.image_urls) || null,
          image_urls: guidePlaceForm.image_urls,
          facility_tag_ids: guidePlaceForm.facility_tag_ids,
          has_grass: guidePlaceForm.has_grass,
          has_wash_station: guidePlaceForm.has_wash_station,
          has_fencing: guidePlaceForm.has_fencing,
          has_parking: guidePlaceForm.has_parking,
          metadata: {
            phone: guidePlaceForm.phone.trim() || undefined,
            is_temporarily_closed: guidePlaceForm.is_temporarily_closed,
            temporary_notice: guidePlaceForm.temporary_notice.trim(),
            temporary_notice_until: guidePlaceForm.temporary_notice_until.trim(),
          },
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: GuidePlaceAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "新增指南地點失敗");
      setGuidePlaceForm(createEmptyGuidePlaceForm());
      setGuidePlaceFormMapFocus(null);
      setGuidePlaceFormAddressSearchQuery("");
      setGuidePlaceCreateModalOpen(false);
      await loadGuidePlaces();
      showToast("✅ 已新增指南地點", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增指南地點失敗";
      showToast(msg);
    } finally {
      setAddingGuidePlace(false);
    }
  };

  const deleteGuidePlace = async (row: GuidePlaceAdminRow) => {
    if (deletingGuidePlaceId) return;
    const ok = window.confirm(`確定要刪除指南地點「${row.name}」嗎？此操作不可逆。`);
    if (!ok) return;
    setDeletingGuidePlaceId(row.id);
    try {
      const res = await fetch(`/api/admin/guide-places?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "刪除指南地點失敗");
      await loadGuidePlaces();
      setSelectedGuidePlaceIds((prev) => prev.filter((id) => id !== row.id));
      showToast("🗑️ 已刪除指南地點", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "刪除指南地點失敗";
      showToast(msg);
    } finally {
      setDeletingGuidePlaceId("");
    }
  };

  const toggleSelectAllGuidePlaces = (checked: boolean) => {
    if (!checked) {
      setSelectedGuidePlaceIds([]);
      return;
    }
    setSelectedGuidePlaceIds(guidePlaces.map((row) => row.id));
  };

  const toggleSelectGuidePlace = (id: string, checked: boolean) => {
    setSelectedGuidePlaceIds((prev) => {
      if (checked) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter((item) => item !== id);
    });
  };

  const bulkDeleteGuidePlaces = async () => {
    if (bulkDeletingGuidePlaces || deletingGuidePlaceId || savingGuidePlaceId) return;
    if (selectedGuidePlaceIds.length === 0) return;
    const ok = window.confirm(`確定要批量刪除 ${selectedGuidePlaceIds.length} 個指南地點嗎？此操作不可逆。`);
    if (!ok) return;
    setBulkDeletingGuidePlaces(true);
    try {
      const res = await fetch("/api/admin/guide-places", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedGuidePlaceIds }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; deleted?: number; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "批量刪除失敗");
      setSelectedGuidePlaceIds([]);
      await loadGuidePlaces();
      showToast(`🧹 已批量刪除 ${json?.deleted ?? 0} 個指南地點`, "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "批量刪除失敗";
      showToast(msg);
    } finally {
      setBulkDeletingGuidePlaces(false);
    }
  };

    const startEditGuidePlace = (row: GuidePlaceAdminRow) => {
    const meta =
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    setEditingGuidePlaceId(row.id);
    setGuidePlaceEditForm({
      category_id: row.category_id,
      subcategory_ids: normalizeGuideSubcategoryIds(row.subcategory_ids?.length ? row.subcategory_ids : [row.subcategory_id]),
      name: row.name,
      district: row.district,
      address: row.address,
      opening_hours: row.opening_hours || "",
      latitude: row.latitude == null ? "" : String(row.latitude),
      longitude: row.longitude == null ? "" : String(row.longitude),
      image_url: row.image_url || "",
      image_urls: normalizeImageUrlList(row.image_urls).length > 0 ? normalizeImageUrlList(row.image_urls) : row.image_url ? [row.image_url] : [],
      facility_tag_ids: Array.isArray(row.facility_tag_ids) ? row.facility_tag_ids : [],
      has_grass: row.has_grass,
      has_wash_station: row.has_wash_station,
      has_fencing: row.has_fencing,
      has_parking: row.has_parking,
      phone: String(meta.phone ?? ""),
      is_temporarily_closed: meta.is_temporarily_closed === true,
      temporary_notice: String(meta.temporary_notice ?? ""),
      temporary_notice_until: String(meta.temporary_notice_until ?? ""),
    });
  };

  const cancelEditGuidePlace = () => {
    setEditingGuidePlaceId("");
    setGuidePlaceEditForm(createEmptyGuidePlaceForm());
    setGuidePlaceFacilityTagQuickAddForm({ name: "", icon: "🏷️", sort_order: "100", match_keywords: "" });
  };

  const toggleGuidePlaceEditFacilityTag = (tag: GuidePlaceFacilityTagOption) => {
    setGuidePlaceEditForm((prev) => {
      const prevIds = Array.isArray(prev.facility_tag_ids) ? prev.facility_tag_ids : [];
      const nextIds = prevIds.includes(tag.id) ? prevIds.filter((id) => id !== tag.id) : [...prevIds, tag.id];
      const legacyKeys = new Set(
        nextIds
          .map((id) => String(guidePlaceFacilityTagMap.get(id)?.legacy_key || "").trim())
          .filter(Boolean),
      );
      return {
        ...prev,
        facility_tag_ids: nextIds,
        has_grass: legacyKeys.has("has_grass"),
        has_wash_station: legacyKeys.has("has_wash_station"),
        has_fencing: legacyKeys.has("has_fencing"),
        has_parking: legacyKeys.has("has_parking"),
      };
    });
  };

  const toggleGuidePlaceFormFacilityTag = (tag: GuidePlaceFacilityTagOption) => {
    setGuidePlaceForm((prev) => {
      const prevIds = Array.isArray(prev.facility_tag_ids) ? prev.facility_tag_ids : [];
      const nextIds = prevIds.includes(tag.id) ? prevIds.filter((id) => id !== tag.id) : [...prevIds, tag.id];
      const legacyKeys = new Set(
        nextIds
          .map((id) => String(guidePlaceFacilityTagMap.get(id)?.legacy_key || "").trim())
          .filter(Boolean),
      );
      return {
        ...prev,
        facility_tag_ids: nextIds,
        has_grass: legacyKeys.has("has_grass"),
        has_wash_station: legacyKeys.has("has_wash_station"),
        has_fencing: legacyKeys.has("has_fencing"),
        has_parking: legacyKeys.has("has_parking"),
      };
    });
  };

  const createGuidePlaceFacilityTagInline = async (target: "edit" | "create" = "edit") => {
    if (addingGuidePlaceFacilityTagQuickAdd) return;
    const name = guidePlaceFacilityTagQuickAddForm.name.trim();
    const icon = guidePlaceFacilityTagQuickAddForm.icon.trim();
    const sort_order = Number.isFinite(Number(guidePlaceFacilityTagQuickAddForm.sort_order))
      ? Number(guidePlaceFacilityTagQuickAddForm.sort_order)
      : 100;
    const match_keywords = guidePlaceFacilityTagQuickAddForm.match_keywords;
    if (!name) {
      showToast("請輸入標籤名稱。");
      return;
    }
    setAddingGuidePlaceFacilityTagQuickAdd(true);
    try {
      const res = await fetch("/api/admin/facility-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, icon, sort_order, match_keywords, is_active: true }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: FacilityTagAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "新增設施標籤失敗");
      const createdId = json?.item?.id ? String(json.item.id) : "";
      await loadFacilityTags();
      if (createdId) {
        const createdTag: GuidePlaceFacilityTagOption = {
          id: createdId,
          name,
          icon,
          legacy_key: json?.item?.legacy_key ?? null,
          is_active: true,
          sort_order,
        };
        if (target === "create") {
          toggleGuidePlaceFormFacilityTag(createdTag);
        } else {
          toggleGuidePlaceEditFacilityTag(createdTag);
        }
      }
      setGuidePlaceFacilityTagQuickAddForm({ name: "", icon: "🏷️", sort_order: "100", match_keywords: "" });
      showToast("✅ 已新增設施標籤", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "新增設施標籤失敗";
      showToast(msg);
    } finally {
      setAddingGuidePlaceFacilityTagQuickAdd(false);
    }
  };

  const saveGuidePlaceEdit = async (row: GuidePlaceAdminRow) => {
    if (savingGuidePlaceId) return;
    const category_id = guidePlaceEditForm.category_id.trim();
    const subcategory_ids = normalizeGuideSubcategoryIds(guidePlaceEditForm.subcategory_ids);
    const name = guidePlaceEditForm.name.trim();
    const district = guidePlaceEditForm.district.trim();
    const address = guidePlaceEditForm.address.trim();
    if (!category_id) {
      showToast("請先選擇指南大分類。");
      return;
    }
    if (subcategory_ids.length === 0) {
      showToast("請至少選擇一個指南子分類。");
      return;
    }
    if (!name) {
      showToast("請輸入地點名稱。");
      return;
    }
    if (!district) {
      showToast("請選擇地區。");
      return;
    }
    if (!address) {
      showToast("請輸入詳細地址。");
      return;
    }
    setSavingGuidePlaceId(row.id);
    try {
      const res = await fetch("/api/admin/guide-places", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          category_id,
          subcategory_ids,
          name,
          district,
          address,
          opening_hours: guidePlaceEditForm.opening_hours.trim() || null,
          latitude: parseOptionalCoordinate(guidePlaceEditForm.latitude),
          longitude: parseOptionalCoordinate(guidePlaceEditForm.longitude),
          image_url: getPrimaryImageUrl(guidePlaceEditForm.image_urls) || null,
          image_urls: guidePlaceEditForm.image_urls,
          facility_tag_ids: guidePlaceEditForm.facility_tag_ids,
          has_grass: guidePlaceEditForm.has_grass,
          has_wash_station: guidePlaceEditForm.has_wash_station,
          has_fencing: guidePlaceEditForm.has_fencing,
          has_parking: guidePlaceEditForm.has_parking,
          metadata: {
            phone: guidePlaceEditForm.phone.trim(),
            is_temporarily_closed: guidePlaceEditForm.is_temporarily_closed,
            temporary_notice: guidePlaceEditForm.temporary_notice.trim(),
            temporary_notice_until: guidePlaceEditForm.temporary_notice_until.trim(),
          },
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: GuidePlaceAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "更新指南地點失敗");
      await loadGuidePlaces();
      cancelEditGuidePlace();
      showToast("✅ 已更新指南地點", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新指南地點失敗";
      showToast(msg);
    } finally {
      setSavingGuidePlaceId("");
    }
  };

  const startEditStagedPlace = (row: StagedPlaceAdminRow) => {
    setEditingStagedPlaceId(row.id);
    const meta =
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? (row.metadata as Record<string, unknown>) : null;
    setStagedPlaceEditForm({
      category_id: row.category_id,
      subcategory_ids: normalizeGuideSubcategoryIds(row.subcategory_ids?.length ? row.subcategory_ids : [row.subcategory_id]),
      name: row.name,
      district: row.district,
      address: row.address,
      opening_hours: row.opening_hours || "",
      latitude: row.latitude == null ? "" : String(row.latitude),
      longitude: row.longitude == null ? "" : String(row.longitude),
      image_url: row.image_url || "",
      image_urls: normalizeImageUrlList(row.image_urls).length > 0 ? normalizeImageUrlList(row.image_urls) : row.image_url ? [row.image_url] : [],
      facility_tag_ids: Array.isArray(row.facility_tag_ids) ? row.facility_tag_ids : [],
      has_grass: row.has_grass,
      has_wash_station: row.has_wash_station,
      has_fencing: row.has_fencing,
      has_parking: row.has_parking,
      phone: String(meta?.phone ?? ""),
          is_temporarily_closed: meta?.is_temporarily_closed === true,
          temporary_notice: String(meta?.temporary_notice ?? ""),
          temporary_notice_until: String(meta?.temporary_notice_until ?? ""),
    });
    setStagedPlaceVetMetaForm({
      is_24h_emergency: meta?.is_24h_emergency === true,
      specialist_services: Array.isArray(meta?.specialist_services)
        ? (meta!.specialist_services as unknown[]).map((v) => String(v ?? "").trim()).filter(Boolean).join("、")
        : typeof meta?.specialist_services === "string"
          ? String(meta.specialist_services ?? "").trim()
          : "",
      booking_url: typeof meta?.booking_url === "string" ? String(meta.booking_url ?? "").trim() : "",
      pet_types_supported: Array.isArray(meta?.pet_types_supported)
        ? (meta!.pet_types_supported as unknown[]).map((v) => String(v ?? "").trim()).filter(Boolean).join("、")
        : typeof meta?.pet_types_supported === "string"
          ? String(meta.pet_types_supported ?? "").trim()
          : "",
    });
  };

  const cancelEditStagedPlace = () => {
    setEditingStagedPlaceId("");
    setStagedPlaceEditForm(createEmptyGuidePlaceForm());
    setStagedPlaceVetMetaForm({
      is_24h_emergency: false,
      specialist_services: "",
      booking_url: "",
      pet_types_supported: "",
    });
  };

  const saveStagedPlaceEdit = async (row: StagedPlaceAdminRow) => {
    if (savingStagedPlaceId) return;
    const category_id = stagedPlaceEditForm.category_id.trim();
    const subcategory_ids = normalizeGuideSubcategoryIds(stagedPlaceEditForm.subcategory_ids);
    const name = stagedPlaceEditForm.name.trim();
    const district = stagedPlaceEditForm.district.trim();
    const address = stagedPlaceEditForm.address.trim();
    if (!category_id) {
      showToast("請先選擇指南大分類。");
      return;
    }
    if (subcategory_ids.length === 0) {
      showToast("請至少選擇一個指南子分類。");
      return;
    }
    if (!name) {
      showToast("請輸入地點名稱。");
      return;
    }
    if (!district) {
      showToast("請選擇地區。");
      return;
    }
    if (!address) {
      showToast("請輸入詳細地址。");
      return;
    }

    const category = guideCategories.find((item) => item.id === category_id) ?? null;
    const isVetCategory = Boolean(category?.name.includes("獸醫"));
    const baseMeta =
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? ({ ...(row.metadata as any) } as Record<string, unknown>) : {};
    const metadata = isVetCategory
      ? {
          ...baseMeta,
          is_24h_emergency: stagedPlaceVetMetaForm.is_24h_emergency === true,
          specialist_services: normalizeCsvList(stagedPlaceVetMetaForm.specialist_services),
          booking_url: stagedPlaceVetMetaForm.booking_url.trim(),
          pet_types_supported: normalizeCsvList(stagedPlaceVetMetaForm.pet_types_supported),
        }
      : baseMeta;

    setSavingStagedPlaceId(row.id);
    try {
      const res = await fetch("/api/admin/staged-places", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          category_id,
          subcategory_ids,
          name,
          district,
          address,
          opening_hours: stagedPlaceEditForm.opening_hours.trim() || null,
          latitude: parseOptionalCoordinate(stagedPlaceEditForm.latitude),
          longitude: parseOptionalCoordinate(stagedPlaceEditForm.longitude),
          image_url: getPrimaryImageUrl(stagedPlaceEditForm.image_urls) || null,
          image_urls: stagedPlaceEditForm.image_urls,
          has_grass: stagedPlaceEditForm.has_grass,
          has_wash_station: stagedPlaceEditForm.has_wash_station,
          has_fencing: stagedPlaceEditForm.has_fencing,
          has_parking: stagedPlaceEditForm.has_parking,
          metadata,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: StagedPlaceAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "更新待審核地點失敗");
      await loadStagedPlaces();
      cancelEditStagedPlace();
      showToast("✅ 已更新待審核地點", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "更新待審核地點失敗";
      showToast(msg);
    } finally {
      setSavingStagedPlaceId("");
    }
  };

  const approveStagedPlace = async (row: StagedPlaceAdminRow) => {
    if (approvingStagedPlaceId || rejectingStagedPlaceId || savingStagedPlaceId) return;
    const ok = window.confirm(`確定要將「${row.name}」確認入庫嗎？此操作會寫入 guide_places。`);
    if (!ok) return;
    setApprovingStagedPlaceId(row.id);
    try {
      const res = await fetch(`/api/admin/staged-places/approve?id=${encodeURIComponent(row.id)}`, { method: "POST" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; guide_place_id?: string | null; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "確認入庫失敗");
      await Promise.all([loadStagedPlaces(), loadGuidePlaces()]);
      showToast("✅ 已確認入庫", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "確認入庫失敗";
      showToast(msg);
    } finally {
      setApprovingStagedPlaceId("");
    }
  };

  const rejectStagedPlace = async (row: StagedPlaceAdminRow) => {
    if (rejectingStagedPlaceId || approvingStagedPlaceId || savingStagedPlaceId) return;
    const ok = window.confirm(`確定要拒絕/刪除「${row.name}」嗎？此操作會將狀態標記為 rejected。`);
    if (!ok) return;
    setRejectingStagedPlaceId(row.id);
    try {
      const res = await fetch(`/api/admin/staged-places?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: StagedPlaceAdminRow; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "拒絕失敗");
      await loadStagedPlaces();
      showToast("🗑️ 已拒絕待審核資料", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "拒絕失敗";
      showToast(msg);
    } finally {
      setRejectingStagedPlaceId("");
    }
  };

  const toggleSelectStagedPlace = (id: string) => {
    setSelectedStagedPlaceIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const allCurrentStagedSelected =
    stagedPlaces.length > 0 && stagedPlaces.every((row) => selectedStagedPlaceIds.includes(row.id));

  const toggleSelectAllStagedPlaces = () => {
    if (allCurrentStagedSelected) {
      setSelectedStagedPlaceIds([]);
      return;
    }
    setSelectedStagedPlaceIds(stagedPlaces.map((row) => row.id));
  };

  const batchApproveStagedPlaces = async () => {
    const validIds = selectedStagedPlaceIds.filter((id) => stagedPlaces.some((row) => row.id === id));
    if (validIds.length === 0 || batchProcessingStaged) return;
    const ok = window.confirm(`確定要一次過批准並入庫已選取的 ${validIds.length} 筆資料嗎？`);
    if (!ok) return;
    setBatchProcessingStaged("approve");
    try {
      const res = await fetch("/api/admin/staged-places/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: validIds }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; approvedCount?: number; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "批量入庫失敗");
      setSelectedStagedPlaceIds([]);
      await Promise.all([loadStagedPlaces(), loadGuidePlaces()]);
      showToast(`✅ 已一次過批准並入庫 ${json.approvedCount ?? validIds.length} 筆資料`, "success");
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "批量入庫失敗");
    } finally {
      setBatchProcessingStaged(null);
    }
  };

  const batchDeleteStagedPlaces = async () => {
    const validIds = selectedStagedPlaceIds.filter((id) => stagedPlaces.some((row) => row.id === id));
    if (validIds.length === 0 || batchProcessingStaged) return;
    const ok = window.confirm(`確定要一次過永久刪除已選取的 ${validIds.length} 筆待審核資料嗎？`);
    if (!ok) return;
    setBatchProcessingStaged("delete");
    try {
      const res = await fetch("/api/admin/staged-places", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: validIds, hardDelete: true }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; deletedCount?: number; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "批量刪除失敗");
      setSelectedStagedPlaceIds([]);
      await loadStagedPlaces();
      showToast(`🗑️ 已刪除 ${json.deletedCount ?? validIds.length} 筆待審核資料`, "success");
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "批量刪除失敗");
    } finally {
      setBatchProcessingStaged(null);
    }
  };


  useEffect(() => {
    void loadList(tab);
  }, [tab]);

  useEffect(() => {
    const channel = supabase
      .channel("admin-pets-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "pets" }, () => {
        void refreshAllBoards(tab);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, tab]);

  useEffect(() => {
    import("leaflet").then((m) => setLeafletModule(m));
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const manualAddress = String(form.manual_address || "").trim();
    const hasCoordinates = Number.isFinite(form.latitude) && Number.isFinite(form.longitude);
    if (!form.pet_name || (!form.location.trim() && !manualAddress) || !form.lost_time) {
      alert("請填寫：寵物名字 / 地點或手動地址 / 時間");
      return;
    }
    if (needsSourceLink(normalizeContactIdentity(form.source_type, form.case_type)) && !String(form.source_link || "").trim()) {
      alert("請填寫：社交媒體原帖連結");
      return;
    }
    if (!hasCoordinates && !manualAddress) {
      alert("請輸入有效的經緯度，或填寫手動地址。");
      return;
    }
    setSaving(true);
    try {
      const identity = normalizeContactIdentity(form.source_type, form.case_type);
      const alignedCaseType = getDefaultCaseTypeForIdentity(identity);
      const sourceLinkTrimmed = String(form.source_link || "").trim();
      const resolvedDistrict =
        hasCoordinates && form.latitude != null && form.longitude != null
          ? await reverseGeocodeDistrict(form.latitude, form.longitude)
          : null;
      const payload: PetInsert = {
        ...form,
        location: form.location.trim() || manualAddress,
        manual_address: manualAddress || null,
        district: resolvedDistrict,
        status: "approved",
        source_url:
          needsSourceLink(identity) && sourceLinkTrimmed
            ? sourceLinkTrimmed
            : `daydaypet://admin/${Date.now()}`,
        source_type: identity,
        source_link: needsSourceLink(identity) ? sourceLinkTrimmed || null : null,
        case_type: alignedCaseType,
        latitude: hasCoordinates ? form.latitude : null,
        longitude: hasCoordinates ? form.longitude : null,
      };
      const { data: created, error } = await supabase
        .from("pets")
        .insert(payload)
        .select("*")
        .single();
      if (error) throw error;
      setForm((p) => ({
        ...p,
        pet_name: "",
        pet_type: "cat",
        breed: null,
        location: "",
        manual_address: null,
        district: null,
        lost_time: new Date().toISOString(),
        features: "",
        phone: "",
        image_url: "",
        source_url: `daydaypet://admin/${Date.now()}`,
        source_type: "owner",
        source_link: null,
        user_id: null,
        latitude: 22.3193,
        longitude: 114.1694,
      }));
      await refreshAllBoards("approved");
      showToast("✅ 已成功發佈案件", "success");
      if (created?.latitude != null && created?.longitude != null) {
        await broadcastDistrictEvent(created.district, "NEW_CASE", {
          petId: created.id,
          petName: created.pet_name,
          imageUrl: created.image_url,
          address: created.location,
          district: created.district,
          latitude: created.latitude,
          longitude: created.longitude,
        });
        try {
          await fetch("/api/push/trigger", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "NEW_CASE", petId: created.id }),
          });
        } catch {}
      }
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "提交失敗";
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    setSelectedPetIds([]);
  }, [tab]);

  const toggleSelectPetId = (id: string) => {
    setSelectedPetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const onBulkApprovePets = async () => {
    if (bulkApprovingPets || bulkDeletingPets || selectedPetIds.length === 0) return;
    const selectedRows = items.filter((p) => selectedPetIds.includes(p.id));
    const approvable = selectedRows.filter(
      (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
    );
    const skippedCount = selectedRows.length - approvable.length;

    if (approvable.length === 0) {
      showToast("已選取嘅案件都未補全座標，請先按「編輯/補全座標」再批准上線。");
      return;
    }

    const confirmMsg =
      skippedCount > 0
        ? `確定要批量批准 ${approvable.length} 筆已定位案件上線？（另有 ${skippedCount} 筆未補全座標會自動略過）`
        : `確定要批量批准已選取嘅 ${approvable.length} 筆案件上線？`;
    if (!window.confirm(confirmMsg)) return;

    setBulkApprovingPets(true);
    let okCount = 0;
    let failCount = 0;
    try {
      const batchSize = 5;
      for (let i = 0; i < approvable.length; i += batchSize) {
        const chunk = approvable.slice(i, i + batchSize);
        const results = await Promise.all(
          chunk.map(async (pet) => {
            try {
              const res = await fetch("/api/admin/approve-pet", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  id: pet.id,
                  status: "approved",
                  district: pet.district ?? null,
                }),
              });
              return res.ok;
            } catch {
              return false;
            }
          }),
        );
        for (const ok of results) {
          if (ok) okCount++;
          else failCount++;
        }
      }
      setSelectedPetIds([]);
      await refreshAllBoards(tab);
      const parts = [`✅ 已批量批准 ${okCount} 筆案件上線`];
      if (skippedCount > 0) parts.push(`略過 ${skippedCount} 筆未補全座標`);
      if (failCount > 0) parts.push(`${failCount} 筆失敗`);
      showToast(parts.join("・"), okCount > 0 ? "success" : "error");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "批量批准失敗");
    } finally {
      setBulkApprovingPets(false);
    }
  };

  const onBulkDeletePets = async () => {
    if (bulkDeletingPets || selectedPetIds.length === 0) return;
    if (!window.confirm(`確定要批量刪除已選取的 ${selectedPetIds.length} 筆案件？刪除後無法復原。`)) return;
    setBulkDeletingPets(true);
    try {
      const res = await fetch("/api/admin/delete-pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedPetIds }),
      });
      const json = (await res.json().catch(() => null)) as { success?: boolean; deleted?: number; error?: string } | null;
      if (!res.ok || !json?.success) throw new Error(json?.error || "批量刪除失敗");
      const count = json.deleted ?? selectedPetIds.length;
      setSelectedPetIds([]);
      await refreshAllBoards(tab);
      showToast(`🗑️ 已批量刪除 ${count} 筆案件`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "批量刪除失敗");
    } finally {
      setBulkDeletingPets(false);
    }
  };

  const onDelete = async (id: string) => {
    const ok = confirm("確定刪除？");
    if (!ok) return;
    try {
      const url = "/api/admin/delete-pet";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        console.error("DELETE POST non-ok response:", {
          url,
          status: res.status,
          statusText: res.statusText,
          body: data,
          requestId: id,
        });
        throw new Error(data.error || `刪除失敗 (${res.status} ${res.statusText})`);
      }
      await refreshAllBoards(tab);
      showToast("🗑️ 已刪除案件", "success");
    } catch (err) {
      console.error("Delete pet error:", err);
      const msg = err instanceof Error && err.message ? err.message : "刪除失敗";
      showToast(msg);
    }
  };

  const onConfirmReunited = async (pet: PetRow) => {
    try {
      const res = await fetch("/api/admin/approve-pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pet.id, status: "resolved" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || `結案失敗 (${res.status})`);
      await refreshAllBoards("resolved");
      showToast(`🎉 已確認「${pet.pet_name}」平安尋回並結案下架！`, "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "結案失敗", "error");
    }
  };

  const handleQuickCardPhotoUpload = async (pet: PetRow, file: File | undefined) => {
    if (!file || uploadingCardImageId) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("圖片大小不可超過 5MB。", "error");
      return;
    }
    setUploadingCardImageId(pet.id);
    try {
      const publicUrl = await uploadPetImage(supabase, file, {
        folder: "pets",
        bucket: "pet-images",
      });
      const res = await fetch("/api/admin/update-pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pet.id, image_url: publicUrl }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        embedding_sync?: { ok?: boolean; error?: string } | null;
      };
      if (!res.ok) throw new Error(data.error || "更新相片失敗");
      await refreshAllBoards(tab);
      if (data.embedding_sync && data.embedding_sync.ok === false) {
        showToast(
          `⚠️ 相片已更新，但相片配對索引建立失敗：${data.embedding_sync.error || "未知錯誤"}（可於後台頂部按補建索引）`,
          "error",
        );
      } else {
        showToast(`📷 已為「${pet.pet_name}」成功上載相片並同步建立配對索引！`, "success");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "上載相片失敗", "error");
    } finally {
      setUploadingCardImageId(null);
    }
  };

  const handleQuickSosImageUpload = async (file: File | undefined) => {
    if (!file || uploadingQuickSosImage) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("圖片大小不可超過 5MB。", "error");
      return;
    }
    setUploadingQuickSosImage(true);
    try {
      const publicUrl = await uploadPetImage(supabase, file, {
        folder: "pets",
        bucket: "pet-images",
      });
      setQuickSosImageUrl(publicUrl);
      showToast("✅ 相片已上傳", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "相片上傳失敗", "error");
    } finally {
      setUploadingQuickSosImage(false);
    }
  };

  const handleQuickCreateSos = async (targetStatus: "approved" | "pending") => {
    if (savingQuickSos || uploadingQuickSosImage) return;
    if (!quickSosLocation.trim()) {
      showToast("請輸入地點（例如：元朗天水圍）", "error");
      return;
    }
    setSavingQuickSos(true);
    try {
      const res = await fetch("/api/admin/quick-create-pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: quickSosSourceUrl.trim(),
          petType: quickSosPetType,
          caseType: quickSosCaseType,
          petName: quickSosPetName.trim(),
          location: quickSosLocation.trim(),
          phone: quickSosPhone.trim(),
          imageUrl: quickSosImageUrl.trim(),
          status: targetStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pet?: { pet_name?: string; status?: string };
      };
      if (!res.ok || !data.ok) throw new Error(data.error || "快速入庫失敗");
      setQuickSosSourceUrl("");
      setQuickSosPetName("");
      setQuickSosLocation("");
      setQuickSosPhone("");
      setQuickSosImageUrl("");
      await refreshAllBoards(data.pet?.status === "approved" ? "approved" : "pending");
      showToast(
        `⚡ 「${data.pet?.pet_name || "個案"}」已 3 秒快速入庫（${data.pet?.status === "approved" ? "已上線" : "待審批"}）！`,
        "success",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "快速入庫失敗", "error");
    } finally {
      setSavingQuickSos(false);
    }
  };

  const onApprove = async (pet: PetRow) => {
    if (!Number.isFinite(pet.latitude) || !Number.isFinite(pet.longitude)) {
      showToast("此案件仍未補全座標，請先按「編輯/補全座標」。");
      return;
    }
    try {
      const resolvedDistrict =
        pet.latitude != null && pet.longitude != null
          ? await reverseGeocodeDistrict(pet.latitude, pet.longitude)
          : null;
      const url = "/api/admin/approve-pet";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pet.id,
          status: "approved",
          district: resolvedDistrict ?? pet.district ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        console.error("Approve POST non-ok response:", {
          url,
          status: res.status,
          statusText: res.statusText,
          body: data,
          requestPetId: pet.id,
        });
        throw new Error(data.error || `更新失敗 (${res.status} ${res.statusText})`);
      }
      setBoardItems((prev) => ({
        ...prev,
        pending: prev.pending.filter((item) => item.id !== pet.id),
        approved: [{ ...pet, status: "approved", district: resolvedDistrict ?? pet.district ?? null }, ...prev.approved.filter((item) => item.id !== pet.id)],
      }));
      const approvedPetSnapshot: PetRow = {
        ...pet,
        status: "approved",
        district: resolvedDistrict ?? pet.district ?? null,
      };
      setApprovedSharePet(approvedPetSnapshot);
      await refreshAllBoards("approved");
      showToast("✅ 已批准上線！可即時複製分享文案及下載海報", "success");
      await broadcastDistrictEvent(resolvedDistrict ?? pet.district, "NEW_CASE", {
        petId: pet.id,
        petName: pet.pet_name,
        imageUrl: pet.image_url,
        address: getDisplayAddress(pet.location, pet.manual_address),
        district: resolvedDistrict ?? pet.district ?? null,
        latitude: pet.latitude,
        longitude: pet.longitude,
      });
      try {
        await fetch("/api/push/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "NEW_CASE", petId: pet.id }),
        });
      } catch (pushErr) {
        console.warn("Push trigger skipped after approve:", pushErr);
      }
    } catch (err) {
      console.error("Approve error:", err);
      const msg = err instanceof Error && err.message ? err.message : "更新失敗";
      showToast(msg);
    }
  };

  const handleAdminImageUpload = async (file?: File) => {
    if (!file) return;
    try {
      validatePetImageFile(file);
      setUploadingImage(true);
      const publicUrl = await uploadPetImage(supabase, file, { folder: "admin" });
      setForm((p) => ({ ...p, image_url: publicUrl }));
      showToast("📸 圖片已成功上傳", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "圖片上傳失敗";
      showToast(msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAdminAddressSearch = async () => {
    const query = String(form.manual_address || "").trim();
    if (!query) {
      showToast("請先輸入具體地址。");
      return;
    }
    try {
      setSearchingAddress(true);
      const result = await geocodeHongKongAddress(query);
      if (!result) {
        showToast("找不到該地址，系統會保留此手動地址供後台審批參考。");
        return;
      }
      setForm((p) => ({
        ...p,
        latitude: result.lat,
        longitude: result.lng,
      }));
      showToast("📍 地址搜尋成功，已自動帶入經緯度。", "success");
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : "地址搜尋失敗，請稍後再試。";
      showToast(msg);
    } finally {
      setSearchingAddress(false);
    }
  };

  const handleEditingImageUpload = async (file?: File) => {
    if (!file || !editingPet) return;
    try {
      validatePetImageFile(file);
      setEditingUploadingImage(true);
      const publicUrl = await uploadPetImage(supabase, file, { folder: "admin" });
      setEditingPet((prev) => (prev ? { ...prev, image_url: publicUrl } : prev));
      showToast("📸 已成功替換案件圖片", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "圖片替換失敗";
      showToast(msg);
    } finally {
      setEditingUploadingImage(false);
    }
  };

  const editMarkerIcon = useMemo(() => {
    if (!leafletModule) return undefined;
    return buildAdminEditIcon(leafletModule);
  }, [leafletModule]);

  const editingMarkerPosition = useMemo<[number, number] | null>(() => {
    try {
      const lat = parseLeafletCoordinate(editingPet?.latitude);
      const lng = parseLeafletCoordinate(editingPet?.longitude);
      if (lat == null || lng == null) return null;
      return [lat, lng];
    } catch (error) {
      console.error("Failed to parse admin marker coordinates:", editingPet?.id, error);
      return null;
    }
  }, [editingPet?.latitude, editingPet?.longitude]);

  const safeEditingMapCenter = useMemo<[number, number]>(() => {
    const lat = parseLeafletCoordinate(editingMapFocus?.center?.[0]);
    const lng = parseLeafletCoordinate(editingMapFocus?.center?.[1]);
    return lat != null && lng != null ? [lat, lng] : [22.3193, 114.1694];
  }, [editingMapFocus?.center]);

  const guidePlaceFormMarkerPosition = useMemo<[number, number] | null>(() => {
    const lat = parseOptionalCoordinate(guidePlaceForm.latitude);
    const lng = parseOptionalCoordinate(guidePlaceForm.longitude);
    return lat != null && lng != null ? [lat, lng] : null;
  }, [guidePlaceForm.latitude, guidePlaceForm.longitude]);

  const guidePlaceEditFormMarkerPosition = useMemo<[number, number] | null>(() => {
    const lat = parseOptionalCoordinate(guidePlaceEditForm.latitude);
    const lng = parseOptionalCoordinate(guidePlaceEditForm.longitude);
    return lat != null && lng != null ? [lat, lng] : null;
  }, [guidePlaceEditForm.latitude, guidePlaceEditForm.longitude]);

  const stagedPlaceEditFormMarkerPosition = useMemo<[number, number] | null>(() => {
    const lat = parseOptionalCoordinate(stagedPlaceEditForm.latitude);
    const lng = parseOptionalCoordinate(stagedPlaceEditForm.longitude);
    return lat != null && lng != null ? [lat, lng] : null;
  }, [stagedPlaceEditForm.latitude, stagedPlaceEditForm.longitude]);

  const safeGuidePlaceFormMapCenter = useMemo<[number, number]>(() => {
    const lat = guidePlaceFormMapFocus?.center?.[0];
    const lng = guidePlaceFormMapFocus?.center?.[1];
    if (lat != null && lng != null) return [lat, lng];
    return guidePlaceFormMarkerPosition ?? [22.3193, 114.1694];
  }, [guidePlaceFormMapFocus?.center, guidePlaceFormMarkerPosition]);

  const safeGuidePlaceEditFormMapCenter = useMemo<[number, number]>(() => {
    const lat = guidePlaceEditFormMapFocus?.center?.[0];
    const lng = guidePlaceEditFormMapFocus?.center?.[1];
    if (lat != null && lng != null) return [lat, lng];
    return guidePlaceEditFormMarkerPosition ?? [22.3193, 114.1694];
  }, [guidePlaceEditFormMapFocus?.center, guidePlaceEditFormMarkerPosition]);

  const safeStagedPlaceEditFormMapCenter = useMemo<[number, number]>(() => {
    const lat = stagedPlaceEditFormMapFocus?.center?.[0];
    const lng = stagedPlaceEditFormMapFocus?.center?.[1];
    if (lat != null && lng != null) return [lat, lng];
    return stagedPlaceEditFormMarkerPosition ?? [22.3193, 114.1694];
  }, [stagedPlaceEditFormMapFocus?.center, stagedPlaceEditFormMarkerPosition]);

  const openEditModal = (pet: PetRow) => {
    setEditingPet({ ...pet, source_type: normalizeContactIdentity(pet.source_type, pet.case_type) });
    setEditingTimeline(normalizeTimelineItems(pet.timeline));
    setEditingAddressSearchQuery(String(pet.manual_address || pet.location || "").trim());
    const lat = parseLeafletCoordinate(pet.latitude);
    const lng = parseLeafletCoordinate(pet.longitude);
    if (lat != null && lng != null) {
      setEditingMapFocus({ center: [lat, lng], zoom: 17 });
      return;
    }
    setEditingMapFocus({ center: [22.3193, 114.1694], zoom: 12 });
  };

  const closeEditModal = () => {
    setEditingPet(null);
    setEditingTimeline([]);
    setEditingAddressSearchQuery("");
    setEditingMapFocus(null);
  };

  const updateEditingPet = <K extends keyof PetRow>(key: K, value: PetRow[K]) => {
    setEditingPet((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateEditingTimeline = (index: number, key: keyof PetTimelineItem, value: string) => {
    setEditingTimeline((prev) =>
      prev.map((t, idx) => (idx === index ? { ...t, [key]: value } : t)),
    );
  };

  const addEditingTimelineItem = () => {
    setEditingTimeline((prev) => [...prev, { time: "", text: "" }]);
  };

  const deleteEditingTimelineItem = (index: number) => {
    if (!window.confirm("確定要刪除此條目擊時間軸紀錄嗎？")) return;
    setEditingTimeline((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleEditMapPick = ({ lat, lng }: { lat: number; lng: number }) => {
    setEditingPet((prev) => (prev ? { ...prev, latitude: lat, longitude: lng } : prev));
    setEditingMapFocus({ center: [lat, lng], zoom: 17 });
    showToast("📍 已為此案件補上地圖座標", "success");
  };

  const handleEditAddressSearch = async () => {
    const query = editingAddressSearchQuery.trim();
    if (!query) {
      showToast("請先輸入要搜尋的地址。");
      return;
    }
    try {
      setEditingSearchingAddress(true);
      const result = await geocodeAddressWithNominatim(query);
      if (!result) {
        showToast("找不到該地址，請改用小地圖手動落針。");
        return;
      }
      setEditingPet((prev) =>
        prev
          ? {
              ...prev,
              latitude: result.lat,
              longitude: result.lng,
              manual_address: String(prev.manual_address || "").trim() ? prev.manual_address : query,
            }
          : prev,
      );
      setEditingMapFocus({ center: [result.lat, result.lng], zoom: 17 });
      showToast("📍 已根據搜尋地址自動定位", "success");
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : "地址搜尋失敗，請稍後再試。";
      showToast(msg);
    } finally {
      setEditingSearchingAddress(false);
    }
  };

  const saveEditedPet = async (approveAfterSave: boolean) => {
    if (!editingPet || editingSaving) return;
    const manualAddress = String(editingPet.manual_address || "").trim();
    const locationText = getDisplayAddress(editingPet.location, manualAddress) || "";
    const hasCoordinates =
      Number.isFinite(editingPet.latitude) && Number.isFinite(editingPet.longitude);

    if (!editingPet.pet_name || !editingPet.lost_time || !locationText) {
      showToast("請先補齊：寵物名字 / 地點 / 時間。");
      return;
    }
    const identity = normalizeContactIdentity(editingPet.source_type, editingPet.case_type);
    const alignedCaseType = getDefaultCaseTypeForIdentity(identity);
    if (needsSourceLink(identity) && !String(editingPet.source_link || "").trim()) {
      showToast("社交媒體轉貼案件請補上原帖連結。");
      return;
    }
    const nextStatus: PetStatus = editingPet.status === "resolved" ? "resolved" : approveAfterSave ? "approved" : editingPet.status;
    if (nextStatus === "approved" && !hasCoordinates) {
      showToast("批准上線前，請先補全有效座標。");
      return;
    }

    setEditingSaving(true);
    try {
      const sourceLinkTrimmed = String(editingPet.source_link || "").trim();
      const resolvedDistrict =
        hasCoordinates && editingPet.latitude != null && editingPet.longitude != null
          ? await reverseGeocodeDistrict(editingPet.latitude, editingPet.longitude)
          : null;
      const updatePayload: Partial<PetInsert> = {
        pet_name: editingPet.pet_name,
        pet_type: editingPet.pet_type,
        breed: editingPet.breed,
        location: locationText,
        manual_address: manualAddress || null,
        district: resolvedDistrict ?? editingPet.district ?? null,
        lost_time: editingPet.lost_time,
        features: editingPet.features,
        phone: editingPet.phone,
        enable_privacy: editingPet.enable_privacy,
        image_url: editingPet.image_url,
        source_type: identity,
        source_link: needsSourceLink(identity) ? sourceLinkTrimmed || null : null,
        source_url:
          needsSourceLink(identity) && sourceLinkTrimmed
            ? sourceLinkTrimmed
            : editingPet.source_url || `daydaypet://admin/${editingPet.id}`,
        case_type: alignedCaseType,
        latitude: hasCoordinates ? editingPet.latitude : null,
        longitude: hasCoordinates ? editingPet.longitude : null,
        timeline: normalizeTimelineItems(editingTimeline),
        status: nextStatus,
      };

      const url = "/api/admin/update-pet";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingPet.id, ...updatePayload }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        console.error("Edit save POST non-ok response:", {
          url,
          status: res.status,
          statusText: res.statusText,
          body: data,
          requestPetId: editingPet.id,
        });
        throw new Error(data.error || `儲存修改失敗 (${res.status} ${res.statusText})`);
      }

      closeEditModal();
      await refreshAllBoards(nextStatus);
      if (nextStatus === "approved") {
        showToast("✅ 已儲存修改並直接批准上線", "success");
      } else {
        showToast("💾 已儲存案件修改", "success");
      }

      if (editingPet.status !== "approved" && nextStatus === "approved") {
        await broadcastDistrictEvent(resolvedDistrict ?? editingPet.district, "NEW_CASE", {
          petId: editingPet.id,
          petName: editingPet.pet_name,
          imageUrl: editingPet.image_url,
          address: locationText,
          district: resolvedDistrict ?? editingPet.district ?? null,
          latitude: updatePayload.latitude,
          longitude: updatePayload.longitude,
        });
        try {
          await fetch("/api/push/trigger", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "NEW_CASE", petId: editingPet.id }),
          });
        } catch (pushErr) {
          console.warn("Push trigger skipped after save+approve:", pushErr);
        }
      }
    } catch (err) {
      console.error("Edit pet save error:", err);
      const msg = err instanceof Error && err.message ? err.message : "儲存修改失敗";
      showToast(msg);
    } finally {
      setEditingSaving(false);
    }
  };

  const handleLogoFileSelect = async (files?: FileList | File[]) => {
    const list = Array.from(files ?? []).filter(Boolean);
    if (list.length === 0) return;
    const file = list[0];
    const allowedTypes = new Set([
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "image/svg+xml",
    ]);
    if (!allowedTypes.has(file.type)) {
      showToast("只支援 PNG / JPG / SVG / WEBP 圖片格式。");
      return;
    }
    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast("圖片大小不可超過 5MB。");
      return;
    }
    try {
      const preview = URL.createObjectURL(file);
      setLogoPreviewUrl(preview);
      setUploadingLogo(true);
      let publicUrl = "";
      const supabaseClient = supabase;
      if (file.type === "image/svg+xml") {
        const ext = "svg";
        const folder = "site-assets";
        const bucket = "pet-images";
        const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error } = await supabaseClient.storage.from(bucket).upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });
        if (error) throw new Error(error.message);
        const { data } = supabaseClient.storage.from(bucket).getPublicUrl(path);
        if (!data.publicUrl) throw new Error("SVG 上傳成功，但無法取得公開網址。");
        publicUrl = data.publicUrl;
      } else {
        publicUrl = await uploadPetImage(supabaseClient, file, {
          folder: "site-assets",
          bucket: "pet-images",
        });
      }
      setSystemSettings((prev) => ({ ...prev, site_logo_url: publicUrl }));
      showToast("✅ Logo 已上傳，請按下方「儲存 Logo」完成寫入。", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "Logo 上傳失敗";
      showToast(msg);
      const currentSaved = systemSettings.site_logo_url.trim();
      setLogoPreviewUrl(currentSaved);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveLogoOnly = async () => {
    if (savingSystemSettings) return;
    setSavingSystemSettings(true);
    try {
      const nextUrl = systemSettings.site_logo_url.trim();
      const res = await fetch("/api/admin/system-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site_logo_url: nextUrl }),
      });
      const data = (await res.json()) as {
        error?: string;
        settings?: Partial<Record<keyof SystemSettingsForm, { value: string }>>;
      };
      if (!res.ok) throw new Error(data.error || "儲存 Logo 失敗");
      const savedUrl = (data.settings?.site_logo_url?.value ?? nextUrl).trim();
      setSystemSettings((prev) => ({ ...prev, site_logo_url: savedUrl }));
      setLogoPreviewUrl(savedUrl);
      try {
        const logoCtx = (window as unknown as { __daydaypetLogoUpdate?: (u: string) => void });
        if (typeof logoCtx.__daydaypetLogoUpdate === "function") {
          logoCtx.__daydaypetLogoUpdate(savedUrl);
        }
      } catch {
        /* ignore */
      }
      showToast("✅ Logo 已儲存，全站 Header 已同步更新。", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "儲存 Logo 失敗";
      showToast(msg);
    } finally {
      setSavingSystemSettings(false);
    }
  };

  const handleResetLogoToDefault = async () => {
    const ok = window.confirm("確定要恢復預設 Logo 嗎？自訂 Logo 將會被移除。");
    if (!ok) return;
    if (savingSystemSettings) return;
    setSavingSystemSettings(true);
    try {
      const res = await fetch("/api/admin/system-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site_logo_url: "" }),
      });
      const data = (await res.json()) as {
        error?: string;
        settings?: Partial<Record<keyof SystemSettingsForm, { value: string }>>;
      };
      if (!res.ok) throw new Error(data.error || "恢復預設 Logo 失敗");
      setSystemSettings((prev) => ({ ...prev, site_logo_url: "" }));
      setLogoPreviewUrl("");
      try {
        const logoCtx = (window as unknown as { __daydaypetLogoUpdate?: (u: string) => void });
        if (typeof logoCtx.__daydaypetLogoUpdate === "function") {
          logoCtx.__daydaypetLogoUpdate("");
        }
      } catch {
        /* ignore */
      }
      showToast("✅ 已恢復預設 Logo", "success");
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "恢復預設 Logo 失敗";
      showToast(msg);
    } finally {
      setSavingSystemSettings(false);
    }
  };

  const saveSystemSettings = async () => {
    if (savingSystemSettings) return;
    setSavingSystemSettings(true);
    try {
      const res = await fetch("/api/admin/system-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(systemSettings),
      });
      const data = (await res.json()) as {
        error?: string;
        settings?: Record<keyof SystemSettingsForm, { value: string }>;
      };
      if (!res.ok) {
        throw new Error(data.error || "儲存系統設定失敗");
      }
      if (data.settings) {
        const nextLogoUrl =
          data.settings.site_logo_url?.value ?? systemSettings.site_logo_url;
        setSystemSettings({
          admin_whatsapp_number:
            data.settings.admin_whatsapp_number?.value ?? systemSettings.admin_whatsapp_number,
          template_admin_notification:
            data.settings.template_admin_notification?.value ?? systemSettings.template_admin_notification,
          template_citizen_approved:
            data.settings.template_citizen_approved?.value ?? systemSettings.template_citizen_approved,
          site_logo_url: nextLogoUrl,
        });
        const normalizedLogoUrl = nextLogoUrl.trim();
        setLogoPreviewUrl(normalizedLogoUrl);
        try {
          const logoCtx = (window as unknown as { __daydaypetLogoUpdate?: (u: string) => void });
          if (typeof logoCtx.__daydaypetLogoUpdate === "function") {
            logoCtx.__daydaypetLogoUpdate(normalizedLogoUrl);
          }
        } catch {
          /* ignore */
        }
      }
      showToast("✅ 系統設定已更新", "success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "儲存系統設定失敗";
      showToast(message);
    } finally {
      setSavingSystemSettings(false);
    }
  };

  const sidebarNavGroups: Array<{
    group: string;
    items: Array<{ key: typeof activeDashboardTab; label: string }>;
  }> = [
    {
      group: "SOS 尋寵",
      items: [
        { key: "board", label: "🚨 案件審批看板" },
        { key: "sos-claims", label: "🙋 認領審批" },
        { key: "sos-breeds", label: "🐾 SOS 品種管理" },
      ],
    },
    {
      group: "寵物指南與服務",
      items: [
        { key: "guide-places", label: "📍 指南地點管理" },
        { key: "submissions", label: "📬 市民地點報料與更正" },
        { key: "services", label: "🚗 保險/Call車/上門/網店" },
        { key: "staged-places", label: "🧾 數據審核控制台" },
        { key: "scraper-jobs", label: "🌐 Google Places 匯入" },
        { key: "guide-categories", label: "📖 指南分類管理" },
        { key: "facility-tags", label: "🏷️ 設施標籤管理" },
      ],
    },
    {
      group: "商戶與社群",
      items: [
        { key: "merchants", label: "🏪 商戶入駐・認領與轉手" },
        { key: "products", label: "🛍️ 市集商品與優惠券" },
        { key: "adoptions", label: "❤️ 領養審批與發佈" },
        { key: "secondhand", label: "♻️ 二手市集審批" },
        { key: "pm-reports", label: "🚩 訊息舉報處理" },
      ],
    },
    {
      group: "系統設定",
      items: [
        { key: "system", label: "⚙️ 系統與通訊設定" },
      ],
    },
  ];
  const sidebarNavItems = sidebarNavGroups.flatMap((g) => g.items);
  const activeNavGroup = sidebarNavGroups.find((g) => g.items.some((i) => i.key === activeDashboardTab));
  const activeNavItem = sidebarNavItems.find((n) => n.key === activeDashboardTab);

  return (
    <div className="min-h-[100svh] bg-slate-50">
      <AdminSosApprovedShareModal
        pet={approvedSharePet}
        onClose={() => setApprovedSharePet(null)}
      />
      <AppToast message={toastMessage} tone={toastTone} onClose={() => setToastMessage(null)} />

      <div className="flex min-h-[100svh] w-full">
        {/* Desktop Sidebar (md+ only) */}
        <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:border-r md:border-slate-200/90 md:bg-white md:sticky md:top-16 md:h-[calc(100svh-4rem)]">
          <div className="px-4 py-4 border-b border-slate-100">
            <div className="text-base font-black tracking-tight text-slate-900">🐾 日日寵管理後台</div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
              內容審批・地圖管理・商戶系統
            </div>
          </div>
          <nav className="flex-1 px-3 py-2 space-y-3 overflow-y-auto">
            {sidebarNavGroups.map((section) => (
              <div key={section.group}>
                <div className="px-3 pb-1 text-[11px] font-extrabold tracking-wider text-slate-400">
                  {section.group}
                </div>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = activeDashboardTab === item.key;
                    const badgeCount =
                      item.key === "sos-claims"
                        ? pendingSosClaimsCount
                        : item.key === "adoptions"
                          ? pendingAdoptionsCount
                          : 0;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setActiveDashboardTab(item.key)}
                        className={[
                          "flex w-full items-center justify-between gap-2 text-left rounded-xl px-3 py-2 text-[13px] font-bold transition",
                          active
                            ? "bg-slate-900 text-white shadow-sm"
                            : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900",
                        ].join(" ")}
                      >
                        <span className="truncate">{item.label}</span>
                        {badgeCount > 0 ? (
                          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-black text-white">
                            {badgeCount}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        {/* Mobile Sidebar Drawer */}
        {mobileSidebarOpen ? (
          <div className="fixed inset-0 z-[1500] md:hidden">
            <div
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <div className="relative w-[280px] max-w-[85vw] h-full bg-white shadow-2xl flex flex-col animate-in slide-in-from-left duration-200">
              <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-base font-black text-slate-900">🐾 日日寵管理後台</div>
                  <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
                    內容審批・地圖管理・商戶系統
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-label="關閉側邊選單"
                  className="p-2 text-gray-500 hover:text-gray-800 transition-colors rounded-xl hover:bg-slate-100"
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
              <nav className="flex-1 px-3 py-3 space-y-3 overflow-y-auto">
                {sidebarNavGroups.map((section) => (
                  <div key={section.group}>
                    <div className="px-3 pb-1 text-[11px] font-extrabold tracking-wider text-slate-400">
                      {section.group}
                    </div>
                    <div className="space-y-0.5">
                      {section.items.map((item) => {
                        const active = activeDashboardTab === item.key;
                        const badgeCount = item.key === "sos-claims" ? pendingSosClaimsCount : 0;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              setActiveDashboardTab(item.key);
                              setMobileSidebarOpen(false);
                            }}
                            className={[
                              "flex w-full items-center justify-between gap-2 text-left rounded-xl px-3 py-2.5 text-sm font-bold transition",
                              active
                                ? "bg-slate-900 text-white shadow-sm"
                                : "text-slate-700 hover:bg-slate-100",
                            ].join(" ")}
                          >
                            <span className="truncate">{item.label}</span>
                            {badgeCount > 0 ? (
                              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-black text-white">
                                {badgeCount}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>
            </div>
          </div>
        ) : null}

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0 w-full">
          {/* Top Header Bar */}
          <header className="sticky top-16 z-[60] border-b border-slate-200/80 bg-white/95 backdrop-blur">
            <div className="w-full h-12 px-4 md:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="開啟側邊選單"
                  className="md:hidden p-2 -ml-1 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12h18" />
                    <path d="M3 6h18" />
                    <path d="M3 18h18" />
                  </svg>
                </button>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-400 truncate">
                  <span className="hidden sm:inline">{activeNavGroup?.group}</span>
                  <span className="hidden sm:inline">/</span>
                  <span className="text-sm font-black text-slate-900 truncate">{activeNavItem?.label || "管理後台"}</span>
                </div>
              </div>
            </div>
          </header>

          {/* Main Body */}
          <main className="w-full space-y-6 p-4 md:p-6">
        <div
          className={[
            activeDashboardTab === "board"
              ? showManualEntryForm
                ? ""
                : "hidden"
              : "",
          ].join(" ")}
        >
          {activeDashboardTab === "system" ? (
            <div className="mb-4">
              <AdminBackupPanel />
            </div>
          ) : null}

          <div
            className={[
              activeDashboardTab === "system" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">🖼️ 網站 Logo 設定</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  上傳自訂 Logo，全站 Header（SOS 地圖與寵物指南頁）會自動同步更新。
                  支援 PNG / JPG / SVG / WEBP，建議解析度 512×512 以上。
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.refresh()}
                className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900"
              >
                重新整理
              </button>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-[1fr_auto] md:items-start">
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-sm font-bold text-slate-700">圖片上傳</div>
                  <label className="flex">
                    <span
                      className={[
                        "inline-flex cursor-pointer items-center gap-2 rounded-2xl px-5 py-3 text-sm font-black text-white transition",
                        uploadingLogo ? "cursor-not-allowed bg-slate-400" : "bg-slate-900 hover:bg-slate-800",
                      ].join(" ")}
                    >
                      <span>📤</span>
                      <span>{uploadingLogo ? "上傳中…" : "選擇圖片並上傳"}</span>
                      <input
                        type="file"
                        className="hidden"
                        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                        disabled={uploadingLogo}
                        onChange={(e) => void handleLogoFileSelect(e.target.files ?? undefined)}
                      />
                    </span>
                  </label>
                  <div className="mt-2 text-[11px] font-semibold text-slate-500">
                    允許格式：PNG、JPG、SVG、WEBP；單一檔案上限 5MB。
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveLogoOnly()}
                    disabled={savingSystemSettings || uploadingLogo || loadingSystemSettings}
                    className={[
                      "rounded-2xl px-5 py-3 text-sm font-black text-white transition",
                      savingSystemSettings || uploadingLogo || loadingSystemSettings
                        ? "cursor-not-allowed bg-slate-400"
                        : "bg-emerald-600 hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    💾 {savingSystemSettings ? "儲存中…" : "儲存 Logo"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResetLogoToDefault()}
                    disabled={savingSystemSettings || uploadingLogo || loadingSystemSettings}
                    className={[
                      "rounded-2xl px-5 py-3 text-sm font-black transition ring-1",
                      savingSystemSettings || uploadingLogo || loadingSystemSettings
                        ? "cursor-not-allowed bg-slate-100 text-slate-400 ring-slate-200"
                        : "bg-white text-slate-900 ring-slate-200 hover:bg-slate-50",
                    ].join(" ")}
                  >
                    ↺ 恢復預設 Logo
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-2 text-sm font-bold text-slate-700">即時預覽（Live Preview）</div>
                <div className="flex w-[440px] flex-col gap-5 rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200">
                  <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                    <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      手機 Header · 雙行精緻（Row1 Logo h-12 + 🔔/D 兩端對齊；Row2 SOS+指南 pill 按鈕居中）
                    </div>
                    <div className="flex flex-col w-full px-3 py-2 bg-white border-b border-gray-100 gap-2">
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center justify-start">
                          <div className="relative flex shrink-0 items-center justify-center overflow-visible">
                            <img
                              src={logoPreviewUrl || systemSettings.site_logo_url || "/logo.png"}
                              alt="日日寵"
                              className="h-12 w-auto object-contain"
                              onError={(event) => {
                                event.currentTarget.style.display = "none";
                              }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-9 w-9 rounded-2xl bg-slate-100 ring-1 ring-slate-200" />
                          <div className="h-9 w-9 rounded-2xl bg-slate-900 ring-1 ring-slate-900/10" />
                        </div>
                      </div>
                      <div className="flex items-center justify-center gap-2 w-full">
                        <div className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-red-600 px-3 py-1.5 text-center text-xs font-medium text-white shadow-sm">
                          🚨 SOS 尋寵地圖
                        </div>
                        <div className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-3 py-1.5 text-center text-xs font-medium text-slate-700 ring-1 ring-slate-200 shadow-sm">
                          🐾 香港寵物指南
                        </div>
                      </div>
                    </div>
                    <div className="relative h-16 bg-gradient-to-br from-sky-100 via-emerald-50 to-amber-50" />
                  </div>

                  <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                    <div className="px-6 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      桌面 Header · 單列三欄（h-28 左 Logo h-24 · 中 SOS+指南 absolute 居中 · 右 🔔/👤 gap-3）
                    </div>
                    <div className="hidden md:flex items-center justify-between w-full h-28 px-6 bg-white border-b border-gray-100 relative">
                      <div className="flex items-center justify-start">
                        <div className="relative flex shrink-0 items-center justify-center overflow-visible">
                          <img
                            src={logoPreviewUrl || systemSettings.site_logo_url || "/logo.png"}
                            alt="日日寵"
                            className="h-24 w-auto object-contain"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        </div>
                      </div>
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-3 z-10">
                        <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
                          <div className="rounded-2xl bg-red-600 px-4 py-2.5 text-center text-sm font-black text-white shadow">🚨 SOS 尋寵地圖</div>
                          <div className="rounded-2xl px-4 py-2.5 text-center text-sm font-black text-slate-700">🐾 香港寵物指南</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-[160px] rounded-2xl bg-slate-100 px-3 ring-1 ring-slate-200" />
                        <div className="h-10 w-[120px] rounded-2xl bg-slate-100 px-2.5 ring-1 ring-slate-200" />
                      </div>
                    </div>
                    <div className="relative h-24 bg-gradient-to-br from-sky-100 via-emerald-50 to-amber-50" />
                  </div>

                  <div className="text-[11px] font-semibold text-slate-500">
                    {(logoPreviewUrl || systemSettings.site_logo_url)
                      ? "手機：獨立 flex md:hidden（Row1 Logo h-12 對齊 🔔/D gap-2；Row2 pill 按鈕居中 gap-2）｜桌面：獨立 hidden md:flex（h-28 justify-between + h-24 Logo + absolute居中按鈕 + 右 gap-3 功能列）"
                      : "手機：獨立 flex md:hidden（Row1 Logo h-12 對齊 🔔/D gap-2；Row2 pill 按鈕居中 gap-2）｜桌面：獨立 hidden md:flex（h-28 justify-between + h-24 Logo + absolute居中按鈕 + 右 gap-3 功能列）"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            className={[
              activeDashboardTab === "system" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">⚙️ 系統參數與通知設定</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  直接修改管理員號碼與 WhatsApp 通知範本，儲存後即時寫入 Supabase。
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.refresh()}
                className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900"
              >
                重新整理
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <label className="block">
                <div className="text-sm font-bold text-slate-700">管理員 WhatsApp 號碼</div>
                <input
                  value={systemSettings.admin_whatsapp_number}
                  onChange={(e) =>
                    setSystemSettings((prev) => ({ ...prev, admin_whatsapp_number: e.target.value }))
                  }
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  placeholder="85293597785"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-bold text-slate-700">管理員通知範本</div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    可用變數：`${"{pet_name}"}` `${"{description}"}` `${"{admin_url}"}`
                  </div>
                </div>
                <textarea
                  value={systemSettings.template_admin_notification}
                  onChange={(e) =>
                    setSystemSettings((prev) => ({
                      ...prev,
                      template_admin_notification: e.target.value,
                    }))
                  }
                  rows={5}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-bold text-slate-700">市民上架通知範本</div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    可用變數：`${"{pet_name}"}` `${"{pet_url}"}`
                  </div>
                </div>
                <textarea
                  value={systemSettings.template_citizen_approved}
                  onChange={(e) =>
                    setSystemSettings((prev) => ({
                      ...prev,
                      template_citizen_approved: e.target.value,
                    }))
                  }
                  rows={5}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                />
              </label>

              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-500">
                  {loadingSystemSettings ? "讀取系統設定中…" : "修改後會立即影響後續 WhatsApp 通知內容。"}
                </div>
                <button
                  type="button"
                  onClick={saveSystemSettings}
                  disabled={savingSystemSettings || loadingSystemSettings}
                  className={[
                    "rounded-2xl px-5 py-3 text-sm font-black text-white transition",
                    savingSystemSettings || loadingSystemSettings
                      ? "cursor-not-allowed bg-slate-400"
                      : "bg-slate-900 hover:bg-slate-800",
                  ].join(" ")}
                >
                  {savingSystemSettings ? "儲存中…" : "儲存設定"}
                </button>
              </div>
            </div>
          </div>

          <div
            className={[
              activeDashboardTab === "sos-breeds" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">🐾 品種數據管理中心</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  管理 SOS 表單的貓／狗／雀鳥／其他細分品種（新增 / 刪除 / 排序）
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadPetBreeds()}
                disabled={loadingPetBreeds}
                className={[
                  "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                  loadingPetBreeds ? "opacity-70" : "",
                ].join(" ")}
              >
                重新整理
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <label className="block">
                  <div className="text-xs font-bold text-slate-600">篩選大類</div>
                  <select
                    value={petBreedsFilter}
                    onChange={(e) =>
                      setPetBreedsFilter(
                        e.target.value === "cat"
                          ? "cat"
                          : e.target.value === "dog"
                            ? "dog"
                            : e.target.value === "bird"
                              ? "bird"
                              : e.target.value === "other"
                                ? "other"
                                : "all",
                      )
                    }
                    className="mt-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  >
                    <option value="all">全部</option>
                    <option value="cat">貓</option>
                    <option value="dog">狗</option>
                    <option value="bird">雀鳥</option>
                    <option value="other">其他（兔／龜／倉鼠／爬蟲）</option>
                  </select>
                </label>

                <div className="flex flex-wrap items-end gap-2">
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">大類</div>
                    <select
                      value={petBreedForm.pet_type}
                      onChange={(e) =>
                        setPetBreedForm((prev) => ({
                          ...prev,
                          pet_type:
                            e.target.value === "cat"
                              ? "cat"
                              : e.target.value === "bird"
                                ? "bird"
                                : e.target.value === "other"
                                  ? "other"
                                  : "dog",
                        }))
                      }
                      className="mt-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    >
                      <option value="dog">狗</option>
                      <option value="cat">貓</option>
                      <option value="bird">雀鳥</option>
                      <option value="other">其他（兔／龜／倉鼠／爬蟲）</option>
                    </select>
                  </label>
                  <label className="block w-full md:w-auto">
                    <div className="text-xs font-bold text-slate-600">品種名稱</div>
                    <input
                      value={petBreedForm.breed_name}
                      onChange={(e) => setPetBreedForm((prev) => ({ ...prev, breed_name: e.target.value }))}
                      className="mt-2 w-full md:w-[240px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="例如：唐狗 / 雞尾鸚鵡"
                    />
                  </label>
                  <label className="block w-full md:w-auto">
                    <div className="text-xs font-bold text-slate-600">排序</div>
                    <input
                      value={petBreedForm.sort_order}
                      onChange={(e) => setPetBreedForm((prev) => ({ ...prev, sort_order: e.target.value }))}
                      className="mt-2 w-full md:w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      inputMode="numeric"
                      placeholder="100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void createPetBreed()}
                    disabled={addingPetBreed}
                    className={[
                      "mt-6 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm",
                      addingPetBreed ? "opacity-70" : "hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {addingPetBreed ? "新增中…" : "➕ 新增品種"}
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
                {/* Desktop Table */}
                <div className="hidden md:block">
                  <div className="grid grid-cols-[72px_150px_1fr_190px] gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                    <div>排序</div>
                    <div>大類</div>
                    <div>品種</div>
                    <div className="text-right">操作</div>
                  </div>
                  <div className="max-h-[340px] overflow-y-auto bg-white">
                    {loadingPetBreeds ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                    ) : filteredPetBreeds.length === 0 ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有品種資料</div>
                    ) : (
                      filteredPetBreeds.map((row) => {
                        const label = row.pet_type === "cat" ? "貓" : row.pet_type === "bird" ? "雀鳥" : row.pet_type === "other" ? "其他（兔／龜／倉鼠／爬蟲）" : "狗";
                        const deleting = deletingPetBreedId === row.id;
                        const editing = editingPetBreedId === row.id;
                        const saving = savingPetBreedId === row.id;
                        return (
                          <div
                            key={row.id}
                            className="grid grid-cols-[72px_150px_1fr_190px] items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm"
                          >
                            <div className="font-black text-slate-900">{row.sort_order}</div>
                            <div className="font-semibold text-slate-700">{label}</div>
                            <div>
                              {editing ? (
                                <input
                                  value={petBreedEditForm.breed_name}
                                  onChange={(e) => setPetBreedEditForm({ breed_name: e.target.value })}
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                />
                              ) : (
                                <div className="font-semibold text-slate-900">{row.breed_name}</div>
                              )}
                            </div>
                            <div className="flex justify-end gap-2">
                              {editing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void savePetBreedEdit(row)}
                                    disabled={Boolean(savingPetBreedId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      saving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                    ].join(" ")}
                                  >
                                    {saving ? "儲存中…" : "儲存"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditPetBreed}
                                    disabled={Boolean(savingPetBreedId)}
                                    className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-900 hover:bg-slate-200"
                                  >
                                    取消
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditPetBreed(row)}
                                    disabled={Boolean(deletingPetBreedId) || Boolean(savingPetBreedId)}
                                    className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                                  >
                                    ✏️ 編輯
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deletePetBreed(row)}
                                    disabled={Boolean(deletingPetBreedId) || Boolean(savingPetBreedId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      deleting ? "bg-slate-400" : "bg-red-600 hover:bg-red-700",
                                    ].join(" ")}
                                  >
                                    {deleting ? "刪除中…" : "🗑️ 刪除"}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Mobile Cards */}
                <div className="block md:hidden">
                  <div className="bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">品種列表</div>
                  <div className="space-y-2 p-3 max-h-[500px] overflow-y-auto bg-white">
                    {loadingPetBreeds ? (
                      <div className="px-3 py-3 text-sm font-semibold text-slate-500">讀取中…</div>
                    ) : filteredPetBreeds.length === 0 ? (
                      <div className="px-3 py-3 text-sm font-semibold text-slate-500">目前沒有品種資料</div>
                    ) : (
                      filteredPetBreeds.map((row) => {
                        const label = row.pet_type === "cat" ? "貓" : row.pet_type === "bird" ? "雀鳥" : row.pet_type === "other" ? "其他（兔／龜／倉鼠／爬蟲）" : "狗";
                        const deleting = deletingPetBreedId === row.id;
                        const editing = editingPetBreedId === row.id;
                        const saving = savingPetBreedId === row.id;
                        return (
                          <div
                            key={row.id}
                            className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-black text-slate-900">
                                  {editing ? (
                                    <input
                                      value={petBreedEditForm.breed_name}
                                      onChange={(e) => setPetBreedEditForm({ breed_name: e.target.value })}
                                      className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                    />
                                  ) : (
                                    row.breed_name
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  <span className="inline-flex rounded-full bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-700">
                                    {label}
                                  </span>
                                  <span className="inline-flex rounded-full bg-sky-100 px-2 py-1 text-[11px] font-black text-sky-800">
                                    排序 {row.sort_order}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {editing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void savePetBreedEdit(row)}
                                    disabled={Boolean(savingPetBreedId)}
                                    className={[
                                      "flex-1 rounded-xl px-3 py-2 text-xs font-black text-white",
                                      saving ? "bg-slate-400" : "bg-emerald-600",
                                    ].join(" ")}
                                  >
                                    {saving ? "儲存中…" : "✅ 儲存"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditPetBreed}
                                    disabled={Boolean(savingPetBreedId)}
                                    className="flex-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-900"
                                  >
                                    取消
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditPetBreed(row)}
                                    disabled={Boolean(deletingPetBreedId) || Boolean(savingPetBreedId)}
                                    className="flex-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white"
                                  >
                                    ✏️ 編輯
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deletePetBreed(row)}
                                    disabled={Boolean(deletingPetBreedId) || Boolean(savingPetBreedId)}
                                    className={[
                                      "flex-1 rounded-xl px-3 py-2 text-xs font-black text-white",
                                      deleting ? "bg-slate-400" : "bg-red-600",
                                    ].join(" ")}
                                  >
                                    {deleting ? "刪除中…" : "🗑️ 刪除"}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            className={[
              activeDashboardTab === "guide-categories" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">📖 寵物指南分類管理中心</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  動態管理前台「香港寵物指南」的大分類與子分類篩選按鈕
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refreshGuideTaxonomy()}
                disabled={loadingGuideCategories || loadingGuideSubcategories}
                className={[
                  "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                  loadingGuideCategories || loadingGuideSubcategories ? "opacity-70" : "",
                ].join(" ")}
              >
                重新整理
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="text-sm font-black text-slate-900">大分類管理</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">新增 / 刪除分類名稱、Emoji 與排序</div>

                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">Emoji</div>
                    <select
                      value={guideCategoryForm.icon}
                      onChange={(e) => setGuideCategoryForm((prev) => ({ ...prev, icon: e.target.value }))}
                      className="mt-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    >
                      {GUIDE_CATEGORY_ICON_OPTIONS.map((icon) => (
                        <option key={icon} value={icon}>
                          {icon}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">分類名稱</div>
                    <input
                      value={guideCategoryForm.name}
                      onChange={(e) => setGuideCategoryForm((prev) => ({ ...prev, name: e.target.value }))}
                      className="mt-2 w-[220px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="例如：獸醫 / 寵物美容"
                    />
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">排序</div>
                    <input
                      value={guideCategoryForm.sort_order}
                      onChange={(e) => setGuideCategoryForm((prev) => ({ ...prev, sort_order: e.target.value }))}
                      className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      inputMode="numeric"
                      placeholder="100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void createGuideCategory()}
                    disabled={addingGuideCategory}
                    className={[
                      "mt-6 rounded-2xl bg-orange-600 px-5 py-3 text-sm font-black text-white shadow-sm",
                      addingGuideCategory ? "opacity-70" : "hover:bg-orange-700",
                    ].join(" ")}
                  >
                    {addingGuideCategory ? "新增中…" : "➕ 新增大分類"}
                  </button>
                </div>

                <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                  <div className="grid grid-cols-[76px_120px_1fr_190px] gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                    <div>排序</div>
                    <div>Emoji</div>
                    <div>名稱</div>
                    <div className="text-right">操作</div>
                  </div>
                  <div className="max-h-[320px] overflow-y-auto bg-white">
                    {loadingGuideCategories ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                    ) : guideCategories.length === 0 ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有指南大分類</div>
                    ) : (
                      guideCategories.map((row) => {
                        const deleting = deletingGuideCategoryId === row.id;
                        const editing = editingGuideCategoryId === row.id;
                        const saving = savingGuideCategoryId === row.id;
                        return (
                          <div
                            key={row.id}
                            className="grid grid-cols-[76px_120px_1fr_190px] items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm"
                          >
                            <div className="font-black text-slate-900">{row.sort_order}</div>
                            <div>
                              {editing ? (
                                <select
                                  value={guideCategoryEditForm.icon}
                                  onChange={(e) =>
                                    setGuideCategoryEditForm((prev) => ({ ...prev, icon: e.target.value }))
                                  }
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                >
                                  {GUIDE_CATEGORY_ICON_OPTIONS.map((icon) => (
                                    <option key={icon} value={icon}>
                                      {icon}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <div className="text-xl">{row.icon}</div>
                              )}
                            </div>
                            <div>
                              {editing ? (
                                <input
                                  value={guideCategoryEditForm.name}
                                  onChange={(e) =>
                                    setGuideCategoryEditForm((prev) => ({ ...prev, name: e.target.value }))
                                  }
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                />
                              ) : (
                                <div className="font-semibold text-slate-900">{row.name}</div>
                              )}
                            </div>
                            <div className="flex justify-end gap-2">
                              {editing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void saveGuideCategoryEdit(row)}
                                    disabled={Boolean(savingGuideCategoryId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      saving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                    ].join(" ")}
                                  >
                                    {saving ? "儲存中…" : "儲存"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditGuideCategory}
                                    disabled={Boolean(savingGuideCategoryId)}
                                    className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-900 hover:bg-slate-200"
                                  >
                                    取消
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditGuideCategory(row)}
                                    disabled={Boolean(deletingGuideCategoryId) || Boolean(savingGuideCategoryId)}
                                    className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                                  >
                                    ✏️ 編輯
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteGuideCategory(row)}
                                    disabled={Boolean(deletingGuideCategoryId) || Boolean(savingGuideCategoryId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      deleting ? "bg-slate-400" : "bg-red-600 hover:bg-red-700",
                                    ].join(" ")}
                                  >
                                    {deleting ? "刪除中…" : "🗑️ 刪除"}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="text-sm font-black text-slate-900">子分類管理</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">先選所屬大分類，再新增 / 刪除次級篩選</div>

                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">所屬大分類</div>
                    <select
                      value={guideSubcategoryForm.category_id}
                      onChange={(e) => setGuideSubcategoryForm((prev) => ({ ...prev, category_id: e.target.value }))}
                      className="mt-2 min-w-[180px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      disabled={guideCategories.length === 0}
                    >
                      {guideCategories.length === 0 ? <option value="">請先新增大分類</option> : null}
                      {guideCategories.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.icon} {row.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">子分類名稱</div>
                    <input
                      value={guideSubcategoryForm.name}
                      onChange={(e) => setGuideSubcategoryForm((prev) => ({ ...prev, name: e.target.value }))}
                      className="mt-2 w-[220px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="例如：24小時急症 / 幼犬社交"
                    />
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">排序</div>
                    <input
                      value={guideSubcategoryForm.sort_order}
                      onChange={(e) => setGuideSubcategoryForm((prev) => ({ ...prev, sort_order: e.target.value }))}
                      className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      inputMode="numeric"
                      placeholder="100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void createGuideSubcategory()}
                    disabled={addingGuideSubcategory || guideCategories.length === 0}
                    className={[
                      "mt-6 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm",
                      addingGuideSubcategory || guideCategories.length === 0 ? "opacity-70" : "hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {addingGuideSubcategory ? "新增中…" : "➕ 新增子分類"}
                  </button>
                </div>

                <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                  <div className="grid grid-cols-[72px_1fr_1fr_190px] gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                    <div>排序</div>
                    <div>所屬分類</div>
                    <div>子分類</div>
                    <div className="text-right">操作</div>
                  </div>
                  <div className="max-h-[320px] overflow-y-auto bg-white">
                    {loadingGuideSubcategories ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                    ) : guideSubcategoriesWithCategory.length === 0 ? (
                      <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有指南子分類</div>
                    ) : (
                      guideSubcategoriesWithCategory.map((row) => {
                        const deleting = deletingGuideSubcategoryId === row.id;
                        const editing = editingGuideSubcategoryId === row.id;
                        const saving = savingGuideSubcategoryId === row.id;
                        return (
                          <div
                            key={row.id}
                            className="grid grid-cols-[72px_1fr_1fr_190px] items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm"
                          >
                            <div className="font-black text-slate-900">{row.sort_order}</div>
                            <div>
                              {editing ? (
                                <select
                                  value={guideSubcategoryEditForm.category_id}
                                  onChange={(e) =>
                                    setGuideSubcategoryEditForm((prev) => ({ ...prev, category_id: e.target.value }))
                                  }
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                >
                                  {guideCategories.map((category) => (
                                    <option key={category.id} value={category.id}>
                                      {category.icon} {category.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <div className="font-semibold text-slate-700">
                                  {row.category_icon} {row.category_name}
                                </div>
                              )}
                            </div>
                            <div>
                              {editing ? (
                                <input
                                  value={guideSubcategoryEditForm.name}
                                  onChange={(e) =>
                                    setGuideSubcategoryEditForm((prev) => ({ ...prev, name: e.target.value }))
                                  }
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                />
                              ) : (
                                <div className="font-semibold text-slate-900">{row.name}</div>
                              )}
                            </div>
                            <div className="flex justify-end gap-2">
                              {editing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void saveGuideSubcategoryEdit(row)}
                                    disabled={Boolean(savingGuideSubcategoryId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      saving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                    ].join(" ")}
                                  >
                                    {saving ? "儲存中…" : "儲存"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditGuideSubcategory}
                                    disabled={Boolean(savingGuideSubcategoryId)}
                                    className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-900 hover:bg-slate-200"
                                  >
                                    取消
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditGuideSubcategory(row)}
                                    disabled={Boolean(deletingGuideSubcategoryId) || Boolean(savingGuideSubcategoryId)}
                                    className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                                  >
                                    ✏️ 編輯
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteGuideSubcategory(row)}
                                    disabled={Boolean(deletingGuideSubcategoryId) || Boolean(savingGuideSubcategoryId)}
                                    className={[
                                      "rounded-xl px-3 py-2 text-xs font-black text-white",
                                      deleting ? "bg-slate-400" : "bg-red-600 hover:bg-red-700",
                                    ].join(" ")}
                                  >
                                    {deleting ? "刪除中…" : "🗑️ 刪除"}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            className={[
              activeDashboardTab === "facility-tags" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">🏷️ 設施標籤管理</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  動態管理「寵物公園」設施標籤（新增 / 編輯 / 隱藏），爬蟲與前台會直接讀取此配置
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadFacilityTags()}
                disabled={loadingFacilityTags}
                className={[
                  "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                  loadingFacilityTags ? "opacity-70" : "",
                ].join(" ")}
              >
                重新整理
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4">
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="text-sm font-black text-slate-900">新增標籤</div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">Icon</div>
                    <input
                      value={facilityTagForm.icon}
                      onChange={(e) => setFacilityTagForm((prev) => ({ ...prev, icon: e.target.value }))}
                      className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="🌳"
                    />
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">名稱</div>
                    <input
                      value={facilityTagForm.name}
                      onChange={(e) => setFacilityTagForm((prev) => ({ ...prev, name: e.target.value }))}
                      className="mt-2 w-[220px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="例如：設有飲水機"
                    />
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">排序</div>
                    <input
                      value={facilityTagForm.sort_order}
                      onChange={(e) => setFacilityTagForm((prev) => ({ ...prev, sort_order: e.target.value }))}
                      className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      inputMode="numeric"
                      placeholder="100"
                    />
                  </label>
                  <label className="block">
                    <div className="text-xs font-bold text-slate-600">關鍵字 (CSV)</div>
                    <input
                      value={facilityTagForm.match_keywords}
                      onChange={(e) => setFacilityTagForm((prev) => ({ ...prev, match_keywords: e.target.value }))}
                      className="mt-2 w-[340px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="例如：飲水機,water fountain"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void createFacilityTag()}
                    disabled={addingFacilityTag}
                    className={[
                      "rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm",
                      addingFacilityTag ? "opacity-70" : "hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {addingFacilityTag ? "新增中…" : "➕ 新增標籤"}
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
                <div className="grid grid-cols-[84px_70px_1fr_1.5fr_90px_220px] gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                  <div>排序</div>
                  <div>Icon</div>
                  <div>名稱</div>
                  <div>關鍵字</div>
                  <div>狀態</div>
                  <div className="text-right">操作</div>
                </div>
                <div className="max-h-[420px] overflow-y-auto bg-white">
                  {loadingFacilityTags ? (
                    <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                  ) : facilityTags.length === 0 ? (
                    <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有標籤資料</div>
                  ) : (
                    facilityTags.map((row) => {
                      const editing = editingFacilityTagId === row.id;
                      const deleting = deletingFacilityTagId === row.id;
                      const saving = savingFacilityTagId === row.id;
                      const statusLabel = row.is_active ? "啟用" : "隱藏";
                      const keywords = Array.isArray(row.match_keywords) ? row.match_keywords.join(", ") : "";
                      return (
                        <div
                          key={row.id}
                          className="grid grid-cols-[84px_70px_1fr_1.5fr_90px_220px] items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm"
                        >
                          <div className="font-black text-slate-900">{row.sort_order}</div>
                          <div className="text-lg">{row.icon || "🏷️"}</div>
                          <div>
                            {editing ? (
                              <input
                                value={facilityTagEditForm.name}
                                onChange={(e) => setFacilityTagEditForm((prev) => ({ ...prev, name: e.target.value }))}
                                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                              />
                            ) : (
                              <div className="font-semibold text-slate-900">{row.name}</div>
                            )}
                            {row.legacy_key ? (
                              <div className="mt-1 text-xs font-semibold text-slate-400">legacy: {row.legacy_key}</div>
                            ) : null}
                          </div>
                          <div>
                            {editing ? (
                              <input
                                value={facilityTagEditForm.match_keywords}
                                onChange={(e) =>
                                  setFacilityTagEditForm((prev) => ({ ...prev, match_keywords: e.target.value }))
                                }
                                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                placeholder="飲水機,water fountain"
                              />
                            ) : (
                              <div className="text-sm font-semibold text-slate-700">{keywords || "—"}</div>
                            )}
                          </div>
                          <div>
                            {editing ? (
                              <label className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={facilityTagEditForm.is_active}
                                  onChange={(e) =>
                                    setFacilityTagEditForm((prev) => ({ ...prev, is_active: e.target.checked }))
                                  }
                                  className="h-4 w-4"
                                />
                                <span className="text-xs font-black text-slate-700">啟用</span>
                              </label>
                            ) : (
                              <div className={row.is_active ? "text-xs font-black text-emerald-700" : "text-xs font-black text-slate-400"}>
                                {statusLabel}
                              </div>
                            )}
                          </div>
                          <div className="flex justify-end gap-2">
                            {editing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void saveFacilityTagEdit(row)}
                                  disabled={Boolean(savingFacilityTagId)}
                                  className={[
                                    "rounded-xl px-3 py-2 text-xs font-black text-white",
                                    saving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                  ].join(" ")}
                                >
                                  {saving ? "儲存中…" : "儲存"}
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditFacilityTag}
                                  disabled={Boolean(savingFacilityTagId)}
                                  className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-900 hover:bg-slate-200"
                                >
                                  取消
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEditFacilityTag(row)}
                                  disabled={Boolean(deletingFacilityTagId) || Boolean(savingFacilityTagId)}
                                  className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                                >
                                  ✏️ 編輯
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void hideFacilityTag(row)}
                                  disabled={!row.is_active || Boolean(deletingFacilityTagId) || Boolean(savingFacilityTagId)}
                                  title={!row.is_active ? "此標籤目前已隱藏，如需重新啟用請按「✏️ 編輯」" : ""}
                                  className={[
                                    "rounded-xl px-3 py-2 text-xs font-black text-white",
                                    !row.is_active || deleting ? "cursor-not-allowed bg-slate-300 text-slate-500" : "bg-red-600 hover:bg-red-700",
                                  ].join(" ")}
                                >
                                  {deleting ? "處理中…" : row.is_active ? "🙈 隱藏" : "已隱藏"}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          <div
            className={[
              activeDashboardTab === "staged-places" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">🧾 數據審核控制台</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  所有外部匯入/爬取資料先進 待審批地點暫存表，人工審核後才可入庫 guide_places
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void loadStagedPlaces()}
                  disabled={loadingStagedPlaces}
                  className={[
                    "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                    loadingStagedPlaces ? "opacity-70" : "",
                  ].join(" ")}
                >
                  重新整理
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <label className="block w-full lg:max-w-[420px]">
                  <div className="text-xs font-bold text-slate-600">搜尋</div>
                  <input
                    value={stagedPlaceSearchInput}
                    onChange={(e) => setStagedPlaceSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void applyStagedPlaceSearch();
                    }}
                    placeholder="輸入地點名稱或地區（例如：西貢區 / 公園）"
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-600">
                    共 <span className="font-black text-slate-900">{stagedPlaceTotal}</span> 筆
                    <span className="ml-2 text-xs font-semibold text-slate-500">
                      第 {stagedPlacePage} / {stagedPlaceTotalPages} 頁
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void applyStagedPlaceSearch()}
                      disabled={loadingStagedPlaces}
                      className={[
                        "rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white",
                        loadingStagedPlaces ? "opacity-50" : "hover:bg-slate-800",
                      ].join(" ")}
                    >
                      搜尋
                    </button>
                    <button
                      type="button"
                      onClick={() => void goToStagedPlacePage(stagedPlacePage - 1)}
                      disabled={loadingStagedPlaces || stagedPlacePage <= 1}
                      className={[
                        "rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-800 ring-1 ring-slate-200",
                        loadingStagedPlaces || stagedPlacePage <= 1 ? "opacity-50" : "hover:bg-slate-100",
                      ].join(" ")}
                    >
                      上一頁
                    </button>
                    <button
                      type="button"
                      onClick={() => void goToStagedPlacePage(stagedPlacePage + 1)}
                      disabled={loadingStagedPlaces || stagedPlacePage >= stagedPlaceTotalPages}
                      className={[
                        "rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-800 ring-1 ring-slate-200",
                        loadingStagedPlaces || stagedPlacePage >= stagedPlaceTotalPages ? "opacity-50" : "hover:bg-slate-100",
                      ].join(" ")}
                    >
                      下一頁
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {stagedPlaces.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-black text-slate-700">
                    <input
                      type="checkbox"
                      checked={allCurrentStagedSelected}
                      onChange={toggleSelectAllStagedPlaces}
                      disabled={Boolean(batchProcessingStaged)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>全選本頁（{stagedPlaces.length} 筆）</span>
                  </label>
                  <span className="text-xs font-bold text-slate-500">
                    已選取 <span className="font-black text-slate-900">{selectedStagedPlaceIds.length}</span> 筆
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void batchApproveStagedPlaces()}
                    disabled={selectedStagedPlaceIds.length === 0 || Boolean(batchProcessingStaged)}
                    className={[
                      "rounded-xl px-3.5 py-2 text-xs font-black text-white shadow-sm",
                      selectedStagedPlaceIds.length === 0 || batchProcessingStaged
                        ? "cursor-not-allowed bg-slate-300"
                        : "bg-emerald-600 hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {batchProcessingStaged === "approve"
                      ? "批量入庫中…"
                      : "✅ 批量入庫 (" + selectedStagedPlaceIds.length + ")"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void batchDeleteStagedPlaces()}
                    disabled={selectedStagedPlaceIds.length === 0 || Boolean(batchProcessingStaged)}
                    className={[
                      "rounded-xl px-3.5 py-2 text-xs font-black text-white shadow-sm",
                      selectedStagedPlaceIds.length === 0 || batchProcessingStaged
                        ? "cursor-not-allowed bg-slate-300"
                        : "bg-red-600 hover:bg-red-700",
                    ].join(" ")}
                  >
                    {batchProcessingStaged === "delete"
                      ? "批量刪除中…"
                      : "🗑️ 批量刪除 (" + selectedStagedPlaceIds.length + ")"}
                  </button>
                  {selectedStagedPlaceIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSelectedStagedPlaceIds([])}
                      disabled={Boolean(batchProcessingStaged)}
                      className="rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      取消選取
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="mt-5 overflow-hidden rounded-2xl ring-1 ring-slate-200">
              <div className="grid grid-cols-[36px_1.1fr_1fr_1.2fr_0.8fr_1fr_260px] items-center gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                <div>
                  <input
                    type="checkbox"
                    aria-label="全選本頁待審核資料"
                    checked={allCurrentStagedSelected}
                    onChange={toggleSelectAllStagedPlaces}
                    disabled={stagedPlaces.length === 0 || Boolean(batchProcessingStaged)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                </div>
                <div>大分類</div>
                <div>子分類</div>
                <div>地點名稱</div>
                <div>地區</div>
                <div>設施標籤</div>
                <div className="text-right">操作</div>
              </div>
              <div className="max-h-[620px] overflow-y-auto bg-white">
                {loadingStagedPlaces ? (
                  <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                ) : stagedPlaces.length === 0 ? (
                  <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有待審核資料</div>
                ) : (
                  stagedPlaces.map((row) => {
                    const category = guideCategories.find((item) => item.id === row.category_id);
                    const rowSubcategoryLabels = normalizeGuideSubcategoryIds(
                      row.subcategory_ids?.length ? row.subcategory_ids : [row.subcategory_id],
                    )
                      .map((id) => guideSubcategories.find((item) => item.id === id)?.name ?? null)
                      .filter(Boolean) as string[];
                    const editing = editingStagedPlaceId === row.id;
                    const editingCategory =
                      guideCategories.find((item) => item.id === stagedPlaceEditForm.category_id) ?? null;
                    const showVetMeta = Boolean(editing && editingCategory?.name.includes("獸醫"));
                    const approving = approvingStagedPlaceId === row.id;
                    const rejecting = rejectingStagedPlaceId === row.id;
                    const saving = savingStagedPlaceId === row.id;
                    const features = [
                      row.has_grass ? "草地" : null,
                      row.has_wash_station ? "清洗區" : null,
                      row.has_fencing ? "圍欄" : null,
                      row.has_parking ? "車位" : null,
                    ].filter(Boolean);

                    return (
                      <div key={row.id} className="border-t border-slate-100">
                        <div
                          className={[
                            "grid grid-cols-[36px_1.1fr_1fr_1.2fr_0.8fr_1fr_260px] items-center gap-2 px-4 py-3 text-sm transition-colors",
                            selectedStagedPlaceIds.includes(row.id) ? "bg-emerald-50/60" : "",
                          ].join(" ")}
                        >
                          <div>
                            <input
                              type="checkbox"
                              aria-label={`選取 ${row.name}`}
                              checked={selectedStagedPlaceIds.includes(row.id)}
                              onChange={() => toggleSelectStagedPlace(row.id)}
                              disabled={Boolean(batchProcessingStaged)}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                          </div>
                          <div className="font-semibold text-slate-700">
                            {category ? `${category.icon} ${category.name}` : "未分類"}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {rowSubcategoryLabels.length > 0 ? (
                              rowSubcategoryLabels.map((label) => (
                                <span
                                  key={`${row.id}-${label}`}
                                  className="rounded-full bg-sky-50 px-2 py-1 text-[11px] font-black text-sky-700"
                                >
                                  {label}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">未分類</span>
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">{row.name}</div>
                            <div className="mt-1 text-xs font-semibold text-slate-500">{row.address}</div>
                            <div className="mt-1 text-[11px] font-semibold text-slate-400">
                              來源：{row.source} · 建立：{formatHongKongDateTime(row.created_at)}
                            </div>
                          </div>
                          <div className="font-semibold text-slate-700">{row.district}</div>
                          <div className="flex flex-wrap gap-1">
                            {features.length > 0 ? (
                              features.map((feature) => (
                                <span
                                  key={`${row.id}-${feature}`}
                                  className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-700"
                                >
                                  {feature}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">未設標籤</span>
                            )}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => void approveStagedPlace(row)}
                              disabled={editing || approving || rejecting || saving}
                              className={[
                                "rounded-xl px-3 py-2 text-xs font-black text-white",
                                approving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                              ].join(" ")}
                            >
                              {approving ? "入庫中…" : "✅ 入庫"}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditStagedPlace(row)}
                              disabled={approving || rejecting || saving}
                              className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                            >
                              ✏️ 編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => void rejectStagedPlace(row)}
                              disabled={approving || rejecting || saving}
                              className={[
                                "rounded-xl px-3 py-2 text-xs font-black text-white",
                                rejecting ? "bg-slate-400" : "bg-red-600 hover:bg-red-700",
                              ].join(" ")}
                            >
                              {rejecting ? "處理中…" : "🗑️ 拒絕"}
                            </button>
                          </div>
                        </div>

                        {editing ? (
                          <div className="bg-slate-50 px-4 pb-4 pt-2">
                            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 xl:grid-cols-2">
                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">大分類</div>
                                <select
                                  value={stagedPlaceEditForm.category_id}
                                  onChange={(e) =>
                                    setStagedPlaceEditForm((prev) => ({
                                      ...prev,
                                      category_id: e.target.value,
                                      subcategory_ids: [],
                                    }))
                                  }
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                >
                                  {guideCategories.map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.icon} {item.name}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">子分類</div>
                                <div className="mt-2 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                                  {stagedPlaceEditSubcategoryOptions.length === 0 ? (
                                    <span className="text-xs font-semibold text-slate-400">請先選擇可用子分類</span>
                                  ) : (
                                    stagedPlaceEditSubcategoryOptions.map((item) => {
                                      const checked = stagedPlaceEditForm.subcategory_ids.includes(item.id);
                                      return (
                                        <button
                                          key={item.id}
                                          type="button"
                                          onClick={() => toggleStagedPlaceEditSubcategory(item.id)}
                                          className={[
                                            "rounded-full px-3 py-2 text-xs font-black ring-1 transition",
                                            checked
                                              ? "bg-emerald-600 text-white ring-emerald-600"
                                              : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
                                          ].join(" ")}
                                        >
                                          {checked ? "✓ " : ""}{item.name}
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              </label>

                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">地點名稱</div>
                                <input
                                  value={stagedPlaceEditForm.name}
                                  onChange={(e) => setStagedPlaceEditForm((prev) => ({ ...prev, name: e.target.value }))}
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                />
                              </label>

                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">地區</div>
                                <select
                                  value={stagedPlaceEditForm.district}
                                  onChange={(e) => setStagedPlaceEditForm((prev) => ({ ...prev, district: e.target.value }))}
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                >
                                  {GUIDE_PLACE_DISTRICTS.map((d) => (
                                    <option key={d} value={d}>
                                      {d}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="block xl:col-span-2">
                                <div className="text-xs font-bold text-slate-600">詳細地址</div>
                                <input
                                  value={stagedPlaceEditForm.address}
                                  onChange={(e) => setStagedPlaceEditForm((prev) => ({ ...prev, address: e.target.value }))}
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                />
                              </label>

                              <div className="xl:col-span-2 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={handleStagedPlaceEditFormUseCurrentLocation}
                                  disabled={locatingStagedPlaceEditForm}
                                  className={[
                                    "rounded-2xl px-4 py-3 text-sm font-black text-white",
                                    locatingStagedPlaceEditForm ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                  ].join(" ")}
                                >
                                  {locatingStagedPlaceEditForm ? "定位中…" : "📍 獲取目前手機定位"}
                                </button>
                                <div className="flex items-center text-xs font-semibold leading-relaxed text-slate-500">
                                  可用地圖落針或直接讀取定位，自動填入下方經緯度。
                                </div>
                              </div>

                              <div className="xl:col-span-2 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                                <AdminMiniMap
                                  center={safeStagedPlaceEditFormMapCenter}
                                  zoom={stagedPlaceEditFormMapFocus?.zoom ?? 13}
                                  focusCenter={stagedPlaceEditFormMapFocus?.center ?? null}
                                  focusZoom={stagedPlaceEditFormMapFocus?.zoom}
                                  pickEnabled
                                  onPick={handleStagedPlaceEditFormMapPick}
                                  markerPosition={stagedPlaceEditFormMarkerPosition}
                                  markerIcon={editMarkerIcon}
                                  className="h-56 w-full"
                                />
                              </div>

                              <div className="xl:col-span-2">
                                <div className="text-xs font-bold text-slate-600">地址搜尋</div>
                                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                  <input
                                    value={stagedPlaceEditFormAddressSearchQuery}
                                    onChange={(e) => setStagedPlaceEditFormAddressSearchQuery(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key !== "Enter") return;
                                      e.preventDefault();
                                      void handleStagedPlaceEditFormAddressSearch();
                                    }}
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                    placeholder="輸入地址並搜尋定位"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleStagedPlaceEditFormAddressSearch()}
                                    disabled={searchingStagedPlaceEditFormAddress}
                                    className={[
                                      "rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-white sm:min-w-[96px]",
                                      searchingStagedPlaceEditFormAddress ? "opacity-70" : "hover:bg-amber-600",
                                    ].join(" ")}
                                  >
                                    {searchingStagedPlaceEditFormAddress ? "搜尋中…" : "搜尋"}
                                  </button>
                                </div>
                              </div>

                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">緯度</div>
                                <input
                                  value={stagedPlaceEditForm.latitude}
                                  onChange={(e) => setStagedPlaceEditForm((prev) => ({ ...prev, latitude: e.target.value }))}
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                  placeholder="例如：22.3"
                                />
                              </label>

                              <label className="block">
                                <div className="text-xs font-bold text-slate-600">經度</div>
                                <input
                                  value={stagedPlaceEditForm.longitude}
                                  onChange={(e) => setStagedPlaceEditForm((prev) => ({ ...prev, longitude: e.target.value }))}
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                  placeholder="例如：114.1"
                                />
                              </label>

                              <label className="block xl:col-span-2">
                                <div className="text-xs font-bold text-slate-600">營業/開放時間</div>
                                <input
                                  value={stagedPlaceEditForm.opening_hours}
                                  onChange={(e) =>
                                    setStagedPlaceEditForm((prev) => ({ ...prev, opening_hours: e.target.value }))
                                  }
                                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                  placeholder="例如：每日 07:00-23:00"
                                />
                              </label>

                              <div className="block xl:col-span-2">
                                <div className="text-xs font-bold text-slate-600">地點相片</div>
                                <label
                                  className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-300 hover:bg-emerald-50"
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    void handleStagedPlaceEditImageUpload(e.dataTransfer.files);
                                  }}
                                >
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => void handleStagedPlaceEditImageUpload(e.target.files ?? undefined)}
                                  />
                                  <div className="text-2xl">🖼️</div>
                                  <div className="mt-2 text-sm font-black text-slate-900">
                                    {uploadingStagedPlaceImage ? "相片上傳中…" : "拖放多張圖片到此處，或點擊多選上傳"}
                                  </div>
                                  <div className="mt-1 text-xs font-semibold text-slate-500">
                                    支援 JPG / PNG / WEBP，最多 5MB
                                  </div>
                                </label>

                                {stagedPlaceEditForm.image_urls.length > 0 ? (
                                  <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                                    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                                      {stagedPlaceEditForm.image_urls.map((url, index) => (
                                        <div key={`${url}-${index}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                                          <img src={url} alt={`待審核地點預覽 ${index + 1}`} className="aspect-[4/3] w-full object-cover" />
                                          <div className="flex items-center justify-between gap-2 px-3 py-2">
                                            <div className="text-[11px] font-black text-slate-500">{index === 0 ? "封面" : `第 ${index + 1} 張`}</div>
                                            <button
                                              type="button"
                                              onClick={() => removeStagedPlaceEditFormImageAt(index)}
                                              className="rounded-xl bg-rose-100 px-2 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-200"
                                            >
                                              刪除
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}

                                <label className="mt-3 block">
                                  <div className="text-xs font-bold text-slate-600">圖片 URL（可手動貼上多條）</div>
                                  <textarea
                                    value={stagedPlaceEditForm.image_urls.join("\n")}
                                    onChange={(e) =>
                                      setStagedPlaceEditForm((prev) => {
                                        const image_urls = normalizeImageUrlList(e.target.value);
                                        return { ...prev, image_urls, image_url: getPrimaryImageUrl(image_urls) };
                                      })
                                    }
                                    rows={4}
                                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                    placeholder={"https://example.com/1.jpg\nhttps://example.com/2.jpg"}
                                  />
                                </label>
                              </div>

                              {showVetMeta ? (
                                <div className="xl:col-span-2 rounded-2xl border border-rose-200 bg-rose-50 p-4">
                                  <div className="text-sm font-black text-slate-900">🩺 獸醫專屬欄位</div>
                                  <div className="mt-1 text-xs font-semibold text-slate-500">
                                    先由管理員補齊基本資訊，服務細節後續可由商戶認領自行完善
                                  </div>

                                  <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
                                    <label className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900">
                                      <input
                                        type="checkbox"
                                        checked={stagedPlaceVetMetaForm.is_24h_emergency}
                                        onChange={(e) =>
                                          setStagedPlaceVetMetaForm((prev) => ({
                                            ...prev,
                                            is_24h_emergency: e.target.checked,
                                          }))
                                        }
                                        className="h-4 w-4 rounded border-slate-300"
                                      />
                                      <span>24 小時急症</span>
                                    </label>

                                    <label className="block">
                                      <div className="text-xs font-bold text-slate-600">預約連結 (booking_url)</div>
                                      <input
                                        value={stagedPlaceVetMetaForm.booking_url}
                                        onChange={(e) =>
                                          setStagedPlaceVetMetaForm((prev) => ({ ...prev, booking_url: e.target.value }))
                                        }
                                        className="mt-2 w-full rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                        placeholder="https://..."
                                      />
                                    </label>

                                    <label className="block xl:col-span-2">
                                      <div className="text-xs font-bold text-slate-600">專科服務 (用逗號分隔)</div>
                                      <input
                                        value={stagedPlaceVetMetaForm.specialist_services}
                                        onChange={(e) =>
                                          setStagedPlaceVetMetaForm((prev) => ({
                                            ...prev,
                                            specialist_services: e.target.value,
                                          }))
                                        }
                                        className="mt-2 w-full rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                        placeholder="例如：內科, 外科, 牙科, 針灸"
                                      />
                                    </label>

                                    <label className="block xl:col-span-2">
                                      <div className="text-xs font-bold text-slate-600">支援寵物類型 (用逗號分隔)</div>
                                      <input
                                        value={stagedPlaceVetMetaForm.pet_types_supported}
                                        onChange={(e) =>
                                          setStagedPlaceVetMetaForm((prev) => ({
                                            ...prev,
                                            pet_types_supported: e.target.value,
                                          }))
                                        }
                                        className="mt-2 w-full rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                        placeholder="例如：貓, 狗, 珍禽異獸"
                                      />
                                    </label>
                                  </div>
                                </div>
                              ) : null}

                              <div className="xl:col-span-2">
                                <div className="text-xs font-bold text-slate-600">設施標籤</div>
                                <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                                  {[
                                    { key: "has_grass" as const, label: "有草地" },
                                    { key: "has_wash_station" as const, label: "清洗區" },
                                    { key: "has_fencing" as const, label: "安全圍欄" },
                                    { key: "has_parking" as const, label: "附近車位" },
                                  ].map((item) => (
                                    <label
                                      key={item.key}
                                      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={stagedPlaceEditForm[item.key]}
                                        onChange={(e) =>
                                          setStagedPlaceEditForm((prev) => ({
                                            ...prev,
                                            [item.key]: e.target.checked,
                                          }))
                                        }
                                        className="h-4 w-4 rounded border-slate-300"
                                      />
                                      <span>{item.label}</span>
                                    </label>
                                  ))}
                                </div>
                              </div>

                              <div className="xl:col-span-2 flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => void saveStagedPlaceEdit(row)}
                                  disabled={saving}
                                  className={[
                                    "rounded-2xl px-5 py-3 text-sm font-black text-white shadow-sm",
                                    saving ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                  ].join(" ")}
                                >
                                  {saving ? "儲存中…" : "儲存"}
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditStagedPlace}
                                  disabled={saving}
                                  className="rounded-2xl bg-slate-100 px-5 py-3 text-sm font-black text-slate-900 hover:bg-slate-200"
                                >
                                  取消
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <GooglePlacesImportPanel
            visible={activeDashboardTab === "scraper-jobs"}
            districts={GUIDE_PLACE_DISTRICTS}
            categories={guideCategories}
            subcategories={guideSubcategories}
            onImported={async () => {
              await loadStagedPlaces();
            }}
            onJumpToReview={async () => {
              setActiveDashboardTab("staged-places");
              await loadStagedPlaces();
            }}
            showToast={showToast}
          />

          {activeDashboardTab === "merchants" ? (
            <div className="mb-6">
              <AdminGuideSubmissionsPanel
                visible={true}
                onlyMerchantNewStores={true}
                showToast={showToast}
                onPlaceCreated={async () => {
                  await loadGuidePlaces();
                }}
              />
            </div>
          ) : null}

          <AdminMerchantPanel
            visible={activeDashboardTab === "merchants"}
            showToast={showToast}
          />

          <AdminProductsPanel
            visible={activeDashboardTab === "products"}
            showToast={showToast}
          />

          <AdminPmReportsPanel
            visible={activeDashboardTab === "pm-reports"}
            showToast={showToast}
          />

          {activeDashboardTab === "adoptions" ? (
            <AdminAdoptionsPanel
              showToast={showToast}
              onPendingCountChange={setPendingAdoptionsCount}
            />
          ) : null}

          {activeDashboardTab === "secondhand" ? (
            <AdminSecondhandPanel showToast={showToast} />
          ) : null}

          <AdminServicesPanel
            visible={activeDashboardTab === "services"}
            showToast={showToast}
          />

          <AdminGuideSubmissionsPanel
            visible={activeDashboardTab === "submissions"}
            excludeMerchantNewStores={true}
            showToast={showToast}
            onPlaceCreated={async () => {
              await loadGuidePlaces();
            }}
          />

          <div
            className={[
              activeDashboardTab === "guide-places" ? "" : "hidden",
              "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-black text-slate-900">📍 指南地點管理中心</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  管理香港寵物指南的實體地點、分類歸屬、18 區位置與設施標籤
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleImportParks()}
                  disabled={importingGuideParks}
                  className={[
                    "rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white",
                    importingGuideParks ? "opacity-70" : "hover:bg-emerald-700",
                  ].join(" ")}
                >
                  {importingGuideParks ? "匯入中…" : "🏞️ 匯入政府公園（待審核）"}
                </button>
                <button
                  type="button"
                  onClick={() => void loadGuidePlaces()}
                  disabled={loadingGuidePlaces}
                  className={[
                    "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                    loadingGuidePlaces ? "opacity-70" : "",
                  ].join(" ")}
                >
                  重新整理
                </button>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={openGuidePlaceCreateModal}
                className="rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
              >
                + 新增指南地點
              </button>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <label className="block w-full lg:max-w-[420px]">
                  <div className="text-xs font-bold text-slate-600">搜尋</div>
                  <input
                    value={guidePlaceSearchInput}
                    onChange={(e) => setGuidePlaceSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void applyGuidePlaceSearch();
                    }}
                    placeholder="輸入地點名稱或地區（例如：西貢區 / 動物醫院）"
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-600">
                    共 <span className="font-black text-slate-900">{guidePlaceTotal}</span> 筆
                    <span className="ml-2 text-xs font-semibold text-slate-500">
                      第 {guidePlacePage} / {guidePlaceTotalPages} 頁
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void applyGuidePlaceSearch()}
                      disabled={loadingGuidePlaces}
                      className={[
                        "rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white",
                        loadingGuidePlaces ? "opacity-50" : "hover:bg-slate-800",
                      ].join(" ")}
                    >
                      搜尋
                    </button>
                    <button
                      type="button"
                      onClick={() => void goToGuidePlacePage(guidePlacePage - 1)}
                      disabled={loadingGuidePlaces || guidePlacePage <= 1}
                      className={[
                        "rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-800 ring-1 ring-slate-200",
                        loadingGuidePlaces || guidePlacePage <= 1 ? "opacity-50" : "hover:bg-slate-100",
                      ].join(" ")}
                    >
                      上一頁
                    </button>
                    <button
                      type="button"
                      onClick={() => void goToGuidePlacePage(guidePlacePage + 1)}
                      disabled={loadingGuidePlaces || guidePlacePage >= guidePlaceTotalPages}
                      className={[
                        "rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-800 ring-1 ring-slate-200",
                        loadingGuidePlaces || guidePlacePage >= guidePlaceTotalPages ? "opacity-50" : "hover:bg-slate-100",
                      ].join(" ")}
                    >
                      下一頁
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 overflow-hidden rounded-2xl ring-1 ring-slate-200">
              <div className="grid grid-cols-[44px_1.1fr_1fr_1.2fr_0.8fr_1fr_190px] items-center gap-2 bg-slate-100 px-4 py-3 text-xs font-black text-slate-700">
                <div className="flex items-center justify-center">
                  <input
                    type="checkbox"
                    checked={guidePlaces.length > 0 && selectedGuidePlaceIds.length === guidePlaces.length}
                    onChange={(e) => toggleSelectAllGuidePlaces(e.target.checked)}
                    disabled={guidePlaces.length === 0}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </div>
                <div>大分類</div>
                <div>子分類</div>
                <div>地點名稱</div>
                <div>地區</div>
                <div>設施標籤</div>
                <div className="flex items-center justify-end gap-2">
                  {selectedGuidePlaceIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => void bulkDeleteGuidePlaces()}
                      disabled={bulkDeletingGuidePlaces || Boolean(deletingGuidePlaceId) || Boolean(savingGuidePlaceId)}
                      className={[
                        "rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white",
                        bulkDeletingGuidePlaces ? "opacity-70" : "hover:bg-red-700",
                      ].join(" ")}
                    >
                      {bulkDeletingGuidePlaces ? "刪除中…" : `批量刪除 (${selectedGuidePlaceIds.length})`}
                    </button>
                  ) : null}
                  <span className="text-right">操作</span>
                </div>
              </div>
              <div className="max-h-[620px] overflow-y-auto bg-white">
                {loadingGuidePlaces ? (
                  <div className="px-4 py-4 text-sm font-semibold text-slate-500">讀取中…</div>
                ) : guidePlaces.length === 0 ? (
                  <div className="px-4 py-4 text-sm font-semibold text-slate-500">目前沒有指南地點資料</div>
                ) : (
                  guidePlaces.map((row) => {
                    const category = guideCategories.find((item) => item.id === row.category_id);
                    const rowSubcategoryLabels = normalizeGuideSubcategoryIds(
                      row.subcategory_ids?.length ? row.subcategory_ids : [row.subcategory_id],
                    )
                      .map((id) => guideSubcategories.find((item) => item.id === id)?.name ?? null)
                      .filter(Boolean) as string[];
                    const editing = Boolean(editingGuidePlaceId);
                    const editingThisRow = editingGuidePlaceId === row.id;
                    const deleting = deletingGuidePlaceId === row.id;
                    const saving = savingGuidePlaceId === row.id;
                    const tagIds = Array.isArray(row.facility_tag_ids) ? row.facility_tag_ids : [];
                    const tagBadges = tagIds
                      .map((id) => guidePlaceFacilityTagMap.get(id) ?? null)
                      .filter(Boolean) as GuidePlaceFacilityTagOption[];
                    const legacyBadges = [
                      row.has_grass ? { key: "has_grass", label: "🌳 有草地" } : null,
                      row.has_wash_station ? { key: "has_wash_station", label: "🚿 清洗區" } : null,
                      row.has_fencing ? { key: "has_fencing", label: "🧱 圍欄" } : null,
                      row.has_parking ? { key: "has_parking", label: "🚗 車位" } : null,
                    ].filter(Boolean) as Array<{ key: string; label: string }>;

                    return (
                      <div key={row.id} className="border-t border-slate-100">
                        <div className="grid grid-cols-[44px_1.1fr_1fr_1.2fr_0.8fr_1fr_190px] items-center gap-2 px-4 py-3 text-sm">
                          <div className="flex items-center justify-center">
                            <input
                              type="checkbox"
                              checked={selectedGuidePlaceIdSet.has(row.id)}
                              onChange={(e) => toggleSelectGuidePlace(row.id, e.target.checked)}
                              disabled={editing || deleting || saving || bulkDeletingGuidePlaces}
                              className="h-4 w-4 rounded border-slate-300"
                            />
                          </div>
                          <div className="font-semibold text-slate-700">
                            {category ? `${category.icon} ${category.name}` : "未分類"}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {rowSubcategoryLabels.length > 0 ? (
                              rowSubcategoryLabels.map((label) => (
                                <span
                                  key={`${row.id}-${label}`}
                                  className="rounded-full bg-sky-50 px-2 py-1 text-[11px] font-black text-sky-700"
                                >
                                  {label}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">未分類</span>
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">{row.name}</div>
                            <div className="mt-1 text-xs font-semibold text-slate-500">{row.address}</div>
                          </div>
                          <div className="font-semibold text-slate-700">{row.district}</div>
                          <div className="flex flex-wrap gap-1">
                            {tagBadges.length > 0 ? (
                              tagBadges.map((tag) => (
                                <span
                                  key={`${row.id}-${tag.id}`}
                                  className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-700"
                                >
                                  {(tag.icon || "🏷️").trim()} {tag.name}
                                </span>
                              ))
                            ) : legacyBadges.length > 0 ? (
                              legacyBadges.map((badge) => (
                                <span
                                  key={`${row.id}-${badge.key}`}
                                  className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-700"
                                >
                                  {badge.label}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">未設標籤</span>
                            )}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => startEditGuidePlace(row)}
                              disabled={
                                Boolean(deletingGuidePlaceId) || Boolean(savingGuidePlaceId) || (editing && !editingThisRow)
                              }
                              className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700"
                            >
                              ✏️ 編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteGuidePlace(row)}
                              disabled={Boolean(deletingGuidePlaceId) || Boolean(savingGuidePlaceId)}
                              className={[
                                "rounded-xl px-3 py-2 text-xs font-black text-white",
                                deleting ? "bg-slate-400" : "bg-red-600 hover:bg-red-700",
                              ].join(" ")}
                            >
                              {deleting ? "刪除中…" : "🗑️ 刪除"}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {editingGuidePlaceRow ? (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className="max-h-[90vh] w-full max-w-6xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                      <div className="text-base font-black text-slate-900">✏️ 編輯寵物公園 / 設施</div>
                      <div className="mt-1 text-xs font-semibold text-slate-500">在同一個彈窗完成基本資料與設施標籤設定</div>
                    </div>
                    <button
                      type="button"
                      onClick={cancelEditGuidePlace}
                      disabled={Boolean(savingGuidePlaceId)}
                      className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-black text-slate-900 hover:bg-slate-200"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="max-h-[calc(90vh-150px)] overflow-y-auto px-5 py-5">
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="text-sm font-black text-slate-900">基本資料</div>
                        <div className="mt-4 grid grid-cols-1 gap-4">
                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">大分類</div>
                            <select
                              value={guidePlaceEditForm.category_id}
                              onChange={(e) =>
                                setGuidePlaceEditForm((prev) => ({
                                  ...prev,
                                  category_id: e.target.value,
                                  subcategory_ids: [],
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                            >
                              {guideCategories.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.icon} {item.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">子分類</div>
                            <div className="mt-2 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                              {guidePlaceEditSubcategoryOptions.length === 0 ? (
                                <span className="text-xs font-semibold text-slate-400">請先選擇可用子分類</span>
                              ) : (
                                guidePlaceEditSubcategoryOptions.map((item) => {
                                  const checked = guidePlaceEditForm.subcategory_ids.includes(item.id);
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onClick={() => toggleGuidePlaceEditSubcategory(item.id)}
                                      className={[
                                        "rounded-full px-3 py-2 text-xs font-black ring-1 transition",
                                        checked
                                          ? "bg-emerald-600 text-white ring-emerald-600"
                                          : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
                                      ].join(" ")}
                                    >
                                      {checked ? "✓ " : ""}{item.name}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </label>

                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">地點名稱</div>
                            <input
                              value={guidePlaceEditForm.name}
                              onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, name: e.target.value }))}
                              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                            />
                          </label>

                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">地區</div>
                            <select
                              value={guidePlaceEditForm.district}
                              onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, district: e.target.value }))}
                              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                            >
                              {GUIDE_PLACE_DISTRICTS.map((district) => (
                                <option key={district} value={district}>
                                  {district}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block">
                            <div className="text-xs font-bold text-slate-600">詳細地址</div>
                            <input
                              value={guidePlaceEditForm.address}
                              onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, address: e.target.value }))}
                              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                              placeholder="可填寫地址（選填），定位以座標為準"
                            />
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={handleGuidePlaceEditFormUseCurrentLocation}
                                disabled={locatingGuidePlaceEditForm}
                                className={[
                                  "rounded-2xl px-4 py-3 text-sm font-black text-white",
                                  locatingGuidePlaceEditForm ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                                ].join(" ")}
                              >
                                {locatingGuidePlaceEditForm ? "定位中…" : "📍 獲取目前手機定位"}
                              </button>
                              <div className="flex items-center text-xs font-semibold leading-relaxed text-slate-500">
                                可用地圖落針或直接讀取定位，自動填入下方經緯度。
                              </div>
                            </div>
                          </label>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">營業時間</div>
                              <input
                                value={guidePlaceEditForm.opening_hours}
                                onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, opening_hours: e.target.value }))}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="例如：每日24小時開放 / 10:00 - 22:00"
                              />
                            </label>
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">查詢電話（選填）</div>
                              <input
                                value={guidePlaceEditForm.phone}
                                onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="例如：2481 5435"
                              />
                            </label>
                          </div>

                          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                            <label className="flex items-center gap-2 text-xs font-black text-amber-950">
                              <input
                                type="checkbox"
                                checked={guidePlaceEditForm.is_temporarily_closed}
                                onChange={(e) =>
                                  setGuidePlaceEditForm((prev) => ({
                                    ...prev,
                                    is_temporarily_closed: e.target.checked,
                                  }))
                                }
                              />
                              🚧 標記為「暫時關閉 / 工程中」（前台顯示紅色警告徽章）
                            </label>
                            <div>
                              <div className="text-xs font-bold text-amber-900">
                                特別通告 / 彈性開放安排（選填，留空則不顯示通告框）
                              </div>
                              <textarea
                                rows={3}
                                value={guidePlaceEditForm.temporary_notice}
                                onChange={(e) =>
                                  setGuidePlaceEditForm((prev) => ({
                                    ...prev,
                                    temporary_notice: e.target.value,
                                  }))
                                }
                                placeholder="例如：2026年12月1日至2027年1月30日進行清淤工程暫時關閉；工程期間星期一至六 18:00-24:00 及星期日與公眾假期全日彈性開放。"
                                className="mt-1.5 w-full rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900"
                              />
                            </div>
                            <div>
                              <div className="text-xs font-bold text-amber-900">
                                ⏰ 自動恢復正常日期（選填・過了當日香港時間 23:59 自動解除通告）
                              </div>
                              <input
                                type="date"
                                value={guidePlaceEditForm.temporary_notice_until}
                                onChange={(e) =>
                                  setGuidePlaceEditForm((prev) => ({
                                    ...prev,
                                    temporary_notice_until: e.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full max-w-xs rounded-2xl border border-amber-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900"
                              />
                            </div>
                          </div>

                          <div className="block">
                            <div className="text-xs font-bold text-slate-600">地點相片上傳</div>
                            <label
                              className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-300 hover:bg-emerald-50"
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                void handleGuidePlaceEditImageUpload(e.dataTransfer.files);
                              }}
                            >
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                className="hidden"
                                onChange={(e) => void handleGuidePlaceEditImageUpload(e.target.files ?? undefined)}
                              />
                              <div className="text-2xl">🖼️</div>
                              <div className="mt-2 text-sm font-black text-slate-900">
                                {uploadingGuidePlaceEditImage ? "相片上傳中…" : "拖放多張圖片到此處，或點擊多選上傳"}
                              </div>
                              <div className="mt-1 text-xs font-semibold text-slate-500">支援 JPG / PNG / WEBP，最多 5MB</div>
                            </label>
                            {guidePlaceEditForm.image_urls.length > 0 ? (
                              <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                                  {guidePlaceEditForm.image_urls.map((url, index) => (
                                    <div key={`${url}-${index}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                                      <img src={url} alt={`指南地點編輯預覽 ${index + 1}`} className="aspect-[4/3] w-full object-cover" />
                                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                                        <div className="text-[11px] font-black text-slate-500">{index === 0 ? "封面" : `第 ${index + 1} 張`}</div>
                                        <button
                                          type="button"
                                          onClick={() => removeGuidePlaceEditFormImageAt(index)}
                                          className="rounded-xl bg-rose-100 px-2 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-200"
                                        >
                                          刪除
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                          </div>

                          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
                            <AdminMiniMap
                              center={safeGuidePlaceEditFormMapCenter}
                              zoom={guidePlaceEditFormMapFocus?.zoom ?? 13}
                              focusCenter={guidePlaceEditFormMapFocus?.center ?? null}
                              focusZoom={guidePlaceEditFormMapFocus?.zoom}
                              pickEnabled
                              onPick={handleGuidePlaceEditFormMapPick}
                              markerPosition={guidePlaceEditFormMarkerPosition}
                              markerIcon={editMarkerIcon}
                              className="h-56 w-full"
                            />
                          </div>

                          <div className="mt-4">
                            <div className="text-xs font-bold text-slate-600">地址搜尋</div>
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                              <input
                                value={guidePlaceEditFormAddressSearchQuery}
                                onChange={(e) => setGuidePlaceEditFormAddressSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key !== "Enter") return;
                                  e.preventDefault();
                                  void handleGuidePlaceEditFormAddressSearch();
                                }}
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="輸入地址並搜尋定位"
                              />
                              <button
                                type="button"
                                onClick={() => void handleGuidePlaceEditFormAddressSearch()}
                                disabled={searchingGuidePlaceEditFormAddress}
                                className={[
                                  "rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-white sm:min-w-[96px]",
                                  searchingGuidePlaceEditFormAddress ? "opacity-70" : "hover:bg-amber-600",
                                ].join(" ")}
                              >
                                {searchingGuidePlaceEditFormAddress ? "搜尋中…" : "搜尋"}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">緯度</div>
                              <input
                                value={guidePlaceEditForm.latitude}
                                onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, latitude: e.target.value }))}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                              />
                            </label>
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">經度</div>
                              <input
                                value={guidePlaceEditForm.longitude}
                                onChange={(e) => setGuidePlaceEditForm((prev) => ({ ...prev, longitude: e.target.value }))}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                              />
                            </label>
                          </div>
                          {!guidePlaceEditForm.latitude || !guidePlaceEditForm.longitude ? (
                            <div className="text-xs font-semibold text-amber-700">
                              尚未帶入座標，可按上方「獲取目前手機定位」或點地圖落針。
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-black text-slate-900">設施標籤</div>
                            <div className="mt-1 text-xs font-semibold text-slate-500">以 Chip 形式點選即可加入 / 移除</div>
                          </div>
                          <div className="text-xs font-semibold text-slate-500">
                            已選 <span className="font-black text-slate-900">{guidePlaceEditFacilityTagIdSet.size}</span> 個
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          {loadingFacilityTags ? (
                            <div className="text-sm font-semibold text-slate-500">讀取中…</div>
                          ) : guidePlaceFacilityTags.length === 0 ? (
                            <div className="text-sm font-semibold text-slate-500">目前沒有可用標籤</div>
                          ) : (
                            guidePlaceFacilityTags.map((tag) => {
                              const selected = guidePlaceEditFacilityTagIdSet.has(tag.id);
                              return (
                                <button
                                  key={tag.id}
                                  type="button"
                                  onClick={() => toggleGuidePlaceEditFacilityTag(tag)}
                                  className={[
                                    "rounded-full px-4 py-2 text-xs font-black ring-1",
                                    selected
                                      ? "bg-sky-600 text-white ring-sky-700"
                                      : "bg-slate-50 text-slate-800 ring-slate-200 hover:bg-slate-100",
                                  ].join(" ")}
                                >
                                  {(tag.icon || "🏷️").trim()} {tag.name}
                                </button>
                              );
                            })
                          )}
                        </div>

                        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                          <div className="text-sm font-black text-slate-900">＋ 即時新增標籤</div>
                          <div className="mt-1 text-xs font-semibold text-slate-500">新增後會自動加入到此公園</div>

                          <div className="mt-4 flex flex-wrap items-end gap-2">
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">Icon</div>
                              <input
                                value={guidePlaceFacilityTagQuickAddForm.icon}
                                onChange={(e) =>
                                  setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, icon: e.target.value }))
                                }
                                className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="🏷️"
                              />
                            </label>
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">名稱</div>
                              <input
                                value={guidePlaceFacilityTagQuickAddForm.name}
                                onChange={(e) =>
                                  setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, name: e.target.value }))
                                }
                                className="mt-2 w-[240px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="例如：設有飲水機"
                              />
                            </label>
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">排序</div>
                              <input
                                value={guidePlaceFacilityTagQuickAddForm.sort_order}
                                onChange={(e) =>
                                  setGuidePlaceFacilityTagQuickAddForm((prev) => ({
                                    ...prev,
                                    sort_order: e.target.value,
                                  }))
                                }
                                className="mt-2 w-[90px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                inputMode="numeric"
                                placeholder="100"
                              />
                            </label>
                            <label className="block">
                              <div className="text-xs font-bold text-slate-600">關鍵字 (CSV)</div>
                              <input
                                value={guidePlaceFacilityTagQuickAddForm.match_keywords}
                                onChange={(e) =>
                                  setGuidePlaceFacilityTagQuickAddForm((prev) => ({
                                    ...prev,
                                    match_keywords: e.target.value,
                                  }))
                                }
                                className="mt-2 w-[320px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                                placeholder="例如：飲水機,water fountain"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => void createGuidePlaceFacilityTagInline()}
                              disabled={addingGuidePlaceFacilityTagQuickAdd}
                              className={[
                                "rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm",
                                addingGuidePlaceFacilityTagQuickAdd ? "opacity-70" : "hover:bg-emerald-700",
                              ].join(" ")}
                            >
                              {addingGuidePlaceFacilityTagQuickAdd ? "新增中…" : "新增並選取"}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4">
                    <button
                      type="button"
                      onClick={() => void saveGuidePlaceEdit(editingGuidePlaceRow)}
                      disabled={Boolean(savingGuidePlaceId)}
                      className={[
                        "rounded-2xl px-6 py-3 text-sm font-black text-white",
                        savingGuidePlaceId ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                      ].join(" ")}
                    >
                      {savingGuidePlaceId ? "儲存中…" : "儲存修改"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditGuidePlace}
                      disabled={Boolean(savingGuidePlaceId)}
                      className="rounded-2xl bg-slate-100 px-6 py-3 text-sm font-black text-slate-900 hover:bg-slate-200"
                    >
                      取消
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div
            className={[
              activeDashboardTab === "board" && showManualEntryForm ? "" : "hidden",
              "rounded-3xl bg-white p-6 shadow-xl ring-1 ring-black/5",
            ].join(" ")}
          >
            <div className="text-base font-black text-slate-900">管理員手動入料</div>
            <div className="mt-1 text-xs font-semibold text-slate-500">
              提交後 status 直接為 approved
            </div>

            <form onSubmit={onSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-sm font-bold text-slate-700">案件類型</div>
                  <select
                    value={form.case_type}
                    onChange={(e) =>
                      setForm((p) => {
                        const nextCaseType =
                          e.target.value === "found_rescued"
                            ? "found_rescued"
                            : e.target.value === "spotted_unrescued"
                              ? "spotted_unrescued"
                              : "lost";
                        return {
                          ...p,
                          case_type: nextCaseType,
                          source_type: syncIdentityWithCaseType(
                            normalizeContactIdentity(p.source_type, p.case_type),
                            nextCaseType,
                          ),
                        };
                      })
                    }
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-900"
                  >
                    <option value="lost">走失</option>
                    <option value="spotted_unrescued">發現（未救起）</option>
                    <option value="found_rescued">發現（救起）</option>
                  </select>
                </label>
                <label className="block">
                  <div className="text-sm font-bold text-slate-700">聯絡電話</div>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="6345 7788"
                  />
                </label>
              </div>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">寵物種類</div>
                <select
                  value={form.pet_type}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      pet_type:
                        e.target.value === "dog"
                          ? "dog"
                          : e.target.value === "bird"
                            ? "bird"
                            : e.target.value === "other"
                              ? "other"
                              : "cat",
                      breed:
                        (e.target.value === "dog"
                          ? "dog"
                          : e.target.value === "bird"
                            ? "bird"
                            : e.target.value === "other"
                              ? "other"
                              : "cat") === p.pet_type
                          ? p.breed
                          : null,
                    }))
                  }
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-900"
                >
                  <option value="cat">貓貓</option>
                  <option value="dog">狗狗</option>
                  <option value="bird">鸚鵡/雀鳥</option>
                  <option value="other">其他</option>
                </select>
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">詳細品種</div>
                <select
                  value={typeof form.breed === "string" ? form.breed : ""}
                  onChange={(e) => setForm((p) => ({ ...p, breed: e.target.value ? e.target.value : null }))}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                >
                  <option value="">請選擇詳細品種</option>
                  {(() => {
                    const opts = getBreedOptionsForType(form.pet_type);
                    const cur = typeof form.breed === "string" ? form.breed.trim() : "";
                    return (
                      <>
                        {cur && !opts.some((b) => b.breed_name === cur) ? (
                          <option value={cur}>{cur}</option>
                        ) : null}
                        {opts.map((breed) => (
                          <option key={breed.id} value={breed.breed_name}>
                            {breed.breed_name}
                          </option>
                        ))}
                      </>
                    );
                  })()}
                </select>
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">寵物名字</div>
                <input
                  value={form.pet_name}
                  onChange={(e) => setForm((p) => ({ ...p, pet_name: e.target.value }))}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  placeholder="豆豉（柴犬）"
                />
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">走失/目擊地點（文字）</div>
                <input
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  placeholder="旺角朗豪坊後巷"
                />
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">手動地址（Fallback）</div>
                <input
                  value={String(form.manual_address || "")}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      manual_address: e.target.value,
                    }))
                  }
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  placeholder="尖沙咀海港城正門"
                />
                <div className="mt-2 text-xs font-semibold leading-relaxed text-slate-500">
                  如現場未能準確取得 GPS，可保留此欄作後備地址；後台仍可批准案件。
                </div>
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">時間</div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="date"
                    value={formTimeParts.date}
                    onChange={(e) => {
                      const next = buildIsoFromLocalParts(e.target.value, formTimeParts.hour, formTimeParts.minute);
                      setForm((p) => ({ ...p, lost_time: next }));
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  />
                  <select
                    value={formTimeParts.hour}
                    onChange={(e) => {
                      const next = buildIsoFromLocalParts(formTimeParts.date, e.target.value, formTimeParts.minute);
                      setForm((p) => ({ ...p, lost_time: next }));
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  >
                    {Array.from({ length: 24 }).map((_, i) => {
                      const v = pad2(i);
                      return (
                        <option key={v} value={v}>
                          {v} 時
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={formTimeParts.minute}
                    onChange={(e) => {
                      const next = buildIsoFromLocalParts(formTimeParts.date, formTimeParts.hour, e.target.value);
                      setForm((p) => ({ ...p, lost_time: next }));
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  >
                    {Array.from({ length: 60 }).map((_, i) => {
                      const v = pad2(i);
                      return (
                        <option key={v} value={v}>
                          {v} 分
                        </option>
                      );
                    })}
                  </select>
                </div>
              </label>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">特徵描述</div>
                <textarea
                  value={form.features}
                  onChange={(e) => setForm((p) => ({ ...p, features: e.target.value }))}
                  className="mt-2 min-h-[90px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  placeholder="親人、帶有紅色頸圈。"
                />
              </label>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-sm font-black text-slate-900">座標與定位</div>
                <div className="mt-2 text-sm font-semibold text-slate-600">
                  {Number.isFinite(form.latitude) && Number.isFinite(form.longitude)
                    ? `已帶入座標：${form.latitude?.toFixed(5)}, ${form.longitude?.toFixed(5)}`
                    : form.manual_address
                      ? "目前未有座標，將以手動地址作後備資料"
                      : "尚未輸入座標"}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block">
                    <div className="text-sm font-bold text-slate-700">Latitude</div>
                    <input
                      value={form.latitude == null ? "" : String(form.latitude)}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          latitude: parseOptionalCoordinate(e.target.value),
                        }))
                      }
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="22.3193"
                    />
                  </label>
                  <label className="block">
                    <div className="text-sm font-bold text-slate-700">Longitude</div>
                    <input
                      value={form.longitude == null ? "" : String(form.longitude)}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          longitude: parseOptionalCoordinate(e.target.value),
                        }))
                      }
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="114.1694"
                    />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleAdminAddressSearch()}
                    disabled={searchingAddress}
                    className={[
                      "rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-white",
                      searchingAddress ? "opacity-70" : "",
                    ].join(" ")}
                  >
                    {searchingAddress ? "搜尋中…" : "用手動地址搜尋座標"}
                  </button>
                  <div className="flex items-center text-xs font-semibold leading-relaxed text-slate-500">
                    找到後會自動帶入座標；找不到也會保留文字地址供審批與人工跟進。
                  </div>
                </div>
              </div>

              <label className="block">
                <div className="text-sm font-bold text-slate-700">聯絡人身份 / 發佈方式</div>
                <select
                  value={form.source_type}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      source_type: normalizeContactIdentity(e.target.value, p.case_type),
                      case_type: getDefaultCaseTypeForIdentity(normalizeContactIdentity(e.target.value, p.case_type)),
                      source_link: needsSourceLink(normalizeContactIdentity(e.target.value, p.case_type)) ? p.source_link : null,
                    }))
                  }
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-900"
                >
                  {CONTACT_IDENTITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <div className="mt-2 text-xs font-semibold text-slate-500">
                  {getCaseIdentityCategoryLabel(normalizeContactIdentity(form.source_type, form.case_type))}
                </div>
              </label>

              {needsSourceLink(normalizeContactIdentity(form.source_type, form.case_type)) ? (
                <label className="block">
                  <div className="text-sm font-bold text-slate-700">社交媒體原帖連結</div>
                  <input
                    value={String(form.source_link || "")}
                    onChange={(e) => setForm((p) => ({ ...p, source_link: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="https://www.facebook.com/... 或 https://www.threads.net/..."
                  />
                </label>
              ) : null}

              <div className="block">
                <div className="text-sm font-bold text-slate-700">毛孩照片</div>
                <label
                  htmlFor="admin-pet-image"
                  className="mt-2 flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center"
                >
                  {form.image_url ? (
                    <div className="w-full">
                      <img
                        src={form.image_url}
                        alt="管理員上傳預覽"
                        className="mx-auto h-56 w-full rounded-2xl object-cover shadow-md"
                      />
                      <div className="mt-3 text-xs font-bold text-slate-600">
                        已上傳至 Supabase Storage，可再次點擊更換圖片
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-3xl">🖼️</div>
                      <div className="mt-2 text-sm font-black text-slate-900">
                        選擇本機圖片後，系統會立即自動上傳至 Supabase
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-500">
                        支援 JPG / PNG / WEBP，大小上限 5MB
                      </div>
                    </>
                  )}
                </label>
                <input
                  id="admin-pet-image"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const input = e.currentTarget;
                    const file = input.files?.[0];
                    if (!file) return;
                    void handleAdminImageUpload(file).finally(() => {
                      input.value = "";
                    });
                  }}
                />
                {uploadingImage ? (
                  <div className="mt-2 text-sm font-bold text-sky-700">圖片上傳中…</div>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={saving || uploadingImage}
                className={[
                  "w-full rounded-2xl bg-emerald-600 px-4 py-3 text-base font-black text-white shadow-lg",
                  saving || uploadingImage ? "opacity-70" : "",
                ].join(" ")}
              >
                {saving ? "提交中…" : uploadingImage ? "等待圖片上傳…" : "發佈（approved）"}
              </button>
            </form>
          </div>
        </div>

        <div className={activeDashboardTab === "sos-claims" ? "" : "hidden"}>
          <AdminSosOwnerClaimsSection
            standalone
            showToast={showToast}
            onPendingCountChange={setPendingSosClaimsCount}
          />
        </div>

        <div className={activeDashboardTab === "board" ? "" : "hidden"}>
          <AdminTrafficCard />
          <AdminPassportStatsCard />
          <div className="mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="text-base font-black text-slate-900">🚨 案件審批看板</div>
                <div className="mt-1 text-xs font-semibold text-slate-500">
                  集中處理待審批、已發佈與已結案案件
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickSosForm((prev) => !prev)}
                  className={[
                    "rounded-2xl px-4 py-3 text-sm font-black shadow-sm transition",
                    showQuickSosForm
                      ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                      : "bg-emerald-600 text-white hover:bg-emerald-700",
                  ].join(" ")}
                >
                  {showQuickSosForm ? "✖ 收起 3 秒快速入庫" : "⚡ 3 秒純圖帖快速入庫"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualEntryForm((prev) => !prev)}
                  className={[
                    "rounded-2xl px-4 py-3 text-sm font-black text-white shadow-sm transition",
                    showManualEntryForm ? "bg-slate-900 hover:bg-slate-800" : "bg-sky-600 hover:bg-sky-700",
                  ].join(" ")}
                >
                  {showManualEntryForm ? "✖ 收起完整表單" : "➕ 完整入料表單"}
                </button>
              </div>
            </div>

            {showQuickSosForm ? (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="text-xs font-black text-emerald-900">
                  ⚡ 純圖無字帖 3 秒快速入庫（自動香港政府定位）
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <input
                    type="url"
                    value={quickSosSourceUrl}
                    onChange={(e) => setQuickSosSourceUrl(e.target.value)}
                    placeholder="貼上 FB 原帖連結（選填）"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                  <div className="flex gap-2">
                    <select
                      value={quickSosCaseType}
                      onChange={(e) => setQuickSosCaseType(e.target.value as "lost" | "found_rescued" | "spotted_unrescued")}
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      <option value="lost">🚨 走失</option>
                      <option value="found_rescued">🐾 拾獲</option>
                      <option value="spotted_unrescued">👀 目擊</option>
                    </select>
                    <select
                      value={quickSosPetType}
                      onChange={(e) => setQuickSosPetType(e.target.value)}
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      <option value="狗">🐶 狗</option>
                      <option value="貓">🐱 貓</option>
                      <option value="鸚鵡/雀鳥">🦜 鸚鵡/雀鳥</option>
                      <option value="兔仔">🐰 兔仔</option>
                      <option value="其他異寵">🐾 其他異寵</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={quickSosLocation}
                    onChange={(e) => setQuickSosLocation(e.target.value)}
                    placeholder="地點 *（如：元朗天水圍 / 旺角）"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                  <input
                    type="text"
                    value={quickSosPetName}
                    onChange={(e) => setQuickSosPetName(e.target.value)}
                    placeholder="毛孩名／品種（選填，如：黃唐狗）"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                  <input
                    type="text"
                    value={quickSosPhone}
                    onChange={(e) => setQuickSosPhone(e.target.value)}
                    placeholder="聯絡電話（選填）"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-400 bg-white px-3 py-2 text-xs font-black text-emerald-800 hover:bg-emerald-50">
                    <span>
                      {uploadingQuickSosImage
                        ? "⏳ 上傳中…"
                        : quickSosImageUrl
                          ? "✅ 已選相片（按此更換）"
                          : "📷 上載相片（選填）"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleQuickSosImageUpload(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingQuickSos || uploadingQuickSosImage}
                    onClick={() => void handleQuickCreateSos("approved")}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingQuickSos ? "入庫中…" : "⚡ 3 秒入庫並直接上線"}
                  </button>
                  <button
                    type="button"
                    disabled={savingQuickSos || uploadingQuickSosImage}
                    onClick={() => void handleQuickCreateSos("pending")}
                    className="rounded-xl bg-white px-4 py-2 text-xs font-black text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-60"
                  >
                    存入待審批
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5">
            <div className="flex items-center justify-between">
              <div className="text-base font-black text-slate-900">數據與審批管理看板</div>
              <button
                type="button"
                onClick={() => void refreshAllBoards(tab)}
                className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900"
              >
                重新整理
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { setTab("approved"); void loadList("approved", 1, adminSosSearch); }}
                className={[
                  "rounded-full px-4 py-2 text-sm font-black",
                  tab === "approved"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-900",
                ].join(" ")}
              >
                🟢 已發佈（{boardCounts.approved}）
              </button>
              <button
                type="button"
                onClick={() => { setTab("pending"); void loadList("pending", 1, adminSosSearch); }}
                className={[
                  "rounded-full px-4 py-2 text-sm font-black",
                  tab === "pending" ? "bg-yellow-400 text-black" : "bg-slate-100 text-slate-900",
                ].join(" ")}
              >
                🟡 待審批（{boardCounts.pending}）
              </button>
              <button
                type="button"
                onClick={() => { setTab("resolved"); void loadList("resolved", 1, adminSosSearch); }}
                className={[
                  "rounded-full px-4 py-2 text-sm font-black",
                  tab === "resolved" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-900",
                ].join(" ")}
              >
                🎉 已尋回 / 結案（{boardCounts.resolved}）
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("rejected");
                  setRejectedPage(1);
                  void loadRejectedPets();
                }}
                className={[
                  "rounded-full px-4 py-2 text-sm font-black",
                  tab === "rejected" ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700",
                ].join(" ")}
              >
                ❌ 未通過（{rejectedPets.length}）
              </button>
            </div>

            {tab === "rejected" ? (
              <div className="mt-4 space-y-3">
                {(() => {
                  const q = adminSosSearch.trim().toLowerCase();
                  const filteredRejected = q
                    ? rejectedPets.filter((r) =>
                        `${r.id} ${r.pet_name} ${r.location} ${r.user_email || ""} ${r.rejection_reason}`
                          .toLowerCase()
                          .includes(q),
                      )
                    : rejectedPets;
                  const totalRejPages = Math.max(1, Math.ceil(filteredRejected.length / 20));
                  const safeRejPage = Math.min(rejectedPage, totalRejPages);
                  const pageRejected = filteredRejected.slice((safeRejPage - 1) * 20, safeRejPage * 20);

                  if (filteredRejected.length === 0) {
                    return (
                      <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm font-semibold text-slate-500">
                        {q ? `搵唔到符合「${adminSosSearch.trim()}」嘅未通過紀錄。` : "目前沒有未通過嘅市民報料紀錄。"}
                      </div>
                    );
                  }

                  return (
                    <>
                      {pageRejected.map((r) => {
                        const digits = String(r.phone || "").replace(/\D/g, "");
                        const fullPhone = digits.startsWith("852") ? digits : digits.length === 8 ? `852${digits}` : digits;
                        const waUrl =
                          digits.length >= 8
                            ? `https://wa.me/${fullPhone}?text=${encodeURIComponent(`你好，我哋係日日寵 DayDayPet。關於你提交嘅「${r.pet_name}」報料未通過審核（原因：${r.rejection_reason}），如有需要補充資料歡迎直接回覆。`)}`
                            : null;
                        return (
                          <div key={r.id} className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-base font-black text-slate-900">{r.pet_name}</span>
                                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-black text-rose-800">
                                    ❌ 未通過
                                  </span>
                                </div>
                                <div className="text-xs font-bold text-rose-800">原因：{r.rejection_reason}</div>
                                <div className="text-xs font-semibold text-slate-600">
                                  📍 {r.location || "未填地點"} ｜ ⏰ {r.lost_time || "未填時間"}
                                </div>
                                <div className="text-xs font-semibold text-slate-500">
                                  🙋 報料人電郵：{r.user_email || "未留電郵"} ｜ 審核人：{r.rejected_by}
                                </div>
                              </div>
                              {waUrl ? (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#25D366] px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-[#1fb858]"
                                >
                                  💬 WhatsApp 聯絡報料人
                                </a>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <button
                          type="button"
                          disabled={safeRejPage <= 1}
                          onClick={() => {
                            setRejectedPage(Math.max(1, safeRejPage - 1));
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          ← 上一頁
                        </button>
                        <div className="text-xs font-black text-slate-700">
                          第 {safeRejPage} 頁／共 {totalRejPages} 頁（共 {filteredRejected.length} 筆）
                        </div>
                        <button
                          type="button"
                          disabled={safeRejPage >= totalRejPages}
                          onClick={() => {
                            setRejectedPage(Math.min(totalRejPages, safeRejPage + 1));
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          下一頁 →
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : null}

            {items.length > 0 && !loadingList ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-2.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-black text-slate-700">
                  <input
                    type="checkbox"
                    checked={items.length > 0 && items.every((it) => selectedPetIds.includes(it.id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedPetIds(items.map((it) => it.id));
                      } else {
                        setSelectedPetIds([]);
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 accent-red-600"
                  />
                  <span>全選本頁（共 {items.length} 筆）</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedPetIds.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedPetIds([])}
                        disabled={bulkDeletingPets || bulkApprovingPets}
                        className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-50"
                      >
                        取消選取
                      </button>
                      {tab === "pending" ? (
                        <button
                          type="button"
                          onClick={() => void onBulkApprovePets()}
                          disabled={bulkApprovingPets || bulkDeletingPets}
                          className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {bulkApprovingPets ? "批准中…" : `✅ 批量批准上線 (${selectedPetIds.length})`}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void onBulkDeletePets()}
                        disabled={bulkDeletingPets || bulkApprovingPets}
                        className="rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
                      >
                        {bulkDeletingPets ? "刪除中…" : `🗑️ 批量刪除已選 (${selectedPetIds.length})`}
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-slate-400">
                      {tab === "pending" ? "勾選左側方格即可批量批准或刪除" : "勾選左側方格即可批量刪除"}
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={adminSosSearch}
                onChange={(e) => setAdminSosSearch(e.target.value)}
                placeholder="🔍 搜尋毛孩名（例：Lucy）、地點、品種或關鍵字…"
                className="min-h-[44px] min-w-[200px] flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm outline-none focus:border-slate-400"
              />
              {adminSosSearch.trim() ? (
                <button
                  type="button"
                  onClick={() => setAdminSosSearch("")}
                  className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
                >
                  清除搜尋
                </button>
              ) : null}
            </div>

            <div className="mt-4 space-y-3">
              {loadingList ? (
                <div className="rounded-2xl bg-slate-50 p-4 text-sm font-semibold text-slate-600">
                  讀取中…
                </div>
              ) : (
                <>
                  {(() => {
                    const q = adminSosSearch.trim();
                    const visibleItems = items;

                    if (visibleItems.length === 0) {
                      return (
                        <div className="rounded-2xl bg-slate-50 p-4 text-sm font-semibold text-slate-600">
                          {q ? `搵唔到符合「${q}」嘅個案（可試切換「已發佈／待審批／已尋回」分頁）。` : "暫時沒有資料"}
                        </div>
                      );
                    }

                    return visibleItems.map((p) => {
                      const checked = selectedPetIds.includes(p.id);
                      return (
                      <div
                        key={p.id}
                        className={[
                          "flex flex-col gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-start sm:justify-between",
                          checked ? "border-red-300 bg-red-50/40" : "border-slate-200 bg-white",
                        ].join(" ")}
                      >
                        <div className="flex w-full min-w-0 items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectPetId(p.id)}
                            aria-label={`選取 ${p.pet_name}`}
                            className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-red-600"
                          />
                          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-black/5">
                            {p.image_url ? (
                              <Image
                                src={p.image_url}
                                alt=""
                                width={56}
                                height={56}
                                className="h-full w-full object-cover"
                                unoptimized
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-base font-black text-slate-900">
                              {p.pet_name}
                            </div>
                            <div className="mt-1 break-words text-xs font-bold text-slate-600">
                              {p.pet_type === "dog"
                                ? "🐶 狗狗"
                                : p.pet_type === "bird"
                                  ? "🦜 鸚鵡/雀鳥"
                                  : p.pet_type === "other"
                                    ? "🐹 其他"
                                    : "🐱 貓貓"}{" "}
                              ·{" "}
                              {p.case_type === "lost"
                                ? "走失"
                                : p.case_type === "found_rescued"
                                  ? "發現（救起）"
                                  : "發現（未救起）"}
                            </div>
                            <div className="mt-1 break-words text-xs font-semibold text-slate-600">
                              📍 {getDisplayAddress(p.location, p.manual_address) || "未提供位置"}
                            </div>
                            <div className="mt-1 break-words text-xs font-semibold text-slate-600">
                              👤 {getContactIdentityLabel(normalizeContactIdentity(p.source_type, p.case_type))} ·{" "}
                              {getCaseIdentityCategoryLabel(normalizeContactIdentity(p.source_type, p.case_type))}
                            </div>
                            {p.manual_address && isInvalidLocationText(p.location) ? (
                              <div className="mt-0.5 inline-flex rounded-full bg-amber-100 px-2 py-1 text-[11px] font-black text-amber-900">
                                已改用手動地址作顯示（地點描述疑似無效）
                              </div>
                            ) : null}
                            <div className="mt-1 break-words text-xs font-semibold text-slate-600">
                              ⏰ {formatHongKongDateTime(p.lost_time)}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span
                                className={[
                                  "inline-flex rounded-full px-2 py-1 text-[11px] font-black",
                                  p.status === "approved"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : p.status === "resolved"
                                      ? "bg-slate-900 text-white"
                                      : "bg-yellow-100 text-yellow-800",
                                ].join(" ")}
                              >
                                {p.status === "approved"
                                  ? "已發佈"
                                  : p.status === "resolved"
                                    ? "已尋回"
                                    : "待審批"}
                              </span>
                              {(() => {
                                const firstLog = Array.isArray(p.timeline) ? String(p.timeline[0]?.text || "") : "";
                                if (firstLog.includes("Muse CC")) {
                                  return (
                                    <span className="inline-flex rounded-full bg-purple-100 px-2 py-1 text-[11px] font-black text-purple-800">
                                      🐱 Muse CC 收料
                                    </span>
                                  );
                                }
                                if (firstLog.includes("Apify") || (!p.user_id && p.source_url)) {
                                  return (
                                    <span className="inline-flex rounded-full bg-sky-100 px-2 py-1 text-[11px] font-black text-sky-800">
                                      🌐 Apify 收料
                                    </span>
                                  );
                                }
                                if (p.user_id) {
                                  return (
                                    <span className="inline-flex rounded-full bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-700">
                                      🙋 市民報料
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                              {Array.isArray(p.timeline) &&
                              p.status !== "resolved" &&
                              p.timeline.some((e) => String(e?.text || "").includes("回報疑似已尋回")) ? (
                                <span className="inline-flex rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-black text-emerald-800 ring-1 ring-emerald-300">
                                  🎉 CC 回報疑似已尋回
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-1 line-clamp-2 text-xs font-medium text-slate-700">
                              ✨ {p.features}
                            </div>
                            {Array.isArray(p.timeline) &&
                            p.timeline.filter((e) => !/^(?:🐱|🌐)\s*來源：/.test(String(e?.text || "").trim())).length > 0 ? (
                              <details className="mt-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                                <summary className="cursor-pointer font-black text-amber-900 select-none">
                                  👀 目擊時間軸（{p.timeline.filter((e) => !/^(?:🐱|🌐)\s*來源：/.test(String(e?.text || "").trim())).length} 條・可一鍵刪除）
                                </summary>
                                <div className="mt-2 space-y-1.5">
                                  {p.timeline.map((ev, evIdx) => {
                                    if (/^(?:🐱|🌐)\s*來源：/.test(String(ev?.text || "").trim())) return null;
                                    return (
                                      <div key={ev.id || `tl-${evIdx}`} className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-amber-200/70">
                                        <div className="min-w-0 flex-1 text-[11px] font-semibold text-slate-800">
                                          <span className="font-black text-amber-800">{ev.time}</span>：{ev.text}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => void deleteSightingEntry(p.id, ev.id, evIdx)}
                                          className="shrink-0 rounded-lg bg-rose-100 px-2 py-1 text-[10px] font-black text-rose-700 hover:bg-rose-200"
                                        >
                                          🗑️ 刪除
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </details>
                            ) : null}
                            {Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? (
                              <div className="mt-1 truncate text-[11px] font-bold text-emerald-700">
                                已定位：{p.latitude?.toFixed(5)}, {p.longitude?.toFixed(5)}
                              </div>
                            ) : (
                              <div className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-1 text-[11px] font-black text-amber-800">
                                僅有地址，未有座標
                              </div>
                            )}
                            {p.user_id ? (
                              <div className="mt-1 truncate text-[11px] font-bold text-slate-500">
                                UID: {p.user_id}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex sm:w-48 sm:shrink-0 sm:flex-col sm:border-t-0 sm:pt-0">
                          {tab === "pending" ? (
                            <span
                              className={[
                                "col-span-2 inline-flex items-center justify-center rounded-xl px-2.5 py-1.5 text-xs font-black",
                                p.user_id && !/^repost_/i.test(String(p.source_type || "")) && !String(p.source_url || "").includes("facebook.com")
                                  ? "bg-rose-600 text-white"
                                  : "bg-slate-200 text-slate-700",
                              ].join(" ")}
                            >
                              {p.user_id && !/^repost_/i.test(String(p.source_type || "")) && !String(p.source_url || "").includes("facebook.com")
                                ? "🔴 來源：用戶報料（優先批）"
                                : "🤖 自動收料（cc／Apify）"}
                            </span>
                          ) : null}
                          {tab === "approved" ? (
                            <button
                              type="button"
                              onClick={() => setApprovedSharePet(p)}
                              className="col-span-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                            >
                              📋 分享文案／下載海報
                            </button>
                          ) : null}
                          <label className="cursor-pointer rounded-xl bg-sky-600 px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-sky-700">
                            {uploadingCardImageId === p.id
                              ? "⏳ 上載中…"
                              : p.image_url
                                ? "📷 更換相片"
                                : "📷 一鍵補圖"}
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              disabled={uploadingCardImageId === p.id}
                              onChange={(e) => {
                                const input = e.currentTarget;
                                const file = input.files?.[0];
                                if (!file) return;
                                void handleQuickCardPhotoUpload(p, file).finally(() => {
                                  input.value = "";
                                });
                              }}
                            />
                          </label>
                          {(() => {
                            const srcUrl = String(p.source_link || p.source_url || "").trim();
                            if (!/^https?:\/\//i.test(srcUrl)) return null;
                            return (
                              <a
                                href={srcUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-xl bg-indigo-600 px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-indigo-700"
                              >
                                🔗 查看來源帖 ↗
                              </a>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white"
                          >
                            {tab === "pending" ? "✏️ 編輯/補全座標" : "✏️ 編輯資料"}
                          </button>
                          {tab === "pending" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onApprove(p)}
                                className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white"
                              >
                                ✅ 批准上線
                              </button>
                            </>
                          ) : null}
                          {p.status !== "resolved" ? (
                            <button
                              type="button"
                              onClick={() => void onConfirmReunited(p)}
                              className={
                                Array.isArray(p.timeline) &&
                                p.timeline.some((e) => String(e?.text || "").includes("回報疑似已尋回"))
                                  ? "rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-400"
                                  : "rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white shadow-sm transition hover:bg-sky-700"
                              }
                            >
                              {Array.isArray(p.timeline) &&
                              p.timeline.some((e) => String(e?.text || "").includes("回報疑似已尋回"))
                                ? "🎉 確認已尋回結案"
                                : "🎉 標記已尋回"}
                            </button>
                          ) : null}
                          {(() => {
                            const digits = String(p.phone || "").replace(/\D/g, "");
                            const origin = "https://www.daydaypethk.com";
                            const caseUrl = `${origin}/sos/${p.id}`;
                            const unifiedNotifyMsg = [
                              `你好，我哋係日日寵 DayDayPet。我哋見到你嘅走失帖，已經幫你將個案放上日日寵尋寵地圖，等附近街坊可以一齊留意：${caseUrl}`,
                              "想自己管理返個案（更新資料、加相、尋回後結案），可以入個案頁㩒「認領個案」，用電郵登記就得，免費嘅。",
                              "如果毛孩已經尋回，或者資料有錯，請回覆我哋更新。日日寵唔會收費，亦唔會問你攞驗證碼或銀行資料。",
                            ].join("\n");
                            if (digits.length < 8) {
                              return (
                                <div className="flex flex-col gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(unifiedNotifyMsg);
                                        showToast("✅ 已複製通知文案", "success");
                                      } catch {
                                        const ta = document.createElement("textarea");
                                        ta.value = unifiedNotifyMsg;
                                        document.body.appendChild(ta);
                                        ta.select();
                                        document.execCommand("copy");
                                        document.body.removeChild(ta);
                                        showToast("✅ 已複製通知文案", "success");
                                      }
                                    }}
                                    className="rounded-xl bg-sky-600 px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-sky-700"
                                  >
                                    📋 複製通知文案
                                  </button>
                                  <details className="rounded-lg bg-sky-50/80 px-2 py-1 text-[10px] text-sky-950 ring-1 ring-sky-200">
                                    <summary className="cursor-pointer font-black select-none">
                                      👁️ 預覽通知文案（無電話個案）
                                    </summary>
                                    <p className="mt-1 whitespace-pre-wrap break-all font-medium leading-relaxed text-slate-700">
                                      {unifiedNotifyMsg}
                                    </p>
                                  </details>
                                </div>
                              );
                            }
                            const fullPhone = digits.startsWith("852") ? digits : digits.length === 8 ? `852${digits}` : digits;
                            const waHref = `https://wa.me/${fullPhone}?text=${encodeURIComponent(unifiedNotifyMsg)}`;
                            return (
                              <div className="flex flex-col gap-1">
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={unifiedNotifyMsg}
                                  className="rounded-xl bg-[#25D366] px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-[#1fb858]"
                                >
                                  💬 WhatsApp 通知
                                </a>
                                <details className="rounded-lg bg-emerald-50/80 px-2 py-1 text-[10px] text-emerald-950 ring-1 ring-emerald-200">
                                  <summary className="cursor-pointer font-black select-none">
                                    👁️ 預覽將發送訊息
                                  </summary>
                                  <p className="mt-1 whitespace-pre-wrap break-all font-medium leading-relaxed text-slate-700">
                                    {unifiedNotifyMsg}
                                  </p>
                                </details>
                              </div>
                            );
                          })()}
                          {tab === "pending" && p.user_id && !/^repost_/i.test(String(p.source_type || "")) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRejectModalPet(p);
                                setRejectReasonCode("duplicate");
                                setRejectCustomReason("");
                              }}
                              className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white shadow-sm hover:bg-rose-700"
                            >
                              ❌ 未通過（選原因）
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onDelete(p.id)}
                              className="rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white"
                            >
                              {tab === "pending" ? "❌ 拒絕刪除" : "❌ 刪除"}
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    });
                  })()}
                  {tab !== "rejected" && boardTotal > 0 ? (() => {
                    const totalPages = Math.max(1, Math.ceil(boardTotal / 20));
                    return (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <button
                          type="button"
                          disabled={loadingList || boardPage <= 1}
                          onClick={() => {
                            void loadList(tab, Math.max(1, boardPage - 1), adminSosSearch);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          ← 上一頁
                        </button>
                        <div className="text-xs font-black text-slate-700">
                          第 {boardPage} 頁／共 {totalPages} 頁（共 {boardTotal} 筆）
                        </div>
                        <button
                          type="button"
                          disabled={loadingList || boardPage >= totalPages}
                          onClick={() => {
                            void loadList(tab, Math.min(totalPages, boardPage + 1), adminSosSearch);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          下一頁 →
                        </button>
                      </div>
                    );
                  })() : null}
                </>
              )}
            </div>
          </div>
        </div>
          </main>
        </div>
      </div>

      {guidePlaceCreateModalOpen ? (
        <div className="fixed inset-0 z-[1390] bg-black/55 backdrop-blur-sm">
          <div className="flex min-h-full items-end justify-center p-0 lg:items-center lg:p-6">
            <div className="relative z-50 w-full max-w-4xl max-h-[92svh] overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl lg:rounded-3xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xl font-black text-slate-900">新增指南地點</div>
                  <div className="mt-1 text-sm font-semibold text-slate-500">
                    所有欄位、地址搜尋與地圖定位均在彈窗內完成
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeGuidePlaceCreateModal}
                  disabled={addingGuidePlace || uploadingGuidePlaceImage || locatingGuidePlaceForm || searchingGuidePlaceFormAddress}
                  className={[
                    "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
                    addingGuidePlace || uploadingGuidePlaceImage || locatingGuidePlaceForm || searchingGuidePlaceFormAddress
                      ? "opacity-50"
                      : "hover:bg-slate-200",
                  ].join(" ")}
                >
                  關閉
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
                <label className="block">
                  <div className="text-xs font-bold text-slate-600">大分類</div>
                  <select
                    value={guidePlaceForm.category_id}
                    onChange={(e) =>
                      setGuidePlaceForm((prev) => ({
                        ...prev,
                        category_id: e.target.value,
                        subcategory_ids: [],
                      }))
                    }
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    disabled={guideCategories.length === 0}
                  >
                    {guideCategories.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.icon} {row.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">子分類</div>
                  <div className="mt-2 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                    {guidePlaceSubcategoryOptions.length === 0 ? (
                      <span className="text-xs font-semibold text-slate-400">請先選擇可用子分類</span>
                    ) : (
                      guidePlaceSubcategoryOptions.map((row) => {
                        const checked = guidePlaceForm.subcategory_ids.includes(row.id);
                        return (
                          <button
                            key={row.id}
                            type="button"
                            onClick={() => toggleGuidePlaceFormSubcategory(row.id)}
                            className={[
                              "rounded-full px-3 py-2 text-xs font-black ring-1 transition",
                              checked
                                ? "bg-emerald-600 text-white ring-emerald-600"
                                : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
                            ].join(" ")}
                          >
                            {checked ? "✓ " : ""}{row.name}
                          </button>
                        );
                      })
                    )}
                  </div>
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">地點名稱</div>
                  <input
                    value={guidePlaceForm.name}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="例如：西貢海濱寵物共享公園"
                  />
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">地區</div>
                  <select
                    value={guidePlaceForm.district}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, district: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                  >
                    {GUIDE_PLACE_DISTRICTS.map((district) => (
                      <option key={district} value={district}>
                        {district}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block xl:col-span-2">
                  <div className="text-xs font-bold text-slate-600">詳細地址</div>
                  <input
                    value={guidePlaceForm.address}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, address: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="例如：西貢海濱長廊近碼頭入口"
                  />
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">營業時間</div>
                  <input
                    value={guidePlaceForm.opening_hours}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, opening_hours: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="例如：24小時開放 / 10:00 - 22:00"
                  />
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">查詢電話（選填）</div>
                  <input
                    value={guidePlaceForm.phone}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, phone: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="例如：2481 5435"
                  />
                </label>

                <div className="xl:col-span-2 space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                  <label className="flex items-center gap-2 text-xs font-black text-amber-950">
                    <input
                      type="checkbox"
                      checked={guidePlaceForm.is_temporarily_closed}
                      onChange={(e) =>
                        setGuidePlaceForm((prev) => ({
                          ...prev,
                          is_temporarily_closed: e.target.checked,
                        }))
                      }
                    />
                    🚧 標記為「暫時關閉 / 工程中」（前台顯示紅色警告徽章）
                  </label>
                  <div>
                    <div className="text-xs font-bold text-amber-900">
                      特別通告 / 彈性開放安排（選填，留空則不顯示通告框）
                    </div>
                    <textarea
                      rows={2}
                      value={guidePlaceForm.temporary_notice}
                      onChange={(e) =>
                        setGuidePlaceForm((prev) => ({
                          ...prev,
                          temporary_notice: e.target.value,
                        }))
                      }
                      placeholder="例如：進行工程暫時關閉，或星期日及公眾假期彈性開放。"
                      className="mt-1.5 w-full rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-amber-900">
                      ⏰ 自動恢復正常日期（選填・過了當日香港時間 23:59 自動解除通告）
                    </div>
                    <input
                      type="date"
                      value={guidePlaceForm.temporary_notice_until}
                      onChange={(e) =>
                        setGuidePlaceForm((prev) => ({
                          ...prev,
                          temporary_notice_until: e.target.value,
                        }))
                      }
                      className="mt-1.5 w-full max-w-xs rounded-2xl border border-amber-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div className="xl:col-span-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleGuidePlaceFormUseCurrentLocation}
                    disabled={locatingGuidePlaceForm}
                    className={[
                      "rounded-2xl px-4 py-3 text-sm font-black text-white",
                      locatingGuidePlaceForm ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {locatingGuidePlaceForm ? "定位中…" : "📍 獲取目前手機定位"}
                  </button>
                  <div className="flex items-center text-xs font-semibold leading-relaxed text-slate-500">
                    可用地圖落針或直接讀取定位，自動填入下方經緯度。
                  </div>
                </div>

                <div className="block xl:col-span-2">
                  <div className="text-xs font-bold text-slate-600">地點相片上傳</div>
                  <label
                    className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-300 hover:bg-emerald-50"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleGuidePlaceImageUpload(e.dataTransfer.files);
                    }}
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleGuidePlaceImageUpload(e.target.files ?? undefined)}
                    />
                    <div className="text-2xl">📸</div>
                    <div className="mt-2 text-sm font-black text-slate-900">
                      {uploadingGuidePlaceImage ? "相片上傳中…" : "拖放多張圖片到此處，或點擊多選上傳"}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-500">支援 JPG / PNG / WEBP，最多 5MB</div>
                  </label>
                  {guidePlaceForm.image_urls.length > 0 ? (
                    <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                        {guidePlaceForm.image_urls.map((url, index) => (
                          <div key={`${url}-${index}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                            <img src={url} alt={`指南地點預覽 ${index + 1}`} className="aspect-[4/3] w-full object-cover" />
                            <div className="flex items-center justify-between gap-2 px-3 py-2">
                              <div className="text-[11px] font-black text-slate-500">{index === 0 ? "封面" : `第 ${index + 1} 張`}</div>
                              <button
                                type="button"
                                onClick={() => removeGuidePlaceFormImageAt(index)}
                                className="rounded-xl bg-rose-100 px-2 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-200"
                              >
                                刪除
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="xl:col-span-2 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                  <AdminMiniMap
                    center={safeGuidePlaceFormMapCenter}
                    zoom={guidePlaceFormMapFocus?.zoom ?? 13}
                    focusCenter={guidePlaceFormMapFocus?.center ?? null}
                    focusZoom={guidePlaceFormMapFocus?.zoom}
                    invalidateSizeKey={guidePlaceCreateModalNonce}
                    pickEnabled
                    onPick={handleGuidePlaceFormMapPick}
                    markerPosition={guidePlaceFormMarkerPosition}
                    markerIcon={editMarkerIcon}
                    className="h-56 w-full"
                  />
                </div>

                <div className="xl:col-span-2">
                  <div className="text-xs font-bold text-slate-600">地址搜尋</div>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      value={guidePlaceFormAddressSearchQuery}
                      onChange={(e) => setGuidePlaceFormAddressSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        void handleGuidePlaceFormAddressSearch();
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="輸入地址並搜尋定位"
                    />
                    <button
                      type="button"
                      onClick={() => void handleGuidePlaceFormAddressSearch()}
                      disabled={searchingGuidePlaceFormAddress}
                      className={[
                        "rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-white sm:min-w-[96px]",
                        searchingGuidePlaceFormAddress ? "opacity-70" : "hover:bg-amber-600",
                      ].join(" ")}
                    >
                      {searchingGuidePlaceFormAddress ? "搜尋中…" : "搜尋"}
                    </button>
                  </div>
                </div>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">緯度</div>
                  <input
                    value={guidePlaceForm.latitude}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, latitude: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="22.3813"
                  />
                </label>

                <label className="block">
                  <div className="text-xs font-bold text-slate-600">經度</div>
                  <input
                    value={guidePlaceForm.longitude}
                    onChange={(e) => setGuidePlaceForm((prev) => ({ ...prev, longitude: e.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    placeholder="114.2702"
                  />
                </label>

                <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-black text-slate-900">設施標籤</div>
                      <div className="mt-1 text-xs font-semibold text-slate-500">以 Chip 形式點選即可加入 / 移除（與編輯頁完全同步）</div>
                    </div>
                    <div className="text-xs font-semibold text-slate-500">
                      已選 <span className="font-black text-slate-900">{guidePlaceForm.facility_tag_ids.length}</span> 個
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {loadingFacilityTags ? (
                      <div className="text-sm font-semibold text-slate-500">讀取中…</div>
                    ) : guidePlaceFacilityTags.length === 0 ? (
                      <div className="text-sm font-semibold text-slate-500">目前沒有可用標籤</div>
                    ) : (
                      guidePlaceFacilityTags.map((tag) => {
                        const selected = guidePlaceForm.facility_tag_ids.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleGuidePlaceFormFacilityTag(tag)}
                            className={[
                              "rounded-full px-4 py-2 text-xs font-black ring-1 transition",
                              selected
                                ? "bg-sky-600 text-white ring-sky-700"
                                : "bg-slate-50 text-slate-800 ring-slate-200 hover:bg-slate-100",
                            ].join(" ")}
                          >
                            {(tag.icon || "🏷️").trim()} {tag.name}
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                    <div className="text-sm font-black text-slate-900">＋ 即時新增標籤</div>
                    <div className="mt-1 text-xs font-semibold text-slate-500">新增後會自動加入到此地點</div>
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="block">
                        <div className="text-xs font-bold text-slate-600">Icon</div>
                        <input
                          value={guidePlaceFacilityTagQuickAddForm.icon}
                          onChange={(e) =>
                            setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, icon: e.target.value }))
                          }
                          className="mt-2 w-[84px] rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
                          placeholder="🏷️"
                        />
                      </label>
                      <label className="block">
                        <div className="text-xs font-bold text-slate-600">名稱</div>
                        <input
                          value={guidePlaceFacilityTagQuickAddForm.name}
                          onChange={(e) =>
                            setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          className="mt-2 w-[210px] rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
                          placeholder="例如：設有飲水機"
                        />
                      </label>
                      <label className="block">
                        <div className="text-xs font-bold text-slate-600">排序</div>
                        <input
                          value={guidePlaceFacilityTagQuickAddForm.sort_order}
                          onChange={(e) =>
                            setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, sort_order: e.target.value }))
                          }
                          className="mt-2 w-[84px] rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
                          inputMode="numeric"
                          placeholder="100"
                        />
                      </label>
                      <label className="block">
                        <div className="text-xs font-bold text-slate-600">關鍵字 (CSV)</div>
                        <input
                          value={guidePlaceFacilityTagQuickAddForm.match_keywords}
                          onChange={(e) =>
                            setGuidePlaceFacilityTagQuickAddForm((prev) => ({ ...prev, match_keywords: e.target.value }))
                          }
                          className="mt-2 w-[240px] rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
                          placeholder="例如：飲水機,water fountain"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void createGuidePlaceFacilityTagInline("create")}
                        disabled={addingGuidePlaceFacilityTagQuickAdd}
                        className={[
                          "rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm",
                          addingGuidePlaceFacilityTagQuickAdd ? "opacity-70" : "hover:bg-emerald-700",
                        ].join(" ")}
                      >
                        {addingGuidePlaceFacilityTagQuickAdd ? "新增中…" : "新增並選取"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeGuidePlaceCreateModal}
                  disabled={addingGuidePlace || uploadingGuidePlaceImage || locatingGuidePlaceForm || searchingGuidePlaceFormAddress}
                  className={[
                    "rounded-2xl bg-slate-100 px-5 py-4 text-sm font-black text-slate-900",
                    addingGuidePlace || uploadingGuidePlaceImage || locatingGuidePlaceForm || searchingGuidePlaceFormAddress
                      ? "opacity-50"
                      : "hover:bg-slate-200",
                  ].join(" ")}
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void createGuidePlace()}
                  disabled={addingGuidePlace}
                  className={[
                    "rounded-2xl bg-emerald-600 px-5 py-4 text-sm font-black text-white shadow-sm",
                    addingGuidePlace ? "opacity-70" : "hover:bg-emerald-700",
                  ].join(" ")}
                >
                  {addingGuidePlace ? "新增中…" : "➕ 新增指南地點"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {editingPet ? (
        <div className="fixed inset-0 z-[1400] bg-black/55 backdrop-blur-sm">
          <div className="flex min-h-full items-end justify-center p-0 lg:items-center lg:p-6">
            <div className="relative z-50 w-full max-w-5xl max-h-[92svh] overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl lg:rounded-3xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xl font-black text-slate-900">全功能案件超級編輯器</div>
                  <div className="mt-1 text-sm font-semibold text-slate-500">
                    可完整修正欄位、圖片、地址、座標與案件狀態，再儲存回 Supabase
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900"
                >
                  關閉
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="relative z-50 lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">案件類型</div>
                      <select
                        value={editingPet.case_type}
                        onChange={(e) =>
                          (() => {
                            const nextCaseType =
                              e.target.value === "found_rescued"
                                ? "found_rescued"
                                : e.target.value === "spotted_unrescued"
                                  ? "spotted_unrescued"
                                  : "lost";
                            updateEditingPet("case_type", nextCaseType);
                            updateEditingPet(
                              "source_type",
                              syncIdentityWithCaseType(
                                normalizeContactIdentity(editingPet.source_type, editingPet.case_type),
                                nextCaseType,
                              ),
                            );
                          })()
                        }
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      >
                        <option value="lost">走失</option>
                        <option value="spotted_unrescued">發現（未救起）</option>
                        <option value="found_rescued">發現（救起）</option>
                      </select>
                    </label>
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">寵物種類</div>
                      <select
                        value={editingPet.pet_type}
                        onChange={(e) => {
                          const nextPetType =
                            e.target.value === "dog"
                              ? "dog"
                              : e.target.value === "bird"
                                ? "bird"
                                : e.target.value === "other"
                                  ? "other"
                                  : "cat";
                          setEditingPet((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  pet_type: nextPetType,
                                  breed: nextPetType === prev.pet_type ? prev.breed : null,
                                }
                              : prev,
                          );
                        }}
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      >
                        <option value="cat">貓貓</option>
                        <option value="dog">狗狗</option>
                        <option value="bird">鸚鵡/雀鳥</option>
                        <option value="other">其他</option>
                      </select>
                    </label>
                  </div>

                  <label className="mt-4 block">
                    <div className="text-sm font-bold text-slate-700">詳細品種</div>
                    <select
                      value={typeof editingPet.breed === "string" ? editingPet.breed : ""}
                      onChange={(e) => updateEditingPet("breed", e.target.value ? e.target.value : null)}
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    >
                      <option value="">請選擇詳細品種</option>
                      {(() => {
                        const opts = getBreedOptionsForType(editingPet.pet_type);
                        const cur = typeof editingPet.breed === "string" ? editingPet.breed.trim() : "";
                        return (
                          <>
                            {cur && !opts.some((b) => b.breed_name === cur) ? (
                              <option value={cur}>{cur}</option>
                            ) : null}
                            {opts.map((breed) => (
                              <option key={breed.id} value={breed.breed_name}>
                                {breed.breed_name}
                              </option>
                            ))}
                          </>
                        );
                      })()}
                    </select>
                  </label>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">寵物名字</div>
                      <input
                        value={editingPet.pet_name}
                        onChange={(e) => updateEditingPet("pet_name", e.target.value)}
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">案件狀態</div>
                      <select
                        value={editingPet.status}
                        onChange={(e) =>
                          updateEditingPet(
                            "status",
                            e.target.value === "resolved"
                              ? "resolved"
                              : e.target.value === "pending"
                                ? "pending"
                                : "approved",
                          )
                        }
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      >
                        <option value="approved">approved（尋找中 / 顯示於前台地圖）</option>
                        <option value="resolved">resolved（已尋回 / 結案下架）</option>
                        <option value="pending">pending（下架並移回待審批池）</option>
                      </select>
                    </label>
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">聯絡電話</div>
                      <input
                        value={editingPet.phone}
                        onChange={(e) => updateEditingPet("phone", e.target.value)}
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      />
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
                        <input
                          type="checkbox"
                          id="editPrivacyToggle"
                          checked={editingPet.enable_privacy}
                          onChange={(e) => updateEditingPet("enable_privacy", e.target.checked)}
                          className="h-4 w-4 rounded text-blue-600"
                        />
                        <label htmlFor="editPrivacyToggle" className="cursor-pointer text-sm font-medium text-blue-800">
                          🛡️ 啟用防騙隱私保護 (隱藏電話號碼，聯絡時跳出防騙倒數彈窗)
                        </label>
                      </div>
                    </label>
                  </div>

                  <label className="block">
                    <div className="text-sm font-bold text-slate-700">地點文字描述</div>
                    <input
                      value={editingPet.location}
                      onChange={(e) => updateEditingPet("location", e.target.value)}
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    />
                  </label>

                  <label className="block">
                    <div className="text-sm font-bold text-slate-700">手動輸入地址</div>
                    <input
                      value={String(editingPet.manual_address || "")}
                      onChange={(e) => updateEditingPet("manual_address", e.target.value)}
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    />
                  </label>

                  {isInvalidLocationText(String(editingPet.location || "")) &&
                  String(editingPet.manual_address || "").trim() ? (
                    <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
                      <div className="text-sm font-black text-amber-900">提示：地點描述疑似無效</div>
                      <div className="mt-2 text-sm font-semibold text-amber-900/80">
                        目前「地點文字描述」看起來像 na / nil / 太短，前台與海報會優先用「手動地址」作顯示。
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingPet("location", String(editingPet.manual_address || "").trim())
                          }
                          className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-white"
                        >
                          一鍵用手動地址覆蓋地點描述
                        </button>
                        <div className="text-xs font-semibold text-amber-900/70">
                          手動地址：{String(editingPet.manual_address || "").trim()}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">時間</div>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="date"
                          value={safeEditingTimeParts.date}
                          onChange={(e) => {
                            const next = buildIsoFromLocalParts(
                              e.target.value,
                              safeEditingTimeParts.hour,
                              safeEditingTimeParts.minute,
                              safeEditingTimeParts.second,
                            );
                            updateEditingPet("lost_time", next);
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                        />
                        <select
                          value={safeEditingTimeParts.hour}
                          onChange={(e) => {
                            const next = buildIsoFromLocalParts(
                              safeEditingTimeParts.date,
                              e.target.value,
                              safeEditingTimeParts.minute,
                            );
                            updateEditingPet("lost_time", next);
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                        >
                          {Array.from({ length: 24 }).map((_, i) => {
                            const v = pad2(i);
                            return (
                              <option key={v} value={v}>
                                {v} 時
                              </option>
                            );
                          })}
                        </select>
                        <select
                          value={safeEditingTimeParts.minute}
                          onChange={(e) => {
                            const next = buildIsoFromLocalParts(
                              safeEditingTimeParts.date,
                              safeEditingTimeParts.hour,
                              e.target.value,
                            );
                            updateEditingPet("lost_time", next);
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                        >
                          {Array.from({ length: 60 }).map((_, i) => {
                            const v = pad2(i);
                            return (
                              <option key={v} value={v}>
                                {v} 分
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[
                          { label: "🌅 朝早", h: "09", m: "00", s: "01" },
                          { label: "☀️ 中午", h: "12", m: "00", s: "02" },
                          { label: "🌤️ 下午", h: "15", m: "00", s: "03" },
                          { label: "🌙 晚上", h: "20", m: "00", s: "04" },
                          { label: "🌌 凌晨", h: "02", m: "00", s: "05" },
                          { label: "❓ 時間不詳", h: "00", m: "00", s: "06" },
                        ].map((preset) => {
                          const curDate = editingPet.lost_time ? new Date(editingPet.lost_time) : null;
                          const isActive =
                            curDate != null &&
                            Number.isFinite(curDate.getTime()) &&
                            pad2(curDate.getHours()) === preset.h &&
                            curDate.getMinutes() === 0 &&
                            pad2(curDate.getSeconds()) === preset.s;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                const baseDate =
                                  safeEditingTimeParts.date ||
                                  parseIsoToLocalParts(new Date().toISOString())?.date ||
                                  "";
                                const next = buildIsoFromLocalParts(baseDate, preset.h, preset.m, preset.s);
                                updateEditingPet("lost_time", next);
                              }}
                              className={[
                                "rounded-xl px-2.5 py-1 text-[11px] font-bold ring-1 transition",
                                isActive
                                  ? "bg-emerald-600 text-white ring-emerald-600 shadow-sm"
                                  : "bg-slate-100 text-slate-700 ring-slate-200 hover:bg-slate-200",
                              ].join(" ")}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </label>
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">聯絡人身份 / 發佈方式</div>
                      <select
                        value={editingPet.source_type}
                        onChange={(e) =>
                          (() => {
                            const nextIdentity = normalizeContactIdentity(e.target.value, editingPet.case_type);
                            updateEditingPet("source_type", nextIdentity);
                            updateEditingPet("case_type", getDefaultCaseTypeForIdentity(nextIdentity));
                          })()
                        }
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      >
                        {CONTACT_IDENTITY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <div className="mt-2 text-xs font-semibold text-slate-500">
                        {getCaseIdentityCategoryLabel(
                          normalizeContactIdentity(editingPet.source_type, editingPet.case_type),
                        )}
                      </div>
                    </label>
                  </div>

                  {needsSourceLink(normalizeContactIdentity(editingPet.source_type, editingPet.case_type)) ? (
                    <label className="block">
                      <div className="text-sm font-bold text-slate-700">社交媒體原帖連結</div>
                      <input
                        value={String(editingPet.source_link || "")}
                        onChange={(e) => updateEditingPet("source_link", e.target.value)}
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      />
                    </label>
                  ) : null}

                  <label className="block">
                    <div className="text-sm font-bold text-slate-700">毛孩特徵</div>
                    <textarea
                      value={editingPet.features}
                      onChange={(e) => updateEditingPet("features", e.target.value)}
                      className="mt-2 min-h-[100px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                    />
                  </label>

                  <div className="rounded-3xl bg-slate-50 p-4 ring-1 ring-slate-200">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-black text-slate-900">實時目擊時間軸</div>
                        <div className="mt-1 text-xs font-semibold text-slate-600">
                          可新增 / 修改 / 刪除每一條「目擊時間 + 事件文字」，儲存後前台面板會同步更新。
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={addEditingTimelineItem}
                        className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white"
                      >
                        ➕ 新增
                      </button>
                    </div>

                    <div className="mt-4 space-y-3">
                      {editingTimeline.length === 0 ? (
                        <div className="text-sm font-semibold text-slate-600">
                          目前沒有時間軸資料（前台會顯示「暫無目擊紀錄更新」）。你可以按「新增」建立第一條。
                        </div>
                      ) : (
                        editingTimeline.map((t, idx) => (
                          <div key={`${t.time}-${idx}`} className="space-y-1.5">
                            <div className="grid grid-cols-12 gap-2">
                              <input
                                value={t.time}
                                onChange={(e) => updateEditingTimeline(idx, "time", e.target.value)}
                                className="col-span-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                placeholder="15:30"
                              />
                              <input
                                value={t.text}
                                onChange={(e) => updateEditingTimeline(idx, "text", e.target.value)}
                                className="col-span-7 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                placeholder="街坊A報料：在後巷見到蹤影"
                              />
                              <button
                                type="button"
                                onClick={() => deleteEditingTimelineItem(idx)}
                                className="col-span-2 rounded-2xl bg-red-600 px-2.5 py-2 text-xs font-black text-white hover:bg-red-700"
                              >
                                🗑️ 刪除
                              </button>
                            </div>
                            {t.reporterPhone || t.reporterEmail ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900">
                                <span>🔒 報料人私密聯絡（僅主人及管理員可見）：</span>
                                {t.reporterPhone ? (
                                  <a
                                    href={`tel:${t.reporterPhone.replace(/\s+/g, "")}`}
                                    className="underline hover:text-emerald-700"
                                  >
                                    📞 {t.reporterPhone}
                                  </a>
                                ) : null}
                                {t.reporterEmail ? (
                                  <a
                                    href={`mailto:${t.reporterEmail}`}
                                    className="underline hover:text-emerald-700"
                                  >
                                    ✉️ {t.reporterEmail}
                                  </a>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="block">
                    <div className="text-sm font-bold text-slate-700">照片管理</div>
                    <label
                      htmlFor="admin-edit-image"
                      className="mt-2 flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center"
                    >
                      {editingPet.image_url ? (
                        <div className="w-full">
                          <img
                            src={editingPet.image_url}
                            alt="案件圖片"
                            className="mx-auto h-56 w-full rounded-2xl object-cover shadow-md"
                          />
                          <div className="mt-3 text-xs font-bold text-slate-600">
                            點擊即可上傳新圖片並直接替換目前 URL
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="text-3xl">🖼️</div>
                          <div className="mt-2 text-sm font-black text-slate-900">
                            點擊上傳新相片並替換目前案件圖片
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-500">
                            支援 JPG / PNG / WEBP，大小上限 5MB
                          </div>
                        </>
                      )}
                    </label>
                    <input
                      id="admin-edit-image"
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const input = e.currentTarget;
                        const file = input.files?.[0];
                        if (!file) return;
                        void handleEditingImageUpload(file).finally(() => {
                          input.value = "";
                        });
                      }}
                    />
                    {editingUploadingImage ? (
                      <div className="mt-2 text-sm font-bold text-sky-700">圖片替換中…</div>
                    ) : null}
                  </div>
                </div>

                <div className="relative z-0 lg:col-span-5 space-y-4">
                  <div className="rounded-3xl bg-slate-50 p-4 ring-1 ring-slate-200">
                    <div className="text-sm font-black text-slate-900">智慧小地圖與座標</div>
                    <div className="mt-2 text-sm font-semibold text-slate-600">
                      可直接點小地圖落針，或手動輸入緯度 / 經度。
                    </div>
                    <div className="mt-4 h-72 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                      <AdminMiniMap
                        center={safeEditingMapCenter}
                        zoom={editingMapFocus?.zoom ?? 13}
                        focusCenter={editingMapFocus?.center ?? null}
                        focusZoom={editingMapFocus?.zoom}
                        pickEnabled
                        onPick={handleEditMapPick}
                        markerPosition={editingMarkerPosition}
                        markerIcon={editMarkerIcon}
                        className="h-full w-full"
                      />
                    </div>

                    <div className="mt-4">
                      <div className="text-sm font-bold text-slate-700">搜尋地址以定位</div>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <input
                          value={editingAddressSearchQuery}
                          onChange={(e) => setEditingAddressSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            void handleEditAddressSearch();
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                          placeholder="例如：西營盤第三街、旺角彌敦道 123 號"
                        />
                        <button
                          type="button"
                          onClick={() => void handleEditAddressSearch()}
                          disabled={editingSearchingAddress}
                          className={[
                            "rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-white sm:min-w-[124px]",
                            editingSearchingAddress ? "opacity-70" : "",
                          ].join(" ")}
                        >
                          {editingSearchingAddress ? "搜尋中…" : "搜尋地址"}
                        </button>
                      </div>
                      <div className="mt-2 text-xs font-semibold leading-relaxed text-slate-500">
                        優先使用香港政府官方地址查詢服務（ALS）精準定位，並自動填入下方經緯度。
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <label className="block">
                        <div className="text-sm font-bold text-slate-700">Latitude</div>
                        <input
                          value={editingPet.latitude == null ? "" : String(editingPet.latitude)}
                          onChange={(e) =>
                            updateEditingPet("latitude", parseOptionalCoordinate(e.target.value))
                          }
                          className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                          placeholder="22.3193"
                        />
                      </label>
                      <label className="block">
                        <div className="text-sm font-bold text-slate-700">Longitude</div>
                        <input
                          value={editingPet.longitude == null ? "" : String(editingPet.longitude)}
                          onChange={(e) =>
                            updateEditingPet("longitude", parseOptionalCoordinate(e.target.value))
                          }
                          className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                          placeholder="114.1694"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => void saveEditedPet(false)}
                  disabled={editingSaving || editingUploadingImage}
                  className={[
                    "rounded-2xl bg-slate-900 px-5 py-4 text-sm font-black text-white shadow-lg",
                    editingSaving || editingUploadingImage ? "opacity-70" : "",
                  ].join(" ")}
                >
                  {editingSaving ? "儲存中…" : editingUploadingImage ? "等待圖片上傳…" : "💾 儲存所有修改"}
                </button>
                <button
                  type="button"
                  onClick={() => void saveEditedPet(true)}
                  disabled={editingSaving || editingUploadingImage}
                  className={[
                    "rounded-2xl bg-emerald-600 px-5 py-4 text-sm font-black text-white shadow-lg",
                    editingSaving || editingUploadingImage ? "opacity-70" : "",
                  ].join(" ")}
                >
                  {editingSaving
                    ? "儲存中…"
                    : editingUploadingImage
                      ? "等待圖片上傳…"
                      : editingPet.status === "resolved" ? "🎉 儲存並標記已尋回" : "✅ 儲存並直接批准上線"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {rejectModalPet ? (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => setRejectModalPet(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-lg font-black text-slate-900">❌ 標記報料為「未通過」</div>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              毛孩：{rejectModalPet.pet_name}（系統會保留紀錄並自動由「日日寵 DayDayPet」寄電郵通知報料人原因）
            </p>
            <div className="mt-4 space-y-2">
              {[
                { code: "duplicate", label: "此個案在尋寵地圖已有（唔會叫佢再交）" },
                { code: "insufficient_info", label: "資料不足，請補充地點／相片／聯絡方法" },
                { code: "blurry_photo", label: "相片唔清晰，請重新上載" },
                { code: "custom", label: "自訂原因" },
              ].map((opt) => (
                <label
                  key={opt.code}
                  className={[
                    "flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm font-bold",
                    rejectReasonCode === opt.code
                      ? "border-rose-500 bg-rose-50 text-rose-900"
                      : "border-slate-200 bg-white text-slate-800",
                  ].join(" ")}
                >
                  <input
                    type="radio"
                    name="rejectReason"
                    checked={rejectReasonCode === opt.code}
                    onChange={() => setRejectReasonCode(opt.code)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            {rejectReasonCode === "custom" ? (
              <textarea
                rows={3}
                value={rejectCustomReason}
                onChange={(e) => setRejectCustomReason(e.target.value)}
                placeholder="輸入未通過原因（會電郵通知報料人）..."
                className="mt-3 w-full rounded-2xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-rose-500"
              />
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalPet(null)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void submitRejectPet()}
                disabled={rejectSubmitting}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
              >
                {rejectSubmitting ? "處理中..." : "確認未通過並通知用戶"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}