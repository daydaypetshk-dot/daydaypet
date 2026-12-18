export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { loadMerchantTransfers, saveMerchantTransfers } from "@/lib/merchant/transfers";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function resolveOrCreateUserId(email: string, name: string, phone: string): Promise<string | null> {
  const admin = supabaseAdmin();
  const normalized = email.trim().toLowerCase();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: normalized,
    email_confirm: true,
    user_metadata: { full_name: name, phone, source: "merchant_transfer_confirm" },
  });
  if (!createErr && created?.user?.id) return created.user.id;

  for (let page = 1; page <= 5; page++) {
    const { data: listed } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const found = (listed?.users ?? []).find((u) => (u.email || "").trim().toLowerCase() === normalized);
    if (found?.id) return found.id;
    if (!listed?.users || listed.users.length < 200) break;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const token = String(new URL(req.url).searchParams.get("token") || "").trim();
  if (!token) return NextResponse.json({ error: "缺少確認權杖" }, { status: 400 });

  const list = await loadMerchantTransfers();
  const item = list.find((r) => r.confirm_token === token);
  if (!item) return NextResponse.json({ error: "找不到此轉手確認連結，或連結已失效。" }, { status: 404 });

  const expired = Boolean(item.confirm_expires_at && Date.parse(item.confirm_expires_at) < Date.now());
  return NextResponse.json({
    ok: true,
    item: {
      id: item.id,
      place_name: item.place_name,
      from_email: item.from_email,
      to_name: item.to_name,
      to_email: item.to_email,
      to_phone: item.to_phone,
      status: expired && item.status === "pending_owner_confirm" ? "expired" : item.status,
      confirm_expires_at: item.confirm_expires_at,
      completed_at: item.completed_at,
    },
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    token?: string;
    decision?: "confirm" | "decline";
  } | null;

  const token = String(body?.token || "").trim();
  const decision = body?.decision;
  if (!token || (decision !== "confirm" && decision !== "decline")) {
    return NextResponse.json({ error: "無效請求" }, { status: 400 });
  }

  const list = await loadMerchantTransfers();
  const idx = list.findIndex((r) => r.confirm_token === token);
  if (idx === -1) return NextResponse.json({ error: "找不到此轉手確認連結" }, { status: 404 });

  const target = list[idx];
  if (target.status !== "pending_owner_confirm") {
    return NextResponse.json({ error: "此轉手申請已處理或已失效，無法重複操作。" }, { status: 400 });
  }
  if (target.confirm_expires_at && Date.parse(target.confirm_expires_at) < Date.now()) {
    const expiredItem = { ...target, status: "expired" as const };
    await saveMerchantTransfers(list.map((r, i) => (i === idx ? expiredItem : r)));
    return NextResponse.json({ error: "確認連結已超過 72 小時有效期，轉手未能完成。請重新申請。" }, { status: 400 });
  }

  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);

  if (decision === "decline") {
    const declined = {
      ...target,
      status: "rejected" as const,
      admin_note: "原負責人拒絕同意轉手",
      completed_at: new Date().toISOString(),
    };
    await saveMerchantTransfers(list.map((r, i) => (i === idx ? declined : r)));

    await sendDayDayPetEmail({
      to: target.to_email,
      subject: `【日日寵 DayDayPet】「${target.place_name}」商戶轉手未獲原負責人同意`,
      heading: `「${target.place_name}」商戶轉手申請已取消`,
      bodyLines: [
        `原負責人已拒絕是次「${target.place_name}」商戶管理權轉手申請。如有疑問，請直接與原負責人協調或聯絡日日寵管理員。`,
      ],
    }).catch(() => {});

    return NextResponse.json({ ok: true, status: "rejected" });
  }

  // Confirmed by original owner -> transfer ownership!
  const newOwnerUserId = await resolveOrCreateUserId(target.to_email, target.to_name, target.to_phone);
  if (!newOwnerUserId) {
    return NextResponse.json({ error: "無法建立或綁定新負責人帳戶，請聯絡管理員。" }, { status: 500 });
  }

  const admin = supabaseAdmin();
  const { data: existingPlace } = await admin
    .from("guide_places")
    .select("id, metadata")
    .eq("id", target.place_id)
    .maybeSingle();

  const currentMeta =
    existingPlace?.metadata && typeof existingPlace.metadata === "object" && !Array.isArray(existingPlace.metadata)
      ? (existingPlace.metadata as Record<string, unknown>)
      : {};

  const { error: updPlaceErr } = await admin
    .from("guide_places")
    .update({
      merchant_id: newOwnerUserId,
      business_status: "claimed",
      metadata: {
        ...currentMeta,
        merchant_contact_email: target.to_email,
      },
    })
    .eq("id", target.place_id);

  if (updPlaceErr) {
    return NextResponse.json({ error: `轉移商戶管理權失敗：${updPlaceErr.message}` }, { status: 500 });
  }

  const completedAt = new Date().toISOString();
  const completedItem = {
    ...target,
    status: "completed" as const,
    completed_at: completedAt,
  };
  await saveMerchantTransfers(list.map((r, i) => (i === idx ? completedItem : r)));

  // Email BOTH old owner and new owner!
  await Promise.all([
    sendDayDayPetEmail({
      to: target.from_email,
      subject: `【日日寵 DayDayPet】「${target.place_name}」商戶管理權已完成轉手`,
      heading: `「${target.place_name}」轉手已完成`,
      bodyLines: [
        `你已確認將「${target.place_name}」嘅日日寵商戶管理權轉移予新負責人 ${target.to_name}（${target.to_email}）。`,
        `完成時間：${new Date(completedAt).toLocaleString("zh-HK")}`,
        "你嘅原有帳戶將不再擁有該店舖管理權。感謝你一直支持日日寵！",
      ],
    }).catch(() => {}),
    sendDayDayPetEmail({
      to: target.to_email,
      subject: `【日日寵 DayDayPet】你已正式接管「${target.place_name}」商戶中心！`,
      heading: `「${target.place_name}」商戶轉手已完成`,
      bodyLines: [
        `恭喜 ${target.to_name}！原負責人已確認同意，你已正式接管「${target.place_name}」嘅商戶管理權。`,
        `請使用電郵 ${target.to_email} 登入「日日寵商戶中心」，即可管理店舖資料、產品及優惠券。`,
      ],
      ctaLabel: "立即登入日日寵商戶中心",
      ctaUrl: `${siteUrl}/merchant`,
    }).catch(() => {}),
  ]);

  return NextResponse.json({ ok: true, status: "completed", completed_at: completedAt });
}
