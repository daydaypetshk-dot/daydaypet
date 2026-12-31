export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { after, NextResponse, type NextRequest } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { toImageProxyUrl } from "@/lib/image-proxy";
import { syncPetPhotoEmbeddings } from "@/lib/pets/image-embedding";
import { maskPhoneNumbersInText, shouldHidePetPhone } from "@/lib/pets/phone-mask";
import { validateHkPhone } from "@/lib/pets/phone-validation";
import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createNotificationDispatchLog } from "@/lib/notifications/dispatch-log";
import { type PetInsert } from "@/lib/pets/db";
import { withTimeout } from "@/lib/server/promise-timeout";
import { getSupabaseUserSafely } from "@/lib/supabase/server-auth";
import { getSystemSettings, renderSystemTemplate } from "@/lib/system-settings/server";
import { sendAdminWhatsAppAlert, sendWhatsAppText } from "@/lib/whatsapp/client";

const SUPABASE_QUERY_TIMEOUT_MS = 10_000;

export async function GET(req: NextRequest) {
  const showQa = await canViewQaRecordsServer(req);
  const signedInUser = await getSignedInUserServer().catch(() => null);
  const viewerUserId = signedInUser?.id ?? null;
  const viewerIsAdmin = signedInUser
    ? (await getUserRoleServer(signedInUser.id, signedInUser.email).catch(() => "user")) === "admin"
    : false;
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("pets")
    .select("*")
    .eq("status", "approved")
    .not("latitude", "is", null)
    .not("longitude", "is", null)
    .order("created_at", { ascending: false });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const visibleRows = showQa
    ? (data ?? [])
    : (data ?? []).filter((item) => {
        const r = item as Record<string, unknown>;
        return !isQaTestRecord(r.pet_name, r.location, r.manual_address, r.features);
      });
  const items = visibleRows.map((item) => {
    const row = item as {
      image_url?: string | null;
      features?: string | null;
      enable_privacy?: boolean | null;
      source_type?: string | null;
      source_link?: string | null;
      source_url?: string | null;
      user_id?: string | null;
      timeline?: Array<{
        text?: string;
        imageUrl?: string | null;
        reporterPhone?: string | null;
        reporterEmail?: string | null;
      }> | null;
    };
    const shouldMask = shouldHidePetPhone(row);
    const canSeeSightingContact =
      viewerIsAdmin || (Boolean(viewerUserId) && Boolean(row.user_id) && viewerUserId === String(row.user_id));
    return {
      ...item,
      enable_privacy: shouldMask,
      features: shouldMask ? maskPhoneNumbersInText(row.features) : row.features,
      image_url: toImageProxyUrl(row.image_url),
      timeline: Array.isArray(row.timeline)
        ? row.timeline
            .filter((entry) => !/^(?:🐱|🌐)\s*來源：/.test(String(entry?.text || "").trim()))
            .map((entry) => {
              const { reporterPhone, reporterEmail, ...publicEntry } = entry;
              return {
                ...publicEntry,
                ...(canSeeSightingContact && reporterPhone ? { reporterPhone } : {}),
                ...(canSeeSightingContact && reporterEmail ? { reporterEmail } : {}),
                text: shouldMask ? maskPhoneNumbersInText(entry.text) : entry.text,
                imageUrl: toImageProxyUrl(entry.imageUrl),
              };
            })
        : row.timeline ?? null,
    };
  });
  return Response.json(
    { items },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" } },
  );
}

type CreateCitizenPetBody = {
  pet_name?: string;
  pet_type?: PetInsert["pet_type"];
  breed?: string | null;
  location?: string;
  manual_address?: string | null;
  lost_time?: string;
  features?: string;
  phone?: string;
  reporter_email?: string;
  enable_privacy?: boolean;
  image_url?: string;
  source_url?: string;
  source_type?: PetInsert["source_type"];
  source_link?: string | null;
  case_type?: PetInsert["case_type"];
  status?: PetInsert["status"];
  latitude?: number | null;
  longitude?: number | null;
};

