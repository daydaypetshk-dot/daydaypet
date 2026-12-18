"use client";

import {
  getCaseIdentityCategory,
  getContactIdentityLabel,
  normalizeContactIdentity,
  type ContactIdentityType,
} from "@/lib/pets/contact-identity";
import type { PetRow, PetTimelineItem } from "@/lib/pets/db";
import { getDisplayAddress } from "@/lib/pets/display";
import { parseLeafletCoordinate } from "@/lib/pets/guide-utils";

export type SosSpeciesFilter = "all" | "cat" | "dog" | "bird" | "other";

export type SosCase = {
  id: string;
  species: Exclude<SosSpeciesFilter, "all">;
  breed: string | null;
  caseType: "lost" | "spotted_unrescued" | "found_rescued";
  sourceLabel: string;
  contactIdentityType: ContactIdentityType;
  contactIdentity: string;
  sourceUrl: string;
  title: string;
  locationName: string;
  lostTime: string;
  features: string;
  phone: string;
  position: [number, number];
  avatarUrl: string;
  photoUrl: string;
  pulseColor: "red" | "blue" | "green";
  timeline: PetTimelineItem[];
  district: string | null;
  enablePrivacy?: boolean | null;
  userId?: string | null;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function formatHongKongDateTime(value: string) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return value?.trim() || "時間：暫未提供";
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

export function inferSpecies(text: string): Exclude<SosSpeciesFilter, "all"> {
  const t = text.toLowerCase();
  if (t.includes("貓") || t.includes("cat")) return "cat";
  if (t.includes("狗") || t.includes("犬") || t.includes("dog")) return "dog";
  if (t.includes("雀") || t.includes("鳥") || t.includes("鸚鵡") || t.includes("bird") || t.includes("parrot")) return "bird";
  return "other";
}

export function toSosCaseFromRow(p: PetRow): SosCase | null {
  try {
    const lat = parseLeafletCoordinate(p.latitude);
    const lng = parseLeafletCoordinate(p.longitude);
    if (lat == null || lng == null) return null;
    const species = p.pet_type ?? inferSpecies(`${p.pet_name} ${p.features} ${p.location}`);
    const caseType = p.case_type;
    const identity = normalizeContactIdentity(p.source_type, p.case_type);
    const category = getCaseIdentityCategory(identity);
    const pulseColor: "red" | "blue" | "green" =
      category === "seeking" ? "red" : category === "rescued" ? "green" : "blue";
    const sourceUrl = String(p.source_link || p.source_url || "").trim();
    const timeline = Array.isArray(p.timeline)
      ? (p.timeline as PetTimelineItem[]).filter(
          (t) => t && typeof t === "object" && typeof t.time === "string" && typeof t.text === "string",
        )
      : [];
    return {
      id: p.id,
      userId: p.user_id ?? null,
      species,
      breed: typeof p.breed === "string" ? p.breed.trim() || null : null,
      caseType,
      sourceLabel: getContactIdentityLabel(identity),
      contactIdentityType: identity,
      contactIdentity: getContactIdentityLabel(identity),
      sourceUrl,
      title: p.pet_name,
      locationName: getDisplayAddress(p.location, p.manual_address) || "未提供位置",
      lostTime: typeof p.lost_time === "string" ? p.lost_time : "",
      features: p.features,
      phone: p.phone,
      position: [lat, lng] as [number, number],
      avatarUrl: p.image_url,
      photoUrl: p.image_url,
      pulseColor,
      timeline,
      district: p.district ?? null,
      enablePrivacy:
        (p as PetRow & { enablePrivacy?: boolean | null; enable_privacy?: boolean | null }).enablePrivacy ??
        (p as PetRow & { enablePrivacy?: boolean | null; enable_privacy?: boolean | null }).enable_privacy ??
        null,
    };
  } catch (error) {
    console.error("Failed to map SOS case row:", p?.id, error);
    return null;
  }
}

export function sosCaseMatchesKeyword(c: SosCase, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    c.title,
    c.locationName,
    c.district || "",
    c.breed || "",
    c.features,
    c.contactIdentity,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function SosSpeciesFilterButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "shrink-0 rounded-full border px-4 py-2.5 text-sm font-black",
        "min-h-[44px]",
        active
          ? "bg-yellow-400 text-black border-2 border-black"
          : "bg-white text-zinc-900 border-zinc-200",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

export function SosBreedFilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "shrink-0 rounded-full border px-3 py-2 text-xs font-black",
        "min-h-[38px]",
        active
          ? "bg-slate-900 text-white border-slate-900"
          : "bg-white text-slate-900 border-slate-200",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

export function SosPetListCard({
  c,
  active,
  onClick,
}: {
  c: SosCase;
  active: boolean;
  onClick: () => void;
}) {
  const category = getCaseIdentityCategory(c.contactIdentityType);
  const tone =
    category === "seeking"
      ? {
          dot: "bg-red-500",
          status: "急尋中",
          card: "border border-red-200/80 bg-red-50/20",
          accent: "border-l-4 border-l-red-500",
        }
      : category === "rescued"
        ? {
            dot: "bg-emerald-500",
            status: "已救起",
            card: "border border-emerald-200/80 bg-emerald-50/20",
            accent: "border-l-4 border-l-emerald-500",
          }
        : {
            dot: "bg-blue-500",
            status: "目擊中",
            card: "border border-blue-200/80 bg-blue-50/20",
            accent: "border-l-4 border-l-blue-500",
          };
  const speciesLabel =
    c.species === "cat"
      ? "🐱 貓貓"
      : c.species === "dog"
        ? "🐶 狗狗"
        : c.species === "bird"
          ? "🦜 鸚鵡/雀鳥"
          : "🐹 其他";

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "w-full rounded-2xl px-3 py-3 text-left shadow-sm transition",
        tone.card,
        tone.accent,
        active
          ? "ring-2 ring-slate-900/10"
          : "hover:shadow-md hover:brightness-[1.02]",
      ].join(" ")}
    >
      <div className="flex items-start gap-3">
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-100 ring-1 ring-black/5">
          {c.avatarUrl ? (
            <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-base">🐾</div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-black text-slate-900">{c.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
                  {speciesLabel}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
                  {c.district ||
                    (c.locationName.match(
                      /(中西區|灣仔區|東區|南區|油尖旺區|深水埗區|九龍城區|黃大仙區|觀塘區|葵青區|荃灣區|屯門區|元朗區|北區|大埔區|沙田區|西貢區|離島區|黃大仙|元朗|屯門|沙田|大埔|西貢|將軍澳|旺角|太子|尖沙咀|深水埗|九龍城|觀塘|荃灣|葵涌|青衣|上水|粉嶺|馬鞍山|銅鑼灣|灣仔|中環|上環|西營盤|堅尼地城|北角|柴灣|香港仔|東涌|大嶼山)/,
                    )?.[1] ?? "全港")}
                </span>
              </div>
            </div>

            <div className="shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-black text-white">
                <span className={`h-2.5 w-2.5 rounded-full ${tone.dot}`} />
                {tone.status}
              </span>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
            <div className="truncate">⏰ {formatHongKongDateTime(c.lostTime)}</div>
            <div className="shrink-0 text-slate-400">查看詳情 ➔</div>
          </div>
        </div>
      </div>
    </button>
  );
}
