export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { createNotificationDispatchLog } from "@/lib/notifications/dispatch-log";
import { createNotification } from "@/lib/notifications/server";
import type { PetInsert } from "@/lib/pets/db";
import { extractPetImageUrls, syncPetPhotoEmbeddings } from "@/lib/pets/image-embedding";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { withTimeout } from "@/lib/server/promise-timeout";
import { getSystemSettings, renderSystemTemplate } from "@/lib/system-settings/server";
import { sendWhatsAppText } from "@/lib/whatsapp/client";

const SUPABASE_QUERY_TIMEOUT_MS = 10_000;

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  let body: { id?: string } & Partial<PetInsert>;
  try {
    body = (await req.json()) as { id?: string } & Partial<PetInsert>;
  } catch (err) {
    console.error("POST /api/admin/update-pet invalid JSON:", err);
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const petId = String(body.id || "").trim();
  if (!petId) {
    return NextResponse.json({ error: "Missing pet ID" }, { status: 400 });
  }

  const updatePayload: Partial<PetInsert> = { ...body };
  delete (updatePayload as any).id;

  const admin = supabaseAdmin();
  const { data: existing, error: existingError } = await withTimeout(
    admin.from("pets").select("*").eq("id", petId).maybeSingle(),
    SUPABASE_QUERY_TIMEOUT_MS,
    "[admin/update-pet] lookup",
  );
  if (existingError) {
    console.error("[admin/update-pet] lookup error:", existingError);
    return NextResponse.json({ error: existingError.message }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: "Pet not found" }, { status: 404 });
  }

  console.log("[admin/update-pet] update payload:", {
    petId,
    updatePayload,
    actorUserId: guard.user.id,
  });

  let updated: any = undefined;
  try {
    const result = await withTimeout(
      admin.from("pets").update(updatePayload).eq("id", petId).select("*").single(),
      SUPABASE_QUERY_TIMEOUT_MS,
      "[admin/update-pet] update",
    );
    if (result.error) throw result.error;
    updated = result.data;
  } catch (err: any) {
    console.error("[admin/update-pet] database update error:", err);
    return NextResponse.json(
      { error: err?.message || "Database update failed" },
      { status: 500 },
    );
  }

  const appUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  const petUrl = `${appUrl}/sos/${encodeURIComponent(updated.id)}`;
  const petName = updated.pet_name || "未命名毛孩";

  const approvalTransition = existing.status !== "approved" && updated.status === "approved";
  if (approvalTransition) {
    try {
      const ownerEmail = await resolveUserEmailById(updated.user_id);
      if (ownerEmail) {
        const emailResult = await sendDayDayPetEmail({
          to: ownerEmail,
          subject: `✅ 你的尋寵報料「${petName}」已正式上架｜日日寵 DayDayPet`,
          heading: `你的報料「${petName}」已通過審核上架！`,
          bodyLines: [
            `你好，你提交的尋寵個案「${petName}」已通過管理員審核並正式刊登於日日寵 SOS 尋寵地圖。`,
            "你而家可以打開個案頁面，一鍵下載 A4 街招 PDF、IG Story 轉發圖或複製 WhatsApp 尋寵文案發給街坊幫忙擴散！",
          ],
          ctaLabel: "🗺️ 立即查看個案及下載尋寵街招",
          ctaUrl: petUrl,
        });
        await createNotificationDispatchLog({
          petId: updated.id,
          ownerUserId: updated.user_id ?? null,
          channel: "email_reporter_approved",
          status: emailResult.ok ? "sent" : "failed",
          metadata: {
            triggeredByAdminUserId: guard.user.id,
            receiverLabel: "報料市民電郵",
            receiverContact: ownerEmail,
            reason: emailResult.ok ? null : emailResult.reason,
          },
        });
      }
      if (updated.user_id) {
        await createNotification({
          userId: updated.user_id,
          petId: updated.id,
          title: "你的報料已通過審核",
          content: `你提交的案件「${petName}」已正式上架。查看：${petUrl}`,
        }).catch(() => {});
      }
    } catch (notifyErr) {
      console.error("[admin/update-pet] post-approval notify error:", notifyErr);
    }
  }

  const reunitedTransition = existing.status !== "reunited" && updated.status === "reunited";
  if (reunitedTransition) {
    try {
      const ownerEmail = await resolveUserEmailById(updated.user_id);
      if (ownerEmail) {
        const emailResult = await sendDayDayPetEmail({
          to: ownerEmail,
          subject: `🎉 恭喜！「${petName}」已標記為平安尋回｜日日寵 DayDayPet`,
          heading: `好消息！「${petName}」已平安尋回！`,
          bodyLines: [
            `恭喜你！個案「${petName}」已更新為「🎉 已尋回／結案」，多謝你使用日日寵 SOS 尋寵地圖。`,
            "希望毛孩平平安安、健健康康！日後有需要隨時都可以喺日日寵搵附近獸醫、寵物公園同各種毛孩資訊。",
          ],
          ctaLabel: "🐾 返回日日寵首頁",
          ctaUrl: appUrl,
        });
        await createNotificationDispatchLog({
          petId: updated.id,
          ownerUserId: updated.user_id ?? null,
          channel: "email_case_reunited",
          status: emailResult.ok ? "sent" : "failed",
          metadata: {
            triggeredByAdminUserId: guard.user.id,
            receiverLabel: "報料市民電郵（已尋回）",
            receiverContact: ownerEmail,
            reason: emailResult.ok ? null : emailResult.reason,
          },
        });
      }
      if (updated.user_id) {
        await createNotification({
          userId: updated.user_id,
          petId: updated.id,
          title: "🎉 案件已標記為平安尋回",
          content: `恭喜！「${petName}」已標記為已尋回／結案。`,
        }).catch(() => {});
      }
    } catch (notifyErr) {
      console.error("[admin/update-pet] reunited notify error:", notifyErr);
    }
  }

  let embeddingSync: { ok: boolean; computed: number; error?: string } | null = null;
  if (updated?.id) {
    const urls = extractPetImageUrls(updated);
    if (urls.length > 0) {
      embeddingSync = await syncPetPhotoEmbeddings(updated.id, urls);
    }
  }

  return NextResponse.json({ success: true, data: updated, embedding_sync: embeddingSync });
}
