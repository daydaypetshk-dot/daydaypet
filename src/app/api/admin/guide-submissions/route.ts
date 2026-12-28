export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { PET_SERVICE_CATEGORIES } from "@/lib/services/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status")?.trim() || "";
  const type = searchParams.get("type")?.trim() || "";

  const admin = supabaseAdmin();
  let query = admin
    .from("guide_submissions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (status && status !== "all") query = query.eq("status", status);
  if (type && type !== "all") query = query.eq("submission_type", type);

  const { data, error } = await query;

  if (error) {
    if (error.message.includes("guide_submissions") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, migrationPending: false, items: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Missing submission id" }, { status: 400 });

  const admin = supabaseAdmin();
  const action = String(body?.action ?? "").trim();

  if (action === "approve_create_place") {
    const { data: sub, error: fetchErr } = await admin
      .from("guide_submissions")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !sub) {
      return NextResponse.json({ error: fetchErr?.message || "找不到該筆申請" }, { status: 404 });
    }

    // Check if this submission belongs to non-location Pet Services (/services)
    const rawCatName = String(sub.category_name ?? "").replace(/^服務｜/, "").trim();
    const matchedServiceCat = !sub.category_id
      ? PET_SERVICE_CATEGORIES.find(
          (c) => c.label === rawCatName || c.shortLabel === rawCatName || c.key === rawCatName,
        )
      : null;

    if (matchedServiceCat) {
      const areas = String(sub.address ?? sub.district ?? "全港適用")
        .split(/[,，、/]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const isCourse = matchedServiceCat.key === "courses";
      const isPetComm = matchedServiceCat.key === "pet-communication";
      const isOnlineShop = matchedServiceCat.key === "online-shop";
      const { data: createdService, error: svcErr } = await admin
        .from("pet_services")
        .insert({
          category: isCourse || isPetComm || isOnlineShop ? "other" : matchedServiceCat.key,
          name: sub.place_name,
          tagline: null,
          description: sub.details,
          service_areas: areas.length > 0 ? areas : ["全港適用"],
          highlights: isCourse
            ? ["寵物相關課程"]
            : isPetComm
              ? ["寵物傳心"]
              : isOnlineShop
                ? ["網上寵物店"]
                : [],
          price_note: sub.opening_hours || null,
          phone: sub.phone || null,
          whatsapp: sub.phone || sub.contact_phone || null,
          website_url: sub.website_url || null,
          is_featured: false,
          is_active: true,
          sort_order: 100,
        })
        .select("id, name")
        .single();

      if (svcErr) {
        return NextResponse.json({ error: `建立寵物服務失敗：${svcErr.message}` }, { status: 500 });
      }

      const { data: updatedSub, error: updErr } = await admin
        .from("guide_submissions")
        .update({
          status: "approved",
          admin_note: String(body?.admin_note ?? "").trim() || "已批准並自動上架至「保險・Call車・上門」服務名錄",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

      // Notify merchant/applicant by branded email
      const recipientEmail =
        String(sub.contact_email || "").trim().toLowerCase() ||
        (await resolveUserEmailById(sub.user_id));
      if (recipientEmail) {
        const siteBase = getCanonicalSiteUrl(req.nextUrl.origin);
        await sendDayDayPetEmail({
          to: recipientEmail,
          subject: `【日日寵 DayDayPet】你嘅商戶「${sub.place_name}」已批准上架！`,
          heading: `「${sub.place_name}」已通過審批並正式上架`,
          bodyLines: [
            `好消息！你申請上架嘅「${sub.place_name}」已獲管理員批准，並正式顯示於日日寵「保險・Call車・上門」服務名錄。`,
            `你可以隨時用申請時填寫嘅電郵（${recipientEmail}）登入「日日寵商戶中心」。`,
          ],
          ctaLabel: "立即前往日日寵商戶中心",
          ctaUrl: `${siteBase}/merchant`,
        }).catch(() => {});
      }

      return NextResponse.json({ ok: true, item: updatedSub, createdService });
    }

    // Resolve category_id (fallback to first available category if not specified)
    let categoryId = sub.category_id as string | null;
    if (!categoryId) {
      const { data: cats } = await admin
        .from("guide_categories")
        .select("id, name")
        .order("sort_order", { ascending: true });
      const matched =
        (cats ?? []).find((c) => sub.category_name && c.name === sub.category_name) ?? (cats ?? [])[0];
      categoryId = matched?.id ?? null;
    }
    if (!categoryId) {
      return NextResponse.json({ error: "找不到可用指南大分類，請先建立分類" }, { status: 400 });
    }

    // Resolve default subcategory for that category
    const { data: subs } = await admin
      .from("guide_subcategories")
      .select("id")
      .eq("category_id", categoryId)
      .order("sort_order", { ascending: true })
      .limit(1);
    const subcategoryId = subs?.[0]?.id ?? null;
    if (!subcategoryId) {
      return NextResponse.json({ error: "該大分類尚未建立子分類，無法自動入庫" }, { status: 400 });
    }

    const contactEmailNormalized = String(sub.contact_email ?? "").trim().toLowerCase();
    const insertPayload: Record<string, unknown> = {
      category_id: categoryId,
      subcategory_id: subcategoryId,
      subcategory_ids: [subcategoryId],
      name: sub.place_name,
      district: sub.district || "油尖旺區",
      address: sub.address || "待補詳細地址",
      opening_hours: sub.opening_hours || null,
      facility_tag_ids: [],
      has_grass: false,
      has_wash_station: false,
      has_fencing: false,
      has_parking: false,
      metadata: {
        ...(sub.phone ? { phone: sub.phone } : {}),
        ...(sub.website_url ? { website_url: sub.website_url } : {}),
        ...(contactEmailNormalized ? { merchant_contact_email: contactEmailNormalized } : {}),
        description: sub.details,
        submission_source: sub.submission_type,
      },
    };

    // Bind merchant ownership cleanly using valid business_status = "claimed"
    if (sub.submission_type === "merchant_new_place") {
      let resolvedMerchantUserId: string | null = sub.user_id ? String(sub.user_id) : null;
      if (!resolvedMerchantUserId && contactEmailNormalized) {
        try {
          const { data: listed } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
          const matchedUser = (listed?.users ?? []).find(
            (u) => String(u.email || "").trim().toLowerCase() === contactEmailNormalized,
          );
          if (matchedUser?.id) resolvedMerchantUserId = matchedUser.id;
        } catch {}
      }
      if (resolvedMerchantUserId) {
        insertPayload.merchant_id = resolvedMerchantUserId;
        insertPayload.business_status = "claimed";
      } else {
        insertPayload.business_status = "unclaimed";
      }
    }

    const { data: createdPlace, error: createErr } = await admin
      .from("guide_places")
      .insert(insertPayload)
      .select("id, name")
      .single();

    if (createErr) {
      return NextResponse.json({ error: `建立地點失敗：${createErr.message}` }, { status: 500 });
    }

    const { data: updatedSub, error: updErr } = await admin
      .from("guide_submissions")
      .update({
        status: "approved",
        created_place_id: createdPlace.id,
        admin_note: String(body?.admin_note ?? "").trim() || "已批准並自動建立至指南地點管理",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    // Send branded approval email to applicant/merchant
    const recipientEmail =
      contactEmailNormalized || (await resolveUserEmailById(sub.user_id));
    let emailNotified = false;
    if (recipientEmail) {
      const siteBase = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailRes = await sendDayDayPetEmail({
        to: recipientEmail,
        subject: `【日日寵 DayDayPet】你嘅商戶「${sub.place_name}」已批准上架！`,
        heading: `恭喜！「${sub.place_name}」已通過審批並正式上架`,
        bodyLines: [
          `你好，你申請上架嘅商戶／地點「${sub.place_name}」已獲日日寵管理員批准並正式公開顯示於寵物指南地圖。`,
          sub.submission_type === "merchant_new_place"
            ? `請用申請時填寫嘅電郵（${recipientEmail}）登入「日日寵商戶中心」，即可管理店舖資料、上架產品及發佈優惠券。`
            : "感謝你嘅熱心報料，幫更多毛孩家長搵到好去處！",
        ],
        ctaLabel: sub.submission_type === "merchant_new_place" ? "登入日日寵商戶中心" : "前往寵物指南地圖",
        ctaUrl: sub.submission_type === "merchant_new_place" ? `${siteBase}/merchant` : `${siteBase}/?mode=life`,
      }).catch(() => ({ ok: false }));
      emailNotified = Boolean(emailRes?.ok);
    }

    return NextResponse.json({ ok: true, item: updatedSub, createdPlace, emailNotified });
  }

  // Standard status / admin_note update
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (
    body?.status !== undefined &&
    ["pending", "approved", "resolved", "rejected"].includes(String(body.status))
  ) {
    updates.status = String(body.status);
  }
  if (body?.admin_note !== undefined) {
    updates.admin_note = String(body.admin_note ?? "").trim() || null;
  }

  const { data, error } = await admin
    .from("guide_submissions")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let emailNotified = false;
  if (updates.status === "rejected") {
    const recipient =
      String(data?.contact_email || "").trim().toLowerCase() ||
      (await resolveUserEmailById(data?.user_id));
    if (recipient) {
      const siteBase = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailRes = await sendDayDayPetEmail({
        to: recipient,
        subject: `【日日寵 DayDayPet】你嘅申請「${data?.place_name || "商戶／地點"}」未能通過審批`,
        heading: `「${data?.place_name || "商戶／地點"}」未通過審批`,
        bodyLines: [
          `你好，你向日日寵提交嘅「${data?.place_name || "商戶／地點"}」申請暫時未能通過。`,
          ...(updates.admin_note ? [`原因：${String(updates.admin_note)}`] : []),
          "如有需要補充資料，歡迎隨時重新提交或 WhatsApp 9359 7785 聯絡我們。",
        ],
        ctaLabel: "前往日日寵商戶中心",
        ctaUrl: `${siteBase}/merchant`,
      }).catch(() => ({ ok: false }));
      emailNotified = Boolean(emailRes?.ok);
    }
  }

  return NextResponse.json({ ok: true, item: data, emailNotified });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "Missing submission id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("guide_submissions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
