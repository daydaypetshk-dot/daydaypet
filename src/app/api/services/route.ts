export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { isValidPetServiceCategory } from "@/lib/services/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category")?.trim() || "";
  const q = searchParams.get("q")?.trim().toLowerCase() || "";

  const admin = supabaseAdmin();
  let query = admin
    .from("pet_services")
    .select("*")
    .eq("is_active", true)
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(200);

  if (
    category &&
    category !== "all" &&
    category !== "courses" &&
    category !== "pet-communication" &&
    category !== "online-shop" &&
    isValidPetServiceCategory(category)
  ) {
    query = query.eq("category", category);
  }

  const { data, error } = await query;

  if (error) {
    if (error.message.includes("pet_services") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let items = (data ?? []).map((item) => {
    const hl = Array.isArray(item.highlights) ? item.highlights.map(String) : [];
    const isCourse = item.category === "courses" || hl.includes("寵物相關課程");
    if (isCourse) return { ...item, category: "courses" };
    const isPetComm = item.category === "pet-communication" || hl.includes("寵物傳心");
    if (isPetComm) return { ...item, category: "pet-communication" };
    const isOnlineShop = item.category === "online-shop" || hl.includes("網上寵物店");
    if (isOnlineShop) return { ...item, category: "online-shop" };
    return item;
  });
  if (category === "courses") {
    items = items.filter((item) => item.category === "courses");
  } else if (category === "pet-communication") {
    items = items.filter((item) => item.category === "pet-communication");
  } else if (category === "online-shop") {
    items = items.filter((item) => item.category === "online-shop");
  } else if (category === "other") {
    items = items.filter((item) => item.category === "other");
  }
  if (q) {
    items = items.filter((item) => {
      const hay = [
        item.name,
        item.tagline,
        item.description,
        item.price_note,
        ...(Array.isArray(item.service_areas) ? item.service_areas : []),
        ...(Array.isArray(item.highlights) ? item.highlights : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  return NextResponse.json({ ok: true, migrationPending: false, items });
}
