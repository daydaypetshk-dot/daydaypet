export const runtime = "nodejs";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer, getUserRoleServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { createNotificationDispatchLog } from "@/lib/notifications/dispatch-log";
import { validateHkPhone } from "@/lib/pets/phone-validation";
import { uploadSightingAttachmentDataUrl } from "@/lib/pets/server-image-upload";
import { createNotification } from "@/lib/notifications/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseUserSafely } from "@/lib/supabase/server-auth";
import { getDisplayAddress } from "@/lib/pets/display";
import { sendDistrictWebPush } from "@/lib/push/server";
import { withTimeout } from "@/lib/server/promise-timeout";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";
import { notifyAdminPendingSightingByWhatsApp } from "@/lib/whatsapp/notify";

type Body = {
  time?: string;
  text?: string;
  location?: string;
  imageDataUrl?: string;
  reporterPhone?: string;
  reporterEmail?: string;
};

const DUPLICATE_SUBMIT_WINDOW_MS = 60_000;
const WHATSAPP_COOLDOWN_MS = 3 * 60_000;
const OWNER_SIGHTING_WHATSAPP_CHANNEL = "whatsapp_owner_sighting";
const SUPABASE_QUERY_TIMEOUT_MS = 10_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type NormalizedTimelineItem = {
  id?: string;
  time: string;
  text: string;
  imageUrl?: string | null;
  externalId?: string;
  source?: string;
  reporterPhone?: string | null;
  reporterEmail?: string | null;
};

const normalizeTimeline = (input: unknown): NormalizedTimelineItem[] => {
  if (!Array.isArray(input)) return [];
  return (input as any[])
    .map((t) => ({
      ...(typeof t?.id === "string" && t.id ? { id: t.id } : {}),
      time: typeof t?.time === "string" ? t.time : "",
      text: typeof t?.text === "string" ? t.text : "",
      imageUrl: typeof t?.imageUrl === "string" ? t.imageUrl : null,
      ...(typeof t?.externalId === "string" && t.externalId ? { externalId: t.externalId } : {}),
      ...(typeof t?.source === "string" && t.source ? { source: t.source } : {}),
      ...(typeof t?.reporterPhone === "string" && t.reporterPhone.trim()
        ? { reporterPhone: t.reporterPhone.trim() }
        : {}),
      ...(typeof t?.reporterEmail === "string" && t.reporterEmail.trim()
        ? { reporterEmail: t.reporterEmail.trim().toLowerCase() }
        : {}),
    }))
    .filter((t) => t.time.trim() && t.text.trim());
};

const stripPrivateTimelineContact = (items: NormalizedTimelineItem[]): NormalizedTimelineItem[] =>
  items.map(({ reporterPhone: _p, reporterEmail: _e, ...rest }) => rest);

function isUuid(value: string) {
  return UUID_RE.test(value.trim());
}

