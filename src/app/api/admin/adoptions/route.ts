export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import {
  deleteAdoptionPostMeta,
  loadAdoptionPostMetaMap,
  loadAdoptionReports,
  loadAdoptionSourceOrgs,
  normalizeOrgKey,
  sanitizeFeeItems,
  saveAdoptionReports,
  upsertAdoptionPostMeta,
  upsertAdoptionSourceOrg,
  validateAdoptionFeeForApproval,
  type AdoptionFeeType,
} from "@/lib/adoptions/meta";
import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

function sanitizeHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const [rowsRes, metaMap, sourceOrgsMap, reports] = await Promise.all([
    admin.from("pet_adoptions").select("*").order("created_at", { ascending: false }).limit(300),
    loadAdoptionPostMetaMap(),
    loadAdoptionSourceOrgs(),
    loadAdoptionReports(),
  ]);

  if (rowsRes.error) {
    if (rowsRes.error.message.includes("pet_adoptions") || rowsRes.error.code === "42P01") {
      return NextResponse.json({
        ok: true,
        migrationPending: true,
        items: [],
        sourceOrgs: [],
        reports: [],
        pendingCount: 0,
        openReportCount: 0,
      });
    }
    return NextResponse.json({ error: rowsRes.error.message }, { status: 500 });
  }

  const enrichedItems: AdoptionRow[] = ((rowsRes.data ?? []) as AdoptionRow[]).map((row) => {
    const meta = metaMap[row.id];
    const orgKey = normalizeOrgKey(row.organization_name);
    const org = orgKey ? sourceOrgsMap[orgKey] : undefined;
    return {
      ...row,
      source_url: meta?.source_url || row.external_apply_url || null,
      last_verified_at: meta?.last_verified_at || row.updated_at || row.created_at,
      fee_type: meta?.fee_type || "free",
      fee_items: Array.isArray(meta?.fee_items) ? meta.fee_items : [],
      fee_note: meta?.fee_note || null,
      ingestion_source: meta?.ingestion_source || null,
      source_org_verified: Boolean(org?.verified),
      source_org_fake_warning: Boolean(org?.fake_warning),
      source_org_fake_warning_reason: org?.fake_warning ? org.fake_warning_reason || null : null,
      takedown_record: meta?.takedown_record || null,
    };
  });

  const pendingCount = enrichedItems.filter((i) => i.status === "pending").length;
  const openReportCount = reports.filter((r) => r.status === "open").length;

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: enrichedItems,
    sourceOrgs: Object.values(sourceOrgsMap).sort((a, b) => a.org_name.localeCompare(b.org_name, "zh-HK")),
    reports,
    pendingCount,
    openReportCount,
  });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const pet_name = String(body.pet_name ?? "").trim();
  if (!pet_name) return NextResponse.json({ error: "請填寫毛孩名字" }, { status: 400 });

  const fee_type: AdoptionFeeType = body.fee_type === "paid" ? "paid" : "free";
  const fee_items = sanitizeFeeItems(body.fee_items);
  const fee_note = String(body.fee_note ?? "").trim() || null;
  const feeCheck = validateAdoptionFeeForApproval({ fee_type, fee_items });
  if (!feeCheck.ok) {
    return NextResponse.json({ error: feeCheck.error }, { status: 400 });
  }

  const image_url = sanitizeHttpUrl(body.image_url);
  const external_apply_url = sanitizeHttpUrl(body.external_apply_url);
  const source_url = sanitizeHttpUrl(body.source_url) || external_apply_url;
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .insert({
      user_id: guard.user.id,
      source_type: body.source_type === "community" ? "community" : "organization",
      status: "approved",
      pet_name,
      species: ["cat", "dog", "rabbit", "bird", "other"].includes(String(body.species))
        ? String(body.species)
        : "cat",
      breed: String(body.breed ?? "").trim() || null,
      gender: ["male", "female", "unknown"].includes(String(body.gender))
        ? String(body.gender)
        : "unknown",
      age_text: String(body.age_text ?? "").trim() || null,
      district: String(body.district ?? "全港").trim() || "全港",
      neutered: Boolean(body.neutered),
      vaccinated: Boolean(body.vaccinated),
      microchipped: Boolean(body.microchipped),
      organization_name: String(body.organization_name ?? "").trim() || null,
      external_apply_url,
      contact_info: String(body.contact_info ?? "").trim() || null,
      story: String(body.story ?? "").trim(),
      image_url,
      image_urls: image_url ? [image_url] : [],
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await upsertAdoptionPostMeta((data as AdoptionRow).id, {
    source_url,
    last_verified_at: new Date().toISOString(),
    fee_type,
    fee_items,
    fee_note,
    ingestion_source: "admin",
  });

  return NextResponse.json({ ok: true, item: data });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const action = String(body.action || "").trim();
  const reviewerLabel = guard.user.email || guard.user.id;

  // Action 1: Manage source organization verification & fake warning
  if (action === "update_source_org") {
    const orgName = String(body.org_name || "").trim();
    if (!orgName) return NextResponse.json({ error: "請填寫來源機構名稱" }, { status: 400 });
    const record = await upsertAdoptionSourceOrg({
      org_name: orgName,
      verified: typeof body.verified === "boolean" ? body.verified : undefined,
      verified_by: reviewerLabel,
      registration_info:
        body.registration_info !== undefined ? String(body.registration_info || "").trim() || null : undefined,
      contact_email_confirmed:
        body.contact_email_confirmed !== undefined
          ? String(body.contact_email_confirmed || "").trim() || null
          : undefined,
      fake_warning: typeof body.fake_warning === "boolean" ? body.fake_warning : undefined,
      fake_warning_reason:
        body.fake_warning_reason !== undefined
          ? String(body.fake_warning_reason || "").trim() || null
          : undefined,
      fake_warning_by: reviewerLabel,
    });
    return NextResponse.json({ ok: true, sourceOrg: record });
  }

  // Action 2: Resolve or dismiss a user report
  if (action === "resolve_report") {
    const reportId = String(body.report_id || "").trim();
    const nextStatus = body.report_status === "dismissed" ? "dismissed" : "resolved";
    const resolutionNote = String(body.resolution_note || "").trim() || null;
    if (!reportId) return NextResponse.json({ error: "缺少舉報編號" }, { status: 400 });

    const reports = await loadAdoptionReports();
    const idx = reports.findIndex((r) => r.id === reportId);
    if (idx === -1) return NextResponse.json({ error: "找不到該舉報紀錄" }, { status: 404 });

    reports[idx] = {
      ...reports[idx],
      status: nextStatus,
      resolved_at: new Date().toISOString(),
      resolved_by: reviewerLabel,
      resolution_note: resolutionNote,
    };
    await saveAdoptionReports(reports);
    return NextResponse.json({ ok: true, report: reports[idx] });
  }

  // Default: Update adoption listing / approve / reject / takedown
  const id = String(body.id || "").trim();
  const status = body.status !== undefined ? String(body.status || "").trim() : undefined;
  const adminNote = body.admin_note !== undefined ? String(body.admin_note).trim() : undefined;
  if (!id) return NextResponse.json({ error: "缺少領養帖編號" }, { status: 400 });
  if (status !== undefined && !["pending", "approved", "adopted", "rejected"].includes(status)) {
    return NextResponse.json({ error: "狀態無效" }, { status: 400 });
  }
  if (status === "rejected" && !adminNote) {
    return NextResponse.json({ error: "未通過／落架前必須選擇或填寫原因" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const [{ data: existingRow, error: fetchErr }, metaMap] = await Promise.all([
    admin.from("pet_adoptions").select("*").eq("id", id).maybeSingle(),
    loadAdoptionPostMetaMap(),
  ]);
  if (fetchErr || !existingRow) {
    return NextResponse.json({ error: "找不到該領養帖" }, { status: 404 });
  }

  const currentMeta = metaMap[id] ?? { fee_type: "free" as const, fee_items: [] };
  const nextFeeType: AdoptionFeeType =
    body.fee_type === "paid" || body.fee_type === "free"
      ? body.fee_type
      : currentMeta.fee_type || "free";
  const nextFeeItems =
    body.fee_items !== undefined ? sanitizeFeeItems(body.fee_items) : currentMeta.fee_items || [];
  const nextFeeNote =
    body.fee_note !== undefined ? String(body.fee_note || "").trim() || null : currentMeta.fee_note || null;

  // Hard gate: Paid adoption posts MUST have itemized fees before approval
  if (status === "approved") {
    const feeCheck = validateAdoptionFeeForApproval({
      fee_type: nextFeeType,
      fee_items: nextFeeItems,
    });
    if (!feeCheck.ok) {
      return NextResponse.json({ error: feeCheck.error }, { status: 400 });
    }
  }

  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (adminNote !== undefined) updates.admin_note = adminNote || null;
  if (typeof body.pet_name === "string" && body.pet_name.trim()) updates.pet_name = body.pet_name.trim();
  if (typeof body.breed === "string") updates.breed = body.breed.trim() || null;
  if (typeof body.age_text === "string") updates.age_text = body.age_text.trim() || null;
  if (typeof body.district === "string" && body.district.trim()) updates.district = body.district.trim();
  if (typeof body.organization_name === "string") {
    updates.organization_name = body.organization_name.trim() || null;
  }
  if (typeof body.contact_info === "string") updates.contact_info = body.contact_info.trim() || null;
  if (typeof body.story === "string" && body.story.trim()) updates.story = body.story.trim();
  if (body.external_apply_url !== undefined) {
    updates.external_apply_url = sanitizeHttpUrl(body.external_apply_url);
  }
  if (body.image_url !== undefined) {
    const img = sanitizeHttpUrl(body.image_url);
    updates.image_url = img;
    if (img) updates.image_urls = [img];
  }

  const hasMetaUpdate =
    body.fee_type !== undefined ||
    body.fee_items !== undefined ||
    body.fee_note !== undefined ||
    body.source_url !== undefined ||
    body.last_verified_at !== undefined ||
    status === "approved" ||
    status === "adopted" ||
    status === "rejected";

  if (Object.keys(updates).length === 0 && !hasMetaUpdate) {
    return NextResponse.json({ error: "沒有需要更新的欄位" }, { status: 400 });
  }

  let updatedRow = existingRow as AdoptionRow;
  if (Object.keys(updates).length > 0) {
    const { data, error } = await admin
      .from("pet_adoptions")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    updatedRow = data as AdoptionRow;
  }

  const nowIso = new Date().toISOString();
  const isFakeAdoption =
    body.mark_source_fake === true ||
    (status === "rejected" && Boolean(adminNote && /假領養/.test(adminNote)));

  const updatedMeta = await upsertAdoptionPostMeta(id, {
    ...(body.source_url !== undefined ? { source_url: sanitizeHttpUrl(body.source_url) } : {}),
    ...(body.last_verified_at !== undefined
      ? { last_verified_at: String(body.last_verified_at || "").trim() || nowIso }
      : status === "approved" || status === "adopted"
        ? { last_verified_at: nowIso }
        : {}),
    fee_type: nextFeeType,
    fee_items: nextFeeItems,
    fee_note: nextFeeNote,
    ...(status === "rejected"
      ? {
          takedown_record: {
            taken_down_at: nowIso,
            taken_down_by: reviewerLabel,
            reason: adminNote || "未通過審批",
            is_fake_adoption: isFakeAdoption,
          },
        }
      : {}),
  });

  // If taken down due to verified fake adoption, flag source org with warning
  let sourceOrgFlagged = false;
  if (isFakeAdoption && updatedRow.organization_name) {
    await upsertAdoptionSourceOrg({
      org_name: updatedRow.organization_name,
      fake_warning: true,
      fake_warning_reason: adminNote || "查證屬假領養而落架",
      fake_warning_by: reviewerLabel,
    });
    sourceOrgFlagged = true;
  }

  // If taken down from an open report, mark matching open reports as resolved
  if (status === "rejected") {
    const reports = await loadAdoptionReports();
    let changed = false;
    for (let i = 0; i < reports.length; i += 1) {
      if (reports[i].adoption_id === id && reports[i].status === "open") {
        reports[i] = {
          ...reports[i],
          status: "resolved",
          resolved_at: nowIso,
          resolved_by: reviewerLabel,
          resolution_note: `已落架：${adminNote || ""}`,
        };
        changed = true;
      }
    }
    if (changed) await saveAdoptionReports(reports);
  }

  let emailNotified = false;
  if (status === "rejected" && updatedRow.user_id) {
    const recipient = await resolveUserEmailById(updatedRow.user_id);
    if (recipient) {
      const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailRes = await sendDayDayPetEmail({
        to: recipient,
        subject: `【日日寵 DayDayPet】你嘅領養帖「${updatedRow.pet_name || "待領養毛孩"}」未能通過審批／已落架`,
        heading: `領養帖「${updatedRow.pet_name || "待領養毛孩"}」未通過／已落架`,
        bodyLines: [
          `你好，你喺日日寵提交嘅領養帖「${updatedRow.pet_name || "待領養毛孩"}」暫時未能上架或已落架。`,
          `原因：${adminNote}`,
          "你可以按照以上提示補充或修正資料後，重新提交審批。",
        ],
        ctaLabel: "前往寵物領養牆",
        ctaUrl: `${siteUrl}/adopt`,
      });
      emailNotified = emailRes.ok;
    }
  }

  return NextResponse.json({
    ok: true,
    item: { ...updatedRow, ...updatedMeta },
    emailNotified,
    sourceOrgFlagged,
  });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("pet_adoptions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await deleteAdoptionPostMeta(id);
  const reports = await loadAdoptionReports();
  const filteredReports = reports.filter((r) => r.adoption_id !== id);
  if (filteredReports.length !== reports.length) {
    await saveAdoptionReports(filteredReports);
  }

  return NextResponse.json({ ok: true });
}
