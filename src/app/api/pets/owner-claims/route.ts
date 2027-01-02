export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl } from "@/lib/email/resend";
import {
  isFoundOrSpottedCase,
  type SosClaimantRole,
} from "@/lib/pets/claimant-role";
import {
  getClaimantRoleMeta,
  loadSosOwnerClaims,
  resolveClaimantRoleFromCaseType,
  saveSosOwnerClaims,
  sendAdminTelegramNotice,
  type SosOwnerClaimRecord,
} from "@/lib/pets/owner-claims";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function getAuthenticatedUser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  const cookieStore = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {
        // Read-only in route handlers
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

function sanitizeImageUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) return raw;
  return null;
}

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "請先登入帳戶" }, { status: 401 });
  }

  const petId = new URL(req.url).searchParams.get("petId")?.trim() || "";
  const all = await loadSosOwnerClaims();
  const mine = all.filter((c) => c.user_id === user.id && (!petId || c.pet_id === petId));
  mine.sort((a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at));
  return NextResponse.json({ ok: true, claims: mine });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "請先登入帳戶先可以認領尋寵個案" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    petId?: string;
    contactPhone?: string;
    proofNote?: string;
    proofImageUrl?: string | null;
    claimantRole?: SosClaimantRole;
  } | null;

  const petId = String(body?.petId || "").trim();
  const contactPhone = String(body?.contactPhone || "").trim();
  const proofNote = String(body?.proofNote || "").trim();
  const proofImageUrl = sanitizeImageUrl(body?.proofImageUrl);
  const requestedRole =
    body?.claimantRole === "owner" ||
    body?.claimantRole === "finder" ||
    body?.claimantRole === "witness"
      ? body.claimantRole
      : null;

  if (!petId) {
    return NextResponse.json({ error: "缺少尋寵個案編號" }, { status: 400 });
  }

  const digits = contactPhone.replace(/\D/g, "");
  if (digits.length < 8) {
    return NextResponse.json({ error: "請填寫有效聯絡電話（至少 8 位數字）" }, { status: 400 });
  }

  if (!proofNote && !proofImageUrl) {
    return NextResponse.json(
      { error: "請提供簡單證明（例如與毛孩合照／原帖截圖，或文字說明毛孩特徵）" },
      { status: 400 },
    );
  }

  const admin = supabaseAdmin();
  const { data: pet, error: petErr } = await admin
    .from("pets")
    .select("id,pet_name,pet_type,breed,district,user_id,status,case_type")
    .eq("id", petId)
    .maybeSingle();

  if (petErr || !pet) {
    return NextResponse.json({ error: "搵唔到呢宗尋寵個案" }, { status: 404 });
  }

  const foundOrSpotted = isFoundOrSpottedCase(pet.case_type);
  const claimantRole: SosClaimantRole =
    requestedRole === "owner"
      ? "owner"
      : requestedRole && foundOrSpotted
        ? requestedRole
        : resolveClaimantRoleFromCaseType(pet.case_type);
  const roleMeta = getClaimantRoleMeta(claimantRole);

  // On found/spotted cases, the true owner can always submit an owner claim even if the reporter has a user_id.
  const isOwnerClaimOnFoundCase = foundOrSpotted && claimantRole === "owner";
  if (pet.user_id && !isOwnerClaimOnFoundCase) {
    return NextResponse.json({ error: "此個案已綁定帳戶，無需重複認領管理權" }, { status: 409 });
  }

  const all = await loadSosOwnerClaims();
  const existingPending = all.find(
    (c) => c.pet_id === petId && c.user_id === user.id && c.status === "pending",
  );
  if (existingPending) {
    return NextResponse.json(
      { error: "你已經提交咗呢宗個案嘅認領申請，正等待管理員審批" },
      { status: 409 },
    );
  }

  const nowIso = new Date().toISOString();
  const applicantName =
    String(
      (user.user_metadata as { full_name?: string; name?: string } | null)?.full_name ||
        (user.user_metadata as { full_name?: string; name?: string } | null)?.name ||
        "",
    ).trim() || (user.email ? user.email.split("@")[0] : "日日寵會員");

  const record: SosOwnerClaimRecord = {
    id: randomUUID(),
    pet_id: petId,
    user_id: user.id,
    claimant_role: claimantRole,
    applicant_email: String(user.email || "").trim().toLowerCase(),
    applicant_name: applicantName,
    contact_phone: contactPhone,
    proof_note: proofNote || "已上載證明相片",
    proof_image_url: proofImageUrl,
    status: "pending",
    admin_note: null,
    appeal_count: 0,
    appeal_history: [],
    created_at: nowIso,
    updated_at: nowIso,
    reviewed_at: null,
    reviewed_by: null,
  };

  all.unshift(record);
  await saveSosOwnerClaims(all);

  const siteUrl = getCanonicalSiteUrl();
  const caseUrl = `${siteUrl}/sos/${encodeURIComponent(pet.id)}`;
  const adminUrl = `${siteUrl}/admin/dashboard?tab=sos-claims`;
  const speciesMap: Record<string, string> = {
    cat: "貓",
    dog: "狗",
    bird: "雀鳥",
    other: "其他小動物",
  };
  const speciesLabel = speciesMap[String(pet.pet_type || "").toLowerCase()] || "毛孩";
  const speciesBreedLabel = [speciesLabel, pet.breed].filter(Boolean).join("／");
  const contactSummary = [
    contactPhone ? `電話 ${contactPhone}` : "",
    record.applicant_email ? `電郵 ${record.applicant_email}` : "",
  ]
    .filter(Boolean)
    .join("｜");

  const telegramResult = await sendAdminTelegramNotice(
    [
      `🙋【新 SOS 個案認領申請（${roleMeta.label}）】`,
      `個案名稱：${pet.pet_name || "未命名毛孩"}`,
      `物種／品種：${speciesBreedLabel}`,
      `地區：${pet.district || "未列明地區"}`,
      `認領人：${applicantName}（${roleMeta.label}）`,
      `聯絡方法：${contactSummary || "未提供"}`,
      `證明說明：${record.proof_note.slice(0, 120)}`,
      proofImageUrl ? "📎 已附證明相片／截圖" : "",
      `🔗 個案頁：${caseUrl}`,
      `🛠️ 後台認領審批：${adminUrl}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  return NextResponse.json({
    ok: true,
    claim: record,
    telegramNotified: telegramResult.ok,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "請先登入帳戶" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    claimId?: string;
    appealNote?: string;
    proofImageUrl?: string | null;
    contactPhone?: string;
  } | null;

  const claimId = String(body?.claimId || "").trim();
  const appealNote = String(body?.appealNote || "").trim();
  const proofImageUrl = sanitizeImageUrl(body?.proofImageUrl);
  const contactPhone = String(body?.contactPhone || "").trim();

  if (!claimId) {
    return NextResponse.json({ error: "缺少認領申請編號" }, { status: 400 });
  }
  if (!appealNote && !proofImageUrl) {
    return NextResponse.json({ error: "請補充說明或上載新證明相片再提交申訴" }, { status: 400 });
  }

  const all = await loadSosOwnerClaims();
  const idx = all.findIndex((c) => c.id === claimId && c.user_id === user.id);
  if (idx === -1) {
    return NextResponse.json({ error: "搵唔到你嘅認領申請紀錄" }, { status: 404 });
  }

  const current = all[idx];
  if (current.status !== "rejected") {
    return NextResponse.json({ error: "只有未通過嘅申請先可以提交申訴" }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const updated: SosOwnerClaimRecord = {
    ...current,
    contact_phone: contactPhone || current.contact_phone,
    proof_note: appealNote ? `${current.proof_note}\n\n【補交申訴資料】${appealNote}` : current.proof_note,
    proof_image_url: proofImageUrl || current.proof_image_url,
    status: "pending",
    admin_note: null,
    appeal_count: (current.appeal_count || 0) + 1,
    appeal_history: [
      ...(current.appeal_history || []),
      {
        submitted_at: nowIso,
        note: appealNote || "已補交新證明相片",
        proof_image_url: proofImageUrl,
        previous_rejection: current.admin_note,
      },
    ],
    updated_at: nowIso,
    reviewed_at: null,
    reviewed_by: null,
  };

  all[idx] = updated;
  await saveSosOwnerClaims(all);

  const siteUrl = getCanonicalSiteUrl();
  const adminUrl = `${siteUrl}/admin/dashboard?tab=sos-claims`;
  await sendAdminTelegramNotice(
    [
      "📝【SOS 主人認領申訴・重審】",
      `申請人：${updated.applicant_name}（${updated.applicant_email || "未提供電郵"}）`,
      `聯絡電話：${updated.contact_phone}`,
      `補交資料：${(appealNote || "已補交新證明相片").slice(0, 140)}`,
      `👉 後台審批：${adminUrl}`,
    ].join("\n"),
  );

  return NextResponse.json({ ok: true, claim: updated });
}
