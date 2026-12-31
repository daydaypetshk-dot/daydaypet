"use client";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";

import { inferCanonicalBreed, matchesSosBreedFilter } from "@/lib/pets/breed-match";
import { validateHkPhone } from "@/lib/pets/phone-validation";

import dynamic from "next/dynamic";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { DivIcon } from "leaflet";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { RealtimeChannel, Session, User } from "@supabase/supabase-js";

import {
  type CaseIdentityCategory,
  CONTACT_IDENTITY_OPTIONS,
  getCaseIdentityCategory,
  getDefaultCaseTypeForIdentity,
  needsSourceLink,
  normalizeContactIdentity,
  syncIdentityWithCaseType,
  type ContactIdentityType,
} from "@/lib/pets/contact-identity";
import AppToast from "@/components/AppToast";
import GuidePlaceDetailModal from "@/components/guide/GuidePlaceDetailModal";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import MySosCasesModal from "@/components/sos/MySosCasesModal";
import PetPassportModal from "@/components/sos/PetPassportModal";
import { SidebarFilterControls, SidebarResultsList } from "@/components/MapSidebarList";
import { MapAttributionLink } from "@/components/SiteFooterNotice";
import PhotoWatermarkOverlay from "@/components/PhotoWatermarkOverlay";
import type { SosMapCanvasProps } from "@/components/SosMapCanvas";
import { downloadPosterPdf, type PetFormValues } from "@/components/PosterGenerator";
import SosCaseDetailModal from "@/components/sos/SosCaseDetailModal";
import SosMobileFab from "@/components/sos/SosMobileFab";
import GoldenHourChecklistModal from "@/components/sos/GoldenHourChecklistModal";
import { NotificationHelpModal, ScamWarningModal } from "@/components/sos/SosInfoModals";
import {
  SosBreedFilterChip,
  type SosCase,
  sosCaseMatchesKeyword,
  type SosSpeciesFilter,
  SosSpeciesFilterButton,
  toSosCaseFromRow,
} from "@/components/sos/SosListPrimitives";
import TimelineImageLightbox from "@/components/sos/TimelineImageLightbox";
import type { PetRow, PetTimelineItem } from "@/lib/pets/db";
import {
  buildCoordinateKey,
  type FacilityTagOption,
  getGuidePlaceFeatureBadges,
  type GuideCategoryOption,
  guideItemMatchesFacilityTag,
  guideItemMatchesKeyword,
  guideItemMatchesTag,
  type GuidePlaceRow,
  haversineMeters,
  isActiveFeaturedPlace,
  type LifeGuideItem,
  offsetOverlappingPosition,
  parseGuidePlaceMetadata,
  parseLeafletCoordinate,
} from "@/lib/pets/guide-utils";
import {
  geocodeHongKongAddress,
  reverseGeocodeHongKong,
  searchHongKongAddresses,
  type GeocodeResult,
} from "@/lib/pets/geocoding";
import { fileToDataUrl, uploadPetImage } from "@/lib/pets/image-upload";
import {
  ALL_DISTRICTS_TOKEN,
  getDistrictCheckboxOptions,
  getRealtimeChannelNames,
  getSubscriptionDistrictLabels,
  getSubscriptionDistrictSummary,
  normalizeSubscriptionDistricts,
  type SubscriptionDistrict,
} from "@/lib/push/district-selection";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useSiteLogo } from "@/lib/site-logo/client";

type Mode = "life" | "sos";

type MapLegendFilterState = Record<CaseIdentityCategory, boolean>;

type DistrictNotificationKind = "NEW_CASE" | "NEW_SIGHTING";

type DistrictNotification = {
  id: string;
  kind: DistrictNotificationKind;
  district: string;
  title: string;
  message: string;
  petId: string;
  imageUrl?: string;
  latitude?: number;
  longitude?: number;
  createdAt: number;
  unread: boolean;
};

type AppNotification = {
  id: string;
  title: string;
  content: string;
  isRead: boolean;
  createdAt: string;
  petId: string | null;
};

type PushSubscriptionJson = {
  endpoint: string;
  expirationTime?: number | null;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
};

type AddressSuggestion = GeocodeResult & {
  id: string;
};

type PetBreedOption = {
  id: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed_name: string;
  sort_order: number;
};

const FOLLOW_DISTRICTS_STORAGE_KEY = "daydaypet_follow_districts_v2";
const NOTIFICATIONS_STORAGE_KEY = "daydaypet_notifications_v1";
const PUSH_SUBSCRIBED_DISTRICTS_STORAGE_KEY = "daydaypet_push_subscribed_districts_v2";
const AUTH_REFRESH_RETRY_DELAYS_MS = [0, 250, 700, 1500];

type CitizenReportForm = {
  caseType: "lost" | "spotted_unrescued" | "found_rescued";
  petType: Exclude<SosSpeciesFilter, "all">;
  breed: string;
  sourceType: ContactIdentityType;
  sourceLink: string;
  petName: string;
  phone: string;
  location: string;
  lostTime: string;
  features: string;
  latitude: number | null;
  longitude: number | null;
  manualAddress: string;
  imageUrl: string;
  email: string;
  enablePrivacy: boolean;
};

type MapFocusPoint = {
  center: [number, number];
  zoom?: number;
};

const PENDING_REPORT_STORAGE_KEY = "pending_report_data";
const DEFAULT_MAP_LEGEND_FILTERS: MapLegendFilterState = {
  seeking: true,
  sighting: true,
  rescued: true,
};

const HK_MOBILE_FULL_BOUNDS: [[number, number], [number, number]] = [
  [22.16, 113.80],
  [22.54, 114.37],
];

const HONG_KONG_DISTRICTS: Record<string, { center: [number, number]; zoom: number }> = {
  全部: { center: [22.34, 114.07], zoom: 12 },
  中西區: { center: [22.2867, 114.1557], zoom: 14 },
  灣仔區: { center: [22.2797, 114.1717], zoom: 14 },
  東區: { center: [22.2841, 114.2241], zoom: 14 },
  南區: { center: [22.2473, 114.1588], zoom: 14 },
  油尖旺區: { center: [22.3116, 114.1707], zoom: 14 },
  深水埗區: { center: [22.3294, 114.1606], zoom: 14 },
  九龍城區: { center: [22.3233, 114.1903], zoom: 14 },
  黃大仙區: { center: [22.3422, 114.196], zoom: 14 },
  觀塘區: { center: [22.3104, 114.2231], zoom: 14 },
  葵青區: { center: [22.3549, 114.1261], zoom: 14 },
  荃灣區: { center: [22.3686, 114.1131], zoom: 14 },
  屯門區: { center: [22.3916, 113.9709], zoom: 14 },
  元朗區: { center: [22.4456, 114.0222], zoom: 14 },
  北區: { center: [22.4947, 114.1381], zoom: 14 },
  大埔區: { center: [22.4508, 114.1642], zoom: 14 },
  沙田區: { center: [22.3757, 114.183], zoom: 14 },
  西貢區: { center: [22.3814, 114.2705], zoom: 14 },
  離島區: { center: [22.2611, 113.9461], zoom: 12 },
};

const HONG_KONG_DISTRICT_OPTIONS = Object.keys(HONG_KONG_DISTRICTS);

const SosMapCanvas = dynamic(() => import("@/components/SosMapCanvas"), {
  ssr: false,
});

const InlineReportMiniMap = dynamic(() => import("@/components/AdminMiniMap"), {
  ssr: false,
});

const defaultCitizenReportForm = (): CitizenReportForm => ({
  caseType: "lost",
  petType: "cat",
  breed: "",
  sourceType: "owner",
  sourceLink: "",
  petName: "",
  phone: "",
  location: "",
  lostTime: new Date().toISOString(),
  features: "",
  latitude: null,
  longitude: null,
  manualAddress: "",
  imageUrl: "",
  email: "",
  enablePrivacy: true,
});

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function parseIsoToLocalParts(value: string): { date: string; hour: string; minute: string } | null {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const hour = pad2(d.getHours());
  const minute = pad2(d.getMinutes());
  return { date, hour, minute };
}

function buildIsoFromLocalParts(date: string, hour: string, minute: string) {
  if (!date) return "";
  const d = new Date(`${date}T${hour}:${minute}:00`);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toISOString();
}

function getPushSubscriptionErrorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error || "");
  const lower = raw.toLowerCase();
  if (lower.includes("push service not available")) {
    return "你嘅手機或瀏覽器暫時未能開啟離線通知，但你仍可喺網站內收到最新消息。";
  }
  if (lower.includes("permission denied") || lower.includes("denied")) {
    return "瀏覽器已封鎖通知權限，請先到網址列旁的權限設定開啟通知。";
  }
  if (lower.includes("no active service worker")) {
    return "通知服務尚未準備完成，請重新整理頁面後再試。";
  }
  if (lower.includes("registration failed")) {
    return "暫時未能開啟通知，請重新整理頁面後再試。";
  }
  return "你嘅裝置或瀏覽器暫時唔支援離線通知，但你仍可喺網站內睇到最新消息。";
}

