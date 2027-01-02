"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import { DISTRICTS_HK } from "@/lib/pets/district";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import StartPmButton from "@/components/pm/StartPmButton";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { useSiteLogo } from "@/lib/site-logo/client";
import { supabaseBrowser } from "@/lib/supabase/browser";

const SPECIES_LABELS: Record<AdoptionRow["species"], { icon: string; label: string }> = {
  cat: { icon: "🐱", label: "貓咪" },
  dog: { icon: "🐶", label: "狗狗" },
  rabbit: { icon: "🐰", label: "兔仔" },
  bird: { icon: "🦜", label: "雀鳥" },
  other: { icon: "🐾", label: "其他寵物" },
};

const GENDER_LABELS: Record<AdoptionRow["gender"], string> = {
  male: "♂️ 男仔",
  female: "♀️ 女仔",
  unknown: "性別待定",
};

type OrgPreset = {
  code: string;
  name: string;
  subtitle: string;
  url: string;
  logoUrl?: string;
  badgeStyle: string;
};

const ORG_PRESETS: OrgPreset[] = [
  {
    code: "SPCA",
    name: "SPCA 愛護動物協會",
    subtitle: "貓狗及異寵 · 全港中心",
    url: "https://www.spca.org.hk/zh-hant/adoption/animals-for-adoption/",
    badgeStyle: "bg-[#1B365D] text-white",
  },
  {
    code: "HKDR",
    name: "HKDR 救狗之家",
    subtitle: "犬隻領養 · 大埔／鴨脷洲",
    url: "https://hongkongdogrescue.com/",
    badgeStyle: "bg-[#B45309] text-white",
  },
  {
    code: "LAP",
    name: "LAP 終生庇護動物",
    subtitle: "貓狗領養 · 西營盤中心",
    url: "https://www.lap.org.hk/",
    logoUrl: "https://www.google.com/s2/favicons?domain=lap.org.hk&sz=128",
    badgeStyle: "bg-stone-100 text-stone-800",
  },
  {
    code: "SAA",
    name: "SAA 保護遺棄動物",
    subtitle: "貓狗領養 · 元朗僑興路",
    url: "https://www.saa.org.hk/",
    logoUrl: "https://www.google.com/s2/favicons?domain=saa.org.hk&sz=128",
    badgeStyle: "bg-stone-100 text-stone-800",
  },
  {
    code: "毛守",
    name: "毛守救援",
    subtitle: "流浪救援 · 官方網站",
    url: "https://www.pgrs.life/",
    badgeStyle: "bg-[#9A3412] text-white",
  },
  {
    code: "阿棍屋",
    name: "阿棍屋",
    subtitle: "善心救援 · 貓狗領養",
    url: "https://www.hjoy.org/",
    badgeStyle: "bg-[#3F6212] text-white",
  },
];