export async function POST(req: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return NextResponse.json({ error: "Missing Supabase env." }, { status: 500 });
    }

    const cookieStore = await cookies();
    const supabaseAuth = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(_cookiesToSet) {},
      },
    });

    const authResult = await getSupabaseUserSafely(supabaseAuth, "[pets.create]");

    let body: CreateCitizenPetBody;
    try {
      body = (await req.json()) as CreateCitizenPetBody;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const admin = supabaseAdmin();
    const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
    const reporterEmail = String(body.reporter_email || "").trim().toLowerCase();

    let resolvedUserId: string | null = authResult.user?.id ?? null;
    let guestConfirmHashedToken: string | null = null;

    if (!resolvedUserId) {
      if (!reporterEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
        return NextResponse.json(
          { error: "請填寫有效嘅聯絡電郵，以便接收審核通知及管理你嘅報料個案。" },
          { status: 400 },
        );
      }
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email: reporterEmail,
        options: { redirectTo: siteUrl },
      });
      if (linkErr || !linkData?.user?.id) {
        return NextResponse.json(
          { error: linkErr?.message || "無法建立報料確認連結，請稍後再試。" },
          { status: 500 },
        );
      }
      resolvedUserId = linkData.user.id;
      guestConfirmHashedToken = linkData.properties?.hashed_token ?? null;
    }

    const petName = String(body.pet_name || "").trim() || "（未命名）";
    const petType = body.pet_type;
    const breed = typeof body.breed === "string" ? body.breed.trim() || null : null;
    const location = String(body.location || "").trim();
    const manualAddress = String(body.manual_address || "").trim();
    const lostTime = String(body.lost_time || "").trim();
    const features = String(body.features || "").trim();
    const phone = String(body.phone || "").trim();
    const enablePrivacy = typeof body.enable_privacy === "boolean" ? body.enable_privacy : true;
    const imageUrl = String(body.image_url || "").trim();
    const sourceUrl = String(body.source_url || "").trim();
    const sourceType = body.source_type;
    const sourceLink = String(body.source_link || "").trim();
    const caseType = body.case_type;
    const status = body.status;
    const latitude = typeof body.latitude === "number" && Number.isFinite(body.latitude) ? body.latitude : null;
    const longitude =
      typeof body.longitude === "number" && Number.isFinite(body.longitude) ? body.longitude : null;

    const missingFields: string[] = [];
    if (!caseType) missingFields.push("案件類型");
    if (!petType) missingFields.push("寵物大類");
    if (!sourceType) missingFields.push("聯絡人身份");
    if (!lostTime) missingFields.push("走失或發現時間");
    if (!location && !manualAddress) missingFields.push("走失地點或詳細地址");
    if (!sourceUrl) missingFields.push("個案來源資料");
    if (missingFields.length > 0 || !petType || !sourceType || !caseType) {
      return NextResponse.json(
        { error: `仲漏填咗以下資料：${missingFields.join("、") || "必要欄位"}。請補填後再提交。` },
        { status: 400 },
      );
    }
    if (status !== "pending") {
      return NextResponse.json({ error: "報料狀態不正確，請重新整理頁面後再試。" }, { status: 400 });
    }
    if (phone) {
      const phoneCheck = validateHkPhone(phone);
      if (!phoneCheck.ok) {
        return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
      }
    }

    const insertPayload: PetInsert = {
      user_id: resolvedUserId,
      pet_name: petName,
      pet_type: petType,
      breed,
      location: location || manualAddress,
      manual_address: manualAddress || null,
      lost_time: lostTime,
      features,
      phone,
      enable_privacy: enablePrivacy,
      image_url: imageUrl,
      source_url: sourceUrl,
      source_type: sourceType,
      source_link: sourceLink || null,
      case_type: caseType,
      status: "pending",
      latitude,
      longitude,
      district: null,
    };

    const { data: inserted, error: insertError } = await withTimeout(
      admin.from("pets").insert(insertPayload).select("id,pet_name,user_id").single(),
      SUPABASE_QUERY_TIMEOUT_MS,
      "[pets.create] insert",
    );
    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    if (inserted?.id && imageUrl) {
      after(async () => {
        await syncPetPhotoEmbeddings(inserted.id, [imageUrl]);
      });
    }

    if (!authResult.user && reporterEmail && guestConfirmHashedToken) {
      const confirmUrl = new URL("/auth/confirm", siteUrl);
      confirmUrl.searchParams.set("token_hash", guestConfirmHashedToken);
      confirmUrl.searchParams.set("type", "magiclink");
      confirmUrl.searchParams.set("next", "/");
      await sendDayDayPetEmail({
        to: reporterEmail,
        from: "日日寵 DayDayPet <info@daydaypethk.com>",
        replyTo: "info@daydaypethk.com",
        subject: `日日寵 DayDayPet — 已收到你嘅尋寵報料「${petName}」`,
        heading: `我們已收到「${petName}」嘅尋寵報料`,
        bodyLines: [
          `你提交嘅個案「${petName}」已經進入管理員審核隊列，我哋會盡快處理並電郵通知你結果。`,
          "請點擊下方按鈕確認電郵並開通／登入你嘅日日寵帳戶，之後你可以隨時查看審核進度、補充資料或標記已尋回：",
        ],
        ctaLabel: "確認電郵並管理我嘅報料",
        ctaUrl: confirmUrl.toString(),
      }).catch(() => {});
    }

    const adminDeepLink = `${siteUrl}/admin/dashboard?tab=pending&case=${encodeURIComponent(inserted.id)}`;
    await sendAdminWhatsAppAlert(
      `🔴 來源：用戶報料（優先批）\n🚨【新用戶報料待審批】${petName}\n📍 地點：${location || manualAddress}\n⏰ 時間：${lostTime}\n🛠️ 直達後台審批：${adminDeepLink}`,
    ).catch(() => {});

    const settings = await getSystemSettings();
    const adminWhatsappNumber = settings.admin_whatsapp_number.value;
    const adminTemplate = settings.template_admin_notification.value;
    const adminMessage = renderSystemTemplate(adminTemplate, {
      pet_name: petName,
      description: features || "未提供",
      admin_url: adminDeepLink,
    });

    if (adminWhatsappNumber) {
      try {
        const whatsappResult = await sendWhatsAppText(adminWhatsappNumber, adminMessage);

        await createNotificationDispatchLog({
          petId: inserted.id,
          ownerUserId: null,
          channel: "whatsapp_admin_pending_report",
          status: whatsappResult.ok ? "sent" : "failed",
          metadata: {
            triggeredByUserId: resolvedUserId,
            receiverLabel: "管理員 WhatsApp",
            receiverContact: adminWhatsappNumber,
            templateKey: "template_admin_notification",
            reason: whatsappResult.ok ? null : whatsappResult.reason,
          },
        });
      } catch (error) {
        await createNotificationDispatchLog({
          petId: inserted.id,
          ownerUserId: null,
          channel: "whatsapp_admin_pending_report",
          status: "failed",
          metadata: {
            triggeredByUserId: resolvedUserId,
            receiverLabel: "管理員 WhatsApp",
            receiverContact: adminWhatsappNumber,
            templateKey: "template_admin_notification",
            reason: error instanceof Error ? error.message : String(error),
          },
        }).catch(() => {});
      }
    }

    return NextResponse.json({ petId: inserted.id, status: "pending" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
