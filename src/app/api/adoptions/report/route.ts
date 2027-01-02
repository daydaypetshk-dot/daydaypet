export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import {
  ADOPTION_REPORT_REASON_LABELS,
  createAdoptionReport,
  notifyAdminAdoptionEvent,
  type AdoptionReportReason,
} from "@/lib/adoptions/meta";
import { getCanonicalSiteUrl } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

const VALID_REASONS = new Set<AdoptionReportReason>([
  "suspected_fake",
  "unclear_fee",
  "already_adopted",
  "other",
]);

/**
 * Public adoption listing report endpoint.
 * Intentionally collects NO personal data (no login, no name, no phone, no email).
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    adoptionId?: string;
    reason?: string;
    note?: string;
  } | null;

  const adoptionId = String(body?.adoptionId || "").trim();
  const reason = String(body?.reason || "").trim() as AdoptionReportReason;
  const note = String(body?.note || "").trim().slice(0, 300) || null;

  if (!adoptionId) {
    return NextResponse.json({ error: "缺少領養帖編號" }, { status: 400 });
  }
  if (!VALID_REASONS.has(reason)) {
    return NextResponse.json({ error: "請選擇舉報原因" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: row, error } = await admin
    .from("pet_adoptions")
    .select("id,pet_name,organization_name,status")
    .eq("id", adoptionId)
    .maybeSingle();

  if (error || !row) {
    return NextResponse.json({ error: "找不到該領養帖" }, { status: 404 });
  }

  const report = await createAdoptionReport({
    adoption_id: row.id,
    pet_name: row.pet_name || "未命名毛孩",
    organization_name: row.organization_name || null,
    reason,
    note,
  });

  const reasonLabel = ADOPTION_REPORT_REASON_LABELS[reason];
  const siteUrl = getCanonicalSiteUrl();
  const adminUrl = `${siteUrl}/admin/dashboard?tab=adoptions`;

  await notifyAdminAdoptionEvent({
    telegramText: [
      `🚩【領養帖用戶舉報】`,
      `毛孩：${row.pet_name || "未命名毛孩"}`,
      `來源機構：${row.organization_name || "未列明"}`,
      `舉報原因：${reasonLabel}`,
      note ? `補充說明：${note}` : "",
      `👉 後台查證／落架：${adminUrl}`,
    ]
      .filter(Boolean)
      .join("\n"),
    emailSubject: `日日寵 DayDayPet — 領養帖用戶舉報「${row.pet_name}」（${reasonLabel}）`,
    emailHeading: `收到領養帖用戶舉報：${row.pet_name}`,
    emailBodyLines: [
      `有用戶喺領養牆舉報以下領養刊登：`,
      `毛孩名稱：${row.pet_name}`,
      `來源機構：${row.organization_name || "未列明"}`,
      `舉報原因：${reasonLabel}`,
      ...(note ? [`補充說明：${note}`] : []),
      "請到後台領養審批頁查證；如屬實可直接落架並標記來源警示。",
    ],
    ctaLabel: "前往後台處理舉報",
    ctaPath: "/admin/dashboard?tab=adoptions",
  });

  return NextResponse.json({ ok: true, report });
}
