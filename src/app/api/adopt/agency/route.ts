export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

export const ADOPTION_AGENCIES_KEY = "adoption_agencies_v1";

export type AdoptionAgencyRecord = {
  id: string;
  user_id: string;
  user_email: string;
  org_name: string;
  contact_name: string;
  contact_phone: string;
  website_url?: string | null;
  note: string;
  status: "pending" | "approved" | "rejected";
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
};

export async function loadAdoptionAgencies(): Promise<AdoptionAgencyRecord[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", ADOPTION_AGENCIES_KEY)
    .maybeSingle();
  const val = data?.value;
  if (Array.isArray(val)) return val as AdoptionAgencyRecord[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as AdoptionAgencyRecord[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function saveAdoptionAgencies(list: AdoptionAgencyRecord[]) {
  const admin = supabaseAdmin();
  const { error } = await admin
    .from("system_settings")
    .upsert({ key: ADOPTION_AGENCIES_KEY, value: list }, { onConflict: "key" });
  return error;
}

async function resolveUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data } = await supabaseAdmin().auth.getUser(token).catch(() => ({ data: { user: null } }));
  return data?.user ?? null;
}

export async function GET(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員帳號" }, { status: 401 });

  const role = await getUserRoleServer(user.id, user.email);
  const isAdmin = role === "admin";
  const agencies = await loadAdoptionAgencies();
  const mine = agencies.find(
    (a) =>
      a.user_id === user.id ||
      (user.email && a.user_email.toLowerCase() === user.email.toLowerCase()),
  );

  return NextResponse.json(
    {
      ok: true,
      isAdmin,
      agencyStatus: mine?.status ?? "none",
      agency: mine ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員帳號，再申請成為認證領養機構。" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const orgName = String(body?.org_name ?? "").trim();
  const contactName = String(body?.contact_name ?? "").trim();
  const contactPhone = String(body?.contact_phone ?? "").trim();
  const websiteUrl = String(body?.website_url ?? "").trim() || null;
  const note = String(body?.note ?? "").trim();

  if (!orgName || !contactName || !contactPhone) {
    return NextResponse.json({ error: "請填寫機構名稱、聯絡人姓名及聯絡電話。" }, { status: 400 });
  }

  const agencies = await loadAdoptionAgencies();
  const existingIdx = agencies.findIndex((a) => a.user_id === user.id);
  const record: AdoptionAgencyRecord = {
    id: existingIdx >= 0 ? agencies[existingIdx].id : crypto.randomUUID(),
    user_id: user.id,
    user_email: String(user.email || "").toLowerCase(),
    org_name: orgName.slice(0, 100),
    contact_name: contactName.slice(0, 80),
    contact_phone: contactPhone.slice(0, 60),
    website_url: websiteUrl,
    note: note.slice(0, 600),
    status: "pending",
    admin_note: null,
    created_at: new Date().toISOString(),
  };

  const next =
    existingIdx >= 0
      ? agencies.map((a, i) => (i === existingIdx ? record : a))
      : [record, ...agencies];
  await saveAdoptionAgencies(next);

  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  void sendAdminWhatsAppAlert(
    `【日日寵領養機構申請】\n機構：${orgName}\n聯絡人：${contactName}（${contactPhone} / ${user.email || ""}）\n🛠️ 後台批核：${siteUrl}/admin/dashboard?tab=adoptions`,
  ).catch(() => {});

  return NextResponse.json({ ok: true, agency: record });
}
