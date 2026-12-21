export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { toImageProxyUrl } from "@/lib/image-proxy";
import { getDisplayAddress } from "@/lib/pets/display";
import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ReunitedPetCard = {
  id: string;
  petName: string;
  species: "dog" | "cat" | "bird" | "other";
  breed: string | null;
  district: string;
  locationName: string;
  lostTime: string;
  reunitedAt: string;
  photoUrl: string;
  features: string;
  caseType: string;
  sightingCount: number;
};

function inferSpecies(rawType: string | null | undefined, text: string): "dog" | "cat" | "bird" | "other" {
  const t = String(rawType || "").toLowerCase();
  if (t === "dog" || t === "cat" || t === "bird" || t === "other") return t;
  const s = text.toLowerCase();
  if (s.includes("貓") || s.includes("cat")) return "cat";
  if (s.includes("狗") || s.includes("犬") || s.includes("dog")) return "dog";
  if (s.includes("雀") || s.includes("鳥") || s.includes("鸚鵡") || s.includes("bird") || s.includes("parrot")) return "bird";
  return "other";
}

function countPublicSightings(timeline: unknown): number {
  if (!Array.isArray(timeline)) return 0;
  return timeline.filter((item) => {
    const text = String((item as { text?: unknown })?.text || "").trim();
    if (!text) return false;
    if (/^(?:🐱|🌐)\s*來源：/.test(text)) return false;
    return true;
  }).length;
}

export async function GET(req: NextRequest) {
  try {
    const showQa = await canViewQaRecordsServer(req);
    const admin = supabaseAdmin();
    const { data, error } = await admin
      .from("pets")
      .select(
        "id,pet_name,pet_type,breed,district,location,manual_address,lost_time,created_at,image_url,features,case_type,status,timeline",
      )
      .in("status", ["resolved", "reunited"])
      .order("created_at", { ascending: false })
      .limit(80);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const filteredRows = (data ?? []).filter((row: Record<string, unknown>) => {
      const petName = String(row.pet_name || "").trim();
      const features = String(row.features || "").trim();
      const location = String(row.location || "").trim();
      const caseType = String(row.case_type || "lost").toLowerCase();
      const status = String(row.status || "").toLowerCase();

      if (!showQa && isQaTestRecord(petName, features, location)) return false;

      // Exclude "found_rescued" / "sighting" ("搵主人") cases unless explicitly marked reunited without "尋找主人/暫時安置" wording
      if (caseType !== "lost") {
        if (status !== "reunited") return false;
        if (/尋找主人|尋回主人|搵主人|暫時安置|帶往獸醫診所掃晶片|認領需核對/.test(features)) {
          return false;
        }
      }

      // Exclude records whose text still indicates not found yet (e.g. Mimi 暫時未搵到)
      if (status !== "reunited" && /暫時未搵到|仍未尋回|尚未尋回|未搵返/.test(features)) {
        return false;
      }

      return true;
    });

    const items: ReunitedPetCard[] = filteredRows.map((row: Record<string, unknown>) => {
      const petName = String(row.pet_name || "平安回家毛孩").trim();
      const features = String(row.features || "").replace(/\uFFFC/g, "").trim();
      const locationName = getDisplayAddress(
        String(row.location || ""),
        typeof row.manual_address === "string" ? row.manual_address : null,
      );
      const district = String(row.district || "").trim() || "香港";
      const rawImg = typeof row.image_url === "string" ? row.image_url.trim() : "";
      return {
        id: String(row.id),
        petName,
        species: inferSpecies(
          typeof row.pet_type === "string" ? row.pet_type : null,
          `${petName} ${features} ${locationName}`,
        ),
        breed: typeof row.breed === "string" && row.breed.trim() ? row.breed.trim() : null,
        district,
        locationName: locationName || district,
        lostTime: typeof row.lost_time === "string" ? row.lost_time : "",
        reunitedAt: typeof row.created_at === "string" ? row.created_at : "",
        photoUrl: rawImg ? toImageProxyUrl(rawImg) || rawImg : "",
        features,
        caseType: String(row.case_type || "lost"),
        sightingCount: countPublicSightings(row.timeline),
      };
    });

    const stats = {
      total: items.length,
      dog: items.filter((i) => i.species === "dog").length,
      cat: items.filter((i) => i.species === "cat").length,
      bird: items.filter((i) => i.species === "bird").length,
      other: items.filter((i) => i.species === "other").length,
    };

    return NextResponse.json({ ok: true, items, stats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "載入已尋回個案失敗" },
      { status: 500 },
    );
  }
}