function waitForMs(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/\-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function toPosterValuesFromCase(c: SosCase): PetFormValues {
  return {
    petName: c.title,
    location: c.locationName,
    lostTime: c.lostTime,
    features: c.features,
    phone: c.phone,
    qrUrl: c.sourceUrl,
    petImage: c.photoUrl,
    mapSnapshotUrl: "",
    caseType: c.caseType,
  };
}

function buildMarkerHtml(avatarUrl: string, pulseColor: "red" | "blue" | "green") {
  const markerClass = pulseColor === "red" ? "dp-marker-red" : pulseColor === "green" ? "dp-marker-green" : "dp-marker-blue";
  const safeUrl = String(avatarUrl || "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const content = safeUrl
    ? `<img class="dp-marker-img" src="${safeUrl}" alt="" />`
    : `<div class="dp-marker-fallback" aria-hidden="true">🐾</div>`;
  return `<div class="dp-marker ${markerClass}">${content}</div>`;
}

function buildDivIcon(
  Lmod: typeof import("leaflet"),
  avatarUrl: string,
  pulseColor: "red" | "blue" | "green",
): DivIcon {
  return Lmod.divIcon({
    className: "dp-div-icon",
    html: buildMarkerHtml(avatarUrl, pulseColor),
    iconSize: [45, 45],
    iconAnchor: [22.5, 22.5],
  });
}

function buildReportLocationIcon(Lmod: typeof import("leaflet")): DivIcon {
  return Lmod.divIcon({
    className: "dp-div-icon",
    html: `
      <div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#0f172a;border:3px solid #ffffff;box-shadow:0 10px 24px rgba(15,23,42,0.35);color:#ffffff;font-size:16px;line-height:1;">
        📍
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

function buildGuidePlaceIcon(Lmod: typeof import("leaflet")): DivIcon {
  return Lmod.divIcon({
    className: "dp-div-icon",
    html: `
      <div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#f97316;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.18);color:#ffffff;font-size:14px;line-height:1;">
        📍
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
}

function buildMyLocationIcon(Lmod: typeof import("leaflet")): DivIcon {
  return Lmod.divIcon({
    className: "dp-div-icon",
    html: `
      <div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 10px 24px rgba(37,99,235,0.25);">
        <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export default function Home() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const { effectiveLogoUrl } = useSiteLogo();
  const SOS_ENABLED = (() => {
    const raw = String(process.env.NEXT_PUBLIC_ENABLE_SOS ?? "")
      .trim()
      .toLowerCase();
    if (!raw) return true;
    return raw !== "0" && raw !== "false" && raw !== "off";
  })();
  const [mode, setMode] = useState<Mode>(SOS_ENABLED ? "sos" : "life");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("mode");
    if (requested === "life" || (requested === "sos" && SOS_ENABLED)) {
      queueMicrotask(() => setMode(requested));
    }
  }, [SOS_ENABLED]);
  const [lifeGuideCategory, setLifeGuideCategory] = useState<string>("");
  const [lifeGuideSubcategory, setLifeGuideSubcategory] = useState<string>("all");
  const [sosSpeciesFilter, setSosSpeciesFilter] = useState<SosSpeciesFilter>("all");
  const [sosBreedFilter, setSosBreedFilter] = useState<string>("all");
  const [mapLegendFilters, setMapLegendFilters] = useState<MapLegendFilterState>(DEFAULT_MAP_LEGEND_FILTERS);
  const [isLegendExpanded, setIsLegendExpanded] = useState(false);
  const [selectedPetId, setSelectedPetId] = useState<string>("");
  const [selectedGuidePlaceId, setSelectedGuidePlaceId] = useState<string>("");
  const [sosSearchQuery, setSosSearchQuery] = useState("");
  const [guideSearchQuery, setGuideSearchQuery] = useState("");
  const [selectedFacilityTagIds, setSelectedFacilityTagIds] = useState<string[]>([]);
  const [only24hEmergency, setOnly24hEmergency] = useState(false);
  const [facilityTagsExpanded, setFacilityTagsExpanded] = useState(false);
  const [guideSubmissionOpen, setGuideSubmissionOpen] = useState(false);
  const [focusedPetId, setFocusedPetId] = useState<string>("");
  const [mapLoadTimedOut, setMapLoadTimedOut] = useState(false);
  const [isListCollapsed, setIsListCollapsed] = useState(false);
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [mobileDrawerDragY, setMobileDrawerDragY] = useState(0);
  const mobileDrawerTouchStartYRef = useRef<number | null>(null);
  const mobileDrawerLastDeltaYRef = useRef<number>(0);
  const mobileDrawerTouchHandledAtRef = useRef<number>(0);
  const [isMdUp, setIsMdUp] = useState(false);
  const [selectedDistrict, setSelectedDistrict] = useState("全部");
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const [isLocatingMyLocation, setIsLocatingMyLocation] = useState(false);
  const [isQuickDownloading, setIsQuickDownloading] = useState(false);
  const [iconByCaseId, setIconByCaseId] = useState<Map<string, DivIcon>>(new Map());
  const [leafletModule, setLeafletModule] = useState<typeof import("leaflet") | null>(null);
  const [remoteCases, setRemoteCases] = useState<SosCase[] | null>(null);
  const [isLoadingSosCases, setIsLoadingSosCases] = useState(true);
  const [sosCasesError, setSosCasesError] = useState<string | null>(null);
  const [guidePlacesError, setGuidePlacesError] = useState<string | null>(null);
  const [guidePlacesReloadKey, setGuidePlacesReloadKey] = useState(0);
  const [session, setSession] = useState<Session | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [showExtraReportFields, setShowExtraReportFields] = useState(false);
  const [reportSuccessOpen, setReportSuccessOpen] = useState(false);
  const [goldenHourOpen, setGoldenHourOpen] = useState(false);
  const [bodyMounted, setBodyMounted] = useState(false);
  const [reportForm, setReportForm] = useState<CitizenReportForm>(defaultCitizenReportForm);
  const [pickedInlineAddress, setPickedInlineAddress] = useState<string>("");
  const locationManuallyEditedRef = useRef<boolean>(false);
  const manualAddressManuallyEditedRef = useRef<boolean>(false);
  const inlinePickSeqRef = useRef<number>(0);
  const [isReverseGeocodingInline, setIsReverseGeocodingInline] = useState(false);
  const [petBreedOptions, setPetBreedOptions] = useState<PetBreedOption[]>([]);
  const [guideCategories, setGuideCategories] = useState<GuideCategoryOption[]>([]);
  const [guidePlaces, setGuidePlaces] = useState<GuidePlaceRow[]>([]);
  const [facilityTags, setFacilityTags] = useState<FacilityTagOption[]>([]);
  const [isLoadingPetBreeds, setIsLoadingPetBreeds] = useState(false);
  const [isLoadingGuideCategories, setIsLoadingGuideCategories] = useState(false);
  const [isLoadingGuidePlaces, setIsLoadingGuidePlaces] = useState(false);
  const [isLoadingFacilityTags, setIsLoadingFacilityTags] = useState(false);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [isPickLocationMode, setIsPickLocationMode] = useState(false);
  const [reportMapFocus, setReportMapFocus] = useState<MapFocusPoint | null>(null);
  const [sosMapFocus, setSosMapFocus] = useState<MapFocusPoint | null>(null);
  const [guideMapFocus, setGuideMapFocus] = useState<MapFocusPoint | null>(null);
  const [mobileFullBoundsNonce, setMobileFullBoundsNonce] = useState<number>(1);
  const [isSearchingManualAddress, setIsSearchingManualAddress] = useState(false);
  const [manualAddressSuggestions, setManualAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [manualAddressDropdownOpen, setManualAddressDropdownOpen] = useState(false);

  useEffect(() => {
    if (SOS_ENABLED) return;
    if (mode === "sos") setMode("life");
  }, [SOS_ENABLED, mode]);
  const [manualAddressActiveIndex, setManualAddressActiveIndex] = useState<number>(-1);
  const manualAddressSearchAbortRef = useRef<AbortController | null>(null);
  const manualAddressDebounceRef = useRef<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<"error" | "success">("error");
  const [timelineReportOpen, setTimelineReportOpen] = useState(false);
  const [timelineReportTime, setTimelineReportTime] = useState("");
  const [timelineReportText, setTimelineReportText] = useState("");
  const [timelineReportPhone, setTimelineReportPhone] = useState("");
  const [timelineReportEmail, setTimelineReportEmail] = useState("");
  const [timelineReportImageUrl, setTimelineReportImageUrl] = useState("");
  const [isTimelineLightboxOpen, setIsTimelineLightboxOpen] = useState(false);
  const [timelineLightboxImageUrl, setTimelineLightboxImageUrl] = useState("");
  const [isSubmittingTimelineReport, setIsSubmittingTimelineReport] = useState(false);
  const [showScamWarningModal, setShowScamWarningModal] = useState(false);
  const [warningCountdown, setWarningCountdown] = useState(3);
  const [pendingContactHref, setPendingContactHref] = useState("");
  const [pendingContactKind, setPendingContactKind] = useState<"whatsapp" | "tel" | null>(null);
  const [followDistricts, setFollowDistricts] = useState<SubscriptionDistrict[]>([ALL_DISTRICTS_TOKEN]);
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false);
  const [pmUnreadCount, setPmUnreadCount] = useState(0);
  const prevPmUnreadRef = useRef(-1);
  const [notifications, setNotifications] = useState<DistrictNotification[]>([]);
  const [appNotifications, setAppNotifications] = useState<AppNotification[]>([]);
  const [liveNotification, setLiveNotification] = useState<DistrictNotification | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authLoginEmail, setAuthLoginEmail] = useState("");
  const [isSendingAuthEmail, setIsSendingAuthEmail] = useState(false);
  const [authEmailNotice, setAuthEmailNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [desktopMoreMenuOpen, setDesktopMoreMenuOpen] = useState(false);
  const [mySosModalOpen, setMySosModalOpen] = useState(false);
  const [petPassportModalOpen, setPetPassportModalOpen] = useState(false);
  const [isStartingGoogleAuth, setIsStartingGoogleAuth] = useState(false);
  const [notificationPermissionState, setNotificationPermissionState] = useState<NotificationPermission | "unsupported">("default");
  const [notificationHelpModalOpen, setNotificationHelpModalOpen] = useState(false);
  const [showDesktopPermissionHint, setShowDesktopPermissionHint] = useState(false);
  const [savedPushDistricts, setSavedPushDistricts] = useState<SubscriptionDistrict[]>([]);
  const [guideIconByPlaceId, setGuideIconByPlaceId] = useState<Map<string, DivIcon>>(new Map());
  const [focusedGuidePlaceId, setFocusedGuidePlaceId] = useState("");
  const districtChannelRefs = useRef<RealtimeChannel[]>([]);
  const mobileHeaderRef = useRef<HTMLDivElement | null>(null);
  const [mobileHeaderHeight, setMobileHeaderHeight] = useState(0);
  const topFiltersRef = useRef<HTMLDivElement | null>(null);
  const pendingReportSyncingRef = useRef(false);
  const didAutoFocusRemoteCasesRef = useRef(false);
  const currentUserIdRef = useRef<string | null>(null);
  const lastPushDistrictSyncRef = useRef<string | null>(null);
  const scamWarningIntervalRef = useRef<number | null>(null);
  const sosListContainerRef = useRef<HTMLDivElement | null>(null);
  const mobileListContainerRef = useRef<HTMLDivElement | null>(null);
  const sosCardRefMap = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const guideCardRefMap = useRef<Map<string, HTMLDivElement | null>>(new Map());

  const reportTimeParts = useMemo(() => {
    return parseIsoToLocalParts(reportForm.lostTime) ?? parseIsoToLocalParts(new Date().toISOString())!;
  }, [reportForm.lostTime]);

  const filteredPetBreedOptions = useMemo(() => {
    if (reportForm.petType !== "cat" && reportForm.petType !== "dog" && reportForm.petType !== "bird" && reportForm.petType !== "other") return [];
    return petBreedOptions.filter((item) => item.pet_type === reportForm.petType);
  }, [petBreedOptions, reportForm.petType]);

  const filteredSosBreedOptions = useMemo(() => {
    if (sosSpeciesFilter !== "cat" && sosSpeciesFilter !== "dog" && sosSpeciesFilter !== "bird" && sosSpeciesFilter !== "other") return [];
    return petBreedOptions.filter((item) => item.pet_type === sosSpeciesFilter);
  }, [petBreedOptions, sosSpeciesFilter]);

  const selectedGuideCategory = useMemo(() => {
    if (!lifeGuideCategory) return null;
    return guideCategories.find((item) => item.name === lifeGuideCategory) ?? null;
  }, [guideCategories, lifeGuideCategory]);

  const allGuideSubcategories = useMemo(
    () => guideCategories.flatMap((item) => item.subcategories.map((sub) => ({ ...sub, category_name: item.name, category_icon: item.icon }))),
    [guideCategories],
  );

  const guideCategoryMap = useMemo(() => new Map(guideCategories.map((item) => [item.id, item])), [guideCategories]);
  const guideSubcategoryMap = useMemo(() => new Map(allGuideSubcategories.map((item) => [item.id, item])), [allGuideSubcategories]);

  const filteredGuideSubcategories = useMemo(() => {
    return selectedGuideCategory?.subcategories ?? [];
  }, [selectedGuideCategory]);

  const show24hEmergencyFilter = useMemo(() => {
    return Boolean(selectedGuideCategory && /獸醫|診所|醫院/.test(selectedGuideCategory.name));
  }, [selectedGuideCategory]);

  const visibleFacilityTags = useMemo(() => {
    if (!selectedGuideCategory || facilityTags.length === 0) return [];
    if (/公園|草地|休憩/.test(selectedGuideCategory.name)) {
      return facilityTags;
    }
    const placesInCategory = guidePlaces.filter((item) => item.category_id === selectedGuideCategory.id);
    if (placesInCategory.length === 0) return [];
    return facilityTags.filter((tag) =>
      placesInCategory.some((place) => guideItemMatchesFacilityTag(place, tag)),
    );
  }, [facilityTags, guidePlaces, selectedGuideCategory]);

  const filteredGuideItems = useMemo(() => {
    if (!selectedGuideCategory) return [];
    const selected = String(selectedDistrict || "").trim() || "全部";
    const activeFacilityTags = facilityTags.filter((t) => selectedFacilityTagIds.includes(t.id));

    const items = guidePlaces
      .map((item) => {
        const category = guideCategoryMap.get(item.category_id);
        const subcategoryNames = (Array.isArray(item.subcategory_ids) && item.subcategory_ids.length > 0
          ? item.subcategory_ids
          : [item.subcategory_id]
        )
          .map((id) => guideSubcategoryMap.get(id)?.name ?? null)
          .filter(Boolean) as string[];
        const lat = parseLeafletCoordinate(item.latitude);
        const lng = parseLeafletCoordinate(item.longitude);
        const position = lat != null && lng != null ? ([lat, lng] as [number, number]) : null;
        const distance_meters =
          myLocation && position ? haversineMeters([myLocation.lat, myLocation.lng], position) : null;
        return {
          ...item,
          title: item.name,
          category_name: category?.name ?? "未分類",
          category_icon: category?.icon ?? "📍",
          subcategory_name: subcategoryNames[0] ?? "未分類",
          subcategory_names: subcategoryNames,
          position,
          featureBadges: getGuidePlaceFeatureBadges(item, facilityTags),
          distance_meters,
          parsedMetadata: parseGuidePlaceMetadata(item.metadata),
        } satisfies LifeGuideItem;
      })
      .filter((item) => {
        if (selected !== "全部" && item.district !== selected) return false;
        if (only24hEmergency && !item.parsedMetadata.is24hEmergency) return false;
        for (const tag of activeFacilityTags) {
          if (!guideItemMatchesFacilityTag(item, tag)) return false;
        }
        if (guideSearchQuery.trim() && !guideItemMatchesKeyword(item, guideSearchQuery)) return false;
        return true;
      });

    const trimmedQuery = guideSearchQuery.trim().toLowerCase();
    const inCurrentCategory = items.filter((item) => {
      if (item.category_id !== selectedGuideCategory.id) return false;
      if (lifeGuideSubcategory !== "all" && !guideItemMatchesTag(item, lifeGuideSubcategory)) return false;
      return true;
    });

    // If user typed a keyword and current category has matches, stay in current category;
    // if current category has 0 matches, fall back to cross-category matches so searching "N24" always finds N24 vet!
    const finalItems =
      trimmedQuery && inCurrentCategory.length === 0 ? items : inCurrentCategory;

    const getQueryScore = (item: LifeGuideItem) => {
      if (!trimmedQuery) return 0;
      const name = String(item.name || "").toLowerCase();
      const addr = String(item.address || "").toLowerCase();
      const dist = String(item.district || "").toLowerCase();
      if (name === trimmedQuery) return 120;
      if (name.startsWith(trimmedQuery)) return 100;
      if (name.includes(trimmedQuery)) return 80;
      if (dist.includes(trimmedQuery) || addr.includes(trimmedQuery)) return 40;
      return 10;
    };

    finalItems.sort((a, b) => {
      if (trimmedQuery) {
        const scoreDiff = getQueryScore(b) - getQueryScore(a);
        if (scoreDiff !== 0) return scoreDiff;
      }
      const featDiff = (isActiveFeaturedPlace(b) ? 1 : 0) - (isActiveFeaturedPlace(a) ? 1 : 0);
      if (featDiff !== 0) return featDiff;
      if (myLocation) {
        const da = a.distance_meters;
        const db = b.distance_meters;
        if (da != null && db != null) return da - db;
        if (da != null) return -1;
        if (db != null) return 1;
      }
      return 0;
    });

    return finalItems;
  }, [
    facilityTags,
    guideCategoryMap,
    guidePlaces,
    guideSearchQuery,
    guideSubcategoryMap,
    lifeGuideSubcategory,
    myLocation,
    only24hEmergency,
    selectedDistrict,
    selectedFacilityTagIds,
    selectedGuideCategory,
  ]);

  useEffect(() => {
    setSosBreedFilter("all");
  }, [sosSpeciesFilter]);

  useEffect(() => {
    setLifeGuideSubcategory("all");
  }, [lifeGuideCategory]);

  useEffect(() => {
    if (!reportModalOpen) return;
    if (reportForm.lostTime.trim()) return;
    const iso = buildIsoFromLocalParts(reportTimeParts.date, reportTimeParts.hour, reportTimeParts.minute);
    if (!iso) return;
    setReportForm((prev) => ({ ...prev, lostTime: iso }));
  }, [reportModalOpen, reportForm.lostTime, reportTimeParts.date, reportTimeParts.hour, reportTimeParts.minute]);

  useEffect(() => {
    let cancelled = false;

    const loadPetBreeds = async () => {
      setIsLoadingPetBreeds(true);
      try {
        const res = await fetch("/api/pet-breeds", { method: "GET", cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { items?: PetBreedOption[]; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "讀取品種資料失敗");
        if (!cancelled) {
          setPetBreedOptions(Array.isArray(json?.items) ? json.items : []);
        }
      } catch {
        if (!cancelled) {
          setPetBreedOptions([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPetBreeds(false);
        }
      }
    };

    void loadPetBreeds();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadGuideCategories = async () => {
      setIsLoadingGuideCategories(true);
      try {
        const res = await fetch("/api/guide-categories", { method: "GET", cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { items?: GuideCategoryOption[]; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "讀取指南分類失敗");
        if (!cancelled) {
          setGuideCategories(Array.isArray(json?.items) ? json.items : []);
        }
      } catch {
        if (!cancelled) {
          setGuideCategories([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingGuideCategories(false);
        }
      }
    };

    void loadGuideCategories();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadGuidePlaces = async () => {
      setIsLoadingGuidePlaces(true);
      setGuidePlacesError(null);
      try {
        const res = await fetch("/api/guide-places", { method: "GET", cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { items?: GuidePlaceRow[]; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "讀取指南地點失敗");
        if (!cancelled) {
          setGuidePlaces(Array.isArray(json?.items) ? json.items : []);
        }
      } catch (err) {
        if (!cancelled) {
          setGuidePlaces([]);
          setGuidePlacesError(err instanceof Error && err.message ? err.message : "讀取指南地點失敗，請稍後再試。");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingGuidePlaces(false);
        }
      }
    };

    void loadGuidePlaces();

    return () => {
      cancelled = true;
    };
  }, [guidePlacesReloadKey]);

  // Auto-refresh guide places when returning to this tab (e.g. after editing in Admin Dashboard)
  useEffect(() => {
    if (typeof document === "undefined") return;
    let lastRefreshAt = Date.now();
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRefreshAt < 10_000) return;
      lastRefreshAt = Date.now();
      setGuidePlacesReloadKey((n) => n + 1);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadFacilityTags = async () => {
      setIsLoadingFacilityTags(true);
      try {
        const res = await fetch("/api/facility-tags", { method: "GET", cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { items?: FacilityTagOption[]; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "讀取設施標籤失敗");
        if (!cancelled) {
          setFacilityTags(Array.isArray(json?.items) ? json.items : []);
        }
      } catch {
        if (!cancelled) {
          setFacilityTags([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingFacilityTags(false);
        }
      }
    };

    void loadFacilityTags();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (guideCategories.length === 0) {
      if (lifeGuideCategory) setLifeGuideCategory("");
      return;
    }
    if (guideCategories.some((item) => item.name === lifeGuideCategory)) return;
    setLifeGuideCategory(guideCategories[0].name);
  }, [guideCategories, lifeGuideCategory]);

  const mapVisualClassName = useMemo(() => {
    if (mode === "sos") return "filter-none md:filter md:brightness-75 md:contrast-110 md:saturate-75";
    return "filter-none";
  }, [mode]);

  const isLoggedIn = Boolean(session?.user?.id);
  const unreadDistrictCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.unread ? 1 : 0), 0),
    [notifications],
  );
  const unreadAppCount = useMemo(
    () => appNotifications.reduce((acc, n) => acc + (n.isRead ? 0 : 1), 0),
    [appNotifications],
  );
  useEffect(() => {
    if (!isLoggedIn) {
      setPmUnreadCount(0);
      prevPmUnreadRef.current = -1;
      return;
    }
    let active = true;
    const poll = async () => {
      try {
        const { data: sd } = await supabaseBrowser().auth.getSession();
        const token = sd?.session?.access_token;
        if (!token) return;
        const r = await fetch("/api/pm/conversations", {
          cache: "no-store",
          credentials: "include",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) return;
        const j = (await r.json().catch(() => null)) as { ok?: boolean; totalUnread?: number } | null;
        if (!active || !j?.ok) return;
        const next = Number(j.totalUnread || 0);
        if (prevPmUnreadRef.current >= 0 && next > prevPmUnreadRef.current) {
          showToast("💬 你收到新站內訊息！請喺右上角「我的 → 站內訊息」查看", "success");
        }
        prevPmUnreadRef.current = next;
        setPmUnreadCount(next);
      } catch {}
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 25_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isLoggedIn]);

  const unreadCount = unreadDistrictCount + unreadAppCount + pmUnreadCount;
  const currentUserLabel = useMemo(() => {
    const email = currentUser?.email?.trim();
    if (email) return email.split("@")[0] || email;
    const fullName =
      typeof currentUser?.user_metadata?.full_name === "string"
        ? currentUser.user_metadata.full_name.trim()
        : "";
    if (fullName) return fullName;
    return "會員";
  }, [currentUser]);
  const currentUserAvatar =
    typeof currentUser?.user_metadata?.avatar_url === "string"
      ? currentUser.user_metadata.avatar_url
      : typeof currentUser?.user_metadata?.picture === "string"
        ? currentUser.user_metadata.picture
        : "";
  const followDistrictSummary = useMemo(
    () => getSubscriptionDistrictSummary(followDistricts),
    [followDistricts],
  );
  const navbarNotificationControlLabel = useMemo(() => {
    if (followDistricts.includes(ALL_DISTRICTS_TOKEN)) return "全港守護中";
    const labels = getSubscriptionDistrictLabels(followDistricts);
    if (labels.length === 0) return "未選地區";
    if (labels.length <= 2) return labels.join("、");
    return `${labels.slice(0, 2).join("、")}等`;
  }, [followDistricts]);
  const districtNotificationCtaLabel = `🔔 開啟【${followDistrictSummary}】即時搜救通知`;
  const notificationBadge = useMemo(() => {
    if (notificationPermissionState === "denied") {
      return {
        tone: "bg-red-50 text-red-700 ring-red-200",
        label: "🔴 已封鎖通知權限",
        hint: "請點擊下方教學，3 秒重新開啟通知。",
      };
    }
    if (notificationPermissionState === "granted" && savedPushDistricts.length > 0) {
      const isSynced =
        JSON.stringify(savedPushDistricts) === JSON.stringify(followDistricts);
      const savedSummary = getSubscriptionDistrictSummary(savedPushDistricts);
      return {
        tone: isSynced
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-amber-50 text-amber-700 ring-amber-200",
        label: isSynced
          ? `🟢 已開啟：【${followDistrictSummary}】通知`
          : `🟢 已開啟：【${savedSummary}】通知`,
        hint: isSynced
          ? "目前關注區域已同步到最新設定。"
          : `你已切換關注區域，請點擊下方按鈕更新至【${followDistrictSummary}】。`,
      };
    }
    return {
      tone: "bg-slate-100 text-slate-600 ring-slate-200",
      label: "⚪ 尚未開啟接收",
      hint: "開啟通知後，附近有毛孩走失消息會即時通知你。",
    };
  }, [followDistrictSummary, followDistricts, notificationPermissionState, savedPushDistricts]);
  const isDesktopViewport = useMemo(() => {
    if (!isMounted) return false;
    return window.innerWidth >= 1024;
  }, [isMounted]);
  const selectableDistricts = useMemo(() => getDistrictCheckboxOptions(), []);
  const mapLegendItems = useMemo<
    Array<{
      key: CaseIdentityCategory;
      label: string;
      emoji: string;
      colorClass: string;
      activeTone: string;
    }>
  >(
    () => [
      {
        key: "seeking",
        label: "主人尋寵",
        emoji: "🔴",
        colorClass: "bg-red-500",
        activeTone: "border-red-200 bg-red-50 text-red-700",
      },
      {
        key: "sighting",
        label: "路上目擊",
        emoji: "🔵",
        colorClass: "bg-blue-500",
        activeTone: "border-blue-200 bg-blue-50 text-blue-700",
      },
      {
        key: "rescued",
        label: "已救起搵主人",
        emoji: "🟢",
        colorClass: "bg-emerald-500",
        activeTone: "border-emerald-200 bg-emerald-50 text-emerald-700",
      },
    ],
    [],
  );

  const formatNowHHMM = () => {
    const now = new Date();
    const yyyy = String(now.getFullYear());
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    return `${yyyy}年${month}月${day}日 ${hh}:${mm}`;
  };

  const formatTimelineTimeForDisplay = (raw: string) => {
    const value = String(raw || "").trim();
    if (!value) return "";
    const isoMatch = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
    if (isoMatch) {
      const d = new Date(value);
      if (Number.isFinite(d.getTime())) {
        const yyyy = String(d.getFullYear());
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        return `${yyyy}年${month}月${day}日 ${hh}:${mm}`;
      }
    }
    const ymdHm = value.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
    if (ymdHm) {
      return `${ymdHm[1]}年${ymdHm[2]}月${ymdHm[3]}日 ${ymdHm[4]}:${ymdHm[5]}`;
    }
    const mdHm = value.match(/^(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
    if (mdHm) {
      const now = new Date();
      const yyyy = String(now.getFullYear());
      return `${yyyy}年${mdHm[1]}月${mdHm[2]}日 ${mdHm[3]}:${mdHm[4]}`;
    }
    const ymdHmZh = value.match(/^(\d{4})年(\d{2})月(\d{2})日\s+(\d{2}):(\d{2})$/);
    if (ymdHmZh) {
      return `${ymdHmZh[1]}年${ymdHmZh[2]}月${ymdHmZh[3]}日 ${ymdHmZh[4]}:${ymdHmZh[5]}`;
    }
    return value;
  };

  const isUuid = (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

  const resetReportForm = useCallback(() => {
    setReportForm(defaultCitizenReportForm());
    setReportMapFocus(null);
    setPickedInlineAddress("");
    locationManuallyEditedRef.current = false;
    manualAddressManuallyEditedRef.current = false;
  }, []);

  const showToast = useCallback((message: string, tone: "error" | "success" = "error") => {
    setToastMessage(message);
    setToastTone(tone);
    window.clearTimeout((showToast as typeof showToast & { timer?: number }).timer);
    (showToast as typeof showToast & { timer?: number }).timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  const fetchAppNotifications = useCallback(async () => {
    if (!isLoggedIn) {
      setAppNotifications([]);
      return;
    }
    try {
      const res = await fetch("/api/notifications", { method: "GET", cache: "no-store" });
      const data = (await res.json()) as { notifications?: AppNotification[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "讀取站內通知失敗");
      }
      setAppNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    } catch (error) {
      const message = error instanceof Error ? error.message : "讀取站內通知失敗";
      console.error(message);
    }
  }, [isLoggedIn]);

  const markAppNotificationsRead = useCallback(
    async (notificationId?: string) => {
      if (!isLoggedIn) return;
      try {
        const body = notificationId ? { notificationId } : { markAll: true };
        const res = await fetch("/api/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "標記通知已讀失敗");
        }
        setAppNotifications((prev) =>
          prev.map((item) =>
            !notificationId || item.id === notificationId ? { ...item, isRead: true } : item,
          ),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "標記通知已讀失敗";
        showToast(message);
      }
    },
    [isLoggedIn],
  );

  const closeReportModal = useCallback(() => {
    setReportModalOpen(false);
    setReportSuccessOpen(false);
    setIsPickLocationMode(false);
    resetReportForm();
  }, [resetReportForm]);

  const closeReportSuccess = useCallback(() => {
    setReportSuccessOpen(false);
    resetReportForm();
  }, [resetReportForm]);

  const openTimelineLightbox = useCallback((imageUrl: string | null | undefined) => {
    const nextUrl = String(imageUrl || "").trim();
    if (!nextUrl) return;
    setTimelineLightboxImageUrl(nextUrl);
    setIsTimelineLightboxOpen(true);
  }, []);

  const closeTimelineLightbox = useCallback(() => {
    setIsTimelineLightboxOpen(false);
    setTimelineLightboxImageUrl("");
  }, []);

  const openScamWarningModal = useCallback((href: string, kind: "whatsapp" | "tel") => {
    const nextHref = href.trim();
    if (!nextHref) return;
    setPendingContactHref(nextHref);
    setPendingContactKind(kind);
    setWarningCountdown(3);
    setShowScamWarningModal(true);
  }, []);

  const closeScamWarningModal = useCallback(() => {
    setShowScamWarningModal(false);
    setWarningCountdown(3);
    setPendingContactHref("");
    setPendingContactKind(null);
    if (scamWarningIntervalRef.current) {
      window.clearInterval(scamWarningIntervalRef.current);
      scamWarningIntervalRef.current = null;
    }
  }, []);

  const confirmScamWarningContact = useCallback(() => {
    if (!pendingContactHref || warningCountdown > 0) return;

    const href = pendingContactHref;
    const kind = pendingContactKind;
    closeScamWarningModal();

    if (kind === "whatsapp") {
      const openedWindow = window.open(href, "_blank");
      if (!openedWindow) {
        window.location.href = href;
      }
      return;
    }

    window.location.href = href;
  }, [closeScamWarningModal, pendingContactHref, pendingContactKind, warningCountdown]);

  useEffect(() => {
    if (!showScamWarningModal) {
      if (scamWarningIntervalRef.current) {
        window.clearInterval(scamWarningIntervalRef.current);
        scamWarningIntervalRef.current = null;
      }
      return;
    }

    setWarningCountdown(3);
    scamWarningIntervalRef.current = window.setInterval(() => {
      setWarningCountdown((prev) => {
        if (prev <= 1) {
          if (scamWarningIntervalRef.current) {
            window.clearInterval(scamWarningIntervalRef.current);
            scamWarningIntervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (scamWarningIntervalRef.current) {
        window.clearInterval(scamWarningIntervalRef.current);
        scamWarningIntervalRef.current = null;
      }
    };
  }, [showScamWarningModal]);

  useEffect(() => {
    const storedDistricts = window.localStorage.getItem(FOLLOW_DISTRICTS_STORAGE_KEY);
    if (storedDistricts) {
      try {
        const parsed = JSON.parse(storedDistricts);
        const normalized = normalizeSubscriptionDistricts(parsed);
        if (normalized.length > 0) setFollowDistricts(normalized);
      } catch {}
    }
    const storedSubscribedDistricts = window.localStorage.getItem(PUSH_SUBSCRIBED_DISTRICTS_STORAGE_KEY);
    if (storedSubscribedDistricts) {
      try {
        const parsed = JSON.parse(storedSubscribedDistricts);
        setSavedPushDistricts(normalizeSubscriptionDistricts(parsed));
      } catch {}
    }
    const storedNotifs = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (storedNotifs) {
      try {
        const parsed = JSON.parse(storedNotifs) as DistrictNotification[];
        if (Array.isArray(parsed)) {
          setNotifications(
            parsed
              .filter((n) => n && typeof n === "object" && typeof (n as any).id === "string")
              .slice(0, 30),
          );
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(FOLLOW_DISTRICTS_STORAGE_KEY, JSON.stringify(followDistricts));
  }, [followDistricts]);

  useEffect(() => {
    window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications.slice(0, 30)));
  }, [notifications]);

  useEffect(() => {
    if (savedPushDistricts.length > 0) {
      window.localStorage.setItem(
        PUSH_SUBSCRIBED_DISTRICTS_STORAGE_KEY,
        JSON.stringify(savedPushDistricts),
      );
      return;
    }
    window.localStorage.removeItem(PUSH_SUBSCRIBED_DISTRICTS_STORAGE_KEY);
  }, [savedPushDistricts]);

  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser?.id]);

  useEffect(() => {
    if (!isLoggedIn) {
      setAppNotifications([]);
      return;
    }
    void fetchAppNotifications();
    const timer = window.setInterval(() => {
      void fetchAppNotifications();
    }, 30000);
    return () => {
      window.clearInterval(timer);
    };
  }, [fetchAppNotifications, isLoggedIn]);

  useEffect(() => {
    setIsMounted(true);
    setBodyMounted(typeof window !== "undefined" && !!document.body);
  }, []);

  useEffect(() => {
    if (!isMounted) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsMdUp(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [isMounted]);

  useEffect(() => {
    if (!isMounted) {
      setMobileHeaderHeight(0);
      return;
    }
    const el = mobileHeaderRef.current;
    if (!el) return;
    const update = () => setMobileHeaderHeight(el.getBoundingClientRect().height);
    update();
    const frame = window.requestAnimationFrame(update);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => update()) : null;
    observer?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [isMounted, isMdUp, mode, notificationPermissionState, sosSpeciesFilter, sosBreedFilter, lifeGuideCategory, lifeGuideSubcategory, navbarNotificationControlLabel, isLoggedIn, currentUserLabel]);

  useEffect(() => {
    const target = String(selectedDistrict || "").trim() || "全部";
    const found = HONG_KONG_DISTRICTS[target] ?? null;
    if (!found) return;
    const fullHkCenter: [number, number] = isMdUp ? [22.34, 114.07] : [22.34, 114.13];
    const fullHkZoom = isMdUp ? 12 : 10;
    if (!isMdUp && target === "全部") {
      setMobileFullBoundsNonce((n) => n + 1);
    }
    const nextCenter = target === "全部" ? fullHkCenter : found.center;
    const nextZoom = target === "全部" ? fullHkZoom : found.zoom;
    setReportMapFocus(null);
    if (mode === "sos") {
      setSosMapFocus({ center: nextCenter, zoom: nextZoom });
      setFocusedPetId("");
      setSelectedPetId("");
    } else {
      setGuideMapFocus({ center: nextCenter, zoom: nextZoom });
      setFocusedGuidePlaceId("");
    }
    if (!isMdUp) {
      setIsMobileExpanded(false);
    }
  }, [isMdUp, mode, selectedDistrict]);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermissionState("unsupported");
      return;
    }
    setNotificationPermissionState(Notification.permission);
  }, [isMounted]);

  useEffect(() => {
    if (!notificationHelpModalOpen || !isDesktopViewport) {
      setShowDesktopPermissionHint(false);
      return;
    }
    setShowDesktopPermissionHint(true);
  }, [notificationHelpModalOpen, isDesktopViewport]);

  useEffect(() => {
    if (!isMounted) return;
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) return;

    if (notificationPermissionState !== "granted") {
      setSavedPushDistricts((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let active = true;
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = registration ? await registration.pushManager.getSubscription() : null;
        if (!active) return;
        if (!subscription) {
          setSavedPushDistricts((prev) => (prev.length === 0 ? prev : []));
          return;
        }
        const storedDistricts = window.localStorage.getItem(PUSH_SUBSCRIBED_DISTRICTS_STORAGE_KEY);
        if (storedDistricts) {
          const normalized = normalizeSubscriptionDistricts(JSON.parse(storedDistricts));
          setSavedPushDistricts((prev) =>
            JSON.stringify(prev) === JSON.stringify(normalized) ? prev : normalized,
          );
          return;
        }
        setSavedPushDistricts((prev) => prev);
      } catch {
        if (!active) return;
        setSavedPushDistricts((prev) => prev);
      }
    })();

    return () => {
      active = false;
    };
  }, [isMounted, notificationPermissionState]);

  useEffect(() => {
    if (isLoggedIn) {
      setAuthModalOpen(false);
    }
  }, [isLoggedIn]);

  const requestBrowserNotificationPermission = async () => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    try {
      if (Notification.permission === "default") {
        const result = await Notification.requestPermission();
        setNotificationPermissionState(result);
        return result;
      }
      setNotificationPermissionState(Notification.permission);
      return Notification.permission;
    } catch {
      setNotificationPermissionState(Notification.permission);
      return Notification.permission;
    }
  };

  const showLiveNotificationCard = (n: DistrictNotification) => {
    setLiveNotification(n);
    window.clearTimeout((showLiveNotificationCard as typeof showLiveNotificationCard & { timer?: number }).timer);
    (showLiveNotificationCard as typeof showLiveNotificationCard & { timer?: number }).timer =
      window.setTimeout(() => {
        setLiveNotification(null);
      }, 5200);
  };

  const pushBrowserNotification = async (n: DistrictNotification) => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const notif = new Notification(n.title, {
      body: n.message,
      icon: n.imageUrl || undefined,
    });
    notif.onclick = () => {
      window.focus();
    };
  };

  const registerPushServiceWorker = async () => {
    if (typeof window === "undefined") return null;
    if (!("serviceWorker" in navigator)) return null;
    if (!("PushManager" in window)) return null;
    if (!window.isSecureContext) return null;
    try {
      const existing = await navigator.serviceWorker.getRegistration("/");
      if (existing) return existing;
      return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    } catch {
      return null;
    }
  };

  const isPushSupportedInBrowser = () => {
    if (typeof window === "undefined") return false;
    if (!("serviceWorker" in navigator)) return false;
    if (!("PushManager" in window)) return false;
    if (!("Notification" in window)) return false;
    if (!window.isSecureContext) return false;
    if (typeof ServiceWorkerRegistration === "undefined") return false;
    if (!("showNotification" in ServiceWorkerRegistration.prototype)) return false;
    return true;
  };

  const getBrowserPushSubscription = async (
    preferredRegistration?: ServiceWorkerRegistration | null,
  ): Promise<PushSubscriptionJson | null> => {
    if (!isPushSupportedInBrowser()) {
      throw new Error("Push service not available in this browser context.");
    }
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!vapidPublicKey) {
      console.error("Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY. Web Push subscription aborted.");
      return null;
    }
    const initialRegistration = preferredRegistration ?? (await registerPushServiceWorker());
    if (!initialRegistration) return null;
    const registration =
      preferredRegistration ?? ("serviceWorker" in navigator ? await navigator.serviceWorker.ready : null);
    if (!registration) return null;

    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }
    return sub.toJSON() as PushSubscriptionJson;
  };

  const syncOfflinePushSubscription = useCallback(async ({
    districts,
    showSuccessToast,
  }: {
    districts: SubscriptionDistrict[];
    showSuccessToast: boolean;
  }) => {
    if (typeof window === "undefined") return;
    if (!isPushSupportedInBrowser()) {
      if (showSuccessToast) {
        showToast("此瀏覽器或目前環境不支援離線推播通知，你仍可接收站內即時通知。");
      }
      return;
    }
    if (Notification.permission !== "granted") {
      if (showSuccessToast) showToast("你尚未允許通知權限，無法啟用離線推播。");
      return;
    }
    if (districts.length === 0) {
      if (showSuccessToast) showToast("請先選擇至少一個關注區域。");
      return;
    }
    let subscriptionJson: PushSubscriptionJson | null = null;
    try {
      subscriptionJson = await getBrowserPushSubscription();
    } catch (error) {
      console.error("Push subscription failed when converting or subscribing with VAPID key.", error);
      if (showSuccessToast) showToast(getPushSubscriptionErrorMessage(error));
      return;
    }
    const endpoint = String(subscriptionJson?.endpoint || "").trim();
    if (!endpoint) {
      if (showSuccessToast) showToast("Push Subscription 無效，請重新整理後再試。");
      return;
    }
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ districts, subscription: subscriptionJson }),
      });
      if (!res.ok) return;
      const json = (await res.json().catch(() => ({}))) as { districts?: string[] };
      const normalized = normalizeSubscriptionDistricts(json?.districts ?? districts);
      lastPushDistrictSyncRef.current = JSON.stringify(normalized);
      setSavedPushDistricts(normalized);
      if (showSuccessToast) {
        showToast(
          isLoggedIn
            ? "✅ 已啟用離線推播，並已綁定到你的會員帳號"
            : "✅ 已啟用離線推播，暫以訪客裝置身份接收通知",
          "success",
        );
      }
    } catch {}
  }, [isLoggedIn, notificationPermissionState, showToast, supabase]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (followDistricts.length === 0) return;
    const nextKey = JSON.stringify(followDistricts);
    if (lastPushDistrictSyncRef.current === nextKey) return;
    void syncOfflinePushSubscription({ districts: followDistricts, showSuccessToast: false });
  }, [followDistricts, isLoggedIn, savedPushDistricts, syncOfflinePushSubscription]);

  const startGoogleAuth = async () => {
    if (isStartingGoogleAuth) return;
    setIsStartingGoogleAuth(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "Google 登入啟動失敗";
      showToast(msg);
      setIsStartingGoogleAuth(false);
      return;
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setAccountMenuOpen(false);
    showToast("已安全登出帳號。", "success");
  };

  const openNotificationHelpModal = () => {
    setNotificationHelpModalOpen(true);
  };

  const toggleFollowDistrict = (district: SubscriptionDistrict) => {
    setFollowDistricts((prev) => {
      if (district === ALL_DISTRICTS_TOKEN) {
        return prev.includes(ALL_DISTRICTS_TOKEN) ? [] : [ALL_DISTRICTS_TOKEN];
      }
      const base = prev.filter((item) => item !== ALL_DISTRICTS_TOKEN);
      const hasDistrict = base.includes(district);
      if (hasDistrict) {
        return base.filter((item) => item !== district);
      }
      return [...base, district];
    });
  };

  const handleEnableDistrictNotifications = async () => {
    if (!isPushSupportedInBrowser()) {
      setNotificationPermissionState("unsupported");
      showToast("此瀏覽器或目前環境未提供離線推播服務，你仍可接收站內即時通知。");
      return;
    }
    const registration = await registerPushServiceWorker();
    if (!registration) {
      showToast("Service Worker 註冊失敗，請確認使用 https 或 localhost。");
      return;
    }
    await navigator.serviceWorker.ready;
    const permission = await requestBrowserNotificationPermission();
    if (permission === "granted") {
      setNotificationHelpModalOpen(false);
      await syncOfflinePushSubscription({ districts: followDistricts, showSuccessToast: true });
      return;
    }
    if (permission === "denied") {
      setNotificationPermissionState("denied");
      openNotificationHelpModal();
      return;
    }
    showToast("尚未取得通知權限，請再按一次允許通知。");
  };

  const focusOnPet = async (petId: string, lat?: number, lng?: number) => {
    if (!SOS_ENABLED) {
      showToast("🚧 SOS尋寵地圖暫時維護中");
      return;
    }
    setMode("sos");
    setSelectedDistrict("全部");
    setSosSpeciesFilter("all");
    setSosBreedFilter("all");
    setSosSearchQuery("");
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setSosMapFocus({ center: [lat as number, lng as number], zoom: 16 });
    }
    const freshCases = await fetchApprovedPets();
    const matched = freshCases.find((c) => c.id === petId);
    setNotificationPanelOpen(false);
    setNotifications((prev) => prev.map((n) => (n.petId === petId ? { ...n, unread: false } : n)));
    if (matched) {
      if (matched.position) {
        setSosMapFocus({ center: matched.position, zoom: 16 });
      }
      setSelectedPetId(petId);
      setFocusedPetId(petId);
      setIsMobileExpanded(false);
      setIsListCollapsed(false);
    } else if (typeof window !== "undefined") {
      showToast("此個案可能已結案或未喺地圖顯示，正打開個案專頁…");
      window.location.replace(`/sos/${encodeURIComponent(petId)}?standalone=1`);
    }
  };

  useEffect(() => {
    const petId = new URLSearchParams(window.location.search).get("petId");
    if (!petId) return;
    if (!isUuid(petId)) return;
    void focusOnPet(petId);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMapLoadTimedOut(true);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, []);

  const handleIncomingNotification = async (n: DistrictNotification) => {
    setNotifications((prev) => [n, ...prev].slice(0, 30));
    showLiveNotificationCard(n);
    await pushBrowserNotification(n);
  };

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
    event: DistrictNotificationKind,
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

  useEffect(() => {
    for (const existing of districtChannelRefs.current) {
      void supabase.removeChannel(existing);
    }
    districtChannelRefs.current = [];

    const channelNames = getRealtimeChannelNames(followDistricts);
    if (channelNames.length === 0) return;

    const createdChannels = channelNames.map((channelName) =>
      supabase
        .channel(channelName)
        .on("broadcast", { event: "NEW_CASE" }, ({ payload }) => {
          const p = payload as any;
          const petId = String(p?.petId || "");
          if (!petId) return;
          if (typeof p?.actorId === "string" && p.actorId && p.actorId === currentUserIdRef.current) return;
          const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          void handleIncomingNotification({
            id,
            kind: "NEW_CASE",
            district: String(p?.district || "全港"),
            title: "叮！你附近有毛孩需要救援！",
            message: `剛剛：${String(p?.district || "全港")} 有「${String(p?.petName || "毛孩")}」需要協助`,
            petId,
            imageUrl: typeof p?.imageUrl === "string" ? p.imageUrl : undefined,
            latitude: typeof p?.latitude === "number" ? p.latitude : undefined,
            longitude: typeof p?.longitude === "number" ? p.longitude : undefined,
            createdAt: Date.now(),
            unread: true,
          });
        })
        .on("broadcast", { event: "NEW_SIGHTING" }, ({ payload }) => {
          const p = payload as any;
          const petId = String(p?.petId || "");
          if (!petId) return;
          if (typeof p?.actorId === "string" && p.actorId && p.actorId === currentUserIdRef.current) return;
          const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          void handleIncomingNotification({
            id,
            kind: "NEW_SIGHTING",
            district: String(p?.district || "全港"),
            title: "有最新目擊回報！",
            message: `${String(p?.time || "剛剛")}：${String(p?.text || "收到新情報")}`,
            petId,
            imageUrl: typeof p?.imageUrl === "string" ? p.imageUrl : undefined,
            latitude: typeof p?.latitude === "number" ? p.latitude : undefined,
            longitude: typeof p?.longitude === "number" ? p.longitude : undefined,
            createdAt: Date.now(),
            unread: true,
          });
        })
        .subscribe(),
    );
    districtChannelRefs.current = createdChannels;

    return () => {
      for (const channel of createdChannels) {
        void supabase.removeChannel(channel);
      }
      districtChannelRefs.current = districtChannelRefs.current.filter(
        (channel) => !createdChannels.includes(channel),
      );
    };
  }, [followDistricts, supabase]);

  useEffect(() => {
    setTimelineReportOpen(false);
    setTimelineReportText("");
    setTimelineReportTime("");
    setTimelineReportPhone("");
    setTimelineReportEmail("");
    setTimelineReportImageUrl("");
    setIsTimelineLightboxOpen(false);
    setTimelineLightboxImageUrl("");
    setShowScamWarningModal(false);
    setWarningCountdown(3);
    setPendingContactHref("");
    setPendingContactKind(null);
    if (scamWarningIntervalRef.current) {
      window.clearInterval(scamWarningIntervalRef.current);
      scamWarningIntervalRef.current = null;
    }
  }, [selectedPetId]);

  const fetchApprovedPets = useCallback(async (): Promise<SosCase[]> => {
    setSosCasesError(null);
    try {
      const showQaParam =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("showQA") === "1"
          ? "?showQA=1"
          : "";
      const res = await fetch(`/api/pets${showQaParam}`, { cache: "no-store" });
      if (!res.ok) {
        setSosCasesError("讀取尋寵案件失敗，請檢查網絡後重試。");
        return [];
      }
      const json = (await res.json().catch(() => null)) as { items?: PetRow[] } | null;
      const items = Array.isArray(json?.items) ? json.items : [];
      const mapped = items.map(toSosCaseFromRow).filter(Boolean) as SosCase[];
      setRemoteCases(mapped);
      return mapped;
    } catch {
      setSosCasesError("讀取尋寵案件失敗，請檢查網絡後重試。");
      return [];
    } finally {
      setIsLoadingSosCases(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("openMyReports") === "1" || sp.get("my_sos") === "1") {
      setMode("sos");
      setMySosModalOpen(true);
    } else if (sp.get("openPassport") === "1") {
      setMode("sos");
      setPetPassportModalOpen(true);
    } else if (sp.get("openReport")) {
      const rp = (sp.get("openReport") || "").toLowerCase();
      const preset: "lost" | "spotted_unrescued" | "found_rescued" =
        rp === "found" || rp === "spotted"
          ? "spotted_unrescued"
          : rp === "rescued"
            ? "found_rescued"
            : "lost";
      setMode("sos");
      setReportForm((prev) => ({
        ...prev,
        caseType: preset,
        sourceType: syncIdentityWithCaseType(prev.sourceType, preset),
      }));
      setShowExtraReportFields(false);
      setReportModalOpen(true);
      setIsPickLocationMode(false);
    }
  }, []);

  const submitCitizenReport = useCallback(async (payload: CitizenReportForm, user: User | null) => {
    if (!user?.id && !payload.email.trim()) {
      throw new Error("請填寫聯絡電郵，以便接收審核通知及管理個案。");
    }
    const hasCoordinates =
      Number.isFinite(payload.latitude) && Number.isFinite(payload.longitude);
    const manualAddress = payload.manualAddress.trim();
    if (!hasCoordinates && !manualAddress) {
      throw new Error("請提供有效座標，或填寫手動地址作後備。");
    }
    const finalImageUrl =
      payload.imageUrl.startsWith("data:image/")
        ? await uploadPetImage(supabase, payload.imageUrl, { folder: "citizen" })
        : payload.imageUrl || "";
    const identity = normalizeContactIdentity(payload.sourceType, payload.caseType);
    const alignedCaseType = getDefaultCaseTypeForIdentity(identity);
    const sourceLinkTrimmed = payload.sourceLink.trim();
    const sourceUrl =
      needsSourceLink(identity) && sourceLinkTrimmed
        ? sourceLinkTrimmed
        : `daydaypet://citizen-report/${Date.now()}`;
    const insertPayload = {
      ...(user?.id ? { user_id: user.id } : { reporter_email: payload.email.trim().toLowerCase() }),
      pet_name: payload.petName || "（未命名）",
      pet_type: payload.petType,
      breed: payload.breed || null,
      location: payload.location || manualAddress || "",
      manual_address: manualAddress || null,
      lost_time: payload.lostTime || "",
      features: payload.features || "",
      phone: payload.phone || "",
      enable_privacy: payload.enablePrivacy,
      image_url: finalImageUrl,
      source_url: sourceUrl,
      source_type: identity,
      source_link: needsSourceLink(identity) ? sourceLinkTrimmed || null : null,
      case_type: alignedCaseType,
      status: "pending" as const,
      latitude: hasCoordinates ? payload.latitude : null,
      longitude: hasCoordinates ? payload.longitude : null,
    };
    const res = await fetch("/api/pets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(insertPayload),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "提交報料失敗");
    }
  }, [supabase]);

  const getFreshSignedInUser = useCallback(
    async ({ allowAuthCodeRetry = false }: { allowAuthCodeRetry?: boolean } = {}) => {
      const hasOAuthCode =
        typeof window !== "undefined" && new URLSearchParams(window.location.search).has("code");
      const retryDelays = allowAuthCodeRetry && hasOAuthCode ? AUTH_REFRESH_RETRY_DELAYS_MS : [0];
      let lastError: Error | null = null;

      for (const delayMs of retryDelays) {
        if (delayMs > 0) {
          await waitForMs(delayMs);
        }

        const [{ data: userData, error: userError }, { data: sessionData, error: sessionError }] =
          await Promise.all([supabase.auth.getUser(), supabase.auth.getSession()]);

        if (userError) {
          lastError = userError;
        }
        if (sessionError) {
          lastError = sessionError;
        }

        const verifiedUser = userData.user ?? null;
        setSession(sessionData.session ?? null);
        setCurrentUser(verifiedUser);

        if (verifiedUser) {
          return verifiedUser;
        }
      }

      if (lastError) {
        throw lastError;
      }

      return null;
    },
    [supabase],
  );

  const consumePendingReportAfterLogin = useCallback(async (user: User) => {
    if (pendingReportSyncingRef.current) return;
    const stored = window.localStorage.getItem(PENDING_REPORT_STORAGE_KEY);
    if (!stored) return;

    pendingReportSyncingRef.current = true;
    window.localStorage.removeItem(PENDING_REPORT_STORAGE_KEY);
    try {
      const parsed = {
        ...defaultCitizenReportForm(),
        ...(JSON.parse(stored) as Partial<CitizenReportForm>),
      } as CitizenReportForm;
      await submitCitizenReport(parsed, user);
      resetReportForm();
      closeReportModal();
      setReportSuccessOpen(true);
      showToast("🎉 成功加入會員！您的報料已送往後台審批，管理員核實後會立刻上線！", "success");
    } catch (err) {
      window.localStorage.setItem(PENDING_REPORT_STORAGE_KEY, stored);
      const msg = err instanceof Error && err.message ? err.message : "同步提交失敗";
      alert(msg);
    } finally {
      pendingReportSyncingRef.current = false;
    }
  }, [closeReportModal, resetReportForm, submitCitizenReport]);

  useEffect(() => {
    void fetchApprovedPets();
    const t = window.setInterval(() => {
      void fetchApprovedPets();
    }, 15000);
    const channel = supabase
      .channel("pets-approved-feed")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pets" },
        () => {
          void fetchApprovedPets();
        },
      )
      .subscribe();
    return () => {
      window.clearInterval(t);
      void supabase.removeChannel(channel);
    };
  }, [fetchApprovedPets, supabase]);

  useEffect(() => {
    setSelectedDistrict("全部");
  }, [mode]);

  useEffect(() => {
    if (mode !== "life") return;
    if (filteredGuideItems.length === 1 && filteredGuideItems[0].position) {
      setGuideMapFocus({ center: filteredGuideItems[0].position, zoom: 15 });
      return;
    }
    if (
      filteredGuideItems.length > 1 &&
      selectedDistrict === "全部" &&
      (guideSearchQuery.trim().length > 0 || lifeGuideSubcategory !== "all")
    ) {
      setGuideMapFocus({
        center: isMdUp ? [22.34, 114.07] : [22.29, 114.09],
        zoom: isMdUp ? 12 : 10,
      });
    }
  }, [isMdUp, mode, filteredGuideItems, guideSearchQuery, lifeGuideSubcategory, selectedDistrict]);

  useEffect(() => {
    if (mode !== "sos") return;
    if (!remoteCases || remoteCases.length === 0) return;
    if (didAutoFocusRemoteCasesRef.current) return;
    didAutoFocusRemoteCasesRef.current = true;
    setSosMapFocus({
      center: isMdUp ? [22.34, 114.07] : [22.29, 114.09],
      zoom: isMdUp ? 12 : 10,
    });
  }, [isMdUp, mode, remoteCases]);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const user = await getFreshSignedInUser({ allowAuthCodeRetry: true });
        if (!active || !user) return;
        void consumePendingReportAfterLogin(user);
        void syncOfflinePushSubscription({ districts: followDistricts, showSuccessToast: false });
      } catch {}
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      if (!nextSession) {
        setCurrentUser(null);
        void fetchApprovedPets();
        return;
      }

      void (async () => {
        try {
          void fetchApprovedPets();
          const verifiedUser = await getFreshSignedInUser({ allowAuthCodeRetry: true });
          if (!verifiedUser) return;
          void consumePendingReportAfterLogin(verifiedUser);
          void syncOfflinePushSubscription({ districts: followDistricts, showSuccessToast: false });
        } catch {}
      })();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [consumePendingReportAfterLogin, followDistricts, getFreshSignedInUser, supabase, syncOfflinePushSubscription]);

  const sosCases = useMemo(() => {
    return remoteCases ?? [];
  }, [remoteCases]);

  const selectedPet = useMemo(() => {
    return sosCases.find((c) => c.id === selectedPetId) ?? null;
  }, [sosCases, selectedPetId]);

  const selectedGuidePlace = useMemo(() => {
    if (!selectedGuidePlaceId) return null;
    return filteredGuideItems.find((item) => item.id === selectedGuidePlaceId) ?? null;
  }, [filteredGuideItems, selectedGuidePlaceId]);

  const visibleSosCases = useMemo(() => {
    if (mode !== "sos") return [];
    return sosCases.filter((c) => {
      const matchesSpecies = sosSpeciesFilter === "all" || c.species === sosSpeciesFilter;
      const matchesBreed =
        sosBreedFilter === "all" || matchesSosBreedFilter(c, sosBreedFilter);
      const category = getCaseIdentityCategory(c.contactIdentityType);
      const matchesLegend = mapLegendFilters[category];
      const matchesKeyword = sosCaseMatchesKeyword(c, sosSearchQuery);
      return matchesSpecies && matchesBreed && matchesLegend && matchesKeyword;
    });
  }, [mapLegendFilters, mode, sosBreedFilter, sosCases, sosSearchQuery, sosSpeciesFilter]);

  const filteredSosCases = useMemo(() => {
    const target = String(selectedDistrict || "").trim();
    if (!target || target === "全部") return visibleSosCases;
    return visibleSosCases.filter((pet) => {
      const district = String((pet as any).district || "").trim();
      const area = typeof (pet as any).area === "string" ? (pet as any).area.trim() : "";
      return district === target || area === target;
    });
  }, [selectedDistrict, visibleSosCases]);

  useEffect(() => {
    if (mode !== "sos") setSelectedPetId("");
  }, [mode]);

  useEffect(() => {
    if (mode !== "life") setFocusedGuidePlaceId("");
  }, [mode]);

  useEffect(() => {
    if (mode !== "life") setSelectedGuidePlaceId("");
  }, [mode]);

  useEffect(() => {
    if (!selectedPetId) return;
    const exists = visibleSosCases.some((c) => c.id === selectedPetId);
    if (!exists) setSelectedPetId("");
  }, [selectedPetId, visibleSosCases]);

  useEffect(() => {
    if (!focusedPetId) return;
    const exists = filteredSosCases.some((c) => c.id === focusedPetId);
    if (!exists) setFocusedPetId("");
  }, [filteredSosCases, focusedPetId]);

  useEffect(() => {
    if (!focusedGuidePlaceId) return;
    const exists = filteredGuideItems.some((item) => item.id === focusedGuidePlaceId);
    if (!exists) setFocusedGuidePlaceId("");
  }, [filteredGuideItems, focusedGuidePlaceId]);

  useEffect(() => {
    import("leaflet").then((m) => setLeafletModule(m));
  }, []);

  useEffect(() => {
    if (mode !== "sos") {
      setIconByCaseId(new Map());
      return;
    }
    if (!leafletModule) return;
    const next = new Map<string, DivIcon>();
    for (const c of sosCases) {
      next.set(c.id, buildDivIcon(leafletModule, c.avatarUrl, c.pulseColor));
    }
    setIconByCaseId(next);
  }, [mode, leafletModule, sosCases]);

  useEffect(() => {
    if (mode !== "life") {
      setGuideIconByPlaceId(new Map());
      return;
    }
    if (!leafletModule) return;
    const next = new Map<string, DivIcon>();
    for (const place of filteredGuideItems) {
      next.set(place.id, buildGuidePlaceIcon(leafletModule));
    }
    setGuideIconByPlaceId(next);
  }, [filteredGuideItems, leafletModule, mode]);

  const reportLocationIcon = useMemo(() => {
    if (!leafletModule) return undefined;
    return buildReportLocationIcon(leafletModule);
  }, [leafletModule]);

  const myLocationIcon = useMemo(() => {
    if (!leafletModule) return undefined;
    return buildMyLocationIcon(leafletModule);
  }, [leafletModule]);

  const mainMapCases = useMemo<SosMapCanvasProps["cases"]>(() => {
    if (mode !== "sos") return [];
    return filteredSosCases.map((c) => ({
      id: c.id,
      position: c.position,
      enablePrivacy: c.enablePrivacy !== false,
      pulseColor: c.pulseColor,
    }));
  }, [filteredSosCases, mode]);

  const mainMapGuidePlaces = useMemo<SosMapCanvasProps["guidePlaces"]>(
    () => {
      if (mode !== "life") return [];
      const groupedPositionCount = new Map<string, number>();
      const groupedPositionIndex = new Map<string, number>();

      for (const item of filteredGuideItems) {
        if (!item.position) continue;
        const key = buildCoordinateKey(item.position);
        groupedPositionCount.set(key, (groupedPositionCount.get(key) ?? 0) + 1);
      }

      return filteredGuideItems
        .filter((item) => item.position !== null)
        .map((item) => {
          const originalPosition = item.position!;
          const key = buildCoordinateKey(originalPosition);
          const duplicateCount = groupedPositionCount.get(key) ?? 1;
          const duplicateIndex = groupedPositionIndex.get(key) ?? 0;
          groupedPositionIndex.set(key, duplicateIndex + 1);

          return {
            id: item.id,
            position: offsetOverlappingPosition(originalPosition, duplicateIndex, duplicateCount),
            title: item.title,
            address: item.address,
            district: item.district,
            openingHours: item.opening_hours,
            imageUrl: Array.isArray(item.image_urls) && item.image_urls.length > 0 ? item.image_urls[0] : item.image_url,
            categoryLabel: `${item.category_icon} ${item.category_name}`,
            subcategoryLabel: item.subcategory_name,
            featureBadges: item.featureBadges.map((badge) => badge.label),
          };
        });
    },
    [filteredGuideItems, mode],
  );

  const mainMapFocusCenter = reportMapFocus?.center ?? (mode === "sos" ? sosMapFocus?.center ?? null : guideMapFocus?.center ?? null);
  const mainMapFocusZoom = reportMapFocus?.zoom ?? (mode === "sos" ? sosMapFocus?.zoom : guideMapFocus?.zoom);

  const handleMapMarkerClick = useCallback(
    (itemId: string) => {
      setReportMapFocus(null);
      if (mode === "life") {
        const hit = filteredGuideItems.find((item) => item.id === itemId) || null;
        if (hit?.position) {
          setGuideMapFocus({ center: hit.position, zoom: 16 });
        }
        setSelectedGuidePlaceId(itemId);
        setFocusedGuidePlaceId(itemId);
        setIsListCollapsed(false);
        setIsMobileExpanded(false);
        return;
      }

      const hit = filteredSosCases.find((c) => c.id === itemId) || null;
      if (hit) {
        setSosMapFocus({ center: hit.position, zoom: 16 });
      }
      setFocusedPetId(itemId);
      setSelectedPetId(itemId);
      setIsListCollapsed(false);
    },
    [filteredGuideItems, filteredSosCases, mode, setFocusedPetId],
  );

  const handleLocateMyLocation = () => {
    if (isLocatingMyLocation) return;
    if (!navigator.geolocation) {
      showToast("你的裝置不支援定位。");
      return;
    }
    setIsLocatingMyLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const accuracy =
          typeof pos.coords.accuracy === "number" && Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        setMyLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy });
        setReportMapFocus(null);
        if (mode === "life") {
          setGuideMapFocus({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 16 });
        } else {
          setSosMapFocus({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 16 });
        }
        setIsLocatingMyLocation(false);
        showToast("📍 已定位到我的位置", "success");
      },
      (err) => {
        setIsLocatingMyLocation(false);
        const code = typeof err?.code === "number" ? err.code : 0;
        if (code === 1) {
          showToast("已拒絕定位權限，請到瀏覽器設定允許位置存取。");
          return;
        }
        showToast("無法取得目前定位，請稍後再試。");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
    );
  };

  const handleListCaseClick = useCallback((c: SosCase) => {
    setReportMapFocus(null);
    setSosMapFocus({ center: c.position, zoom: 16 });
    setFocusedPetId(c.id);
    setSelectedPetId(c.id);
    setIsMobileExpanded(false);
  }, []);

  const handleGuidePlaceClick = useCallback((item: LifeGuideItem) => {
    setReportMapFocus(null);
    if (item.position) {
      setGuideMapFocus({ center: item.position, zoom: 16 });
    }
    setFocusedGuidePlaceId(item.id);
    setSelectedGuidePlaceId(item.id);
    setSelectedPetId("");
    setIsMobileExpanded(false);
  }, []);

  const mobileListHintLabel = useMemo(() => {
    if (mode === "life") {
      const count = filteredGuideItems.length;
      if (count <= 0) return "📖 附近暫無設施列表";
      return `📖 附近有 ${count} 個設施列表`;
    }
    const count = filteredSosCases.length;
    if (count <= 0) return "🐾 附近暫無毛孩列表";
    return `🐾 附近有 ${count} 隻毛孩列表`;
  }, [filteredGuideItems.length, filteredSosCases.length, mode]);

  const shouldShowMobileBottomControls = isMdUp
    ? true
    : !(isMobileExpanded && (mode === "sos" || mode === "life"));
  const mobileOverlayTop = useMemo(() => {
    if (isMdUp) return "1rem";
    return `calc(env(safe-area-inset-top) + ${Math.max(mobileHeaderHeight + 12, 88)}px)`;
  }, [isMdUp, mobileHeaderHeight]);
  const topOverlayLeft = useMemo(() => {
    if (!isMdUp) return 0;
    return isListCollapsed ? 64 : 340;
  }, [isListCollapsed, isMdUp]);
  const topBannerTop = useMemo(
    () => Math.max(mobileHeaderHeight + 8, isMdUp ? 112 : 100),
    [isMdUp, mobileHeaderHeight],
  );
  const topFiltersTop = useMemo(() => {
    const base = Math.max(mobileHeaderHeight + 8, isMdUp ? 112 : 100);
    const bannerOffset = notificationPermissionState === "denied" ? (isMdUp ? 56 : 40) : 0;
    return base + bannerOffset;
  }, [isMdUp, mobileHeaderHeight, notificationPermissionState]);
  const contentTopOffset = useMemo(() => {
    const headerOffset = Math.max(mobileHeaderHeight, isMdUp ? 112 : 100);
    return `${headerOffset}px`;
  }, [isMdUp, mobileHeaderHeight]);
  const mobileMapInsetsStyle = useMemo<CSSProperties | undefined>(() => {
    if (isMdUp) return undefined;
    return undefined;
  }, [isMdUp]);
  const mobileLegendBottom = useMemo(() => {
    if (isMdUp) return "1.5rem";
    return `calc(env(safe-area-inset-bottom) + ${shouldShowMobileBottomControls ? 292 : 136}px)`;
  }, [isMdUp, shouldShowMobileBottomControls]);
  const mobileFabBottom = useMemo(() => {
    if (isMdUp) return "1.5rem";
    return `calc(env(safe-area-inset-bottom) + ${shouldShowMobileBottomControls ? 84 : 20}px)`;
  }, [isMdUp, shouldShowMobileBottomControls]);
  const myLocationFabBottom = useMemo(() => {
    if (isMdUp) return "5.5rem";
    return `calc(${mobileFabBottom} + 64px)`;
  }, [isMdUp, mobileFabBottom]);

  useEffect(() => {
    if (mode !== "sos") return;
    if (!focusedPetId) return;
    const el = sosCardRefMap.current.get(focusedPetId);
    if (!el) return;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }, [focusedPetId, isListCollapsed, isMobileExpanded, mode]);

  useEffect(() => {
    if (mode !== "life") return;
    if (!focusedGuidePlaceId) return;
    const el = guideCardRefMap.current.get(focusedGuidePlaceId);
    if (!el) return;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }, [focusedGuidePlaceId, isListCollapsed, isMobileExpanded, mode]);

  const reportMarkerPosition = useMemo<[number, number] | null>(() => {
    const lat = reportForm.latitude;
    const lng = reportForm.longitude;
    if (lat == null || lng == null) {
      return null;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    return [lat, lng];
  }, [reportForm.latitude, reportForm.longitude]);

  const inlineReportPinIcon = useMemo<DivIcon | null>(() => {
    if (!leafletModule) return null;
    return leafletModule.divIcon({
      className: "",
      html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:#dc2626;color:#fff;font-size:18px;box-shadow:0 4px 12px rgba(220,38,38,0.45);border:3px solid #fff;">📍</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 34],
    });
  }, [leafletModule]);

  const handleInlineReportMapPick = useCallback(async ({ lat, lng }: { lat: number; lng: number }) => {
    const seq = ++inlinePickSeqRef.current;
    setReportForm((prev) => ({ ...prev, latitude: lat, longitude: lng }));
    setReportMapFocus({ center: [lat, lng], zoom: 16 });
    setPickedInlineAddress("");
    setIsReverseGeocodingInline(true);
    try {
      const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
      const res = await fetch(`/api/geocoding?${qs.toString()}`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as Array<{ label?: string }> | null;
      if (seq !== inlinePickSeqRef.current) return;
      const approx =
        (Array.isArray(json) && typeof json[0]?.label === "string" ? json[0].label.trim() : "") ||
        `已選位置（${lat.toFixed(4)}, ${lng.toFixed(4)}）`;
      setPickedInlineAddress(approx);
      setReportForm((prev) => ({
        ...prev,
        location: !locationManuallyEditedRef.current ? approx : prev.location,
        manualAddress: !manualAddressManuallyEditedRef.current ? approx : prev.manualAddress,
      }));
    } catch {
      if (seq !== inlinePickSeqRef.current) return;
      const fallbackLabel = `已選位置（${lat.toFixed(4)}, ${lng.toFixed(4)}）`;
      setPickedInlineAddress(fallbackLabel);
      setReportForm((prev) => ({
        ...prev,
        location: !locationManuallyEditedRef.current ? fallbackLabel : prev.location,
        manualAddress: !manualAddressManuallyEditedRef.current ? fallbackLabel : prev.manualAddress,
      }));
    } finally {
      if (seq === inlinePickSeqRef.current) {
        setIsReverseGeocodingInline(false);
      }
    }
  }, []);

  const quickDownloadPoster = async () => {
    if (!selectedPet) return;
    if (isQuickDownloading) return;
    setIsQuickDownloading(true);
    try {
      await downloadPosterPdf(toPosterValuesFromCase(selectedPet));
      showToast("📄 已成功生成並下載 A4 街招 PDF！", "success");
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "生成失敗，請稍後再試。";
      alert(msg);
    } finally {
      setIsQuickDownloading(false);
    }
  };

  const updateReportForm = <K extends keyof CitizenReportForm>(
    key: K,
    value: CitizenReportForm[K],
  ) => {
    setReportForm((prev) => ({ ...prev, [key]: value }));
  };

  const openReportModal = (presetCaseType?: "lost" | "spotted_unrescued" | "found_rescued") => {
    if (presetCaseType) {
      setReportForm((prev) => ({
        ...prev,
        caseType: presetCaseType,
        sourceType: syncIdentityWithCaseType(prev.sourceType, presetCaseType),
      }));
    }
    setShowExtraReportFields(false);
    setReportModalOpen(true);
    setIsPickLocationMode(false);
  };

  const handleMapPick = ({ lat, lng }: { lat: number; lng: number }) => {
    setReportForm((prev) => ({ ...prev, latitude: lat, longitude: lng }));
    setReportMapFocus({ center: [lat, lng], zoom: 17 });
    setIsPickLocationMode(false);
    setReportModalOpen(true);
    if (!reportForm.manualAddress.trim()) {
      void (async () => {
        const name = await reverseGeocodeHongKong(lat, lng).catch(() => null);
        if (name) {
          updateReportForm("manualAddress", name);
        }
      })();
    }
    showToast("📍 已成功在地圖上落針", "success");
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("你的裝置不支援定位。");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setReportForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }));
        setReportMapFocus({
          center: [pos.coords.latitude, pos.coords.longitude],
          zoom: 17,
        });
        showToast("📍 已帶入目前定位", "success");
      },
      () => {
        showToast("無法取得目前定位，請改用地圖選點或手動輸入地址。");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  useEffect(() => {
    if (!reportModalOpen) return;
    const query = reportForm.manualAddress.trim();
    if (manualAddressDebounceRef.current) {
      window.clearTimeout(manualAddressDebounceRef.current);
    }
    if (manualAddressSearchAbortRef.current) {
      manualAddressSearchAbortRef.current.abort();
      manualAddressSearchAbortRef.current = null;
    }
    if (query.length < 2) {
      setManualAddressSuggestions([]);
      setManualAddressDropdownOpen(false);
      setManualAddressActiveIndex(-1);
      return;
    }

    manualAddressDebounceRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      manualAddressSearchAbortRef.current = controller;
      setIsSearchingManualAddress(true);
      void (async () => {
        try {
          const results = await searchHongKongAddresses(query, { limit: 6, signal: controller.signal });
          const suggestions = results.map((r) => ({
            ...r,
            id: `${r.lat}-${r.lng}-${r.label}`,
          }));
          setManualAddressSuggestions(suggestions);
          setManualAddressDropdownOpen(suggestions.length > 0);
          setManualAddressActiveIndex(suggestions.length > 0 ? 0 : -1);
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          console.error("Manual address autocomplete error:", err);
          const msg =
            err instanceof Error && err.message ? err.message : "地址搜尋失敗（請查看 console / 伺服器日誌）";
          showToast(msg);
          setManualAddressSuggestions([]);
          setManualAddressDropdownOpen(false);
          setManualAddressActiveIndex(-1);
        } finally {
          setIsSearchingManualAddress(false);
        }
      })();
    }, 500);

    return () => {
      if (manualAddressDebounceRef.current) {
        window.clearTimeout(manualAddressDebounceRef.current);
        manualAddressDebounceRef.current = null;
      }
    };
  }, [reportForm.manualAddress, reportModalOpen]);

  const selectManualAddressSuggestion = (s: AddressSuggestion) => {
    manualAddressManuallyEditedRef.current = false;
    setPickedInlineAddress(s.label);
    setReportForm((prev) => ({
      ...prev,
      manualAddress: s.label,
      location: !locationManuallyEditedRef.current ? s.label : prev.location,
      latitude: s.lat,
      longitude: s.lng,
    }));
    setReportMapFocus({ center: [s.lat, s.lng], zoom: 17 });
    setManualAddressDropdownOpen(false);
    setManualAddressSuggestions([]);
    setManualAddressActiveIndex(-1);
    showToast("📍 地址已定位，已自動移動地圖並落針。", "success");
  };

  const handleManualAddressSearch = async () => {
    const query = reportForm.manualAddress.trim();
    if (!query) {
      showToast("請先輸入具體地址。");
      return;
    }
    try {
      setIsSearchingManualAddress(true);
      if (manualAddressSuggestions.length > 0) {
        selectManualAddressSuggestion(manualAddressSuggestions[0]);
        return;
      }
      const result = await geocodeHongKongAddress(query);
      if (!result) {
        showToast("找不到該地址，系統會保留此文字地址作後備提交。");
        return;
      }
      setReportForm((prev) => ({
        ...prev,
        latitude: result.lat,
        longitude: result.lng,
      }));
      setReportMapFocus({ center: [result.lat, result.lng], zoom: 17 });
      setManualAddressDropdownOpen(false);
      showToast("📍 地址搜尋成功，已自動移動地圖並落針。", "success");
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "地址搜尋失敗，系統會保留此文字地址作後備提交。";
      showToast(msg);
    } finally {
      setIsSearchingManualAddress(false);
    }
  };

  const handleCitizenImageFile = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      updateReportForm("imageUrl", dataUrl);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "圖片處理失敗";
      showToast(msg);
    }
  };

  const handleTimelineImageFile = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setTimelineReportImageUrl(dataUrl);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "圖片處理失敗";
      showToast(msg);
    }
  };

  const validateReportForm = () => {
    const missing: string[] = [];
    if (!reportForm.petName.trim()) missing.push("寵物名字");
    if (!reportForm.petType) missing.push("寵物種類");
    if (
      (reportForm.petType === "cat" || reportForm.petType === "dog" || reportForm.petType === "bird") &&
      !reportForm.breed.trim()
    ) {
      missing.push("詳細品種");
    }
    if (!reportForm.features.trim()) missing.push("毛孩外觀特徵");
    if (!reportForm.lostTime) missing.push("走失或發現時間");
    if (!reportForm.location.trim() && !reportForm.manualAddress.trim()) {
      missing.push("走失地點或詳細地址");
    }
    if (!reportForm.sourceType) missing.push("聯絡人身份");
    if (needsSourceLink(reportForm.sourceType) && !reportForm.sourceLink.trim()) {
      missing.push("原帖連結");
    }
    if (!isLoggedIn && !reportForm.email.trim()) {
      missing.push("聯絡電郵（用來收取通知）");
    }
    if (missing.length > 0) {
      throw new Error(`仲漏填咗以下資料：${missing.join("、")}。請補填後再提交。`);
    }
    if (reportForm.phone.trim()) {
      const phoneCheck = validateHkPhone(reportForm.phone);
      if (!phoneCheck.ok) {
        throw new Error(phoneCheck.error);
      }
    }
    if (
      (!Number.isFinite(reportForm.latitude) || !Number.isFinite(reportForm.longitude)) &&
      !reportForm.manualAddress.trim()
    ) {
      throw new Error("請喺地圖上點選走失位置，或者喺地址欄輸入街名／大廈名。");
    }
  };

  const handleDirectCitizenSubmit = async () => {
    try {
      validateReportForm();
      if (isSubmittingReport) return;
      setIsSubmittingReport(true);
      let freshUser: User | null = null;
      try {
        freshUser = await getFreshSignedInUser();
      } catch {
        freshUser = null;
      }
      await submitCitizenReport(reportForm, freshUser);
      resetReportForm();
      closeReportModal();
      setReportSuccessOpen(true);
      showToast(
        freshUser
          ? "🎉 報料已成功送往後台審批，管理員核實後會立刻上線！"
          : "🎉 報料已送往後台審批！確認信已由「日日寵 DayDayPet」寄去你嘅電郵，點擊連結即可開通帳戶管理個案。",
        "success",
      );
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "提交失敗";
      showToast(msg);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const openTimelineReport = async () => {
    if (!selectedPet) return;
    if (!isUuid(selectedPet.id)) {
      showToast("此為示範案件，暫不支援提交目擊情報。");
      return;
    }
    setTimelineReportTime(formatNowHHMM());
    setTimelineReportText("");
    setTimelineReportPhone("");
    setTimelineReportEmail(currentUser?.email?.trim() || "");
    setTimelineReportImageUrl("");
    setTimelineReportOpen(true);
  };

  const submitTimelineReport = async () => {
    if (!selectedPet) return;
    if (isSubmittingTimelineReport) return;
    if (!isUuid(selectedPet.id)) {
      showToast("此為示範案件，暫不支援提交目擊情報。");
      return;
    }
    const time = timelineReportTime.trim();
    const text = timelineReportText.trim();
    const reporterPhone = timelineReportPhone.trim();
    const reporterEmail = timelineReportEmail.trim();
    if (!time || !text) {
      showToast("請填寫目擊時間與情報內容。");
      return;
    }
    if (!reporterPhone && !reporterEmail) {
      showToast("請填寫手機號碼或電郵（至少填一項），方便主人同管理員聯絡你。");
      return;
    }
    try {
      setIsSubmittingTimelineReport(true);
      const res = await fetch(`/api/pets/${selectedPet.id}/timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          time,
          text,
          reporterPhone: reporterPhone || undefined,
          reporterEmail: reporterEmail || undefined,
          imageDataUrl: timelineReportImageUrl || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (res.status === 401) {
        showToast("請先登入後再提交目擊回報。");
        setAuthModalOpen(true);
        return;
      }
      if (!res.ok) {
        throw new Error(typeof json?.error === "string" ? json.error : "提交失敗");
      }
      const nextTimeline = Array.isArray(json.timeline) ? (json.timeline as PetTimelineItem[]) : [];
      setRemoteCases((prev) =>
        prev ? prev.map((c) => (c.id === selectedPet.id ? { ...c, timeline: nextTimeline } : c)) : prev,
      );
      setTimelineReportOpen(false);
      setTimelineReportPhone("");
      setTimelineReportEmail("");
      setTimelineReportImageUrl("");
      showToast("✅ 情報已提交，感謝你協助搜救！", "success");
      try {
        const district = typeof json?.district === "string" ? json.district : selectedPet.district;
        const imageUrl =
          typeof json?.imageUrl === "string" && json.imageUrl ? json.imageUrl : selectedPet.photoUrl;
        const latitude =
          typeof json?.latitude === "number"
            ? json.latitude
            : Number.isFinite(selectedPet.position?.[0])
              ? selectedPet.position[0]
              : undefined;
        const longitude =
          typeof json?.longitude === "number"
            ? json.longitude
            : Number.isFinite(selectedPet.position?.[1])
              ? selectedPet.position[1]
              : undefined;
        await broadcastDistrictEvent(district, "NEW_SIGHTING", {
          petId: selectedPet.id,
          district: district || "全港",
          time,
          text,
          petName: typeof json?.petName === "string" ? json.petName : selectedPet.title,
          imageUrl,
          address: typeof json?.address === "string" ? json.address : selectedPet.locationName,
          latitude,
          longitude,
          actorId: currentUserIdRef.current,
        });
      } catch {}
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "提交失敗";
      showToast(msg);
    } finally {
      setIsSubmittingTimelineReport(false);
    }
  };

  const persistPendingReportAndStartAuth = async (mode: "google" | "magic") => {
    if (isSubmittingReport) return;
    try {
      validateReportForm();
      setIsSubmittingReport(true);
      window.localStorage.setItem(PENDING_REPORT_STORAGE_KEY, JSON.stringify(reportForm));
      if (mode === "google") {
        await startGoogleAuth();
        return;
      }

      const magicRes = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: reportForm.email.trim().toLowerCase(),
          redirectTo: window.location.origin,
          context: "sos",
        }),
      });
      const magicJson = (await magicRes.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!magicRes.ok || !magicJson?.ok) {
        throw new Error(magicJson?.error || "寄送安全登入連結失敗");
      }
      showToast("✉️ 安全登入連結已由「日日寵 DayDayPet」寄出，完成登入後會自動綁定並提交這筆報料。", "success");
      setIsSubmittingReport(false);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "啟動登入失敗";
      showToast(msg);
      setIsSubmittingReport(false);
    }
  };

  if (!isMounted) {
    return (
      <div className="flex h-[100svh] w-full items-center justify-center bg-black p-8 text-center text-sm font-semibold text-white">
        地圖載入中...
      </div>
    );
  }

  return (
    <div suppressHydrationWarning={true} className="relative h-[100svh] w-full overflow-hidden bg-black">
      <AppToast message={toastMessage} tone={toastTone} onClose={() => setToastMessage(null)} />

      <div className="pointer-events-none fixed inset-x-0 top-0 z-[1400] border-b border-gray-100 bg-white pt-[env(safe-area-inset-top)] md:pt-0">
        <div ref={mobileHeaderRef} className="pointer-events-auto">
          {/* 電腦版 Header (≥1280px)：單行三欄佈局，1536px 以下自動收合次要選單至「更多」絕不重疊 */}
          <header className="hidden xl:flex items-center justify-between gap-4 2xl:gap-6 w-full h-24 2xl:h-28 px-5 2xl:px-6 bg-white border-b border-gray-100">
            <div className="flex shrink-0 items-center justify-start">
              <div className="relative flex shrink-0 items-center justify-center">
                <img
                  src={effectiveLogoUrl}
                  alt="日日寵"
                  className="h-16 2xl:h-20 w-auto object-contain"
                  loading="eager"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              </div>
            </div>

            <div className="ml-2 flex min-w-0 flex-1 items-center justify-center">
              <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setDesktopMoreMenuOpen(false);
                    if (mode === "sos") {
                      setSelectedPetId("");
                      setIsMobileExpanded(false);
                      setSosMapFocus({ center: [22.3193, 114.1694], zoom: 11 });
                      if (typeof window !== "undefined") {
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }
                      showToast("已返回尋寵地圖頂部", "success");
                    } else {
                      setMode("sos");
                    }
                  }}
                  className={[
                    "whitespace-nowrap rounded-2xl px-3 py-2 text-center text-[13px] font-black transition 2xl:px-3.5 2xl:py-2.5 2xl:text-sm",
                    mode === "sos" ? "bg-red-600 text-white shadow" : "bg-transparent text-slate-700 hover:bg-white/80",
                  ].join(" ")}
                >
                  🚨 走失尋寵地圖
                </button>
                {SOS_ENABLED ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopMoreMenuOpen(false);
                      setMode("life");
                    }}
                    className={[
                      "whitespace-nowrap rounded-2xl px-3 py-2 text-center text-[13px] font-black transition 2xl:px-3.5 2xl:py-2.5 2xl:text-sm",
                      mode === "life" ? "bg-emerald-600 text-white shadow" : "bg-transparent text-slate-700 hover:bg-white/80",
                    ].join(" ")}
                  >
                    🐾 寵物指南地圖
                  </button>
                ) : null}
                <Link
                  href="/services"
                  className="whitespace-nowrap rounded-2xl bg-transparent px-3 py-2 text-center text-[13px] font-black text-slate-700 transition hover:bg-white/80 2xl:px-3.5 2xl:py-2.5 2xl:text-sm"
                >
                  🚗 保險/Call車/上門/網店
                </Link>
                <Link
                  href="/adopt"
                  className="whitespace-nowrap rounded-2xl bg-transparent px-3 py-2 text-center text-[13px] font-black text-slate-700 transition hover:bg-white/80 2xl:px-3.5 2xl:py-2.5 2xl:text-sm"
                >
                  ❤️ 寵物領養
                </Link>
                <Link
                  href="/shop"
                  className="hidden whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80 2xl:inline-flex"
                >
                  🛍️ 寵物市集
                </Link>
                <Link
                  href="/articles"
                  className="hidden whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80 2xl:inline-flex"
                >
                  📚 寵物小知識
                </Link>

                {/* 1280px–1535px (xl to <2xl): collapse secondary links into "更多" dropdown */}
                <div className="relative 2xl:hidden">
                  <button
                    type="button"
                    onClick={() => setDesktopMoreMenuOpen((prev) => !prev)}
                    aria-expanded={desktopMoreMenuOpen}
                    className="whitespace-nowrap rounded-2xl bg-transparent px-3 py-2 text-center text-[13px] font-black text-slate-700 transition hover:bg-white/80"
                  >
                    ⋯ 更多 ▾
                  </button>
                  {desktopMoreMenuOpen ? (
                    <div className="absolute right-0 top-12 z-[1500] w-44 overflow-hidden rounded-2xl bg-white py-1 shadow-2xl ring-1 ring-black/10">
                      <Link
                        href="/shop"
                        onClick={() => setDesktopMoreMenuOpen(false)}
                        className="block px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-50"
                      >
                        🛍️ 寵物市集
                      </Link>
                      <Link
                        href="/articles"
                        onClick={() => setDesktopMoreMenuOpen(false)}
                        className="block px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-50"
                      >
                        📚 寵物小知識
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 2xl:gap-3">
              <button
                type="button"
                onClick={() => {
                  setNotificationPanelOpen((p) => !p);
                  setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                  if (isLoggedIn) {
                    void fetchAppNotifications();
                  }
                }}
                className="relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-slate-100 px-3 py-2.5 text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                <span className="text-base">🔔</span>
                <span className="text-xs font-black">{navbarNotificationControlLabel}</span>
                {unreadCount > 0 ? (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </button>

              <Link
                href="/merchant"
                className="shrink-0 whitespace-nowrap rounded-2xl bg-amber-50 px-3 py-2.5 text-sm font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
              >
                🏪 商戶入駐
              </Link>

              {!isLoggedIn ? (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="shrink-0 whitespace-nowrap rounded-2xl bg-slate-900 px-3.5 py-2.5 text-sm font-black text-white shadow-sm ring-1 ring-slate-900/10 hover:bg-slate-800"
                  aria-label="登入或註冊"
                >
                  👤 登入
                </button>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((prev) => !prev)}
                    className="flex items-center gap-2 rounded-2xl bg-slate-100 px-2.5 py-2 font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80 text-sm"
                  >
                    {currentUserAvatar ? (
                      <img
                        src={currentUserAvatar}
                        alt={currentUserLabel}
                        className="h-8 w-8 rounded-full object-cover ring-2 ring-white"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-black text-slate-700">
                        {currentUserLabel.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span className="max-w-[96px] truncate text-xs font-black text-slate-800">{currentUserLabel}</span>
                  </button>
                  {accountMenuOpen ? (
                    <div className="absolute right-0 top-11 z-[1500] max-h-[calc(100svh-80px)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
                      <div className="border-b border-slate-100 px-4 py-3">
                        <div className="text-xs font-black text-slate-900">{currentUserLabel}</div>
                        <div className="mt-1 truncate text-[11px] font-semibold text-slate-500">
                          {currentUser?.email || "已登入會員"}
                        </div>
                      </div>
                      <Link
                        href="/messages"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-sky-800 hover:bg-sky-50/70"
                      >
                        💬 站內訊息
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setPetPassportModalOpen(true);
                        }}
                        className="w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                      >
                        🪪 我的毛孩護照
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setMySosModalOpen(true);
                        }}
                        className="w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                      >
                        🐾 我的尋寵報料
                      </button>
                      <Link
                        href="/adopt?tab=mine"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-rose-800 hover:bg-rose-50/70"
                      >
                        ❤️ 我的領養帖
                      </Link>
                      <Link
                        href="/shop?tab=secondhand&mine=1"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                      >
                        ♻️ 我的二手帖
                      </Link>
                      <Link
                        href="/coupons"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                      >
                        🎟️ 我的優惠券
                      </Link>
                      <Link
                        href="/profile"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                      >
                        👤 帳戶設定
                      </Link>
                      <Link
                        href="/merchant"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-amber-800 hover:bg-amber-50/70"
                      >
                        🏪 商戶管理中心
                      </Link>
                      <Link
                        href="/auth/reset-password"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-700 hover:bg-slate-50"
                      >
                        🔑 設定／更改密碼
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="w-full px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                      >
                        🚪 登出帳號
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </header>

          {/* 手機及平板版 Header (<1280px)：雙行精緻，絕不重疊或截斷 */}
          <header className="flex xl:hidden flex-col w-full px-3 sm:px-5 py-2 bg-white border-b border-gray-100 gap-2">
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center justify-start">
                <div className="relative flex shrink-0 items-center justify-center overflow-visible">
                  <img
                    src={effectiveLogoUrl}
                    alt="日日寵"
                    className="h-10 w-auto object-contain"
                    loading="eager"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setNotificationPanelOpen((p) => !p);
                    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                    if (isLoggedIn) {
                      void fetchAppNotifications();
                    }
                  }}
                  className="relative inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-2xl bg-slate-100 px-2.5 text-xs font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80"
                  aria-label="通知"
                >
                  <span className="text-sm">🔔</span>
                  <span>通知</span>
                  {unreadCount > 0 ? (
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  ) : null}
                </button>

                <Link
                  href="/merchant"
                  className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-2xl bg-amber-50 px-2.5 text-xs font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                >
                  <span>🏪</span>
                  <span>商戶</span>
                </Link>

                {!isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-2xl bg-slate-900 px-2.5 text-xs font-black text-white shadow-sm ring-1 ring-slate-900/10"
                    aria-label="登入或註冊"
                  >
                    <span>👤</span>
                    <span>登入</span>
                  </button>
                ) : (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setAccountMenuOpen((prev) => !prev)}
                      className="relative flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-slate-100 px-2 font-black text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-200/80 text-xs"
                    >
                      {pmUnreadCount > 0 ? (
                        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white">
                          {pmUnreadCount > 99 ? "99+" : pmUnreadCount}
                        </span>
                      ) : null}
                      {currentUserAvatar ? (
                        <img
                          src={currentUserAvatar}
                          alt={currentUserLabel}
                          className="h-6 w-6 rounded-full object-cover ring-2 ring-white"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-black text-slate-700">
                          {currentUserLabel.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <span>我的</span>
                    </button>
                    {accountMenuOpen ? (
                      <div className="absolute right-0 top-12 z-[1500] max-h-[calc(100svh-80px)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
                        <div className="border-b border-slate-100 px-4 py-3">
                          <div className="text-xs font-black text-slate-900">{currentUserLabel}</div>
                          <div className="mt-1 truncate text-[11px] font-semibold text-slate-500">
                            {currentUser?.email || "已登入會員"}
                          </div>
                        </div>
                        <Link
                          href="/messages"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-sky-800 hover:bg-sky-50/70"
                        >
                          💬 站內訊息
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setPetPassportModalOpen(true);
                          }}
                          className="w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                        >
                          🪪 我的毛孩護照
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setMySosModalOpen(true);
                          }}
                          className="w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                        >
                          🐾 我的尋寵報料
                        </button>
                        <Link
                          href="/adopt?tab=mine"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-rose-800 hover:bg-rose-50/70"
                        >
                          ❤️ 我的領養帖
                        </Link>
                        <Link
                          href="/shop?tab=secondhand&mine=1"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-emerald-800 hover:bg-emerald-50/70"
                        >
                          ♻️ 我的二手帖
                        </Link>
                        <Link
                          href="/coupons"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                        >
                          🎟️ 我的優惠券
                        </Link>
                        <Link
                          href="/profile"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                        >
                          👤 帳戶設定
                        </Link>
                        <Link
                          href="/merchant"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-amber-800 hover:bg-amber-50/70"
                        >
                          🏪 商戶管理中心
                        </Link>
                        <Link
                          href="/auth/reset-password"
                          onClick={() => setAccountMenuOpen(false)}
                          className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm font-black text-slate-700 hover:bg-slate-50"
                        >
                          🔑 設定／更改密碼
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="w-full px-4 py-3 text-left text-sm font-black text-slate-900 hover:bg-slate-50"
                        >
                          🚪 登出帳號
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className={["grid w-full gap-1", SOS_ENABLED ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-3 sm:grid-cols-5"].join(" ")}>
              <button
                type="button"
                onClick={() => {
                  if (mode === "sos") {
                    setSelectedPetId("");
                    setIsMobileExpanded(false);
                    setSosMapFocus({ center: [22.3193, 114.1694], zoom: 11 });
                    if (typeof window !== "undefined") {
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }
                    showToast("已返回尋寵地圖頂部", "success");
                  } else {
                    setMode("sos");
                  }
                }}
                className={[
                  "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full px-1.5 py-2 text-xs font-bold shadow-sm transition",
                  mode === "sos" ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200/80 ring-1 ring-slate-200",
                ].join(" ")}
              >
                <span className="sm:hidden">🚨 尋寵</span>
                <span className="hidden sm:inline">🚨 走失尋寵</span>
              </button>
              {SOS_ENABLED ? (
                <button
                  type="button"
                  onClick={() => setMode("life")}
                  className={[
                    "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full px-1.5 py-2 text-xs font-bold shadow-sm transition",
                    mode === "life" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200/80 ring-1 ring-slate-200",
                  ].join(" ")}
                >
                  <span className="sm:hidden">🐾 地圖</span>
                  <span className="hidden sm:inline">🐾 寵物指南地圖</span>
                </button>
              ) : null}
              <Link
                href="/services"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                <span className="sm:hidden">🚗 服務/網店</span>
                <span className="hidden sm:inline">🚗 保險/Call車/上門/網店</span>
              </Link>
              <Link
                href="/adopt"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                <span className="sm:hidden">❤️ 領養</span>
                <span className="hidden sm:inline">❤️ 寵物領養</span>
              </Link>
              <Link
                href="/shop"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                <span className="sm:hidden">🛍️ 市集</span>
                <span className="hidden sm:inline">🛍️ 寵物市集</span>
              </Link>
              <Link
                href="/articles"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-200/80"
              >
                <span className="sm:hidden">📚 小知識</span>
                <span className="hidden sm:inline">📚 寵物小知識</span>
              </Link>
            </div>
          </header>
        </div>
      </div>

      {notificationPermissionState === "denied" ? (
        <div
          className="pointer-events-none fixed left-1/2 z-[1350] w-full -translate-x-1/2 px-3 md:px-4"
          style={{ top: `${topBannerTop}px` }}
        >
          <div className="flex w-full justify-center">
            <button
              type="button"
              onClick={openNotificationHelpModal}
              className="pointer-events-auto inline-flex max-w-[min(92vw,560px)] items-center rounded-full bg-black/85 px-2.5 py-1.5 text-left text-[11px] font-black text-white shadow-xl ring-1 ring-black/20 backdrop-blur md:px-4 md:py-2.5 md:text-sm"
            >
              <span className="w-full truncate">
                <span className="md:hidden">🐾 通知權限已關閉，點擊查看教學 ➔</span>
                <span className="hidden md:inline">🐾 哎呀，您的瀏覽器關閉了通知權限！點擊此處查看 3 秒開啟教學 ➔</span>
              </span>
            </button>
          </div>
        </div>
      ) : null}

      <div
        ref={topFiltersRef}
        className="pointer-events-none fixed right-0 z-[1300] px-3 md:px-4"
        style={{ top: `${topFiltersTop}px`, left: `${topOverlayLeft}px` }}
      >
        <div className="space-y-2">
          {mode === "life" ? (
            <>
              <div className="pointer-events-auto scrollbar-none flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:gap-2 md:overflow-visible">
                {guideCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setLifeGuideCategory(category.name);
                      setGuideSearchQuery("");
                      setSelectedFacilityTagIds([]);
                      setOnly24hEmergency(false);
                      setFacilityTagsExpanded(false);
                    }}
                    className={[
                      "shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-black shadow-md transition",
                      lifeGuideCategory === category.name
                        ? "bg-orange-600 text-white ring-2 ring-white shadow-lg"
                        : "bg-white/95 text-slate-900 ring-1 ring-black/10 hover:bg-orange-50 hover:text-orange-700",
                    ].join(" ")}
                  >
                    {category.icon} {category.name}
                  </button>
                ))}
              </div>

              {isLoadingGuideCategories && guideCategories.length === 0 ? (
                <div className="pointer-events-auto inline-flex rounded-2xl bg-white/90 px-3 py-2 text-xs font-black text-slate-700 shadow-lg ring-1 ring-black/10 backdrop-blur">
                  正在載入指南分類…
                </div>
              ) : filteredGuideSubcategories.length > 0 &&
                !(
                  filteredGuideSubcategories.length === 1 &&
                  filteredGuideSubcategories[0].name === lifeGuideCategory
                ) ? (() => {
                  const EXOTIC_ORDER = ["雀鳥", "兔", "龜", "倉鼠小動物", "蜥蜴爬蟲"];
                  const EXOTIC_ICONS: Record<string, string> = {
                    雀鳥: "🦜",
                    兔: "🐰",
                    龜: "🐢",
                    倉鼠小動物: "🐹",
                    蜥蜴爬蟲: "🦎",
                  };
                  const primarySubcategories = filteredGuideSubcategories.filter(
                    (sub) => !sub.name.startsWith("珍禽異獸・"),
                  );
                  const exoticChildSubcategories = filteredGuideSubcategories
                    .filter((sub) => sub.name.startsWith("珍禽異獸・"))
                    .sort((a, b) => {
                      const la = a.name.replace("珍禽異獸・", "");
                      const lb = b.name.replace("珍禽異獸・", "");
                      const ia = EXOTIC_ORDER.indexOf(la);
                      const ib = EXOTIC_ORDER.indexOf(lb);
                      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                    });
                  const isExoticActive =
                    lifeGuideSubcategory === "珍禽異獸" ||
                    lifeGuideSubcategory.startsWith("珍禽異獸・");

                  return (
                    <>
                      <div className="pointer-events-auto scrollbar-none mt-1.5 flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:mt-2 md:flex-wrap md:gap-2 md:overflow-visible">
                        <button
                          type="button"
                          onClick={() => setLifeGuideSubcategory("all")}
                          className={[
                            "shrink-0 rounded-full px-3 py-2 text-xs font-black shadow-lg ring-1 transition",
                            lifeGuideSubcategory === "all"
                              ? "bg-white text-orange-700 ring-orange-200"
                              : "bg-white/90 text-slate-700 ring-black/10 hover:bg-white",
                          ].join(" ")}
                        >
                          全部
                        </button>
                        {primarySubcategories.map((subcategory) => {
                          const isSelected =
                            subcategory.name === "珍禽異獸"
                              ? isExoticActive
                              : lifeGuideSubcategory === subcategory.name;
                          return (
                            <button
                              key={subcategory.id}
                              type="button"
                              onClick={() => setLifeGuideSubcategory(subcategory.name)}
                              className={[
                                "shrink-0 rounded-full px-3 py-2 text-xs font-black shadow-lg ring-1 transition",
                                isSelected
                                  ? subcategory.name.includes("24小時")
                                    ? "bg-red-600 text-white ring-red-700"
                                    : "bg-white text-orange-700 ring-orange-200"
                                  : "bg-white/90 text-slate-700 ring-black/10 hover:bg-white",
                              ].join(" ")}
                            >
                              {subcategory.name.includes("24小時")
                                ? `🚑 ${subcategory.name}`
                                : subcategory.name === "珍禽異獸" && exoticChildSubcategories.length > 0
                                  ? `${subcategory.name} ${isExoticActive ? "▾" : "▸"}`
                                  : subcategory.name}
                            </button>
                          );
                        })}
                      </div>

                      {isExoticActive && exoticChildSubcategories.length > 0 ? (
                        <div className="pointer-events-auto scrollbar-none mt-1.5 flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:mt-2 md:flex-wrap md:gap-2 md:overflow-visible">
                          <span className="shrink-0 rounded-full bg-amber-100/95 px-2.5 py-1.5 text-[11px] font-black text-amber-900 shadow-sm">
                            珍禽異獸細分：
                          </span>
                          {exoticChildSubcategories.map((sub) => {
                            const shortLabel = sub.name.replace("珍禽異獸・", "");
                            const icon = EXOTIC_ICONS[shortLabel] || "🐾";
                            const selected = lifeGuideSubcategory === sub.name;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() =>
                                  setLifeGuideSubcategory(selected ? "珍禽異獸" : sub.name)
                                }
                                className={[
                                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-black shadow-md ring-1 transition",
                                  selected
                                    ? "bg-amber-600 text-white ring-amber-700"
                                    : "bg-white/95 text-slate-800 ring-amber-200 hover:bg-amber-50",
                                ].join(" ")}
                              >
                                {icon} {shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </>
                  );
                })()
              : guideCategories.length === 0 ? (
                <div className="pointer-events-auto inline-flex rounded-2xl bg-white/90 px-3 py-2 text-xs font-black text-slate-700 shadow-lg ring-1 ring-black/10 backdrop-blur">
                  暫時未有指南分類，請先到後台新增。
                </div>
              ) : null}

              {(visibleFacilityTags.length > 0 || selectedFacilityTagIds.length > 0) ? (() => {
                const MAX_COLLAPSED_TAGS = 6;
                const hasMoreTags = visibleFacilityTags.length > MAX_COLLAPSED_TAGS;
                const collapsedTags = hasMoreTags
                  ? [
                      ...visibleFacilityTags.slice(0, MAX_COLLAPSED_TAGS),
                      ...visibleFacilityTags
                        .slice(MAX_COLLAPSED_TAGS)
                        .filter((t) => selectedFacilityTagIds.includes(t.id)),
                    ]
                  : visibleFacilityTags;
                const hiddenCount = Math.max(0, visibleFacilityTags.length - collapsedTags.length);
                const tagsToRender = facilityTagsExpanded ? visibleFacilityTags : collapsedTags;
                return (
                  <div
                    className={[
                      "pointer-events-auto mt-2 flex w-full items-center gap-1.5",
                      facilityTagsExpanded
                        ? "flex-wrap rounded-2xl bg-white/95 p-2.5 shadow-xl ring-1 ring-black/10 backdrop-blur"
                        : "scrollbar-none flex-nowrap overflow-x-auto pb-1",
                    ].join(" ")}
                  >
                    {tagsToRender.map((tag) => {
                      const active = selectedFacilityTagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() =>
                            setSelectedFacilityTagIds((prev) =>
                              prev.includes(tag.id) ? prev.filter((id) => id !== tag.id) : [...prev, tag.id],
                            )
                          }
                          className={[
                            "shrink-0 rounded-full px-3 py-1.5 text-xs font-black shadow-md ring-1 transition",
                            active
                              ? "bg-emerald-600 text-white ring-emerald-700"
                              : "bg-white/95 text-slate-700 ring-black/10 hover:bg-white",
                          ].join(" ")}
                        >
                          {tag.icon ? tag.icon + " " : ""}{tag.name}
                        </button>
                      );
                    })}
                    {hasMoreTags ? (
                      <button
                        type="button"
                        onClick={() => setFacilityTagsExpanded((prev) => !prev)}
                        className={[
                          "shrink-0 rounded-full px-3 py-1.5 text-xs font-black shadow-md ring-1 transition",
                          facilityTagsExpanded
                            ? "bg-slate-800 text-white ring-slate-900 hover:bg-slate-700"
                            : "bg-sky-50 text-sky-800 ring-sky-300 hover:bg-sky-100",
                        ].join(" ")}
                      >
                        {facilityTagsExpanded ? "收起設施 ▲" : `🎛️ 更多設施 (+${hiddenCount}) ▾`}
                      </button>
                    ) : null}
                    {(selectedFacilityTagIds.length > 0 || only24hEmergency) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFacilityTagIds([]);
                          setOnly24hEmergency(false);
                        }}
                        className="shrink-0 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-black text-white shadow-md hover:bg-slate-800"
                      >
                        清除標籤
                      </button>
                    ) : null}
                  </div>
                );
              })() : null}
            </>
          ) : (
            <>
              {/* Two primary split action buttons for newcomers */}
              <div className="pointer-events-auto mb-1.5 grid w-full max-w-xl grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openReportModal("lost")}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-red-600 px-3 py-2.5 text-center text-xs font-black text-white shadow-lg ring-1 ring-red-700/30 transition hover:bg-red-700 active:scale-[0.98] sm:text-sm"
                >
                  <span aria-hidden="true">🚨</span>
                  <span>我走失咗毛孩</span>
                </button>
                <button
                  type="button"
                  onClick={() => openReportModal("spotted_unrescued")}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-3 py-2.5 text-center text-xs font-black text-white shadow-lg ring-1 ring-emerald-700/30 transition hover:bg-emerald-700 active:scale-[0.98] sm:text-sm"
                >
                  <span aria-hidden="true">👀</span>
                  <span>我見到／拾獲毛孩</span>
                </button>
              </div>

              <div className="pointer-events-auto mb-1.5 flex w-full max-w-xl">
                <Link
                  href="/sos/match"
                  className="inline-flex min-h-[40px] w-full items-center justify-between gap-2 rounded-2xl border border-orange-300 bg-white/95 px-3.5 py-1.5 text-left text-xs font-black text-orange-900 shadow-md backdrop-blur transition hover:bg-orange-50 sm:text-sm"
                >
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true">📷</span>
                    <span>相片配對：上載一張相，幫你配對走失個案</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-black text-orange-800">
                    配對 →
                  </span>
                </Link>
              </div>

              <div className="pointer-events-auto scrollbar-none flex w-full flex-nowrap gap-2 overflow-x-auto whitespace-nowrap pb-1">
                <SosSpeciesFilterButton
                  label="全部"
                  active={sosSpeciesFilter === "all"}
                  onClick={() => setSosSpeciesFilter("all")}
                />
                <SosSpeciesFilterButton
                  label="🐱 貓貓"
                  active={sosSpeciesFilter === "cat"}
                  onClick={() => setSosSpeciesFilter("cat")}
                />
                <SosSpeciesFilterButton
                  label="🐶 狗狗"
                  active={sosSpeciesFilter === "dog"}
                  onClick={() => setSosSpeciesFilter("dog")}
                />
                <SosSpeciesFilterButton
                  label="🦜 鸚鵡/雀鳥"
                  active={sosSpeciesFilter === "bird"}
                  onClick={() => setSosSpeciesFilter("bird")}
                />
                <SosSpeciesFilterButton
                  label="🐹 其他"
                  active={sosSpeciesFilter === "other"}
                  onClick={() => setSosSpeciesFilter("other")}
                />
                <Link
                  href="/reunited"
                  className="hidden min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-emerald-700 bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 md:inline-flex"
                >
                  🎉 已尋回個案
                </Link>
                <button
                  type="button"
                  onClick={() => setGoldenHourOpen(true)}
                  className="hidden min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-amber-600/30 bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 shadow-sm transition hover:bg-amber-300 md:inline-flex"
                >
                  ⏱️ 黃金時間清單
                </button>
                <Link
                  href="/breeds"
                  className="hidden min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-sky-700 bg-sky-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-sky-700 md:inline-flex"
                >
                  📖 寵物圖鑑
                </Link>
              </div>

              {/* Mobile First-Screen Prominent Entry Row (Item 4) */}
              <div className="pointer-events-auto mt-1.5 grid w-full grid-cols-3 gap-1.5 md:hidden">
                <Link
                  href="/reunited"
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-emerald-600 px-2 py-2 text-xs font-black text-white shadow-sm"
                >
                  🎉 已尋回個案
                </Link>
                <button
                  type="button"
                  onClick={() => setGoldenHourOpen(true)}
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-amber-400 px-2 py-2 text-xs font-black text-slate-950 shadow-sm"
                >
                  ⏱️ 黃金清單
                </button>
                <Link
                  href="/breeds"
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-sky-600 px-2 py-2 text-xs font-black text-white shadow-sm"
                >
                  📖 寵物圖鑑
                </Link>
              </div>

              {mode === "sos" && (sosSpeciesFilter === "cat" || sosSpeciesFilter === "dog" || sosSpeciesFilter === "bird" || sosSpeciesFilter === "other") ? (
                <div className="pointer-events-auto mt-2 flex w-full flex-nowrap gap-2 overflow-x-auto pb-1 no-scrollbar md:flex-wrap md:overflow-visible">
                  <SosBreedFilterChip
                    label="全部"
                    active={sosBreedFilter === "all"}
                    onClick={() => setSosBreedFilter("all")}
                  />
                  {filteredSosBreedOptions.map((item) => (
                    <SosBreedFilterChip
                      key={item.id}
                      label={item.breed_name}
                      active={sosBreedFilter === item.breed_name}
                      onClick={() => setSosBreedFilter(item.breed_name)}
                    />
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div
        className="absolute inset-x-0 bottom-0 md:flex"
        style={{ top: contentTopOffset }}
      >
        <div
          className={[
            "hidden h-full flex-col bg-white md:flex",
            "transition-all duration-300 ease-in-out",
            "overflow-hidden",
            isListCollapsed ? "w-0" : "w-[320px]",
          ].join(" ")}
        >
          <div className="flex h-full flex-col border-r border-slate-200">
            <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-lg font-black text-slate-900">
                  {mode === "sos" ? "🐾 附近毛孩列表" : "📖 香港寵物指南列表"}
                </div>
                {mode === "sos" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDistrict("全部");
                      setSosMapFocus({
                        center: HONG_KONG_DISTRICTS["全部"].center,
                        zoom: HONG_KONG_DISTRICTS["全部"].zoom,
                      });
                    }}
                    className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-200"
                  >
                    🗺️ 全港總覽
                  </button>
                ) : null}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-sm font-semibold text-slate-600">
                <span>
                  {mode === "sos"
                    ? `共 ${filteredSosCases.length} 宗案件`
                    : `共 ${filteredGuideItems.length} 個設施`}
                </span>
                <MapAttributionLink />
              </div>
              <SidebarFilterControls
                mode={mode}
                compact
                districtOptions={HONG_KONG_DISTRICT_OPTIONS}
                selectedDistrict={selectedDistrict}
                onChangeDistrict={setSelectedDistrict}
                sosSearchQuery={sosSearchQuery}
                onChangeSosSearchQuery={setSosSearchQuery}
                guideSearchQuery={guideSearchQuery}
                onChangeGuideSearchQuery={setGuideSearchQuery}
              />
              {mode !== "sos" ? (
                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setGuideSubmissionOpen(true)}
                    className="w-full rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-black text-emerald-800 shadow-sm transition hover:bg-emerald-100"
                  >
                    ＋ 報料新地點 / 商戶入駐
                  </button>
                  {SOS_ENABLED ? (
                    <button
                      type="button"
                      onClick={() => setMode("sos")}
                      className="rounded-2xl bg-red-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-red-700"
                    >
                      🚨 切換到 SOS尋寵地圖
                    </button>
                  ) : null}
                </div>
              ) : null}
              <GuideSubmissionModal
                open={guideSubmissionOpen}
                onClose={() => setGuideSubmissionOpen(false)}
                initialMode="new_place"
                categories={guideCategories}
                onSubmitted={(msg) => showToast(msg, "success")}
              />
            </div>

            <div ref={sosListContainerRef} className="flex-1 overflow-y-auto px-5 pb-20 pt-4">
              <SidebarResultsList
                mode={mode}
                isLoadingSosCases={isLoadingSosCases}
                sosCasesError={sosCasesError}
                hasRemoteCases={remoteCases !== null}
                onRetrySosCases={() => {
                  setIsLoadingSosCases(true);
                  void fetchApprovedPets();
                }}
                filteredSosCases={filteredSosCases}
                focusedPetId={focusedPetId}
                onSelectSosCase={handleListCaseClick}
                hasActiveSosFilters={Boolean(
                  sosSearchQuery ||
                    selectedDistrict !== "全部" ||
                    sosSpeciesFilter !== "all" ||
                    sosBreedFilter !== "all" ||
                    !mapLegendFilters.seeking ||
                    !mapLegendFilters.sighting ||
                    !mapLegendFilters.rescued,
                )}
                onResetSosFilters={() => {
                  setSosSearchQuery("");
                  setSelectedDistrict("全部");
                  setSosSpeciesFilter("all");
                  setSosBreedFilter("all");
                  setMapLegendFilters(DEFAULT_MAP_LEGEND_FILTERS);
                }}
                isLoadingGuidePlaces={isLoadingGuidePlaces}
                guidePlacesError={guidePlacesError}
                hasGuidePlaces={guidePlaces.length > 0}
                onRetryGuidePlaces={() => setGuidePlacesReloadKey((n) => n + 1)}
                filteredGuideItems={filteredGuideItems}
                focusedGuidePlaceId={focusedGuidePlaceId}
                onSelectGuidePlace={handleGuidePlaceClick}
                hasActiveGuideFilters={Boolean(
                  guideSearchQuery ||
                    selectedDistrict !== "全部" ||
                    lifeGuideSubcategory !== "all" ||
                    selectedFacilityTagIds.length > 0 ||
                    only24hEmergency,
                )}
                onResetGuideFilters={() => {
                  setGuideSearchQuery("");
                  setSelectedDistrict("全部");
                  setLifeGuideSubcategory("all");
                  setSelectedFacilityTagIds([]);
                  setOnly24hEmergency(false);
                }}
                sosCardRefMap={sosCardRefMap}
                guideCardRefMap={guideCardRefMap}
              />
            </div>
          </div>
        </div>

        <div className="relative h-full w-full flex-1">
          {isMdUp ? (
            <button
              type="button"
              onClick={() => setIsListCollapsed((p) => !p)}
              aria-label={
                isListCollapsed
                  ? mode === "sos"
                    ? "展開毛孩列表"
                    : "展開寵物指南"
                  : mode === "sos"
                    ? "收起毛孩列表"
                    : "收起寵物指南"
              }
              className={`absolute top-[38%] -translate-y-1/2 z-[999] bg-white border border-slate-200 shadow-md hover:bg-slate-50 transition-all duration-300 rounded-full w-8 py-4 flex flex-col items-center justify-center gap-1 text-[13px] font-bold text-slate-700 cursor-pointer ${isListCollapsed ? "left-3" : "left-0 -translate-x-1/2"}`}
            >
              {isListCollapsed ? (
                <>
                  <span>打</span>
                  <span>開</span>
                  <span className="my-0.5">{mode === "sos" ? "🐾" : "📖"}</span>
                  {(mode === "sos" ? ["毛", "孩", "列", "表"] : ["寵", "物", "指", "南"]).map((ch, idx) => (
                    <span key={`${ch}-${idx}`}>{ch}</span>
                  ))}
                  <span className="mt-0.5">▶</span>
                </>
              ) : (
                <>
                  <span className="mb-0.5">◀</span>
                  <span>收</span>
                  <span>起</span>
                  <span className="my-0.5">{mode === "sos" ? "🐾" : "📖"}</span>
                  {(mode === "sos" ? ["毛", "孩", "列", "表"] : ["寵", "物", "指", "南"]).map((ch, idx) => (
                    <span key={`${ch}-${idx}`}>{ch}</span>
                  ))}
                </>
              )}
            </button>
          ) : null}

          {liveNotification ? (
            <div className="pointer-events-none fixed inset-x-0 z-[1250] px-4 md:absolute md:top-20" style={{ top: mobileOverlayTop }}>
          <button
            type="button"
            onClick={() =>
              void focusOnPet(liveNotification.petId, liveNotification.latitude, liveNotification.longitude)
            }
            className="pointer-events-auto w-full rounded-2xl bg-red-600 p-3 text-left shadow-2xl ring-1 ring-black/10"
          >
            <div className="flex items-center gap-3">
              {liveNotification.imageUrl ? (
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl ring-2 ring-white/60">
                  <img
                    src={liveNotification.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                  <PhotoWatermarkOverlay />
                </div>
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-lg font-black text-white">
                  🚨
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-black text-white">{liveNotification.title}</div>
                <div className="mt-0.5 line-clamp-2 text-xs font-semibold text-white/90">
                  {liveNotification.message}
                </div>
              </div>
              <div className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-xs font-black text-white">
                查看
              </div>
            </div>
          </button>
        </div>
      ) : null}

      {notificationPanelOpen ? (
        <div
          className="fixed inset-x-3 z-[1340] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10 md:absolute md:left-auto md:right-4 md:w-[min(92vw,360px)]"
          style={{ top: mobileOverlayTop }}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-black text-slate-900">🔔 街坊搜救推播設定</div>
            <button
              type="button"
              onClick={() => setNotificationPanelOpen(false)}
              className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-900"
            >
              關閉
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            <div className="space-y-4 border-b border-slate-100 p-4">
              <div>
                <div className="text-sm font-semibold leading-relaxed text-slate-700">
                  當您關注的地區有毛孩走失或被目擊時，即使關閉網頁，手機或電腦也能第一時間收到緊急推播！
                </div>
              </div>

              <div className={["rounded-2xl px-4 py-3 ring-1", notificationBadge.tone].join(" ")}>
                <div className="text-sm font-black">{notificationBadge.label}</div>
                <div className="mt-1 text-xs font-semibold leading-relaxed">{notificationBadge.hint}</div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-xs font-black tracking-wide text-slate-500">關注區域</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => toggleFollowDistrict(ALL_DISTRICTS_TOKEN)}
                    className={[
                      "rounded-full px-3 py-2 text-xs font-black ring-1 transition",
                      followDistricts.includes(ALL_DISTRICTS_TOKEN)
                        ? "bg-red-600 text-white ring-red-600"
                        : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-100",
                    ].join(" ")}
                  >
                    {followDistricts.includes(ALL_DISTRICTS_TOKEN) ? "☑" : "☐"} 全港
                  </button>
                  {selectableDistricts.map((district) => {
                    const checked = followDistricts.includes(district);
                    const disabled = followDistricts.includes(ALL_DISTRICTS_TOKEN);
                    return (
                      <button
                        key={district}
                        type="button"
                        onClick={() => toggleFollowDistrict(district)}
                        disabled={disabled}
                        className={[
                          "rounded-full px-3 py-2 text-xs font-black ring-1 transition",
                          checked
                            ? "bg-red-50 text-red-700 ring-red-200"
                            : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-100",
                          disabled ? "cursor-not-allowed opacity-45" : "",
                        ].join(" ")}
                      >
                        {checked ? "☑" : "☐"} {district}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 text-xs font-semibold leading-relaxed text-slate-500">
                  你目前關注的是「{followDistrictSummary}」，更改地區後會即時同步更新通知設定。
                </div>
              </div>

              {notificationPermissionState === "denied" ? (
                <button
                  type="button"
                  onClick={openNotificationHelpModal}
                  className="w-full rounded-2xl bg-black/85 px-4 py-3 text-left text-sm font-black text-white shadow-lg ring-1 ring-black/30"
                >
                  🐾 哎呀，您的瀏覽器關閉了通知權限！點擊此處查看 3 秒開啟教學 ➔
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleEnableDistrictNotifications()}
                  disabled={followDistricts.length === 0}
                  className={[
                    "w-full rounded-2xl px-4 py-3 text-sm font-black text-white shadow-lg ring-1",
                    followDistricts.length === 0
                      ? "cursor-not-allowed bg-slate-300 ring-slate-300"
                      : "bg-red-600 ring-red-700/40",
                  ].join(" ")}
                >
                  {districtNotificationCtaLabel}
                </button>
              )}
            </div>
            <div className="border-b border-slate-100 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-slate-900">站內通知</div>
                  <div className="mt-1 text-xs font-semibold text-slate-500">
                    有人新增目擊情報時，主人會在這裡收到提醒。
                  </div>
                </div>
                {isLoggedIn && unreadAppCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => void markAppNotificationsRead()}
                    className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-black text-slate-700 ring-1 ring-slate-200"
                  >
                    全部標記已讀
                  </button>
                ) : null}
              </div>
              {!isLoggedIn ? (
                <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600">
                  登入後即可查看屬於你的站內通知。
                </div>
              ) : appNotifications.length === 0 ? (
                <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600">
                  暫無站內通知
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {appNotifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (!item.isRead) {
                          void markAppNotificationsRead(item.id);
                        }
                        if (item.petId) {
                          void focusOnPet(item.petId);
                        }
                      }}
                      className={[
                        "w-full rounded-2xl border px-4 py-3 text-left transition",
                        item.isRead
                          ? "border-slate-200 bg-white"
                          : "border-amber-200 bg-amber-50/70",
                      ].join(" ")}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-base">
                          {item.isRead ? "🔔" : "🟠"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="truncate text-sm font-black text-slate-900">{item.title}</div>
                            {!item.isRead ? (
                              <span className="shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-black text-white">
                                NEW
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs font-semibold text-slate-600">
                            {item.content}
                          </div>
                          <div className="mt-1 text-[11px] font-bold text-slate-500">
                            {new Date(item.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="px-4 pt-4 text-sm font-black text-slate-900">地區速報</div>
              {notifications.length === 0 ? (
                <div className="p-4 text-sm font-semibold text-slate-600">暫無地區速報</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => void focusOnPet(n.petId, n.latitude, n.longitude)}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      {n.imageUrl ? (
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl">
                          <img
                            src={n.imageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                          <PhotoWatermarkOverlay />
                        </div>
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-base">
                          🔔
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-black text-slate-900">{n.title}</div>
                        <div className="mt-0.5 line-clamp-2 text-xs font-semibold text-slate-600">
                          {n.message}
                        </div>
                        <div className="mt-1 text-[11px] font-bold text-slate-500">
                          {n.district} · {new Date(n.createdAt).toLocaleString()}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <div className={`absolute inset-0 text-white ${mapVisualClassName}`} style={mobileMapInsetsStyle}>
        {isMounted ? (
          <SosMapCanvas
            key={mode}
            center={isMdUp ? [22.34, 114.07] : [22.29, 114.09]}
            zoom={isMdUp ? 12 : 10}
            className="h-full w-full"
            focusCenter={mainMapFocusCenter}
            focusZoom={mainMapFocusZoom}
            focusBounds={
              !isMdUp &&
              selectedDistrict === "全部" &&
              !reportMapFocus &&
              (mode === "sos" ? !focusedPetId : !focusedGuidePlaceId) &&
              (mainMapFocusZoom == null || mainMapFocusZoom <= 11)
                ? HK_MOBILE_FULL_BOUNDS
                : null
            }
            focusBoundsNonce={mobileFullBoundsNonce}
            isPickLocationMode={isPickLocationMode}
            onPick={handleMapPick}
            cases={mainMapCases}
            iconByCaseId={iconByCaseId}
            guidePlaces={mainMapGuidePlaces}
            guideIconByPlaceId={guideIconByPlaceId}
            onMarkerClick={handleMapMarkerClick}
            reportMarkerPosition={reportMarkerPosition}
            reportLocationIcon={reportLocationIcon ?? null}
            myLocationPosition={myLocation ? ([myLocation.lat, myLocation.lng] as [number, number]) : null}
            myLocationAccuracyMeters={myLocation?.accuracy ?? null}
            myLocationIcon={myLocationIcon ?? null}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-200/70 px-6 text-center text-sm font-black text-slate-700">
            {mapLoadTimedOut ? (
              <>
                <div className="text-base font-black text-slate-900">
                  地圖暫時載入唔到，請返去首頁再試
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="min-h-[44px] rounded-2xl bg-slate-900 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-slate-800"
                  >
                    🔄 重新載入
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = "/";
                    }}
                    className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-sm hover:bg-slate-50"
                  >
                    🏠 返回首頁
                  </button>
                </div>
              </>
            ) : (
              "地圖載入中..."
            )}
          </div>
        )}

        <div
          className="pointer-events-none absolute right-4 z-[975] flex flex-col items-end gap-2 md:right-6"
          style={{ bottom: myLocationFabBottom }}
        >
          <button
            type="button"
            onClick={() => {
              const fullCenter: [number, number] = isMdUp ? [22.34, 114.07] : [22.34, 114.13];
              const fullZoom = isMdUp ? 12 : 10;
              setSelectedDistrict("全部");
              setReportMapFocus(null);
              if (!isMdUp) setMobileFullBoundsNonce((n) => n + 1);
              if (mode === "sos") {
                setFocusedPetId("");
                setSelectedPetId("");
                setSosMapFocus({ center: fullCenter, zoom: fullZoom });
              } else {
                setFocusedGuidePlaceId("");
                setGuideMapFocus({ center: fullCenter, zoom: fullZoom });
              }
            }}
            aria-label="重置至全港總覽"
            title="全港總覽"
            className="pointer-events-auto inline-flex h-11 items-center gap-1 rounded-2xl bg-white/92 px-3 text-xs font-black text-slate-800 shadow-xl ring-1 ring-black/10 backdrop-blur-md transition hover:bg-white"
          >
            <span>🗺️</span>
            <span>全港</span>
          </button>
          <button
            type="button"
            onClick={handleLocateMyLocation}
            disabled={isLocatingMyLocation}
            aria-label="定位到我的位置"
            className={[
              "pointer-events-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl shadow-xl ring-1 ring-black/10 backdrop-blur-md transition",
              "bg-white/90 text-slate-800 hover:bg-white",
              "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-white/90",
            ].join(" ")}
          >
            {isLocatingMyLocation ? (
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 animate-spin text-slate-700"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.2" />
                <path
                  d="M21 12a9 9 0 0 0-9-9"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 2v3m0 14v3M2 12h3m14 0h3"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="2" opacity="0.35" />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
              </svg>
            )}
          </button>
        </div>

        {shouldShowMobileBottomControls && !isMdUp ? (
          <div
            className="pointer-events-none absolute inset-x-4 z-[970] flex flex-col gap-2 bg-transparent md:hidden"
            style={{ bottom: mobileFabBottom }}
          >
            <div className="flex gap-2 bg-transparent">
              <div className="flex-1 bg-transparent">
                {mode === "sos" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsLegendExpanded((prev) => !prev);
                    }}
                    className="pointer-events-auto inline-flex min-h-12 w-auto items-center justify-between gap-2 rounded-2xl bg-white/90 px-4 py-3 text-sm font-black text-slate-900 shadow-xl ring-1 ring-black/10 backdrop-blur-md"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>🗺️</span>
                      <span>{isLegendExpanded ? "收合圖例" : "查看圖例"}</span>
                    </span>
                    {isLegendExpanded ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronUp className="h-4 w-4" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDistrict("全部");
                      setFocusedGuidePlaceId("");
                      setMobileFullBoundsNonce((n) => n + 1);
                      setGuideMapFocus({ center: [22.34, 114.13], zoom: 10 });
                    }}
                    className="pointer-events-auto inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/90 px-4 py-3 text-sm font-black text-slate-900 shadow-xl ring-1 ring-black/10 backdrop-blur-md"
                  >
                    <span>🗺️</span>
                    <span>全港總覽</span>
                  </button>
                )}
              </div>

              {SOS_ENABLED && mode !== "sos" ? (
                <div className="flex-1 bg-transparent">
                  <button
                    type="button"
                    onClick={() => openReportModal()}
                    className="pointer-events-auto inline-flex min-h-12 w-full items-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-black text-white shadow-2xl ring-1 ring-emerald-300/60"
                  >
                    <span>➕</span>
                    <span>報料尋寵</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {mode === "sos" && (isMdUp || !isMobileExpanded) ? (
        <div
          className={[
            "pointer-events-none absolute inset-x-4 z-[980] md:inset-x-auto md:bottom-[204px]",
            isListCollapsed ? "md:left-16 md:right-auto" : "md:right-6 md:left-auto",
          ].join(" ")}
          style={isMdUp ? undefined : { bottom: mobileLegendBottom }}
        >
          {isLegendExpanded ? (
            <div className="pointer-events-auto mx-auto w-full max-w-sm max-h-[240px] overflow-y-auto rounded-3xl bg-white/92 p-3 shadow-2xl ring-1 ring-black/10 backdrop-blur-md md:mx-0 md:w-[280px] md:max-h-[300px]">
              <div className="flex items-start justify-between gap-3 px-1">
                <div>
                  <div className="text-sm font-black text-slate-900">地圖圖例</div>
                  <div className="text-[11px] font-semibold text-slate-500">點擊下方類別即可隱藏 / 顯示對應 Pin</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMapLegendFilters(DEFAULT_MAP_LEGEND_FILTERS)}
                    className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200"
                  >
                    全部顯示
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsLegendExpanded(false)}
                    aria-label="收合地圖圖例"
                    className="rounded-full bg-white/90 p-2 text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-100"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                {mapLegendItems.map((item) => {
                  const active = mapLegendFilters[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setMapLegendFilters((prev) => ({
                          ...prev,
                          [item.key]: !prev[item.key],
                        }))
                      }
                      className={[
                        "flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left transition",
                        active
                          ? item.activeTone
                          : "border-slate-200 bg-white text-slate-400 opacity-70",
                      ].join(" ")}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-base">{item.emoji}</span>
                        <div>
                          <div className="text-sm font-black">{item.label}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold">
                            <span className={`h-2.5 w-2.5 rounded-full ${item.colorClass}`} />
                            <span>{active ? "目前顯示中" : "目前已隱藏"}</span>
                          </div>
                        </div>
                      </div>
                      <span
                        className={[
                          "rounded-full px-2.5 py-1 text-[11px] font-black ring-1",
                          active
                            ? "bg-white/80 text-slate-700 ring-current/10"
                            : "bg-slate-100 text-slate-500 ring-slate-200",
                        ].join(" ")}
                      >
                        {active ? "隱藏" : "顯示"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : isMdUp ? (
            <button
              type="button"
              onClick={() => setIsLegendExpanded(true)}
              className="pointer-events-auto mx-auto inline-flex items-center gap-2 rounded-full bg-white/92 px-4 py-3 text-sm font-black text-slate-800 shadow-2xl ring-1 ring-black/10 backdrop-blur-md md:mx-0"
            >
              <span>🗺️ 查看圖例</span>
              <ChevronUp className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="hidden">
        <div className="animate-ping bg-red-500 bg-blue-500 bg-emerald-500 opacity-40" />
      </div>

      {isPickLocationMode ? (
        <div className="pointer-events-none fixed inset-x-0 z-[980] px-4 md:absolute md:top-24" style={{ top: mobileOverlayTop }}>
          <div className="rounded-2xl bg-black/75 px-4 py-3 text-sm font-black text-white shadow-xl backdrop-blur">
            📍 請直接點擊地圖選擇報料位置
          </div>
        </div>
      ) : null}

      {shouldShowMobileBottomControls ? (
        isMdUp ? (
          <div
            className={[
              "pointer-events-none fixed inset-x-0 z-[950] pb-[env(safe-area-inset-bottom)]",
              "bottom-0",
            ].join(" ")}
          >
            <div className="pointer-events-auto px-4 pb-4">
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => openReportModal()}
                  className="rounded-full bg-emerald-500 px-5 py-4 text-sm font-black text-white shadow-2xl ring-4 ring-white/70"
                >
                  ➕ 報料尋寵
                </button>
              </div>
            </div>
          </div>
        ) : null
      ) : null}

      {mode === "sos" || mode === "life" ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1320] pb-[env(safe-area-inset-bottom)] md:hidden">
          <div
            style={
              mobileDrawerDragY !== 0
                ? {
                    transform: isMobileExpanded
                      ? `translateY(${Math.max(0, mobileDrawerDragY)}px)`
                      : `translateY(calc(75svh - 70px + ${Math.min(0, mobileDrawerDragY)}px))`,
                  }
                : undefined
            }
            className={[
              "pointer-events-auto mx-auto h-[75svh] w-full overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-black/10 transform-gpu",
              mobileDrawerDragY === 0 ? "transition-transform duration-300 ease-in-out" : "",
              mobileDrawerDragY === 0
                ? isMobileExpanded
                  ? "translate-y-0"
                  : "translate-y-[calc(75svh-70px)]"
                : "",
            ].join(" ")}
          >
            <button
              type="button"
              aria-expanded={isMobileExpanded}
              onClick={() => {
                if (Date.now() - mobileDrawerTouchHandledAtRef.current < 350) return;
                setIsMobileExpanded((prev) => !prev);
              }}
              onTouchStart={(e) => {
                const touch = e.touches?.[0];
                if (!touch) return;
                mobileDrawerTouchStartYRef.current = touch.clientY;
                mobileDrawerLastDeltaYRef.current = 0;
                setMobileDrawerDragY(0);
              }}
              onTouchMove={(e) => {
                const startY = mobileDrawerTouchStartYRef.current;
                const touch = e.touches?.[0];
                if (startY === null || !touch) return;
                const dy = touch.clientY - startY;
                mobileDrawerLastDeltaYRef.current = dy;
                setMobileDrawerDragY(dy);
              }}
              onTouchEnd={(e) => {
                const startY = mobileDrawerTouchStartYRef.current;
                const endTouch = e.changedTouches?.[0];
                const dy =
                  startY !== null && endTouch
                    ? endTouch.clientY - startY
                    : mobileDrawerLastDeltaYRef.current;
                mobileDrawerTouchStartYRef.current = null;
                mobileDrawerLastDeltaYRef.current = 0;
                setMobileDrawerDragY(0);
                mobileDrawerTouchHandledAtRef.current = Date.now();
                if (!isMobileExpanded && dy < -28) {
                  setIsMobileExpanded(true);
                  return;
                }
                if (isMobileExpanded && dy > 28) {
                  setIsMobileExpanded(false);
                  return;
                }
                if (Math.abs(dy) < 12) {
                  setIsMobileExpanded((prev) => !prev);
                }
              }}
              onTouchCancel={() => {
                mobileDrawerTouchStartYRef.current = null;
                mobileDrawerLastDeltaYRef.current = 0;
                setMobileDrawerDragY(0);
              }}
              className="flex h-[70px] w-full cursor-pointer select-none touch-none flex-col items-stretch justify-center px-4 text-left active:bg-slate-50"
            >
              <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" />
              <div className="mt-1.5 flex w-full items-center justify-between gap-2">
                <div className="min-w-0 flex-1 truncate text-sm font-black text-slate-900">
                  {mobileListHintLabel}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-black text-white shadow-sm">
                  <span>{isMobileExpanded ? "收起列表" : "睇附近列表"}</span>
                  {isMobileExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                </span>
              </div>
            </button>

            <div ref={mobileListContainerRef} className="h-[calc(75svh-70px)] overflow-y-auto px-4 pb-24">
              <SidebarFilterControls
                mode={mode}
                districtOptions={HONG_KONG_DISTRICT_OPTIONS}
                selectedDistrict={selectedDistrict}
                onChangeDistrict={setSelectedDistrict}
                sosSearchQuery={sosSearchQuery}
                onChangeSosSearchQuery={setSosSearchQuery}
                guideSearchQuery={guideSearchQuery}
                onChangeGuideSearchQuery={setGuideSearchQuery}
              />
              <div className="pb-4 pt-3">
                <SidebarResultsList
                  mode={mode}
                  isLoadingSosCases={isLoadingSosCases}
                  sosCasesError={sosCasesError}
                  hasRemoteCases={remoteCases !== null}
                  onRetrySosCases={() => {
                    setIsLoadingSosCases(true);
                    void fetchApprovedPets();
                  }}
                  filteredSosCases={filteredSosCases}
                  focusedPetId={focusedPetId}
                  onSelectSosCase={handleListCaseClick}
                  hasActiveSosFilters={Boolean(
                    sosSearchQuery ||
                      selectedDistrict !== "全部" ||
                      sosSpeciesFilter !== "all" ||
                      sosBreedFilter !== "all" ||
                      !mapLegendFilters.seeking ||
                      !mapLegendFilters.sighting ||
                      !mapLegendFilters.rescued,
                  )}
                  onResetSosFilters={() => {
                    setSosSearchQuery("");
                    setSelectedDistrict("全部");
                    setSosSpeciesFilter("all");
                    setSosBreedFilter("all");
                    setMapLegendFilters(DEFAULT_MAP_LEGEND_FILTERS);
                  }}
                  isLoadingGuidePlaces={isLoadingGuidePlaces}
                  guidePlacesError={guidePlacesError}
                  hasGuidePlaces={guidePlaces.length > 0}
                  onRetryGuidePlaces={() => setGuidePlacesReloadKey((n) => n + 1)}
                  filteredGuideItems={filteredGuideItems}
                  focusedGuidePlaceId={focusedGuidePlaceId}
                  onSelectGuidePlace={handleGuidePlaceClick}
                  hasActiveGuideFilters={Boolean(
                    guideSearchQuery ||
                      selectedDistrict !== "全部" ||
                      lifeGuideSubcategory !== "all" ||
                      selectedFacilityTagIds.length > 0 ||
                      only24hEmergency,
                  )}
                  onResetGuideFilters={() => {
                    setGuideSearchQuery("");
                    setSelectedDistrict("全部");
                    setLifeGuideSubcategory("all");
                    setSelectedFacilityTagIds([]);
                    setOnly24hEmergency(false);
                  }}
                  sosCardRefMap={sosCardRefMap}
                  guideCardRefMap={guideCardRefMap}
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <GuidePlaceDetailModal
        key={selectedGuidePlace?.id ?? "closed"}
        place={selectedGuidePlace}
        hasMyLocation={Boolean(myLocation)}
        onClose={() => setSelectedGuidePlaceId("")}
        onRequestLogin={() => {
          setSelectedGuidePlaceId("");
          setAuthModalOpen(true);
        }}
      />

      <MySosCasesModal
        open={mySosModalOpen}
        onClose={() => setMySosModalOpen(false)}
        onResolvedCase={() => {
          void fetchApprovedPets();
        }}
      />

      <PetPassportModal
        open={petPassportModalOpen}
        onClose={() => setPetPassportModalOpen(false)}
        onImportToSos={(draft) => {
          setPetPassportModalOpen(false);
          setMode("sos");
          const rawBreed = String(draft.breed || "").trim();
          const canonicalBreed =
            inferCanonicalBreed({
              breed: rawBreed,
              title: draft.pet_name,
              features: draft.features,
            }) || rawBreed;
          setReportForm((prev) => ({
            ...prev,
            caseType: "lost",
            petType: draft.pet_type,
            petName: draft.pet_name,
            breed: canonicalBreed,
            features: draft.features,
            imageUrl: draft.image_url,
            enablePrivacy: true,
          }));
          setReportModalOpen(true);
          showToast("🪪 已將毛孩資料導入 SOS 報料（晶片／腳環號碼已自動隱藏）", "success");
        }}
      />

      <SosCaseDetailModal
        pet={selectedPet}
        onClose={() => setSelectedPetId("")}
        onOpenScamWarning={openScamWarningModal}
        onQuickDownloadPoster={quickDownloadPoster}
        isQuickDownloading={isQuickDownloading}
        showToast={showToast}
        timelineReportOpen={timelineReportOpen}
        timelineReportTime={timelineReportTime}
        timelineReportText={timelineReportText}
        timelineReportPhone={timelineReportPhone}
        timelineReportEmail={timelineReportEmail}
        timelineReportImageUrl={timelineReportImageUrl}
        isSubmittingTimelineReport={isSubmittingTimelineReport}
        onOpenTimelineReport={() => void openTimelineReport()}
        onCloseTimelineReport={() => {
          setTimelineReportOpen(false);
          setTimelineReportPhone("");
          setTimelineReportEmail("");
          setTimelineReportImageUrl("");
        }}
        onChangeTimelineReportTime={setTimelineReportTime}
        onChangeTimelineReportText={setTimelineReportText}
        onChangeTimelineReportPhone={setTimelineReportPhone}
        onChangeTimelineReportEmail={setTimelineReportEmail}
        onHandleTimelineImageFile={(file) => void handleTimelineImageFile(file)}
        onClearTimelineReportImage={() => setTimelineReportImageUrl("")}
        onSubmitTimelineReport={() => void submitTimelineReport()}
        formatTimelineTimeForDisplay={formatTimelineTimeForDisplay}
        onOpenTimelineLightbox={openTimelineLightbox}
      />
        </div>
      </div>

      {mode === "sos" && !selectedPet && !reportModalOpen && !isMobileExpanded ? (
        <SosMobileFab
          bottomClassName="bottom-[84px]"
          onOpenLostReport={() => openReportModal("lost")}
          onOpenFoundReport={() => openReportModal("spotted_unrescued")}
        />
      ) : null}

      {bodyMounted && reportModalOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
              onClick={closeReportModal}
            >
              <div
                className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[85vh] flex flex-col z-[10000]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-5 py-4 bg-white border-b border-gray-100 flex items-center justify-between gap-3 shrink-0 sm:px-6">
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-black text-gray-900">
                      {reportForm.caseType === "found_rescued"
                        ? "🐾 回報已救起毛孩"
                        : reportForm.caseType === "spotted_unrescued"
                          ? "👀 回報目擊毛孩"
                          : "🚨 報失毛孩"}
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
                      免登入即可報料；電話選填，可隱藏號碼改用站內訊息聯絡。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeReportModal}
                    className="w-10 h-10 shrink-0 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                    title="關閉"
                    aria-label="關閉"
                  >
                    <span className="text-xl font-bold leading-none">✕</span>
                  </button>
                </div>

                <div className="overflow-y-auto p-5 space-y-5 sm:p-6">
                  {/* Step 1: Three big plain-Cantonese case type buttons */}
                  <div>
                    <div className="text-sm font-black text-slate-900">1. 發生咗咩情況？</div>
                    <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {[
                        {
                          key: "lost" as const,
                          title: "🚨 走失咗",
                          desc: "我嘅毛孩唔見咗",
                          activeClass: "border-red-500 bg-red-50 text-red-950 ring-1 ring-red-200",
                        },
                        {
                          key: "spotted_unrescued" as const,
                          title: "👀 見到佢（目擊）",
                          desc: "我見到一隻疑似走失嘅毛孩，冇帶走佢",
                          activeClass: "border-sky-500 bg-sky-50 text-sky-950 ring-1 ring-sky-200",
                        },
                        {
                          key: "found_rescued" as const,
                          title: "🐾 救起咗佢（拾獲）",
                          desc: "我已經帶咗佢去安全地方，暫時照顧緊",
                          activeClass: "border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200",
                        },
                      ].map((opt) => {
                        const active = reportForm.caseType === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              updateReportForm("caseType", opt.key);
                              updateReportForm("sourceType", syncIdentityWithCaseType(reportForm.sourceType, opt.key));
                            }}
                            className={[
                              "flex min-h-[72px] flex-col items-start justify-center rounded-2xl border-2 px-3.5 py-2.5 text-left transition",
                              active
                                ? opt.activeClass
                                : "border-slate-200 bg-white text-slate-800 hover:border-slate-300",
                            ].join(" ")}
                          >
                            <span className="text-sm font-black">{opt.title}</span>
                            <span className="mt-0.5 text-xs font-medium leading-snug text-slate-600">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Species big buttons */}
                  <div>
                    <div className="text-sm font-black text-slate-900">2. 毛孩物種</div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { key: "cat" as const, label: "🐱 貓" },
                        { key: "dog" as const, label: "🐶 狗" },
                        { key: "bird" as const, label: "🦜 雀鳥" },
                        { key: "other" as const, label: "🐹 其他" },
                      ].map((sp) => (
                        <button
                          key={sp.key}
                          type="button"
                          onClick={() => {
                            setReportForm((prev) => ({
                              ...prev,
                              petType: sp.key,
                              breed:
                                sp.key === prev.petType
                                  ? prev.breed
                                  : sp.key === "other"
                                    ? "其他 / 不確定品種"
                                    : "",
                            }));
                          }}
                          className={[
                            "min-h-[46px] rounded-2xl border-2 px-3 py-2 text-sm font-black transition",
                            reportForm.petType === sp.key
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          ].join(" ")}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Step 3: Photo */}
                  <div>
                    <div className="text-sm font-black text-slate-900">3. 上載毛孩相片</div>
                    <label
                      htmlFor="citizen-pet-image"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        void handleCitizenImageFile(e.dataTransfer.files?.[0]);
                      }}
                      className="mt-2 flex min-h-[136px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center"
                    >
                      {reportForm.imageUrl ? (
                        <div className="w-full">
                          <div className="relative overflow-hidden rounded-2xl shadow-md">
                            <img
                              src={reportForm.imageUrl}
                              alt="預覽"
                              className="mx-auto h-40 w-full object-contain bg-slate-900/5"
                            />
                            <PhotoWatermarkOverlay />
                          </div>
                          <div className="mt-2.5 text-xs font-bold text-slate-600">
                            已選取相片，點擊可更換
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="text-3xl">📸</div>
                          <div className="mt-1.5 text-sm font-black text-slate-900">
                            撳呢度揀相或即場影相上載
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-500">
                            支援 JPG / PNG / WEBP，上限 5MB
                          </div>
                        </>
                      )}
                    </label>
                    <input
                      id="citizen-pet-image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleCitizenImageFile(e.target.files?.[0])}
                    />
                  </div>

                  {/* Step 4: Location (description + inline map + address search) */}
                  <div className="space-y-3">
                    <label className="block">
                      <div className="text-sm font-black text-slate-900">
                        4.{" "}
                        {reportForm.caseType === "found_rescued"
                          ? "拾獲地點"
                          : reportForm.caseType === "spotted_unrescued"
                            ? "目擊地點"
                            : "走失地點"}
                      </div>
                      <input
                        value={reportForm.location}
                        onChange={(e) => {
                          const v = e.target.value;
                          locationManuallyEditedRef.current = v.trim().length > 0;
                          updateReportForm("location", v);
                        }}
                        className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                        placeholder={
                          reportForm.caseType === "found_rescued"
                            ? "例：大角咀榆樹街附近"
                            : reportForm.caseType === "spotted_unrescued"
                              ? "例：旺角花墟公園對出"
                              : "例：大角咀埃華街附近"
                        }
                      />
                    </label>

                    <div className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-black text-slate-800">
                          🗺️ 點擊地圖落針（唔使離開張表）
                        </div>
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          className="shrink-0 rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white shadow-sm hover:bg-sky-700"
                        >
                          📍 用目前定位
                        </button>
                      </div>

                      <div className="mt-2.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-inner">
                        <InlineReportMiniMap
                          center={reportMarkerPosition ?? [22.3193, 114.1694]}
                          zoom={reportMarkerPosition ? 16 : 12}
                          focusCenter={reportMapFocus?.center ?? reportMarkerPosition ?? null}
                          focusZoom={reportMapFocus?.zoom ?? (reportMarkerPosition ? 16 : undefined)}
                          invalidateSizeKey={reportModalOpen ? 1 : 0}
                          pickEnabled={true}
                          showZoomControl={true}
                          onPick={(pt) => void handleInlineReportMapPick(pt)}
                          markerPosition={reportMarkerPosition}
                          markerIcon={inlineReportPinIcon}
                          className="h-52 w-full sm:h-60"
                        />
                      </div>

                      <div className="mt-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
                        {Number.isFinite(reportForm.latitude) && Number.isFinite(reportForm.longitude) ? (
                          <div className="font-black text-emerald-700">
                            ✅ 已揀選位置
                            {isReverseGeocodingInline
                              ? "（正在查詢大概地址…）"
                              : pickedInlineAddress || reportForm.manualAddress.trim()
                                ? `：${pickedInlineAddress || reportForm.manualAddress.trim()}`
                                : ""}
                          </div>
                        ) : (
                          <div>👆 直接點一下地圖標示位置，或喺下面搜尋地址。</div>
                        )}
                      </div>

                      <div className="relative mt-2.5 flex gap-2">
                        <input
                          value={reportForm.manualAddress}
                          onChange={(e) => {
                            const v = e.target.value;
                            manualAddressManuallyEditedRef.current = v.trim().length > 0;
                            updateReportForm("manualAddress", v);
                          }}
                          onFocus={() => {
                            if (manualAddressSuggestions.length > 0) setManualAddressDropdownOpen(true);
                          }}
                          onBlur={() => {
                            window.setTimeout(() => setManualAddressDropdownOpen(false), 120);
                          }}
                          onKeyDown={(e) => {
                            if (!manualAddressDropdownOpen || manualAddressSuggestions.length === 0) return;
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setManualAddressActiveIndex((prev) =>
                                prev < manualAddressSuggestions.length - 1 ? prev + 1 : prev,
                              );
                            }
                            if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setManualAddressActiveIndex((prev) => (prev > 0 ? prev - 1 : 0));
                            }
                            if (e.key === "Enter") {
                              e.preventDefault();
                              const idx = manualAddressActiveIndex >= 0 ? manualAddressActiveIndex : 0;
                              const picked = manualAddressSuggestions[idx];
                              if (picked) selectManualAddressSuggestion(picked);
                            }
                            if (e.key === "Escape") {
                              setManualAddressDropdownOpen(false);
                            }
                          }}
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900"
                          placeholder="搜尋地址（例：尖沙咀海港城）"
                        />
                        <button
                          type="button"
                          onClick={() => void handleManualAddressSearch()}
                          disabled={isSearchingManualAddress}
                          className={[
                            "shrink-0 rounded-xl bg-amber-500 px-3.5 py-2.5 text-xs font-black text-white",
                            isSearchingManualAddress ? "opacity-70" : "",
                          ].join(" ")}
                        >
                          {isSearchingManualAddress ? "搜尋中…" : "搜尋"}
                        </button>
                        {manualAddressDropdownOpen ? (
                          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-[9999] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
                            {manualAddressSuggestions.map((s, idx) => (
                              <button
                                key={s.id}
                                type="button"
                                onMouseDown={(ev) => ev.preventDefault()}
                                onClick={() => selectManualAddressSuggestion(s)}
                                className={[
                                  "w-full px-4 py-3 text-left",
                                  idx === manualAddressActiveIndex
                                    ? "bg-red-50"
                                    : "bg-white hover:bg-slate-50",
                                ].join(" ")}
                              >
                                <div className="text-sm font-black text-slate-900">{s.label}</div>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Step 5: Time */}
                  <label className="block">
                    <div className="text-sm font-black text-slate-900">
                      5.{" "}
                      {reportForm.caseType === "found_rescued"
                        ? "拾獲時間"
                        : reportForm.caseType === "spotted_unrescued"
                          ? "目擊時間"
                          : "走失時間"}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="date"
                        value={reportTimeParts.date}
                        onChange={(e) => {
                          const next = buildIsoFromLocalParts(e.target.value, reportTimeParts.hour, reportTimeParts.minute);
                          updateReportForm("lostTime", next);
                        }}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      />
                      <select
                        value={reportTimeParts.hour}
                        onChange={(e) => {
                          const next = buildIsoFromLocalParts(reportTimeParts.date, e.target.value, reportTimeParts.minute);
                          updateReportForm("lostTime", next);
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
                        value={reportTimeParts.minute}
                        onChange={(e) => {
                          const next = buildIsoFromLocalParts(reportTimeParts.date, reportTimeParts.hour, e.target.value);
                          updateReportForm("lostTime", next);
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

                  {/* Step 6: Contact phone (optional) */}
                  <div>
                    <div className="text-sm font-black text-slate-900">6. 聯絡電話（選填）</div>
                    <input
                      value={reportForm.phone}
                      onChange={(e) => updateReportForm("phone", e.target.value)}
                      className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                      placeholder="選填（如 9123 4567），唔填都可以"
                    />
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5">
                      <input
                        type="checkbox"
                        id="formPrivacyToggle"
                        checked={reportForm.enablePrivacy}
                        onChange={(e) => updateReportForm("enablePrivacy", e.target.checked)}
                        className="h-4 w-4 rounded text-blue-600"
                      />
                      <label htmlFor="formPrivacyToggle" className="cursor-pointer text-xs font-semibold leading-relaxed text-blue-900">
                        🛡️ 唔公開顯示電話號碼（其他人撳聯絡掣先聯絡到你）
                      </label>
                    </div>
                  </div>

                  {/* Layer 2: Collapsible optional details (collapsed by default) */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    <button
                      type="button"
                      onClick={() => setShowExtraReportFields((v) => !v)}
                      className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-black text-slate-800"
                    >
                      <span>➕ 更多資料（可以遲啲補）</span>
                      <span className="text-xs font-bold text-slate-600">
                        {showExtraReportFields ? "收起 ▲" : "展開填寫（品種／名字／特徵）▼"}
                      </span>
                    </button>

                    {showExtraReportFields ? (
                      <div className="mt-3 space-y-4 border-t border-slate-200 pt-3">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <label className="block">
                            <div className="text-sm font-bold text-slate-700">詳細品種</div>
                            <select
                              value={reportForm.breed}
                              onChange={(e) => updateReportForm("breed", e.target.value)}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                            >
                              <option value="">
                                {isLoadingPetBreeds ? "載入品種中..." : "唔確定可以留空"}
                              </option>
                              {reportForm.breed &&
                              !filteredPetBreedOptions.some((b) => b.breed_name === reportForm.breed) ? (
                                <option value={reportForm.breed}>{reportForm.breed}</option>
                              ) : null}
                              {filteredPetBreedOptions.map((breed) => (
                                <option key={breed.id} value={breed.breed_name}>
                                  {breed.breed_name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block">
                            <div className="text-sm font-bold text-slate-700">
                              {reportForm.caseType === "lost" ? "毛孩名字（選填）" : "毛孩簡稱（選填）"}
                            </div>
                            <input
                              value={reportForm.petName}
                              onChange={(e) => updateReportForm("petName", e.target.value)}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                              placeholder={
                                reportForm.caseType === "found_rescued"
                                  ? "例：白色狗仔 / 英短貓貓"
                                  : reportForm.caseType === "spotted_unrescued"
                                    ? "例：白色細狗 / 橘色花貓"
                                    : "例：豆豉 / 波波"
                              }
                            />
                          </label>
                        </div>

                        <label className="block">
                          <div className="text-sm font-bold text-slate-700">
                            {reportForm.caseType === "found_rescued"
                              ? "毛孩外觀及現時安置情況（顏色、頸圈、年齡等）"
                              : reportForm.caseType === "spotted_unrescued"
                                ? "毛孩外觀及當時情況（顏色、去向等）"
                                : "毛孩特徵（顏色、年齡、晶片號碼、頸圈等）"}
                          </div>
                          <textarea
                            value={reportForm.features}
                            onChange={(e) => updateReportForm("features", e.target.value)}
                            className="mt-1.5 min-h-[92px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                            placeholder={
                              reportForm.caseType === "found_rescued"
                                ? "例：白色捲毛狗仔、親人、現已暫時安置喺屋企安全地方。"
                                : reportForm.caseType === "spotted_unrescued"
                                  ? "例：白色細狗、冇戴頸圈、向太子方向走。"
                                  : "例：橙白花紋、左耳已剪、親人、有晶片。"
                            }
                          />
                        </label>

                        <label className="block">
                          <div className="text-sm font-bold text-slate-700">聯絡人身份 / 發佈方式</div>
                          <select
                            value={reportForm.sourceType}
                            onChange={(e) =>
                              (() => {
                                const nextIdentity = normalizeContactIdentity(e.target.value, reportForm.caseType);
                                updateReportForm("sourceType", nextIdentity);
                                updateReportForm("caseType", getDefaultCaseTypeForIdentity(nextIdentity));
                              })()
                            }
                            className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                          >
                            {CONTACT_IDENTITY_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        {needsSourceLink(reportForm.sourceType) ? (
                          <label className="block">
                            <div className="text-sm font-bold text-slate-700">社交媒體原帖連結</div>
                            <input
                              value={reportForm.sourceLink}
                              onChange={(e) => updateReportForm("sourceLink", e.target.value)}
                              className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
                              placeholder="https://www.facebook.com/... 或 https://www.threads.net/..."
                            />
                          </label>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    {isLoggedIn ? (
                      <button
                        type="button"
                        onClick={handleDirectCitizenSubmit}
                        disabled={isSubmittingReport}
                        className={[
                          "w-full rounded-2xl bg-red-600 px-4 py-4 text-base font-black text-white shadow-lg",
                          isSubmittingReport ? "opacity-70" : "",
                        ].join(" ")}
                      >
                        {isSubmittingReport ? "提交中…" : "確認提交報料"}
                      </button>
                    ) : (
                      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                        <div className="text-sm font-black text-slate-900">
                          填電郵即可免登入提交（方便日後通知及管理個案）
                        </div>
                        <input
                          type="email"
                          value={reportForm.email}
                          onChange={(e) => updateReportForm("email", e.target.value)}
                          className="min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none focus:border-emerald-600"
                          placeholder="輸入聯絡電郵（例如：name@gmail.com）"
                        />
                        <button
                          type="button"
                          onClick={() => void handleDirectCitizenSubmit()}
                          disabled={isSubmittingReport}
                          className={[
                            "min-h-[52px] w-full rounded-2xl bg-emerald-600 px-4 py-3.5 text-base font-black text-white shadow-md transition hover:bg-emerald-700",
                            isSubmittingReport ? "opacity-70" : "",
                          ].join(" ")}
                        >
                          {isSubmittingReport ? "提交中…" : "🚨 立即免登入提交"}
                        </button>
                        <div className="text-center">
                          <button
                            type="button"
                            onClick={() => setAuthModalOpen(true)}
                            className="text-xs font-black text-slate-600 underline underline-offset-2 hover:text-slate-900"
                          >
                            已有帳戶？先登入再提交
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="mt-3 text-xs font-medium leading-relaxed text-slate-500">
                      提交即表示同意資料經審核後公開於尋寵地圖作協尋用途，詳見{" "}
                      <Link href="/privacy" target="_blank" className="font-bold text-slate-700 underline">
                        私隱及使用條款
                      </Link>
                      。
                    </div>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      <GoldenHourChecklistModal
        open={bodyMounted && reportSuccessOpen}
        mode="report_success"
        onClose={closeReportSuccess}
        onGoToGuideVets={() => setMode("life")}
      />

      <GoldenHourChecklistModal
        open={bodyMounted && goldenHourOpen}
        mode="standalone"
        onClose={() => setGoldenHourOpen(false)}
        onGoToGuideVets={() => setMode("life")}
      />

      {authModalOpen ? (
        <div className="fixed inset-0 z-[1450] flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm">
          <div className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-lg font-black text-slate-900">登入 / 註冊會員</div>
                <div className="mt-1 text-sm font-semibold leading-relaxed text-slate-600">
                  用 Google 一鍵登入，即可綁定通知裝置、同步報料身份與會員資料。
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-black text-slate-900"
              >
                關閉
              </button>
            </div>

            <div className="mt-5">
              <UnifiedAuthPanel
                context="member"
                onSuccessLogin={() => {
                  setAuthModalOpen(false);
                  window.location.reload();
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      <NotificationHelpModal
        open={notificationHelpModalOpen}
        onClose={() => setNotificationHelpModalOpen(false)}
      />

      {showDesktopPermissionHint ? (
        <div className="pointer-events-none fixed left-3 top-2 z-[1470] hidden lg:block">
          <div className="mb-1 ml-8 text-xs font-black text-amber-300 animate-bounce">▲</div>
          <div className="rounded-2xl bg-yellow-300 px-4 py-3 text-sm font-black text-slate-900 shadow-2xl ring-1 ring-amber-400">
            點擊上方鎖頭開啟 👆
          </div>
        </div>
      ) : null}

      {isTimelineLightboxOpen && timelineLightboxImageUrl ? (
        <TimelineImageLightbox key={timelineLightboxImageUrl}
          src={timelineLightboxImageUrl}
          onClose={closeTimelineLightbox}
        />
      ) : null}

      <ScamWarningModal
        open={showScamWarningModal}
        countdown={warningCountdown}
        onClose={closeScamWarningModal}
        onConfirm={confirmScamWarningContact}
      />
    </div>
  );
}
