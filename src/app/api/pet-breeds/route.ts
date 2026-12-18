export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";

import { OTHER_ENCYCLOPEDIA_BREEDS } from "@/lib/pets/breed-match";
import { supabaseAdmin } from "@/lib/supabase/admin";

type PetBreedRow = {
  id: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed_name: string;
  sort_order: number;
};

type CustomOtherBreed = {
  id: string;
  breed_name: string;
  sort_order: number;
};

export async function GET() {
  const admin = supabaseAdmin();
  const [{ data, error }, { data: settingRow }] = await Promise.all([
    admin
      .from("pet_breeds")
      .select("id,pet_type,breed_name,sort_order")
      .order("pet_type", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("breed_name", { ascending: true }),
    admin
      .from("system_settings")
      .select("value")
      .eq("key", "custom_other_pet_breeds")
      .maybeSingle(),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const dbItems = (data ?? []) as PetBreedRow[];
  const baseOtherItems: PetBreedRow[] = OTHER_ENCYCLOPEDIA_BREEDS.map((name, idx) => ({
    id: `other-encyclopedia-${idx + 1}`,
    pet_type: "other",
    breed_name: name,
    sort_order: name.includes("其他") ? 99 : idx + 1,
  }));

  let customOtherItems: PetBreedRow[] = [];
  try {
    const parsed = JSON.parse(String(settingRow?.value || "[]")) as CustomOtherBreed[];
    if (Array.isArray(parsed)) {
      const existingNames = new Set(baseOtherItems.map((i) => i.breed_name));
      customOtherItems = parsed
        .filter((r) => r && typeof r.breed_name === "string" && r.breed_name.trim() && !existingNames.has(r.breed_name.trim()))
        .map((r, idx) => ({
          id: String(r.id || `other-custom-${idx + 1}`),
          pet_type: "other" as const,
          breed_name: r.breed_name.trim(),
          sort_order: Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : 50,
        }));
    }
  } catch {
    customOtherItems = [];
  }

  const otherItems = [...baseOtherItems, ...customOtherItems].sort(
    (a, b) => a.sort_order - b.sort_order || a.breed_name.localeCompare(b.breed_name, "zh-HK"),
  );

  return NextResponse.json({ items: [...dbItems, ...otherItems] });
}