function toHongKongIsoString(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, part) => {
      if (part.type !== "literal") acc[part.type] = part.value;
      return acc;
    }, {});

  const y = parts.year || "1970";
  const m = parts.month || "01";
  const d = parts.day || "01";
  const hh = parts.hour || "00";
  const mm = parts.minute || "00";
  const ss = parts.second || "00";
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+08:00`;
}

function normalizeSightingTime(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\d{4}年\d{2}月\d{2}日\s+\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\d{2}:\d{2}$/.test(trimmed)) {
    const hk = new Date(toHongKongIsoString(new Date()));
    const yyyy = String(hk.getFullYear());
    const mm = String(hk.getMonth() + 1).padStart(2, "0");
    const dd = String(hk.getDate()).padStart(2, "0");
    return `${yyyy}年${mm}月${dd}日 ${trimmed}`;
  }
  const mdHm = trimmed.match(/^(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (mdHm) {
    const hk = new Date(toHongKongIsoString(new Date()));
    const yyyy = String(hk.getFullYear());
    return `${yyyy}年${mdHm[1]}月${mdHm[2]}日 ${mdHm[3]}:${mdHm[4]}`;
  }
  const ymdHm = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (ymdHm) {
    return `${ymdHm[1]}年${ymdHm[2]}月${ymdHm[3]}日 ${ymdHm[4]}:${ymdHm[5]}`;
  }
  return trimmed;
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id || !isUuid(id)) {
      return NextResponse.json({ error: "Invalid pet id" }, { status: 400 });
    }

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

    const authResult = await getSupabaseUserSafely(supabaseAuth, "[timeline]");
    const authedUserId = authResult.user?.id ?? null;

    let body: Body;
    try {
      body = (await req.json()) as Body;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const time = normalizeSightingTime(String(body.time || ""));
    const locationPart = String(body.location || "").trim();
    const rawText = String(body.text || "").trim();
    const text = locationPart && !rawText.includes(locationPart) ? `地點：${locationPart}｜${rawText}` : rawText;
    const imageDataUrl = String(body.imageDataUrl || "").trim();
    const rawReporterPhone = String(body.reporterPhone || "").trim();
    const rawReporterEmail = String(body.reporterEmail || "").trim().toLowerCase();
    const reporterEmail = rawReporterEmail || (!rawReporterPhone && authResult.user?.email ? authResult.user.email.trim().toLowerCase() : "");
    if (!time || !text) {
      return NextResponse.json({ error: "請填寫目擊時間及詳細經過。" }, { status: 400 });
    }
    if (!rawReporterPhone && !reporterEmail) {
      return NextResponse.json(
        { error: "請填寫聯絡手機號碼或電郵（至少填一項），方便主人同管理員聯絡你。聯絡方法唔會公開。" },
        { status: 400 },
      );
    }
    let validatedReporterPhone = "";
    if (rawReporterPhone) {
      const phoneCheck = validateHkPhone(rawReporterPhone);
      if (!phoneCheck.ok) {
        return NextResponse.json(
          { error: phoneCheck.error || "請輸入有效嘅香港 8 位數字聯絡電話。" },
          { status: 400 },
        );
      }
      validatedReporterPhone = phoneCheck.cleaned || rawReporterPhone;
    }
    if (reporterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      return NextResponse.json({ error: "請輸入有效嘅電郵地址。" }, { status: 400 });
    }

    const admin = supabaseAdmin();
    const { data: row, error: rowError } = await withTimeout(
      admin
        .from("pets")
        .select("id,status,timeline,district,image_url,pet_name,location,manual_address,latitude,longitude,user_id,phone")
        .eq("id", id)
        .maybeSingle(),
      SUPABASE_QUERY_TIMEOUT_MS,
      "[timeline] pets lookup",
    );
    if (rowError) {
      console.error("[timeline] pet lookup failed", { petId: id, error: rowError.message });
      return NextResponse.json({ error: rowError.message }, { status: 400 });
    }
    if (!row) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (row.status !== "approved") {
      return NextResponse.json({ error: "Only approved cases accept sightings" }, { status: 400 });
    }

    const duplicateCutoffIso = new Date(Date.now() - DUPLICATE_SUBMIT_WINDOW_MS).toISOString();
    if (authedUserId) {
      const { data: recentUserSighting, error: recentUserSightingError } = await withTimeout(
        admin
          .from("pet_sightings")
          .select("id,created_at")
          .eq("pet_id", id)
          .eq("user_id", authedUserId)
          .gt("created_at", duplicateCutoffIso)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        SUPABASE_QUERY_TIMEOUT_MS,
        "[timeline] duplicate lookup",
      );
      if (recentUserSightingError) {
        console.error("[timeline] duplicate lookup failed", {
          petId: id,
          userId: authedUserId,
          error: recentUserSightingError.message,
        });
        return NextResponse.json({ error: recentUserSightingError.message }, { status: 400 });
      }
      if (recentUserSighting) {
        return NextResponse.json({ error: "你提交得太頻繁了，請稍後再試" }, { status: 429 });
      }
    }

    const uploadedImageUrl = imageDataUrl
      ? await withTimeout(
          uploadSightingAttachmentDataUrl(imageDataUrl, {
            petId: id,
            userId: authedUserId || "guest",
          }),
          SUPABASE_QUERY_TIMEOUT_MS,
          "[timeline] sighting attachment upload",
        )
      : null;

    const sightingId = `sight-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newTimelineItem: NormalizedTimelineItem = {
      id: sightingId,
      time,
      text,
      ...(uploadedImageUrl ? { imageUrl: uploadedImageUrl } : {}),
      source: authedUserId ? "member" : "guest",
      ...(validatedReporterPhone ? { reporterPhone: validatedReporterPhone } : {}),
      ...(reporterEmail ? { reporterEmail } : {}),
    };
    const nextTimeline = [...normalizeTimeline(row.timeline), newTimelineItem];
    const { data: updated, error: updateError } = await withTimeout(
      admin.from("pets").update({ timeline: nextTimeline }).eq("id", id).select("timeline").single(),
      SUPABASE_QUERY_TIMEOUT_MS,
      "[timeline] pets.timeline update",
    );
    if (updateError) {
      console.error("[timeline] pets.timeline update failed", {
        petId: id,
        userId: authedUserId,
        error: updateError.message,
      });
      return NextResponse.json({ error: updateError.message }, { status: 400 });
    }

    if (authedUserId) {
      const { error: sightingError } = await withTimeout(
        admin.from("pet_sightings").insert({
          pet_id: id,
          user_id: authedUserId,
          sighting_time: time,
          content: text,
          image_url: uploadedImageUrl,
        }),
        SUPABASE_QUERY_TIMEOUT_MS,
        "[timeline] pet_sightings insert",
      );
      if (sightingError) {
        console.warn("[timeline] pet_sightings insert warning", { petId: id, error: sightingError.message });
      }
    }

    const displayAddress = getDisplayAddress(String(row.location || ""), row.manual_address || null);
    const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
    const petUrl = `${siteUrl}/sos/${encodeURIComponent(id)}`;
    const adminCaseUrl = `${siteUrl}/admin/dashboard?tab=approved&case=${encodeURIComponent(id)}`;
    const origin = req.headers.get("origin") || siteUrl;

    const reporterContactParts: string[] = [];
    if (validatedReporterPhone) reporterContactParts.push(`電話 ${validatedReporterPhone}`);
    if (reporterEmail) reporterContactParts.push(`電郵 ${reporterEmail}`);
    const reporterContactSummary = reporterContactParts.join("｜");

    // Immediate Telegram alert to admin with direct deep link to this case (for instant spam deletion if needed)
    await sendAdminWhatsAppAlert(
      `👀【新目擊已即時公開】${row.pet_name || "未命名毛孩"}\n⏰ 時間：${time}\n📝 內容：${text}${reporterContactSummary ? `\n📞 報料人聯絡（不公開）：${reporterContactSummary}` : ""}\n🔗 前台個案：${petUrl}\n🛠️ 後台管理（可一鍵刪除）：${adminCaseUrl}`,
    ).catch(() => {});

    // If guest provided email, send branded confirmation / account activation link
    if (!authedUserId && reporterEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      try {
        const { data: linkData } = await admin.auth.admin.generateLink({
          type: "magiclink",
          email: reporterEmail,
          options: { redirectTo: petUrl },
        });
        const hashedToken = linkData?.properties?.hashed_token;
        if (hashedToken) {
          const confirmUrl = new URL("/auth/confirm", siteUrl);
          confirmUrl.searchParams.set("token_hash", hashedToken);
          confirmUrl.searchParams.set("type", "magiclink");
          confirmUrl.searchParams.set("next", `/sos/${encodeURIComponent(id)}`);
          await sendDayDayPetEmail({
            to: reporterEmail,
            from: "日日寵 DayDayPet <info@daydaypethk.com>",
            replyTo: "info@daydaypethk.com",
            subject: `日日寵 DayDayPet — 已收到你對「${row.pet_name || "毛孩"}」嘅目擊回報`,
            heading: "多謝你幫手回報目擊線索！",
            bodyLines: [
              `你對「${row.pet_name || "毛孩"}」提交嘅目擊線索已即時顯示喺實時目擊時間軸。`,
              "如果你想開通／登入日日寵帳戶以便日後追蹤個案，請點擊下方確認連結：",
            ],
            ctaLabel: "確認電郵並查看個案",
            ctaUrl: confirmUrl.toString(),
          }).catch(() => {});
        }
      } catch {
        // non-blocking
      }
    }

    const adminWhatsappNumber = String(process.env.ADMIN_WHATSAPP_NUMBER || "").trim();
    if (adminWhatsappNumber) {
      try {
        await notifyAdminPendingSightingByWhatsApp({
          phone: adminWhatsappNumber,
          petName: row.pet_name || "未命名毛孩",
          reportedAt: new Date().toLocaleString("zh-HK", {
            timeZone: "Asia/Hong_Kong",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }),
          approvalUrl: adminCaseUrl,
        });
      } catch (error) {
        console.warn("[timeline] admin WhatsApp notify failed", {
          petId: id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const ownerUserId = row.user_id ? String(row.user_id) : null;
    if (ownerUserId && ownerUserId !== authedUserId) {
      try {
        await createNotification({
          userId: ownerUserId,
          petId: id,
          title: "🚨 有人剛目擊到疑似你的毛孩",
          content: `地點在 ${displayAddress}。請立刻到小鈴鐺或時間軸查看詳情。`,
        });
        await createNotificationDispatchLog({
          petId: id,
          ownerUserId,
          channel: "in_app_owner_sighting",
          status: "sent",
          metadata: {
            triggeredByUserId: authedUserId,
          },
        });
      } catch (error) {
        console.warn("[timeline] in-app owner notify failed", {
          petId: id,
          ownerUserId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    try {
      const ownerEmail = await resolveUserEmailById(ownerUserId);
      if (ownerEmail) {
        const petName = row.pet_name || "你的毛孩";
        const emailResult = await sendDayDayPetEmail({
          to: ownerEmail,
          from: "日日寵 DayDayPet <info@daydaypethk.com>",
          replyTo: "info@daydaypethk.com",
          subject: `日日寵 DayDayPet —「${petName}」有最新目擊消息`,
          heading: `「${petName}」有最新目擊回報！`,
          bodyLines: [
            `有熱心街坊剛剛喺日日寵尋寵地圖為「${petName}」提交咗最新目擊線索：`,
            `目擊時間：${time}`,
            `目擊地點：${locationPart || displayAddress}`,
            `目擊內容：${rawText}`,
            ...(reporterContactSummary
              ? [`報料人聯絡方法（只供你同平台管理員查看，唔會公開）：${reporterContactSummary}`]
              : []),
            "請立即聯絡報料人或點擊下方按鈕查看詳情及最新目擊時間軸。",
          ],
          ctaLabel: "查看最新目擊線索",
          ctaUrl: petUrl,
        });
        await createNotificationDispatchLog({
          petId: id,
          ownerUserId,
          channel: "email_owner_sighting",
          status: emailResult.ok ? "sent" : "failed",
          metadata: {
            triggeredByUserId: authedUserId,
            receiverLabel: "原主人電郵（新目擊）",
            receiverContact: ownerEmail,
            reason: emailResult.ok ? null : emailResult.reason,
          },
        });
      }
    } catch (error) {
      console.warn("[timeline] owner email notify failed", {
        petId: id,
        ownerUserId,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    try {
      const district = (row.district || "").trim() || "全港";
      const targetUrl = origin ? `${origin}/?petId=${encodeURIComponent(id)}` : `/?petId=${encodeURIComponent(id)}`;
      await sendDistrictWebPush({
        district,
        excludeUserId: authedUserId || undefined,
        payload: {
          kind: "NEW_SIGHTING",
          district,
          petId: id,
          title: "有最新目擊回報！",
          body: `${time}：${text}`,
          icon: row.image_url || undefined,
          url: targetUrl,
          tag: `daydaypet:NEW_SIGHTING:${id}`,
        },
      });
    } catch (error) {
      console.warn("[timeline] district web push failed", {
        petId: id,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const viewerIsAdmin = authedUserId
      ? (await getUserRoleServer(authedUserId, authResult.user?.email)) === "admin"
      : false;
    const canSeePrivateContact =
      viewerIsAdmin || (Boolean(authedUserId) && Boolean(ownerUserId) && authedUserId === ownerUserId);
    const normalizedUpdatedTimeline = normalizeTimeline(updated?.timeline);

    return NextResponse.json({
      sightingId,
      timeline: canSeePrivateContact
        ? normalizedUpdatedTimeline
        : stripPrivateTimelineContact(normalizedUpdatedTimeline),
      district: row.district ?? null,
      petName: row.pet_name ?? "",
      imageUrl: row.image_url ?? "",
      address: displayAddress,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
    });
  } catch (error) {
    console.error("[timeline] unhandled route error", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { id } = await ctx.params;
  if (!id || !isUuid(id)) {
    return NextResponse.json({ error: "Invalid pet id" }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as {
    sightingId?: string;
    index?: number;
  } | null;

  const admin = supabaseAdmin();
  const { data: row, error } = await admin.from("pets").select("id,timeline").eq("id", id).maybeSingle();
  if (error || !row) {
    return NextResponse.json({ error: error?.message || "Not found" }, { status: 404 });
  }

  const cur = normalizeTimeline(row.timeline);
  let next = cur;
  if (body?.sightingId) {
    next = cur.filter((item) => item.id !== body.sightingId);
  } else if (typeof body?.index === "number" && body.index >= 0 && body.index < cur.length) {
    next = cur.filter((_, idx) => idx !== body.index);
  } else {
    return NextResponse.json({ error: "Missing sightingId or index" }, { status: 400 });
  }

  const { error: updErr } = await admin.from("pets").update({ timeline: next }).eq("id", id);
  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, timeline: next });
}
