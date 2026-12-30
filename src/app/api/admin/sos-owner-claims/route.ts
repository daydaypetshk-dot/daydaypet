export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { createNotification } from "@/lib/notifications/server";
import {
  getClaimantRoleMeta,
  loadSosOwnerClaims,
  resolveClaimantRoleFromCaseType,
  saveSosOwnerClaims,
} from "@/lib/pets/owner-claims";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const claims = await loadSosOwnerClaims();
  const petIds = [...new Set(claims.map((c) => c.pet_id).filter(Boolean))];
  const admin = supabaseAdmin();

  const petMap = new Map<
    string,
    {
      id: string;
      pet_name: string;
      pet_type: string | null;
      breed: string | null;
      district: string | null;
      location: string | null;
      manual_address: string | null;
      image_url: string | null;
      status: string | null;
      user_id: string | null;
      case_type: string | null;
    }
  >();

  if (petIds.length > 0) {
    const { data: pets } = await admin
      .from("pets")
      .select("id,pet_name,pet_type,breed,district,location,manual_address,image_url,status,user_id,case_type")
      .in("id", petIds);
    for (const p of pets ?? []) {
      petMap.set(p.id, p);
    }
  }

  const enriched = claims.map((c) => {
    const pet = petMap.get(c.pet_id) ?? null;
    const role = c.claimant_role || resolveClaimantRoleFromCaseType(pet?.case_type);
    return {
      ...c,
      claimant_role: role,
      claimant_role_label: getClaimantRoleMeta(role).label,
      pet,
    };
  });

  // Pending first, then newest updated
  enriched.sort((a, b) => {
    const rank = (s: string) => (s === "pending" ? 0 : s === "rejected" ? 1 : 2);
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at);
  });

  return NextResponse.json({ ok: true, claims: enriched });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    action?: "approve" | "reject" | "unbind";
    claimId?: string;
    reason?: string;
  } | null;

  const action = body?.action;
  const claimId = String(body?.claimId || "").trim();
  const reason = String(body?.reason || "").trim();

  if (!claimId || (action !== "approve" && action !== "reject" && action !== "unbind")) {
    return NextResponse.json({ error: "參數不正確" }, { status: 400 });
  }

  if (action === "reject" && !reason) {
    return NextResponse.json({ error: "拒絕認領必須填寫原因" }, { status: 400 });
  }

  if (action === "unbind" && !reason) {
    return NextResponse.json({ error: "取消綁定必須填寫原因" }, { status: 400 });
  }

  const claims = await loadSosOwnerClaims();
  const idx = claims.findIndex((c) => c.id === claimId);
  if (idx === -1) {
    return NextResponse.json({ error: "搵唔到該筆認領申請" }, { status: 404 });
  }

  const claim = claims[idx];
  const admin = supabaseAdmin();
  const { data: pet } = await admin
    .from("pets")
    .select("id,pet_name,breed,district,user_id")
    .eq("id", claim.pet_id)
    .maybeSingle();

  const nowIso = new Date().toISOString();
  const reviewer = guard.user.email || guard.user.id || "admin";
  const siteUrl = getCanonicalSiteUrl();
  const caseUrl = `${siteUrl}/sos/${encodeURIComponent(claim.pet_id)}`;
  const petLabel = pet?.pet_name || "尋寵個案";

  const recipientEmail =
    claim.applicant_email || (await resolveUserEmailById(claim.user_id)) || "";

  if (action === "approve") {
    if (!pet) {
      return NextResponse.json({ error: "對應嘅尋寵個案已經唔存在" }, { status: 404 });
    }

    const { error: bindErr } = await admin
      .from("pets")
      .update({ user_id: claim.user_id })
      .eq("id", claim.pet_id);

    if (bindErr) {
      return NextResponse.json({ error: `綁定主人帳戶失敗：${bindErr.message}` }, { status: 500 });
    }

    claims[idx] = {
      ...claim,
      status: "approved",
      admin_note: reason || "已核實並綁定主人帳戶",
      updated_at: nowIso,
      reviewed_at: nowIso,
      reviewed_by: reviewer,
    };
    await saveSosOwnerClaims(claims);

    try {
      await createNotification({
        userId: claim.user_id,
        petId: claim.pet_id,
        title: `✅ 你已成功認領「${petLabel}」個案`,
        content: "個案已經綁定落你嘅帳戶，而家你可以喺「我的尋寵報料」編輯資料、補充目擊線索或標記已尋回結案。",
      });
    } catch {
      // Non-blocking
    }

    if (recipientEmail) {
      await sendDayDayPetEmail({
        to: recipientEmail,
        subject: `✅ 你已成功認領「${petLabel}」尋寵個案｜日日寵 DayDayPet`,
        heading: "✅ 尋寵個案主人認領已通過",
        bodyLines: [
          `你好 ${claim.applicant_name}，`,
          `你認領尋寵個案「${petLabel}」嘅申請已經審批通過，個案現已綁定落你嘅日日寵帳戶。`,
          "登入後你可以隨時編輯毛孩資料、補充最新目擊線索，或於毛孩平安回家後一按標記「已尋回」結案。",
        ],
        ctaLabel: "查看尋寵個案",
        ctaUrl: caseUrl,
      });
    }

    return NextResponse.json({ ok: true, claim: claims[idx] });
  }

  if (action === "unbind") {
    if (pet && (!pet.user_id || pet.user_id === claim.user_id)) {
      const { error: unbindErr } = await admin
        .from("pets")
        .update({ user_id: null })
        .eq("id", claim.pet_id);
      if (unbindErr) {
        return NextResponse.json({ error: `取消綁定失敗：${unbindErr.message}` }, { status: 500 });
      }
    }

    const prevHistory = Array.isArray(claim.unbind_history) ? claim.unbind_history : [];
    claims[idx] = {
      ...claim,
      status: "unbound",
      admin_note: reason,
      updated_at: nowIso,
      unbound_at: nowIso,
      unbound_by: reviewer,
      unbound_reason: reason,
      unbind_history: [
        ...prevHistory,
        {
          unbound_at: nowIso,
          unbound_by: reviewer,
          reason,
        },
      ],
    };
    await saveSosOwnerClaims(claims);

    try {
      await createNotification({
        userId: claim.user_id,
        petId: claim.pet_id,
        title: `🔓「${petLabel}」個案綁定已取消`,
        content: `管理員已取消此個案與你帳戶的綁定。原因：${reason}`,
      });
    } catch {
      // Non-blocking
    }

    return NextResponse.json({ ok: true, claim: claims[idx] });
  }

  // Reject flow
  claims[idx] = {
    ...claim,
    status: "rejected",
    admin_note: reason,
    updated_at: nowIso,
    reviewed_at: nowIso,
    reviewed_by: reviewer,
  };
  await saveSosOwnerClaims(claims);

  try {
    await createNotification({
      userId: claim.user_id,
      petId: claim.pet_id,
      title: `⚠️「${petLabel}」主人認領申請未通過`,
      content: `原因：${reason}。如欲補充證明資料，請打開個案頁面按「補資料申訴」重新提交。`,
    });
  } catch {
    // Non-blocking
  }

  if (recipientEmail) {
    await sendDayDayPetEmail({
      to: recipientEmail,
      subject: `⚠️「${petLabel}」尋寵個案主人認領結果通知｜日日寵 DayDayPet`,
      heading: "⚠️ 尋寵個案主人認領未通過",
      bodyLines: [
        `你好 ${claim.applicant_name}，`,
        `你認領尋寵個案「${petLabel}」嘅申請暫時未能通過。`,
        `未通過原因：${reason}`,
        "如果你可以補充更清晰嘅合照、原帖截圖或核實資料，請打開以下個案頁面按「📝 補資料申訴」重新提交，我哋會盡快重審。",
      ],
      ctaLabel: "前往個案補充資料申訴",
      ctaUrl: caseUrl,
    });
  }

  return NextResponse.json({ ok: true, claim: claims[idx] });
}
