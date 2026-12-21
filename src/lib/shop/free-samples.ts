import { supabaseAdmin } from "@/lib/supabase/admin";

export type FreeSampleMeta = {
  quota: number | null;
  expires_at: string | null;
};

export type FreeSampleClaim = {
  id: string;
  product_id: string;
  place_id: string;
  product_title: string;
  place_name: string;
  user_id: string;
  user_email: string;
  user_name: string;
  claim_code: string;
  claimed_at: string;
};

const META_KEY = "free_sample_meta_v1";
const CLAIMS_KEY = "free_sample_claims_v1";

export async function loadFreeSampleMetaMap(): Promise<Record<string, FreeSampleMeta>> {
  const admin = supabaseAdmin();
  const { data } = await admin.from("system_settings").select("value").eq("key", META_KEY).maybeSingle();
  const val = data?.value;
  if (val && typeof val === "object" && !Array.isArray(val)) return val as Record<string, FreeSampleMeta>;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return {};
}

export async function saveFreeSampleMeta(productId: string, meta: FreeSampleMeta) {
  const map = await loadFreeSampleMetaMap();
  map[productId] = meta;
  const admin = supabaseAdmin();
  await admin.from("system_settings").upsert({ key: META_KEY, value: map }, { onConflict: "key" });
}

export async function loadFreeSampleClaims(): Promise<FreeSampleClaim[]> {
  const admin = supabaseAdmin();
  const { data } = await admin.from("system_settings").select("value").eq("key", CLAIMS_KEY).maybeSingle();
  const val = data?.value;
  if (Array.isArray(val)) return val as FreeSampleClaim[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as FreeSampleClaim[]) : [];
    } catch {}
  }
  return [];
}

export async function saveFreeSampleClaims(list: FreeSampleClaim[]) {
  const admin = supabaseAdmin();
  await admin.from("system_settings").upsert({ key: CLAIMS_KEY, value: list }, { onConflict: "key" });
}
