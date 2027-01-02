import { randomUUID } from "node:crypto";

import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

export const ADOPTION_POST_META_KEY = "adoption_post_meta_v1";
export const ADOPTION_SOURCE_ORGS_KEY = "adoption_source_orgs_v1";
export const ADOPTION_REPORTS_KEY = "adoption_reports_v1";

export type AdoptionFeeType = "free" | "paid";

export type AdoptionFeeItem = {
  item: string;
  amount: string;
};

export type AdoptionTakedownRecord = {
  taken_down_at: string;
  taken_down_by: string;
  reason: string;
  is_fake_adoption?: boolean;
};

export type AdoptionPostMeta = {
  source_url?: string | null;
  last_verified_at?: string | null;
  fee_type: AdoptionFeeType;
  fee_items: AdoptionFeeItem[];
  fee_note?: string | null;
  ingestion_source?: string | null;
  takedown_record?: AdoptionTakedownRecord | null;
};

export type AdoptionSourceOrgRecord = {
  org_key: string;
  org_name: string;
  verified: boolean;
  verified_at?: string | null;
  verified_by?: string | null;
  registration_info?: string | null;
  contact_email_confirmed?: string | null;
  fake_warning: boolean;
  fake_warning_reason?: string | null;
  fake_warning_at?: string | null;
  fake_warning_by?: string | null;
  updated_at: string;
};

export type AdoptionReportReason =
  | "suspected_fake"
  | "unclear_fee"
  | "already_adopted"
  | "other";

export const ADOPTION_REPORT_REASON_LABELS: Record<AdoptionReportReason, string> = {
  suspected_fake: "懷疑假領養",
  unclear_fee: "收費唔清",
  already_adopted: "動物已領養",
  other: "其他",
};

export type AdoptionReportRecord = {
  id: string;
  adoption_id: string;
  pet_name: string;
  organization_name: string | null;
  reason: AdoptionReportReason;
  reason_label: string;
  note: string | null;
  status: "open" | "resolved" | "dismissed";
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  resolution_note: string | null;
};

export function normalizeOrgKey(name: string | null | undefined): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "twclid",
  "igshid",
  "igsh",
  "mibextid",
  "mc_cid",
  "mc_eid",
  "si",
  "spm",
  "rdid",
  "share_url",
  "ref",
  "ref_src",
  "ref_url",
]);

export function normalizeAdoptionSocialUrl(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(m|mbasic|web)\./i, "www.").toLowerCase();
    const path = u.pathname.replace(/\/+$/, "");
    const keptEntries: Array<[string, string]> = [];
    u.searchParams.forEach((value, key) => {
      const kLower = key.trim().toLowerCase();
      if (!kLower || kLower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(kLower)) {
        return;
      }
      keptEntries.push([kLower, value.trim()]);
    });
    keptEntries.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
    const qs = keptEntries.length > 0 ? `?${new URLSearchParams(keptEntries).toString()}` : "";
    return `${host}${path}${qs}`.toLowerCase();
  } catch {
    return s.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  }
}

export function extractAdoptionFbPostToken(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const pfbid = s.match(/pfbid[0-9a-zA-Z]+/);
  if (pfbid) return pfbid[0].toLowerCase();
  const numMatch = s.match(
    /(?:permalink|posts|videos|photos)\/(\d{8,})|(?:story_fbid|fbid|multi_permalinks)=(\d{8,})/i,
  );
  if (numMatch) return (numMatch[1] || numMatch[2] || "").trim();
  return "";
}

/**
 * Only accept direct scontent image URLs for webhook adoption ingestion (consistent with SOS).
 */
