export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { OTHER_ENCYCLOPEDIA_BREEDS } from "@/lib/pets/breed-match";
import { supabaseAdmin } from "@/lib/supabase/admin";

type PetType = "cat" | "dog" | "bird" | "other";

type PetBreedRow = {
  id: string;
  pet_type: PetType;
  breed_name: string;
  sort_order: number;
};

type CustomOtherBreed = {
  id: string;
  breed_name: string;
  sort_order: number;
};

const CUSTOM_OTHER_SETTING_KEY = "custom_other_pet_breeds";

async function loadCustomOtherBreeds(): Promise<CustomOtherBreed[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", CUSTOM_OTHER_SETTING_KEY)
    .maybeSingle();
  try {
    const parsed = JSON.parse(String(data?.value || "[]")) as CustomOtherBreed[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.breed_name === "string" && r.breed_name.trim())
      .map((r, idx) => ({
        id: String(r.id || `other-custom-${idx + 1}`),
        breed_name: r.breed_name.trim(),
        sort_order: Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : 50,
      }));
  } catch {
    return [];
  }
}

async function saveCustomOtherBreeds(list: CustomOtherBreed[]) {
  const admin = supabaseAdmin();
  const { error } = await admin
    .from("system_settings")
    .upsert(
      { key: CUSTOM_OTHER_SETTING_KEY, value: JSON.stringify(list) },
      { onConflict: "key" },
    );
  return error;
}

function buildAllOtherItems(customList: CustomOtherBreed[]): PetBreedRow[] {
  const baseOtherItems: PetBreedRow[] = OTHER_ENCYCLOPEDIA_BREEDS.map((name, idx) => ({
    id: `other-encyclopedia-${idx + 1}`,
    pet_type: "other",
    breed_name: name,
    sort_order: name.includes("其他") ? 99 : idx + 1,
  }));
  const existing = new Set(baseOtherItems.map((i) => i.breed_name));
  const mergedCustom: PetBreedRow[] = customList
    .filter((c) => !existing.has(c.breed_name))
    .map((c) => ({
      id: c.id,
      pet_type: "other",
      breed_name: c.breed_name,
      sort_order: c.sort_order,
    }));
  return [...baseOtherItems, ...mergedCustom].sort(
    (a, b) => a.sort_order - b.sort_order || a.breed_name.localeCompare(b.breed_name, "zh-HK"),
  );
}

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const petType = url.searchParams.get("pet_type");
  const filter: PetType | null =
    petType === "cat" || petType === "dog" || petType === "bird" || petType === "other" ? petType : null;

  const customOther = await loadCustomOtherBreeds();
  const otherItems = buildAllOtherItems(customOther);

  if (filter === "other") {
    return NextResponse.json({ items: otherItems });
  }

  const admin = supabaseAdmin();
  let query = admin
    .from("pet_breeds")
    .select("id,pet_type,breed_name,sort_order")
    .order("pet_type", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("breed_name", { ascending: true });
  if (filter) query = query.eq("pet_type", filter);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const dbItems = (data ?? []) as PetBreedRow[];
  return NextResponse.json({ items: filter ? dbItems : [...dbItems, ...otherItems] });
}

type CreateBody = {
  pet_type?: PetType;
  breed_name?: string;
  sort_order?: number;
};

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  let body: CreateBody;
  try {
    body = (await req.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  const pet_type = body.pet_type;
  const breed_name = String(body.breed_name || "").trim();
  const sort_order = Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 100;
  if (pet_type !== "cat" && pet_type !== "dog" && pet_type !== "bird" && pet_type !== "other") {
    return NextResponse.json({ error: "請選擇正確嘅動物大類" }, { status: 400 });
  }
  if (!breed_name) {
    return NextResponse.json({ error: "請填寫品種名稱" }, { status: 400 });
  }

  if (pet_type === "other") {
    const customList = await loadCustomOtherBreeds();
    const existsInBuiltIn = OTHER_ENCYCLOPEDIA_BREEDS.some((n) => n === breed_name);
    if (existsInBuiltIn) {
      return NextResponse.json({ error: "此品種已在內置圖鑑清單中" }, { status: 400 });
    }
    const existingIdx = customList.findIndex((c) => c.breed_name === breed_name);
    const item: CustomOtherBreed =
      existingIdx >= 0
        ? { ...customList[existingIdx], sort_order }
        : { id: `other-custom-${Date.now()}`, breed_name, sort_order };
    const nextList =
      existingIdx >= 0
        ? customList.map((c, idx) => (idx === existingIdx ? item : c))
        : [...customList, item];
    const saveErr = await saveCustomOtherBreeds(nextList);
    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 400 });
    return NextResponse.json({
      ok: true,
      item: { id: item.id, pet_type: "other", breed_name: item.breed_name, sort_order: item.sort_order },
    });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_breeds")
    .upsert({ pet_type, breed_name, sort_order }, { onConflict: "pet_type,breed_name" })
    .select("id,pet_type,breed_name,sort_order")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true, item: data as PetBreedRow });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少品種編號" }, { status: 400 });

  if (id.startsWith("other-encyclopedia-")) {
    return NextResponse.json({ error: "內置圖鑑品種唔可以直接刪除" }, { status: 400 });
  }
  if (id.startsWith("other-custom-")) {
    const customList = await loadCustomOtherBreeds();
    const nextList = customList.filter((c) => c.id !== id);
    const saveErr = await saveCustomOtherBreeds(nextList);
    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  const admin = supabaseAdmin();
  const { error } = await admin.from("pet_breeds").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}

type UpdateBody = {
  id?: string;
  pet_type?: PetType;
  breed_name?: string;
  sort_order?: number;
};

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  let body: UpdateBody;
  try {
    body = (await req.json()) as UpdateBody;
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  const id = String(body.id || "").trim();
  const breed_name = String(body.breed_name || "").trim();
  if (!id) return NextResponse.json({ error: "缺少品種編號" }, { status: 400 });
  if (!breed_name) return NextResponse.json({ error: "請填寫品種名稱" }, { status: 400 });

  if (id.startsWith("other-encyclopedia-")) {
    return NextResponse.json({ error: "內置圖鑑品種唔可以直接修改名稱" }, { status: 400 });
  }
  if (id.startsWith("other-custom-")) {
    const customList = await loadCustomOtherBreeds();
    const target = customList.find((c) => c.id === id);
    if (!target) return NextResponse.json({ error: "搵唔到此品種" }, { status: 404 });
    const updated: CustomOtherBreed = {
      id,
      breed_name,
      sort_order: Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : target.sort_order,
    };
    const nextList = customList.map((c) => (c.id === id ? updated : c));
    const saveErr = await saveCustomOtherBreeds(nextList);
    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 400 });
    return NextResponse.json({
      ok: true,
      item: { id: updated.id, pet_type: "other", breed_name: updated.breed_name, sort_order: updated.sort_order },
    });
  }

  const updates: Partial<PetBreedRow> = { breed_name };
  if (body.pet_type === "cat" || body.pet_type === "dog" || body.pet_type === "bird") {
    updates.pet_type = body.pet_type;
  }
  if (Number.isFinite(Number(body.sort_order))) {
    updates.sort_order = Number(body.sort_order);
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_breeds")
    .update(updates)
    .eq("id", id)
    .select("id,pet_type,breed_name,sort_order")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true, item: data as PetBreedRow });
}
