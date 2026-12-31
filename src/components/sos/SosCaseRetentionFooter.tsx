"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

export type NearbySosPetItem = {
  id: string;
  pet_name: string;
  pet_type: string | null;
  breed: string | null;
  district: string | null;
  location: string | null;
  manual_address: string | null;
  lost_time: string | null;
  created_at: string | null;
  image_url: string | null;
  case_type: string | null;
};

type SosCaseRetentionFooterProps = {
  currentPetId: string;
  currentDistrict?: string | null;
  currentPetType?: string | null;
  /** Optional server-fetched list (used on /sos/[id] SSR page) */
  initialNearbyPets?: NearbySosPetItem[];
};

function formatDateOnly(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "未提供日期";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

function getSpeciesLabel(petType?: string | null, breed?: string | null): string {
  const map: Record<string, string> = {
    cat: "貓",
    dog: "狗",
    bird: "雀鳥",
    other: "其他",
  };
  const sp = petType ? map[petType.toLowerCase()] || petType : "";
  if (sp && breed) return `${sp} · ${breed}`;
  return breed || sp || "毛孩";
}

function pickNearbyPets(
  allPets: NearbySosPetItem[],
  currentPetId: string,
  currentDistrict?: string | null,
  currentPetType?: string | null,
): NearbySosPetItem[] {
  const normDist = String(currentDistrict || "").trim();
  const normType = String(currentPetType || "").trim().toLowerCase();

  const candidates = allPets.filter((p) => p.id && p.id !== currentPetId);
  if (candidates.length === 0) return [];

  const scored = candidates.map((p) => {
    const sameDistrict =
      Boolean(normDist) &&
      (String(p.district || "").trim() === normDist ||
        String(p.location || "").includes(normDist.replace(/區$/, "")));
    const sameSpecies =
      Boolean(normType) && String(p.pet_type || "").trim().toLowerCase() === normType;
    // Priority: same district first, then same species, then newest
    const rank = (sameDistrict ? 2 : 0) + (sameSpecies ? 1 : 0);
    const ts = Date.parse(String(p.created_at || p.lost_time || "")) || 0;
    return { p, rank, ts };
  });

  scored.sort((a, b) => b.rank - a.rank || b.ts - a.ts);
  return scored.slice(0, 4).map((x) => x.p);
}

export default function SosCaseRetentionFooter({
  currentPetId,
  currentDistrict,
  currentPetType,
  initialNearbyPets,
}: SosCaseRetentionFooterProps) {
  const [nearbyPets, setNearbyPets] = useState<NearbySosPetItem[]>(
    () => initialNearbyPets ?? [],
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        setIsLoggedIn(Boolean(data.user));
        setAuthChecked(true);
      })
      .catch(() => {
        if (active) setAuthChecked(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setIsLoggedIn(Boolean(session?.user));
      setAuthChecked(true);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (initialNearbyPets !== undefined) {
      setNearbyPets(initialNearbyPets);
      return;
    }
    let active = true;
    fetch("/api/pets", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const rows = Array.isArray(json.pets)
          ? (json.pets as NearbySosPetItem[])
          : Array.isArray(json.items)
            ? (json.items as NearbySosPetItem[])
            : [];
        setNearbyPets(pickNearbyPets(rows, currentPetId, currentDistrict, currentPetType));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [currentDistrict, currentPetId, currentPetType, initialNearbyPets]);

  return (
    <div className="mt-6 space-y-5 pb-16 sm:pb-6">
      {/* 1. Nearby unresolved SOS cases (hidden completely if none) */}
      {nearbyPets.length > 0 ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h2 className="text-base font-black text-slate-900 sm:text-lg">
              🐾 附近仲未搵返嘅毛孩
            </h2>
            <Link
              href="/"
              className="text-xs font-black text-orange-700 hover:underline"
            >
              睇晒全部 →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {nearbyPets.map((item) => {
              const addr =
                item.district ||
                String(item.location || item.manual_address || "").trim() ||
                "香港";
              return (
                <Link
                  key={item.id}
                  href={`/sos/${encodeURIComponent(item.id)}`}
                  className="group flex items-center gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 transition hover:border-orange-300 hover:bg-orange-50/40"
                >
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-200">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.pet_name || "尋寵毛孩"}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xl text-slate-400">
                        🐾
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="truncate text-sm font-black text-slate-900 group-hover:text-orange-700">
                      {item.pet_name || "未命名毛孩"}
                    </div>
                    <div className="truncate text-xs font-bold text-slate-600">
                      {getSpeciesLabel(item.pet_type, item.breed)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-500">
                      <span>📍 {addr}</span>
                      <span>·</span>
                      <span>🗓️ {formatDateOnly(item.lost_time || item.created_at)}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 2. Guest-only Pet Passport promotion card (hidden for signed-in users) */}
      {authChecked && !isLoggedIn ? (
        <section className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50/60 to-white p-5 shadow-sm sm:p-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
            🪪 毛孩電子護照
          </div>
          <h2 className="mt-2.5 text-lg font-black leading-snug text-slate-900 sm:text-xl">
            你屋企嗰隻，都可以整定一張毛孩護照
          </h2>
          <p className="mt-2 text-sm font-medium leading-relaxed text-slate-700 sm:text-base">
            萬一走失，一分鐘就整好海報，全香港幫你搵。而家頭 300 名登記有創站會員徽章同專屬編號。
          </p>
          <div className="mt-4">
            <Link
              href="/?openPassport=1"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-orange-600 px-5 py-3 text-base font-black text-white shadow-sm transition hover:bg-orange-700 sm:w-auto"
            >
              免費整毛孩護照
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
