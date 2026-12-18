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

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    status?: string;
    admin_note?: string;
  } | null;

  const id = String(body?.id || "").trim();
  const status = String(body?.status || "").trim();
  const adminNote = body?.admin_note !== undefined ? String(body.admin_note).trim() : undefined;
  if (!id) return NextResponse.json({ error: "缺少商品編號" }, { status: 400 });
  if (!["pending", "approved", "sold", "rejected"].includes(status)) {
    return NextResponse.json({ error: "狀態無效" }, { status: 400 });
  }
  if (status === "rejected" && !adminNote) {
    return NextResponse.json({ error: "退回前必須填寫原因" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("secondhand_items")
    .update({
      status,
      ...(adminNote !== undefined ? { admin_note: adminNote || null } : {}),
    })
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