export function sanitizeScontentImageUrl(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase();
    if (
      host.includes("scontent") &&
      (host.endsWith(".fbcdn.net") ||
        host.endsWith(".cdninstagram.com") ||
        host.endsWith(".fna.fbcdn.net"))
    ) {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeFeeItems(input: unknown): AdoptionFeeItem[] {
  if (!Array.isArray(input)) return [];
  const out: AdoptionFeeItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const item = String(rec.item ?? rec.name ?? rec.label ?? "").trim();
    const amount = String(rec.amount ?? rec.price ?? rec.cost ?? "").trim();
    if (item || amount) {
      out.push({ item, amount });
    }
  }
  return out;
}

export function validateAdoptionFeeForApproval(meta: Pick<AdoptionPostMeta, "fee_type" | "fee_items">): {
  ok: boolean;
  error?: string;
} {
  if (meta.fee_type !== "paid") return { ok: true };
  const validItems = (meta.fee_items || []).filter(
    (f) => String(f?.item || "").trim().length > 0 && String(f?.amount || "").trim().length > 0,
  );
  if (validItems.length === 0) {
    return {
      ok: false,
      error:
        "此領養帖標示為「收費」，但未填寫收費項目及金額（例如絕育費、檢查費、晶片費），未能批准上架。",
    };
  }
  return { ok: true };
}

async function readSettingJson<T>(key: string, fallback: T): Promise<T> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  const raw = data?.value;
  if (raw == null) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

async function writeSettingJson(key: string, value: unknown, description: string): Promise<void> {
  const admin = supabaseAdmin();
  const { error } = await admin.from("system_settings").upsert(
    {
      key,
      value: JSON.stringify(value),
      description,
    },
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);
}

export async function loadAdoptionPostMetaMap(): Promise<Record<string, AdoptionPostMeta>> {
  const raw = await readSettingJson<Record<string, AdoptionPostMeta>>(ADOPTION_POST_META_KEY, {});
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export async function saveAdoptionPostMetaMap(
  map: Record<string, AdoptionPostMeta>,
): Promise<void> {
  await writeSettingJson(
    ADOPTION_POST_META_KEY,
    map,
    "領養帖擴展資料（來源連結、最後覆查日期、領養費明細、落架紀錄）",
  );
}

export async function upsertAdoptionPostMeta(
  adoptionId: string,
  patch: Partial<AdoptionPostMeta>,
): Promise<AdoptionPostMeta> {
  const map = await loadAdoptionPostMetaMap();
  const existing: AdoptionPostMeta = map[adoptionId] ?? {
    fee_type: "free",
    fee_items: [],
  };
  const next: AdoptionPostMeta = {
    ...existing,
    ...patch,
    fee_type: patch.fee_type ?? existing.fee_type ?? "free",
    fee_items: patch.fee_items !== undefined ? patch.fee_items : existing.fee_items ?? [],
  };
  map[adoptionId] = next;
  await saveAdoptionPostMetaMap(map);
  return next;
}

export async function deleteAdoptionPostMeta(adoptionId: string): Promise<void> {
  const map = await loadAdoptionPostMetaMap();
  if (adoptionId in map) {
    delete map[adoptionId];
    await saveAdoptionPostMetaMap(map);
  }
}

export async function loadAdoptionSourceOrgs(): Promise<Record<string, AdoptionSourceOrgRecord>> {
  const raw = await readSettingJson<Record<string, AdoptionSourceOrgRecord>>(
    ADOPTION_SOURCE_ORGS_KEY,
    {},
  );
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export async function saveAdoptionSourceOrgs(
  map: Record<string, AdoptionSourceOrgRecord>,
): Promise<void> {
  await writeSettingJson(
    ADOPTION_SOURCE_ORGS_KEY,
    map,
    "領養來源機構驗證狀態與假領養警示紀錄",
  );
}

export async function upsertAdoptionSourceOrg(input: {
  org_name: string;
  verified?: boolean;
  verified_by?: string | null;
  registration_info?: string | null;
  contact_email_confirmed?: string | null;
  fake_warning?: boolean;
  fake_warning_reason?: string | null;
  fake_warning_by?: string | null;
}): Promise<AdoptionSourceOrgRecord> {
  const cleanName = String(input.org_name || "").trim();
  const orgKey = normalizeOrgKey(cleanName);
  if (!orgKey) throw new Error("缺少來源機構名稱");

  const map = await loadAdoptionSourceOrgs();
  const nowIso = new Date().toISOString();
  const cur = map[orgKey];

  const nextVerified = input.verified !== undefined ? input.verified : cur?.verified ?? false;
  const nextFakeWarning =
    input.fake_warning !== undefined ? input.fake_warning : cur?.fake_warning ?? false;

  const next: AdoptionSourceOrgRecord = {
    org_key: orgKey,
    org_name: cleanName || cur?.org_name || orgKey,
    verified: nextVerified,
    verified_at:
      input.verified === true
        ? nowIso
        : input.verified === false
          ? null
          : cur?.verified_at ?? null,
    verified_by:
      input.verified === true
        ? input.verified_by ?? cur?.verified_by ?? null
        : input.verified === false
          ? null
          : cur?.verified_by ?? null,
    registration_info:
      input.registration_info !== undefined
        ? input.registration_info
        : cur?.registration_info ?? null,
    contact_email_confirmed:
      input.contact_email_confirmed !== undefined
        ? input.contact_email_confirmed
        : cur?.contact_email_confirmed ?? null,
    fake_warning: nextFakeWarning,
    fake_warning_reason:
      input.fake_warning === true
        ? input.fake_warning_reason ?? cur?.fake_warning_reason ?? "曾被查證涉及假領養"
        : input.fake_warning === false
          ? null
          : cur?.fake_warning_reason ?? null,
    fake_warning_at:
      input.fake_warning === true
        ? nowIso
        : input.fake_warning === false
          ? null
          : cur?.fake_warning_at ?? null,
    fake_warning_by:
      input.fake_warning === true
        ? input.fake_warning_by ?? cur?.fake_warning_by ?? null
        : input.fake_warning === false
          ? null
          : cur?.fake_warning_by ?? null,
    updated_at: nowIso,
  };

  map[orgKey] = next;
  await saveAdoptionSourceOrgs(map);
  return next;
}

export async function loadAdoptionReports(): Promise<AdoptionReportRecord[]> {
  const raw = await readSettingJson<AdoptionReportRecord[]>(ADOPTION_REPORTS_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

export async function saveAdoptionReports(reports: AdoptionReportRecord[]): Promise<void> {
  await writeSettingJson(ADOPTION_REPORTS_KEY, reports, "領養帖用戶舉報紀錄");
}

export async function createAdoptionReport(input: {
  adoption_id: string;
  pet_name: string;
  organization_name: string | null;
  reason: AdoptionReportReason;
  note?: string | null;
}): Promise<AdoptionReportRecord> {
  const reports = await loadAdoptionReports();
  const record: AdoptionReportRecord = {
    id: randomUUID(),
    adoption_id: input.adoption_id,
    pet_name: input.pet_name,
    organization_name: input.organization_name,
    reason: input.reason,
    reason_label: ADOPTION_REPORT_REASON_LABELS[input.reason] || "其他",
    note: String(input.note || "").trim() || null,
    status: "open",
    created_at: new Date().toISOString(),
    resolved_at: null,
    resolved_by: null,
    resolution_note: null,
  };
  reports.unshift(record);
  await saveAdoptionReports(reports.slice(0, 500));
  return record;
}

export function getAdminNotificationEmail(): string {
  return String(
    process.env.ADMIN_NOTIFICATION_EMAIL ||
      process.env.ADMIN_ALERT_EMAIL ||
      process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
      "info@daydaypethk.com",
  ).trim();
}

export async function notifyAdminAdoptionEvent(input: {
  telegramText: string;
  emailSubject: string;
  emailHeading: string;
  emailBodyLines: string[];
  ctaLabel?: string;
  ctaPath?: string;
}): Promise<{ telegramOk: boolean; emailOk: boolean }> {
  const siteUrl = getCanonicalSiteUrl();
  const ctaUrl = `${siteUrl}${input.ctaPath || "/admin/dashboard?tab=adoptions"}`;
  const [tgRes, emailRes] = await Promise.all([
    sendAdminWhatsAppAlert(input.telegramText).catch(() => ({ ok: false as const, reason: "error" })),
    sendDayDayPetEmail({
      to: getAdminNotificationEmail(),
      subject: input.emailSubject,
      heading: input.emailHeading,
      bodyLines: input.emailBodyLines,
      ctaLabel: input.ctaLabel || "前往後台領養審批",
      ctaUrl,
    }).catch(() => ({ ok: false as const, reason: "error" })),
  ]);
  return { telegramOk: Boolean(tgRes?.ok), emailOk: Boolean(emailRes?.ok) };
}
