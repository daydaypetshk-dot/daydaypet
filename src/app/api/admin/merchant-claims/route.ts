export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function resolveOrCreateUserIdByEmail(
  admin: ReturnType<typeof supabaseAdmin>,
  email: string,
  name: string,
  phone: string,
): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: normalized,
    email_confirm: true,
    user_metadata: { full_name: name, phone, source: "merchant_claim_admin_edit" },
  });
  if (!createErr && created?.user?.id) return created.user.id;

  for (let page = 1; page <= 5; page++) {
    const { data: listData, error: listErr } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (listErr || !listData?.users?.length) break;
    const found = listData.users.find((u) => (u.email || "").trim().toLowerCase() === normalized);
    if (found?.id) return found.id;
    if (listData.users.length < 200) break;
  }
  return null;
}

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const [claimsRes, claimedPlacesRes] = await Promise.all([
    admin
      .from("merchant_claim_requests")
      .select(
        "id,place_id,user_id,applicant_name,applicant_phone,applicant_email,business_proof_note,status,admin_note,created_at,reviewed_at,reviewed_by,guide_places(id,name,district,address,business_status,metadata)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("guide_places")
      .select("id,name,district,address,merchant_id,business_status,plan_tier,is_featured,featured_until,promo_title,promo_description")
      .or("business_status.eq.claimed,is_featured.eq.true")
      .order("is_featured", { ascending: false })
      .order("name", { ascending: true })
      .limit(200),
  ]);

  if (claimsRes.error && claimsRes.error.message.includes("merchant_claim_requests")) {
    return NextResponse.json({
      claims: [],
      claimedPlaces: [],
      migrationPending: true,
    });
  }

  if (claimsRes.error) {
    return NextResponse.json({ error: claimsRes.error.message }, { status: 500 });
  }

  const rawClaims = claimsRes.data ?? [];
  const enrichedClaims = await Promise.all(
    rawClaims.map(async (row) => {
      const note = String(row.business_proof_note ?? "");
      const privateMatch = note.match(/\[證明檔案\]\s*(claims\/[0-9a-f-]+\.[a-z0-9]+)/i);
      let signedProofUrl: string | null = null;
      let isPrivateProof = false;
      if (privateMatch?.[1]) {
        isPrivateProof = true;
        const { data: signedData } = await admin.storage
          .from("merchant-proofs")
          .createSignedUrl(privateMatch[1], 600);
        signedProofUrl = signedData?.signedUrl ?? null;
      }
      return {
        ...row,
        signed_proof_url: signedProofUrl,
        is_private_proof: isPrivateProof,
      };
    }),
  );

  return NextResponse.json({
    claims: enrichedClaims,
    claimedPlaces: claimedPlacesRes.error ? [] : (claimedPlacesRes.data ?? []),
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    action?: "approve_claim" | "reject_claim" | "update_claim" | "delete_claim" | "update_plan" | "unclaim_place";
    claimId?: string;
    adminNote?: string;
    applicant_name?: string;
    applicant_phone?: string;
    applicant_email?: string;
    business_proof_note?: string;
    placeId?: string;
    plan_tier?: "free" | "pro" | "featured";
    is_featured?: boolean;
    featured_until?: string | null;
    promo_title?: string | null;
    promo_description?: string | null;
  } | null;

  const admin = supabaseAdmin();

  if (body?.action === "update_claim") {
    const claimId = String(body.claimId ?? "").trim();
    if (!UUID_RE.test(claimId)) {
      return NextResponse.json({ error: "Invalid claimId" }, { status: 400 });
    }
    const applicant_name = String(body.applicant_name ?? "").trim();
    const applicant_phone = String(body.applicant_phone ?? "").trim();
    const applicant_email = String(body.applicant_email ?? "").trim().toLowerCase();
    const business_proof_note = String(body.business_proof_note ?? "").trim();

    if (!applicant_name || !applicant_phone || !applicant_email) {
      return NextResponse.json({ error: "聯絡人姓名、電話及電郵不可為空。" }, { status: 400 });
    }
    if (!EMAIL_RE.test(applicant_email)) {
      return NextResponse.json({ error: "請填寫有效電郵地址。" }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await admin
      .from("merchant_claim_requests")
      .select("id,place_id,user_id,applicant_email,status")
      .eq("id", claimId)
      .maybeSingle();

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "找不到該認領申請。" }, { status: 404 });

    let nextUserId = existing.user_id;
    if (applicant_email !== String(existing.applicant_email || "").trim().toLowerCase()) {
      const resolved = await resolveOrCreateUserIdByEmail(admin, applicant_email, applicant_name, applicant_phone);
      if (resolved) nextUserId = resolved;
    }

    const { error: updErr } = await admin
      .from("merchant_claim_requests")
      .update({
        user_id: nextUserId,
        applicant_name,
        applicant_phone,
        applicant_email,
        business_proof_note,
      })
      .eq("id", claimId);
    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });

    // If already approved and email/user changed, sync guide_places.merchant_id too
    if (existing.status === "approved" && nextUserId !== existing.user_id) {
      await admin
        .from("guide_places")
        .update({ merchant_id: nextUserId })
        .eq("id", existing.place_id);
    }

    return NextResponse.json({ ok: true });
  }

  if (body?.action === "delete_claim") {
    const claimId = String(body.claimId ?? "").trim();
    if (!UUID_RE.test(claimId)) {
      return NextResponse.json({ error: "Invalid claimId" }, { status: 400 });
    }
    const { error: delErr } = await admin
      .from("merchant_claim_requests")
      .delete()
      .eq("id", claimId);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (body?.action === "approve_claim" || body?.action === "reject_claim") {
    const claimId = String(body.claimId ?? "").trim();
    if (!UUID_RE.test(claimId)) {
      return NextResponse.json({ error: "Invalid claimId" }, { status: 400 });
    }

    const { data: claim, error: claimErr } = await admin
      .from("merchant_claim_requests")
      .select("id,place_id,user_id,status,business_proof_note,applicant_email,guide_places(name,metadata)")
      .eq("id", claimId)
      .maybeSingle();

    if (claimErr) return NextResponse.json({ error: claimErr.message }, { status: 500 });
    if (!claim) return NextResponse.json({ error: "Claim request not found" }, { status: 404 });

    if (body.action === "approve_claim") {
      const { error: placeErr } = await admin
        .from("guide_places")
        .update({
          merchant_id: claim.user_id,
          business_status: "claimed",
        })
        .eq("id", claim.place_id);
      if (placeErr) return NextResponse.json({ error: placeErr.message }, { status: 400 });

      const proofTypeMatch = String(claim.business_proof_note || "").match(/\[證明類型\]\s*([^\n]+)/);
      const proofTypeUsed = proofTypeMatch?.[1]?.trim() || "文件／電話核實";
      const isDispute = String(claim.business_proof_note || "").includes("[申訴奪回認領]");
      const hkTime = new Intl.DateTimeFormat("zh-HK", {
        timeZone: "Asia/Hong_Kong",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
      const adminLabel = guard.user.email || guard.user.id.slice(0, 8);
      const auditLine = `[審批留底] ${isDispute ? "申訴奪回轉移" : "認領批准"}｜管理員：${adminLabel}｜時間：${hkTime}｜證明：${proofTypeUsed}｜已通過 3 項核實清單`;
      const finalAdminNote = [auditLine, String(body.adminNote ?? "").trim()].filter(Boolean).join("\n");

      const { error: approveErr } = await admin
        .from("merchant_claim_requests")
        .update({
          status: "approved",
          admin_note: finalAdminNote,
          reviewed_by: guard.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", claimId);
      if (approveErr) return NextResponse.json({ error: approveErr.message }, { status: 400 });

      // Automatically reject competing pending requests for the same place
      await admin
        .from("merchant_claim_requests")
        .update({
          status: "rejected",
          admin_note: "此商戶已由其他核實負責人認領。",
          reviewed_by: guard.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("place_id", claim.place_id)
        .eq("status", "pending")
        .neq("id", claimId);

      const relatedPlace = Array.isArray(claim.guide_places) ? claim.guide_places[0] : claim.guide_places;
      const meta = (relatedPlace?.metadata && typeof relatedPlace.metadata === "object"
        ? relatedPlace.metadata
        : {}) as Record<string, unknown>;
      const publicPhone = String(meta.phone ?? "").trim();
      const digits = publicPhone.replace(/[^\d]/g, "");
      const waNumber = digits.length === 8 ? `852${digits}` : digits;
      const placeName = String(relatedPlace?.name ?? "貴店");
      const notifyMsg = `你好，這裡是「日日寵 DayDayPet」。你嘅店舖「${placeName}」已於日日寵完成商戶認領，如非你本人申請，請即回覆本訊息或到平台提出申訴，多謝！`;
      const notifyWhatsAppUrl = waNumber
        ? `https://wa.me/${waNumber}?text=${encodeURIComponent(notifyMsg)}`
        : null;

      if (claim.applicant_email) {
        const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
        void sendDayDayPetEmail({
          to: claim.applicant_email,
          subject: `✅ 商戶認領已批准！「${placeName}」現可登入管理｜日日寵`,
          heading: `「${placeName}」商戶認領已正式批准！`,
          bodyLines: [
            `你好，你提交嘅「${placeName}」商戶認領申請已通過管理員核實並正式批核！`,
            `你而家可以用返呢個電郵（${claim.applicant_email}）前往日日寵商戶中心，自助更新店舖資料、回覆用戶評論，並可免費上架最多 5 件產品（唔抽佣）。`,
          ],
          ctaLabel: "🏪 前往商戶中心管理店舖",
          ctaUrl: `${siteUrl}/merchant`,
        }).catch(() => {});
      }

      return NextResponse.json({
        ok: true,
        auditNote: finalAdminNote,
        publicPhone: publicPhone || null,
        notifyWhatsAppUrl,
      });
    }

    const rejectReason = String(body.adminNote ?? "").trim();
    if (!rejectReason) {
      return NextResponse.json({ error: "拒絕認領申請必須選擇或填寫原因。" }, { status: 400 });
    }
    const { error: rejectErr } = await admin
      .from("merchant_claim_requests")
      .update({
        status: "rejected",
        admin_note: rejectReason,
        reviewed_by: guard.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", claimId);
    if (rejectErr) return NextResponse.json({ error: rejectErr.message }, { status: 400 });

    const relatedPlace = Array.isArray(claim.guide_places) ? claim.guide_places[0] : claim.guide_places;
    const placeName = String(relatedPlace?.name ?? "商戶");

    let emailNotified = false;
    if (claim.applicant_email) {
      const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
      const emailRes = await sendDayDayPetEmail({
        to: claim.applicant_email,
        subject: `【日日寵 DayDayPet】「${placeName}」商戶認領申請未通過核實`,
        heading: `「${placeName}」商戶認領申請未通過核實`,
        bodyLines: [
          `你好，你提交嘅「${placeName}」商戶認領申請暫未能通過核實。`,
          `拒絕原因：${rejectReason}`,
          "如你有更多證明文件或需要補充資料，可登入日日寵商戶中心 →「我的認領申請」按「補資料申訴」重新提交審核，或 WhatsApp 9359 7785 聯絡我們。",
        ],
        ctaLabel: "🏪 前往商戶中心補資料申訴",
        ctaUrl: `${siteUrl}/merchant`,
      }).catch(() => ({ ok: false }));
      emailNotified = Boolean(emailRes?.ok);
    }

    if (claim.user_id) {
      await admin.from("notifications").insert({
        user_id: claim.user_id,
        title: `⚠️「${placeName}」商戶認領未通過核實`,
        content: `原因：${rejectReason}｜可前往商戶中心按「補資料申訴」重新提交。`,
        is_read: false,
      });
    }

    return NextResponse.json({ ok: true, emailNotified });
  }

  if (body?.action === "update_plan") {
    const placeId = String(body.placeId ?? "").trim();
    if (!UUID_RE.test(placeId)) {
      return NextResponse.json({ error: "Invalid placeId" }, { status: 400 });
    }

    const { data: existingPlace } = await admin
      .from("guide_places")
      .select("id,name,merchant_id,plan_tier,featured_until,metadata")
      .eq("id", placeId)
      .maybeSingle();
    if (!existingPlace) {
      return NextResponse.json({ error: "找不到該商戶地點" }, { status: 404 });
    }

    const tier =
      body.plan_tier === "featured" || body.plan_tier === "pro" || body.plan_tier === "free"
        ? body.plan_tier
        : "free";
    const isFeatured = typeof body.is_featured === "boolean" ? body.is_featured : tier === "featured";
    const featuredUntil = body.featured_until ? String(body.featured_until).trim() : null;

    const updatePayload: Record<string, unknown> = {
      plan_tier: tier,
      is_featured: isFeatured,
      featured_until: featuredUntil || null,
    };
    if (body.promo_title !== undefined) {
      updatePayload.promo_title = String(body.promo_title || "").trim() || null;
    }
    if (body.promo_description !== undefined) {
      updatePayload.promo_description = String(body.promo_description || "").trim() || null;
    }

    const { error: updateErr } = await admin.from("guide_places").update(updatePayload).eq("id", placeId);
    if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 400 });

    const tierLabelMap: Record<"free" | "pro" | "featured", string> = {
      free: "FREE 免費認證商戶（HK$0）",
      pro: "Pro 專業商戶版（HK$198／月）",
      featured: "精選置頂推廣版（HK$398／月）",
    };
    const newTierLabel = tierLabelMap[tier];
    const effectiveDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const expiryDate = featuredUntil ? featuredUntil.slice(0, 10) : "不適用";

    const meta =
      existingPlace.metadata && typeof existingPlace.metadata === "object" && !Array.isArray(existingPlace.metadata)
        ? (existingPlace.metadata as Record<string, unknown>)
        : {};
    let ownerEmail =
      existingPlace.merchant_id ? await resolveUserEmailById(existingPlace.merchant_id) : null;
    if (!ownerEmail) {
      const metaEmail = String(meta.merchant_email || meta.owner_email || meta.email || "").trim().toLowerCase();
      if (EMAIL_RE.test(metaEmail)) ownerEmail = metaEmail;
    }

    let emailNotified = false;
    if (ownerEmail) {
      const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
      const emailRes = await sendDayDayPetEmail({
        to: ownerEmail,
        subject: `【日日寵 DayDayPet】「${existingPlace.name}」商戶方案已更新為 ${newTierLabel}`,
        heading: `「${existingPlace.name}」商戶方案更新通知`,
        bodyLines: [
          `你好，你管理嘅「${existingPlace.name}」日日寵商戶方案已經完成更新：`,
          `• 新方案：${newTierLabel}`,
          `• 生效日期：${effectiveDate}`,
          `• 到期日期：${expiryDate}`,
          `你可以隨時登入日日寵商戶管理中心查看最新方案權益、上架商品及管理優惠券。如有任何查詢，歡迎 WhatsApp 9359 7785 聯絡我們。`,
        ],
        ctaLabel: "前往商戶管理中心",
        ctaUrl: `${siteUrl}/merchant`,
      }).catch(() => ({ ok: false }));
      emailNotified = Boolean(emailRes?.ok);
    }

    let inAppNotified = false;
    if (existingPlace.merchant_id) {
      const { error: notifErr } = await admin.from("notifications").insert({
        user_id: existingPlace.merchant_id,
        title: `🏪「${existingPlace.name}」商戶方案已更新`,
        content: `新方案：${newTierLabel}｜生效日：${effectiveDate}｜到期日：${expiryDate}`,
        is_read: false,
      });
      inAppNotified = !notifErr;
    }

    return NextResponse.json({ ok: true, emailNotified, inAppNotified });
  }

  if (body?.action === "unclaim_place") {
    const placeId = String(body.placeId ?? "").trim();
    if (!UUID_RE.test(placeId)) {
      return NextResponse.json({ error: "Invalid placeId" }, { status: 400 });
    }
    const reason = String(body.adminNote ?? "").trim();

    const { data: place } = await admin
      .from("guide_places")
      .select("id,name,merchant_id,metadata")
      .eq("id", placeId)
      .maybeSingle();
    if (!place) return NextResponse.json({ error: "找不到該商戶地點" }, { status: 404 });

    const meta =
      place.metadata && typeof place.metadata === "object" && !Array.isArray(place.metadata)
        ? (place.metadata as Record<string, unknown>)
        : {};
    const ownerEmail =
      (await resolveUserEmailById(place.merchant_id)) ||
      String(meta.merchant_contact_email || "").trim().toLowerCase();

    const { error: unclaimErr } = await admin
      .from("guide_places")
      .update({
        merchant_id: null,
        business_status: "unclaimed",
        plan_tier: "free",
        is_featured: false,
        featured_until: null,
      })
      .eq("id", placeId);
    if (unclaimErr) return NextResponse.json({ error: unclaimErr.message }, { status: 500 });

    if (ownerEmail) {
      const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
      await sendDayDayPetEmail({
        to: ownerEmail,
        subject: `【日日寵 DayDayPet】「${place.name}」商戶認領權已取消通知`,
        heading: `「${place.name}」已取消商戶認領`,
        bodyLines: [
          `你好，管理員已取消你對「${place.name}」嘅日日寵商戶認領權，店舖已恢復為未認領狀態。`,
          ...(reason ? [`備註原因：${reason}`] : []),
          "如有任何疑問，請隨時 WhatsApp 9359 7785 聯絡日日寵管理員。",
        ],
        ctaLabel: "前往日日寵商戶中心",
        ctaUrl: `${siteUrl}/merchant`,
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, emailNotified: Boolean(ownerEmail) });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