export default function AdoptPageClient() {
  const { effectiveLogoUrl } = useSiteLogo();
  const [items, setItems] = useState<AdoptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [speciesFilter, setSpeciesFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"approved" | "adopted" | "mine">("approved");

  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const mineParam = searchParams.get("mine");
  const petParam = searchParams.get("pet");
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  useEffect(() => {
    if (tabParam === "mine" || mineParam === "1") {
      setStatusFilter("mine");
      setSpeciesFilter("all");
      setSourceFilter("all");
    }
  }, [tabParam, mineParam]);

  useEffect(() => {
    if (!petParam) return;
    let cancelled = false;
    setDeepLinkNotice(null);
    const localHit = items.find((i) => i.id === petParam);
    if (localHit) {
      setSelectedPet(localHit);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(`/api/adoptions?id=${encodeURIComponent(petParam)}`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: AdoptionRow | null } | null;
        if (cancelled) return;
        if (res.ok && json?.ok && json.item) {
          setSelectedPet(json.item);
          if (json.item.status === "adopted") {
            setDeepLinkNotice(`🎉 「${json.item.pet_name}」已獲領養，以下為原帖記錄。`);
          } else if (json.item.status === "rejected") {
            setDeepLinkNotice(`ℹ️ 此領養帖「${json.item.pet_name}」已下架。`);
          }
        } else {
          setDeepLinkNotice("ℹ️ 呢個領養帖可能已經獲領養、下架或已被發佈人刪除。");
        }
      } catch {
        if (!cancelled) setDeepLinkNotice("ℹ️ 暫時未能讀取該領養帖，可能已下架或刪除。");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [petParam, items]);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedPet, setSelectedPet] = useState<AdoptionRow | null>(null);
  const [reportTarget, setReportTarget] = useState<AdoptionRow | null>(null);
  const [reportReason, setReportReason] = useState<
    "suspected_fake" | "unclear_fee" | "already_adopted" | "other"
  >("suspected_fake");
  const [reportNote, setReportNote] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Create form state
  const [sourceType, setSourceType] = useState<"organization" | "community">("organization");
  const [petName, setPetName] = useState("");
  const [species, setSpecies] = useState<AdoptionRow["species"]>("cat");
  const [breed, setBreed] = useState("");
  const [gender, setGender] = useState<AdoptionRow["gender"]>("unknown");
  const [ageText, setAgeText] = useState("");
  const [district, setDistrict] = useState("全港");
  const [neutered, setNeutered] = useState(false);
  const [vaccinated, setVaccinated] = useState(false);
  const [microchipped, setMicrochipped] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [story, setStory] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [noSaleAgreed, setNoSaleAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineLoginOpen, setInlineLoginOpen] = useState(false);

  // Restore & persist adoption form draft so logging in never loses filled fields
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("daydaypet_adopt_draft_v1");
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, any>;
      if (d.sourceType) setSourceType(d.sourceType);
      if (d.petName) setPetName(d.petName);
      if (d.species) setSpecies(d.species);
      if (d.breed) setBreed(d.breed);
      if (d.gender) setGender(d.gender);
      if (d.ageText) setAgeText(d.ageText);
      if (d.district) setDistrict(d.district);
      if (typeof d.neutered === "boolean") setNeutered(d.neutered);
      if (typeof d.vaccinated === "boolean") setVaccinated(d.vaccinated);
      if (typeof d.microchipped === "boolean") setMicrochipped(d.microchipped);
      if (d.orgName) setOrgName(d.orgName);
      if (d.externalUrl) setExternalUrl(d.externalUrl);
      if (d.contactInfo) setContactInfo(d.contactInfo);
      if (d.story) setStory(d.story);
      if (d.imageUrl) setImageUrl(d.imageUrl);
    } catch {}
  }, []);

  useEffect(() => {
    if (!createOpen) return;
    try {
      window.localStorage.setItem(
        "daydaypet_adopt_draft_v1",
        JSON.stringify({
          sourceType, petName, species, breed, gender, ageText, district,
          neutered, vaccinated, microchipped, orgName, externalUrl, contactInfo, story, imageUrl,
        }),
      );
    } catch {}
  }, [createOpen, sourceType, petName, species, breed, gender, ageText, district, neutered, vaccinated, microchipped, orgName, externalUrl, contactInfo, story, imageUrl]);
  const [formError, setFormError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const [reloadNonce, setReloadNonce] = useState(0);
  const triggerReload = () => setReloadNonce((n) => n + 1);

  useEffect(() => {
    const supabase = supabaseBrowser();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setViewerUserId(session?.user?.id ?? null);
      setReloadNonce((n) => n + 1);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const run = async () => {
      try {
        const qs = new URLSearchParams();
        if (statusFilter === "mine") {
          qs.set("mine", "1");
        } else {
          qs.set("status", statusFilter);
        }
        if (speciesFilter !== "all") qs.set("species", speciesFilter);
        if (sourceFilter !== "all") qs.set("source_type", sourceFilter);

        const headers: Record<string, string> = {};
        try {
          const { data: sessionData } = await supabaseBrowser().auth.getSession();
          const token = sessionData?.session?.access_token;
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {}

        const res = await fetch(`/api/adoptions?${qs.toString()}`, {
          cache: "no-store",
          credentials: "include",
          headers,
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: AdoptionRow[];
          migrationPending?: boolean;
          viewerUserId?: string | null;
          error?: string;
        } | null;

        if (cancelled) return;
        if (res.status === 401) {
          setItems([]);
          setErrorMsg("請先登入會員，即可查看你發佈的領養帖。");
          setLoading(false);
          return;
        }
        if (!res.ok || !json?.ok) throw new Error("unavailable");
        setErrorMsg(null);
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
        setViewerUserId(json.viewerUserId ?? null);
      } catch {
        if (!cancelled) {
          setErrorMsg("領養資料正在更新中，請稍後按重新載入。");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [speciesFilter, sourceFilter, statusFilter, reloadNonce]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [item.pet_name, item.breed, item.organization_name, item.district, item.story]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [items, searchQuery]);

  const handleImageFile = async (file: File | null) => {
    if (!file) return;
    setUploadingImage(true);
    setFormError(null);
    try {
      const uploaded = await uploadPetImage(supabaseBrowser(), file, { folder: "adoptions" });
      if (uploaded) {
        setImageUrl(uploaded);
      } else {
        setFormError("相片上載失敗，你亦可以直接貼上圖片網址。");
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "相片上載失敗");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!editingId && !noSaleAgreed) {
      setFormError("請先勾選確認此為純領養，不含任何買賣或商業收費。");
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
      const res = await fetch("/api/adoptions", {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          source_type: sourceType,
          pet_name: petName,
          species,
          breed,
          gender,
          age_text: ageText,
          district,
          neutered,
          vaccinated,
          microchipped,
          organization_name: orgName,
          external_apply_url: externalUrl,
          contact_info: contactInfo,
          story,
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
      try {
        window.localStorage.removeItem("daydaypet_adopt_draft_v1");
      } catch {}
      setCreateOpen(false);
      setEditingId(null);
      setPetName("");
      setBreed("");
      setAgeText("");
      setOrgName("");
      setExternalUrl("");
      setContactInfo("");
      setStory("");
      setImageUrl("");
      showToast(
        wasEditing
          ? "✅ 已儲存領養帖修改！"
          : json.autoApproved
            ? "🎉 領養帖已即時公開上架！"
            : "✅ 已提交領養帖！管理員審批通過後將公開顯示。",
      );
      triggerReload();
    } catch (err) {
      setFormError(err instanceof Error && err.message ? err.message : "提交失敗");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditAdoption = (item: AdoptionRow) => {
    setEditingId(item.id);
    setSourceType(item.source_type);
    setPetName(item.pet_name || "");
    setSpecies(item.species);
    setBreed(item.breed || "");
    setGender(item.gender);
    setAgeText(item.age_text || "");
    setDistrict(item.district || "全港");
    setNeutered(Boolean(item.neutered));
    setVaccinated(Boolean(item.vaccinated));
    setMicrochipped(Boolean(item.microchipped));
    setOrgName(item.organization_name || "");
    setExternalUrl(item.external_apply_url || "");
    setContactInfo(item.contact_info || "");
    setStory(item.story || "");
    setImageUrl(item.image_url || "");
    setNoSaleAgreed(true);
    setFormError(null);
    setSelectedPet(null);
    setCreateOpen(true);
  };

  const handleDeleteOwnAdoption = async (item: AdoptionRow) => {
    if (busyId) return;
    if (!window.confirm(`確定永久刪除「${item.pet_name}」嘅領養帖嗎？`)) return;
    setBusyId(item.id);
    try {
      const headers: Record<string, string> = {};
      try {
        const { data: sessionData } = await supabaseBrowser().auth.getSession();
        if (sessionData?.session?.access_token) {
          headers.Authorization = `Bearer ${sessionData.session.access_token}`;
        }
      } catch {}
      const res = await fetch(`/api/adoptions?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        credentials: "include",
        headers,
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      showToast("🗑️ 已刪除領養帖");
      setSelectedPet(null);
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBusyId("");
    }
  };

  const handleToggleAdopted = async (item: AdoptionRow) => {
    if (busyId) return;
    const nextStatus = item.status === "adopted" ? "approved" : "adopted";
    setBusyId(item.id);
    try {
      const res = await fetch("/api/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(nextStatus === "adopted" ? "🏡 恭喜毛孩搵到溫暖新家！" : "已重新開放領養");
      setSelectedPet(null);
      triggerReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-slate-900">
      <UnifiedSiteHeader activeNav="adopt" />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {deepLinkNotice ? (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950">
            <span>{deepLinkNotice}</span>
            <button
              type="button"
              onClick={() => setDeepLinkNotice(null)}
              className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-black text-amber-900 ring-1 ring-amber-200"
            >
              關閉
            </button>
          </div>
        ) : null}
        {toast ? (
          <div className="mb-4 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-lg">
            {toast}
          </div>
        ) : null}

        {migrationPending ? (
          <div className="mb-5 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
            領養資料表 `pet_adoptions` 尚未建立，請先到 Supabase Dashboard → SQL Editor 執行{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">
              supabase/migrations/047_pet_adoptions.sql
            </code>
            。
          </div>
        ) : null}

        {/* DayDayPet Warm Apricot-Sage Hero */}
        <section className="mb-6 rounded-3xl border border-orange-200/70 bg-gradient-to-r from-[#FFF3E6] via-[#FFF9F2] to-[#ECFDF5] p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-4 py-1.5 text-sm font-black text-orange-900 ring-1 ring-orange-200/80">
                🐾 領養代替購買 · 嚴禁任何買賣或收費
              </div>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                給等待中的毛孩，一個溫暖的家
              </h2>
              <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
                整理香港主要動保機構官方領養連結，亦歡迎機構及義工免費上架待領養毛孩。本平台不收取領養／暫托申請表，申請人請直接聯絡負責機構了解詳情。
              </p>
              <p className="mt-1.5 text-xs font-semibold text-amber-800">
                🔄 機構資料定期更新；如毛孩已獲領養，負責機構應即時於後台標記「已獲領養」下架。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="min-h-[44px] rounded-2xl bg-orange-500 px-5 py-3 text-sm font-black text-white shadow-md shadow-orange-200/70 transition hover:-translate-y-0.5 hover:bg-orange-600"
              >
                ＋ 免費發佈待領養毛孩
              </button>
              <Link
                href="/adopt/agency"
                className="inline-flex min-h-[44px] items-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
              >
                🏛️ 領養機構後台
              </Link>
            </div>
          </div>
        </section>

        {/* HK adoption org cards */}
        <section className="mb-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div>
            <h3 className="text-lg font-black text-slate-900">🏡 香港主要動保領養機構</h3>
            <p className="mt-1 text-sm font-medium text-slate-600">
              點擊即可前往官方網站瀏覽最新待領養毛孩及申請流程
            </p>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {ORG_PRESETS.map((org) => (
              <a
                key={org.name}
                href={org.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 transition hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-50/30 hover:shadow-sm"
              >
                <div
                  className={[
                    "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-xs font-black tracking-tight",
                    org.logoUrl ? "bg-white p-1.5 ring-1 ring-slate-200" : org.badgeStyle,
                  ].join(" ")}
                >
                  {org.logoUrl ? (
                    <img
                      src={org.logoUrl}
                      alt={org.name}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span>{org.code}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-black text-slate-900 group-hover:text-orange-700">
                    {org.name}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-slate-500">
                    {org.subtitle}
                  </div>
                </div>
                <span className="shrink-0 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-black text-orange-700 transition group-hover:bg-orange-500 group-hover:text-white">
                  官網 ↗
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* Filters */}
        <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "全部毛孩" },
                { id: "cat", label: "🐱 貓咪" },
                { id: "dog", label: "🐶 狗狗" },
                { id: "rabbit", label: "🐰 兔仔" },
                { id: "bird", label: "🦜 雀鳥" },
                { id: "other", label: "🐾 其他寵物" },
              ] as const
            ).map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSpeciesFilter(sp.id)}
                className={[
                  "rounded-full px-4 py-2 text-sm font-bold transition",
                  speciesFilter === sp.id
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                ].join(" ")}
              >
                {sp.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700"
            >
              <option value="all">全部來源</option>
              <option value="organization">🏛️ 機構外連領養</option>
              <option value="community">🐾 由會員發佈</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                const next = e.target.value as "approved" | "adopted" | "mine";
                setStatusFilter(next);
                if (next === "mine") {
                  setSpeciesFilter("all");
                  setSourceFilter("all");
                  setSearchQuery("");
                }
              }}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700"
            >
              <option value="approved">❤️ 開放領養中</option>
              <option value="adopted">🏡 已成功領養</option>
              <option value="mine">📋 我的帖</option>
            </select>

            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋名字、品種、機構…"
              className="w-52 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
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
            載入待領養毛孩中…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-orange-200 bg-white p-12 text-center">
            <div className="text-4xl">🐾</div>
            <div className="mt-2 text-lg font-black text-slate-900">暫時未有符合條件的領養毛孩</div>
            <div className="mt-1.5 text-sm font-semibold text-slate-600">
              歡迎會員或動保機構免費發佈待領養毛孩資訊，幫佢哋更快搵到溫暖新家！
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-5 rounded-xl bg-orange-500 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-orange-600"
            >
              ＋ 發佈第一個領養 POST
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const sp = SPECIES_LABELS[item.species] ?? SPECIES_LABELS.other;
              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedPet(item)}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.pet_name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-5xl">
                        {sp.icon}
                      </div>
                    )}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-black text-slate-900 shadow-sm">
                        {sp.icon} {sp.label}
                      </span>
                      {item.status === "adopted" ? (
                        <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
                          🏡 已搵到新家
                        </span>
                      ) : item.status === "pending" ? (
                        <span className="rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
                          ⏳ 審批中
                        </span>
                      ) : item.status === "rejected" ? (
                        <span className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
                          ❌ 未通過
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={[
                        "absolute right-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-black shadow-sm",
                        item.source_type === "organization"
                          ? "bg-rose-600 text-white"
                          : "bg-slate-900/85 text-white",
                      ].join(" ")}
                    >
                      {item.source_type === "organization" ? "🏛️ 機構領養" : "🐾 由會員發佈"}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-black text-slate-900">{item.pet_name}</h2>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                        {item.district}
                      </span>
                    </div>

                    <div className="mt-1 text-xs font-semibold text-slate-500">
                      {[item.breed, GENDER_LABELS[item.gender], item.age_text].filter(Boolean).join(" · ")}
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {item.neutered ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          ✅ 已絕育
                        </span>
                      ) : null}
                      {item.vaccinated ? (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">
                          💉 已打針
                        </span>
                      ) : null}
                      {item.microchipped ? (
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200">
                          💾 已植晶片
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-3 line-clamp-2 flex-1 text-xs font-medium leading-relaxed text-slate-600">
                      {item.story}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      {item.fee_type === "paid" && item.fee_items && item.fee_items.length > 0 ? (
                        <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-amber-900 ring-1 ring-amber-200">
                          💰 領養費：{item.fee_items.map((f) => `${f.item} ${f.amount}`).join("、")}
                        </span>
                      ) : (
                        <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-emerald-800">
                          💚 領養費：免費
                        </span>
                      )}
                      {item.source_org_verified ? (
                        <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-black text-emerald-900">
                          ✅ 已驗證機構
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="truncate text-[11px] font-bold text-slate-500">
                        資料來源：{item.organization_name || "由會員發佈"}
                      </span>
                      {item.source_url || item.external_apply_url ? (
                        <a
                          href={item.source_url || item.external_apply_url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-rose-700"
                        >
                          🔗 原帖連結 ↗
                        </a>
                      ) : (
                        <span className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-black text-white">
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
      </main>

      {/* Pet Detail Modal */}
      {selectedPet ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedPet(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">{selectedPet.pet_name}</h2>
                <div className="text-xs font-semibold text-slate-500">
                  {[
                    SPECIES_LABELS[selectedPet.species]?.label,
                    selectedPet.breed,
                    GENDER_LABELS[selectedPet.gender],
                    selectedPet.age_text,
                    selectedPet.district,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPet(null)}
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600 hover:bg-slate-200"
              >
                ✕
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {selectedPet.image_url ? (
                <div className="relative flex h-[280px] max-h-[45vh] w-full items-center justify-center overflow-hidden bg-slate-900/5 sm:h-[340px]">
                  <img
                    src={selectedPet.image_url}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                  />
                  <img
                    src={selectedPet.image_url}
                    alt={selectedPet.pet_name}
                    className="relative z-10 h-full w-full object-contain"
                  />
                </div>
              ) : null}

              <div className="p-5 sm:p-6">
              <div className="flex flex-wrap gap-2">
                {selectedPet.organization_name ? (
                  <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-800 ring-1 ring-rose-200">
                    資料來源：{selectedPet.organization_name}
                  </span>
                ) : null}
                {selectedPet.source_org_verified ? (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-900 ring-1 ring-emerald-300">
                    ✅ 已驗證機構
                  </span>
                ) : null}
                {selectedPet.neutered ? (
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800 ring-1 ring-emerald-200">
                    ✅ 已絕育
                  </span>
                ) : null}
                {selectedPet.vaccinated ? (
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-black text-sky-800 ring-1 ring-sky-200">
                    💉 已打針
                  </span>
                ) : null}
                {selectedPet.microchipped ? (
                  <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-black text-violet-800 ring-1 ring-violet-200">
                    💾 已植晶片
                  </span>
                ) : null}
              </div>

              <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-base font-medium leading-relaxed whitespace-pre-wrap text-slate-800">
                {selectedPet.story}
              </div>

              {/* Transparent Adoption Fee Box */}
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="text-sm font-black text-amber-950">💰 領養費說明</div>
                {selectedPet.fee_type === "paid" &&
                selectedPet.fee_items &&
                selectedPet.fee_items.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-sm font-bold text-amber-950">
                    {selectedPet.fee_items.map((fi, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-2">
                        <span>• {fi.item}</span>
                        <span>{fi.amount}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-1 text-sm font-bold text-emerald-800">💚 免費領養</div>
                )}
                {selectedPet.fee_note ? (
                  <div className="mt-1.5 text-xs font-semibold text-amber-900">
                    備註：{selectedPet.fee_note}
                  </div>
                ) : null}
              </div>

              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4">
                <div className="text-sm font-black text-emerald-950">
                  資料來源：{selectedPet.organization_name || "發佈人"}
                </div>
                <p className="mt-1 text-xs font-bold leading-relaxed text-emerald-900">
                  領養申請請直接聯絡來源機構，平台唔經手申請。
                </p>
                {selectedPet.contact_info ? (
                  <div className="mt-1.5 text-xs font-bold text-slate-700">
                    📞 原帖公開聯絡方法：{selectedPet.contact_info}
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedPet.user_id && selectedPet.user_id !== viewerUserId ? (
                    <StartPmButton
                      sourceType="adoption"
                      sourceId={selectedPet.id}
                      sourceTitle={`領養：${selectedPet.pet_name}`}
                      sourceUrl={`/adopt?pet=${selectedPet.id}`}
                      ownerUserId={selectedPet.user_id}
                      ownerLabel={selectedPet.organization_name || "領養發佈人"}
                      buttonLabel="💬 聯絡發佈人（站內私訊）"
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-sky-600 px-4 py-2.5 text-center text-sm font-black text-white shadow-sm hover:bg-sky-700"
                    />
                  ) : null}
                  {(() => {
                    const digits = String(selectedPet.contact_info || "").replace(/\D/g, "");
                    const hkMatch = digits.match(/(?:852)?([456789]\d{7})/);
                    if (!hkMatch) return null;
                    const waPhone = `852${hkMatch[1]}`;
                    const orgLabel = selectedPet.organization_name || "你";
                    const msg = `你好 ${orgLabel}，我喺日日寵 DayDayPet 見到待領養毛孩「${selectedPet.pet_name}」，想向貴機構查詢領養詳情。`;
                    return (
                      <a
                        href={`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[#25D366] px-4 py-2.5 text-center text-sm font-black text-white shadow-sm hover:bg-[#1fb858]"
                      >
                        💬 WhatsApp 聯絡「{selectedPet.organization_name || "來源機構"}」
                      </a>
                    );
                  })()}
                  {selectedPet.source_url || selectedPet.external_apply_url ? (
                    <a
                      href={selectedPet.source_url || selectedPet.external_apply_url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-rose-600 px-4 py-2.5 text-center text-sm font-black text-white shadow-sm hover:bg-rose-700"
                    >
                      🔗 前往原帖／來源機構連結 ↗
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setReportTarget(selectedPet);
                    setReportReason("suspected_fake");
                    setReportNote("");
                  }}
                  className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-black text-red-700 hover:bg-red-100"
                >
                  🚩 舉報此刊登
                </button>

                <div className="flex flex-wrap items-center gap-2">
                {viewerUserId && selectedPet.user_id === viewerUserId ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === selectedPet.id}
                      onClick={() => openEditAdoption(selectedPet)}
                      className="rounded-2xl bg-slate-100 px-4 py-3 text-xs font-black text-slate-800 hover:bg-slate-200 disabled:opacity-60"
                    >
                      ✏️ 編輯帖文
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selectedPet.id}
                      onClick={() => void handleToggleAdopted(selectedPet)}
                      className="rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {selectedPet.status === "adopted" ? "重新開放領養" : "🏡 標記已搵到新家"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selectedPet.id}
                      onClick={() => void handleDeleteOwnAdoption(selectedPet)}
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
        </div>
      ) : null}

      {/* Report Adoption Listing Modal (No personal info collected) */}
      {reportTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!reportSubmitting) setReportTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-slate-900">
              🚩 舉報此刊登：{reportTarget.pet_name}
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              只需揀選原因，無需填寫任何個人資料。管理員收到後會儘快查證處理。
            </p>
            <div className="mt-4 space-y-2">
              {(
                [
                  { value: "suspected_fake", label: "懷疑假領養" },
                  { value: "unclear_fee", label: "收費唔清" },
                  { value: "already_adopted", label: "動物已領養" },
                  { value: "other", label: "其他" },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className={[
                    "flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm font-bold transition",
                    reportReason === opt.value
                      ? "border-red-400 bg-red-50 text-red-900"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  ].join(" ")}
                >
                  <input
                    type="radio"
                    name="adopt-report-reason"
                    checked={reportReason === opt.value}
                    onChange={() => setReportReason(opt.value)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="text-xs font-bold text-slate-600">補充說明（選填，無需留個人資料）</span>
              <textarea
                rows={2}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="如有需要可簡述情況…"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={reportSubmitting}
                onClick={() => setReportTarget(null)}
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={reportSubmitting}
                onClick={async () => {
                  if (reportSubmitting) return;
                  setReportSubmitting(true);
                  try {
                    const res = await fetch("/api/adoptions/report", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        adoptionId: reportTarget.id,
                        reason: reportReason,
                        note: reportNote.trim() || undefined,
                      }),
                    });
                    const json = (await res.json().catch(() => null)) as {
                      ok?: boolean;
                      error?: string;
                    } | null;
                    if (!res.ok || !json?.ok) throw new Error(json?.error || "提交舉報失敗");
                    setReportTarget(null);
                    setToast("✅ 已收到你嘅舉報，管理員會儘快查證處理，多謝幫忙！");
                  } catch (err) {
                    setToast(err instanceof Error ? err.message : "提交舉報失敗");
                  } finally {
                    setReportSubmitting(false);
                  }
                }}
                className="min-h-[44px] rounded-2xl bg-red-600 px-5 py-2 text-sm font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
              >
                {reportSubmitting ? "提交中…" : "提交舉報"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Create Adoption Post Modal */}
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
                <h2 className="text-lg font-black text-slate-900">
                  {editingId ? "✏️ 編輯領養帖" : "➕ 發佈寵物領養 POST"}
                </h2>
                <p className="text-xs font-semibold text-slate-500">
                  支援動保機構附官網連結，或平台義工直接刊登待領養毛孩
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600 hover:bg-slate-200"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6"
            >
              {!viewerUserId ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left">
                  <div className="text-sm font-black text-amber-950">
                    🔑 提示：發佈待領養資料需要先登入會員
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
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSourceType("organization")}
                  className={[
                    "rounded-2xl border p-3 text-left text-xs font-black transition",
                    sourceType === "organization"
                      ? "border-rose-500 bg-rose-50 text-rose-900"
                      : "border-slate-200 bg-white text-slate-600",
                  ].join(" ")}
                >
                  🏛️ 動保機構 / 附官網連結
                  <div className="mt-0.5 text-[11px] font-semibold opacity-80">
                    用戶可直接跳轉機構表格申請
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceType("community")}
                  className={[
                    "rounded-2xl border p-3 text-left text-xs font-black transition",
                    sourceType === "community"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                      : "border-slate-200 bg-white text-slate-600",
                  ].join(" ")}
                >
                  🐾 由會員發佈
                  <div className="mt-0.5 text-[11px] font-semibold opacity-80">
                    留 WhatsApp / IG 直接聯絡
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black text-slate-700">毛孩名字 *</label>
                  <input
                    required
                    value={petName}
                    onChange={(e) => setPetName(e.target.value)}
                    placeholder="例如：豆豆 / Mimi"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">物種 *</label>
                  <select
                    value={species}
                    onChange={(e) => setSpecies(e.target.value as AdoptionRow["species"])}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    <option value="cat">🐱 貓咪</option>
                    <option value="dog">🐶 狗狗</option>
                    <option value="rabbit">🐰 兔仔</option>
                    <option value="bird">🦜 雀鳥</option>
                    <option value="other">🐾 其他寵物</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">品種（選填）</label>
                  <input
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    placeholder="例如：唐貓、唐狗、布偶"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-black text-slate-700">性別</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as AdoptionRow["gender"])}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold"
                    >
                      <option value="unknown">待定</option>
                      <option value="male">♂️ 男仔</option>
                      <option value="female">♀️ 女仔</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-black text-slate-700">大約年齡</label>
                    <input
                      value={ageText}
                      onChange={(e) => setAgeText(e.target.value)}
                      placeholder="約 6 個月"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black text-slate-700">所在地區</label>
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
                  <label className="block text-xs font-black text-slate-700">
                    {sourceType === "organization" ? "機構名稱" : "義工 / 暫托稱呼"}
                  </label>
                  <input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder={sourceType === "organization" ? "例如：SPCA / HKDR / LAP" : "例如：大埔貓義工"}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 rounded-2xl bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={neutered} onChange={(e) => setNeutered(e.target.checked)} />
                  ✅ 已絕育
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={vaccinated} onChange={(e) => setVaccinated(e.target.checked)} />
                  💉 已打針
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={microchipped}
                    onChange={(e) => setMicrochipped(e.target.checked)}
                  />
                  💾 已植晶片
                </label>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">
                  🔗 機構領養官網 / 申請表連結（https://...）
                </label>
                <input
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://www.spca.org.hk/... 或 Google Form / IG / FB 連結"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">
                  📞 聯絡方式（WhatsApp / IG / 電話）
                </label>
                <input
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="例如：WhatsApp 9123 4567 或 IG @hk_cat_foster"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">📷 毛孩相片</label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
                    {uploadingImage ? "上載中…" : "選擇相片上載"}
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
                  <img src={imageUrl} alt="預覽" className="mt-2 h-28 w-28 rounded-xl object-cover ring-1 ring-slate-200" />
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">毛孩故事及領養要求 *</label>
                <textarea
                  required
                  rows={3}
                  value={story}
                  onChange={(e) => setStory(e.target.value)}
                  placeholder="例如：性格親人乖巧、已做貓瘟測試、需裝窗網及家訪…"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <label className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3 text-xs font-bold text-rose-900">
                <input
                  type="checkbox"
                  checked={noSaleAgreed}
                  onChange={(e) => setNoSaleAgreed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>本人聲明此帖純屬愛心領養，絕不含任何動物買賣、繁殖或商業牟利性質。</span>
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
                  disabled={submitting || uploadingImage}
                  className="rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
                >
                  {submitting ? "提交中…" : "提交領養 POST"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <SiteFooter />
    </div>
  );
}
