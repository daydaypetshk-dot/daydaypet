export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("secondhand_items")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (error.message.includes("secondhand_items") || error.code === "42P01") {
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

  const id = String(body?.id || "").trim();
  const status = body?.status !== undefined ? String(body.status || "").trim() : undefined;
  const adminNote = body?.admin_note !== undefined ? String(body.admin_note).trim() : undefined;
  if (!id) return NextResponse.json({ error: "缺少商品編號" }, { status: 400 });
  if (status !== undefined && !["pending", "approved", "sold", "rejected"].includes(status)) {
    return NextResponse.json({ error: "狀態無效" }, { status: 400 });
  }
  if (status === "rejected" && !adminNote) {
    return NextResponse.json({ error: "未通過／下架前必須填寫原因" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (adminNote !== undefined) updates.admin_note = adminNote || null;
  if (typeof body?.title === "string" && body.title.trim()) updates.title = body.title.trim();
  if (typeof body?.category === "string" && body.category.trim()) updates.category = body.category.trim();
  if (typeof body?.condition === "string" && body.condition.trim()) updates.condition = body.condition.trim();
  if (typeof body?.is_free === "boolean") {
    updates.is_free = body.is_free;
    if (body.is_free) updates.price_hkd = 0;
  }
  if (body?.price_hkd !== undefined && !updates.is_free) {
    updates.price_hkd = Math.max(0, Number(body.price_hkd) || 0);
  }
  if (typeof body?.district === "string" && body.district.trim()) updates.district = body.district.trim();
  if (typeof body?.description === "string" && body.description.trim()) updates.description = body.description.trim();
  if (typeof body?.whatsapp_number === "string") updates.whatsapp_number = body.whatsapp_number.trim() || null;
  if (typeof body?.contact_info === "string") updates.contact_info = body.contact_info.trim() || null;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "沒有需要更新的欄位" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("secondhand_items")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let emailNotified = false;
  if (status === "rejected" && data?.user_id) {
    const recipient = await resolveUserEmailById(data.user_id);
    if (recipient) {
      const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailRes = await sendDayDayPetEmail({
        to: recipient,
        subject: `【日日寵 DayDayPet】你嘅市集物品「${data.title || "二手寵物用品"}」未能通過審批`,
        heading: `市集物品「${data.title || "二手寵物用品"}」未通過審批`,
        bodyLines: [
          `你好，你喺日日寵寵物市集提交嘅物品「${data.title || "二手寵物用品"}」暫時未能上架。`,
          `原因：${adminNote}`,
          "你可以按照以上提示補充或修正資料後，重新提交審批。",
        ],
        ctaLabel: "前往寵物市集",
        ctaUrl: `${siteUrl}/market`,
      });
      emailNotified = emailRes.ok;
    }
  }

  return NextResponse.json({ ok: true, item: data, emailNotified });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("secondhand_items").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
