import type { MetadataRoute } from "next";

import { PET_ENCYCLOPEDIA_CATEGORIES } from "@/lib/breeds/encyclopedia-data";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BASE_URL = "https://www.daydaypethk.com";
const QA_TEST_RE = /(?:【QA|QA測試|QA商戶|測試商戶|測試試食|測試個案|請勿上架|\bQA\b)/i;

function isQaTestItem(text: string | null | undefined): boolean {
  return QA_TEST_RE.test(String(text || ""));
}

function getLatestPetLastMod(
  pet: { created_at?: string | null; lost_time?: string | null; timeline?: unknown },
  fallback: Date,
): Date {
  let latestMs = 0;
  const tryTs = (raw: unknown) => {
    if (!raw) return;
    const ms = Date.parse(String(raw));
    if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
  };
  tryTs(pet.created_at);
  if (Array.isArray(pet.timeline)) {
    for (const entry of pet.timeline) {
      if (entry && typeof entry === "object") {
        tryTs((entry as { time?: unknown }).time);
      }
    }
  }
  return latestMs > 0 ? new Date(latestMs) : fallback;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${BASE_URL}/breeds`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    ...PET_ENCYCLOPEDIA_CATEGORIES.map((c) => ({
      url: `${BASE_URL}/breeds/${c.key}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    })),
    { url: `${BASE_URL}/birds`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/golden-hours`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${BASE_URL}/reunited`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE_URL}/services`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    { url: `${BASE_URL}/adopt`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${BASE_URL}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE_URL}/coupons`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE_URL}/articles`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    { url: `${BASE_URL}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE_URL}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${BASE_URL}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
  ];

  const dynamicRoutes: MetadataRoute.Sitemap = [];

  try {
    const admin = supabaseAdmin();
    const [petsRes, placesRes, articlesRes] = await Promise.all([
      admin
        .from("pets")
        .select("id, pet_name, created_at, lost_time, timeline")
        .in("status", ["approved", "resolved", "reunited"])
        .order("created_at", { ascending: false })
        .limit(1000),
      admin
        .from("guide_places")
        .select("id, name, updated_at, created_at")
        .order("created_at", { ascending: false })
        .limit(1500),
      admin
        .from("pet_articles")
        .select("slug, title, published_at, updated_at")
        .eq("is_published", true)
        .order("published_at", { ascending: false })
        .limit(200),
    ]);

    for (const p of petsRes.data ?? []) {
      if (isQaTestItem(p.pet_name)) continue;
      dynamicRoutes.push({
        url: `${BASE_URL}/sos/${p.id}`,
        lastModified: getLatestPetLastMod(p, now),
        changeFrequency: "daily",
        priority: 0.75,
      });
    }

    for (const g of placesRes.data ?? []) {
      if (isQaTestItem(g.name)) continue;
      dynamicRoutes.push({
        url: `${BASE_URL}/guide/${g.id}`,
        lastModified: new Date(g.updated_at || g.created_at || now),
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    for (const a of articlesRes.data ?? []) {
      if (!a.slug || isQaTestItem(a.title)) continue;
      dynamicRoutes.push({
        url: `${BASE_URL}/articles/${encodeURIComponent(a.slug)}`,
        lastModified: new Date(a.updated_at || a.published_at || now),
        changeFrequency: "monthly",
        priority: 0.8,
      });
    }
  } catch {
    // Return static routes if DB query fails during build
  }

  return [...staticRoutes, ...dynamicRoutes];
}
