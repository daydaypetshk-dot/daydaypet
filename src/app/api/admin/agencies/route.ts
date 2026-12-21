export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import {
  loadAdoptionAgencies,
  saveAdoptionAgencies,
} from "@/app/api/adopt/agency/route";
import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const items = await loadAdoptionAgencies();
  return NextResponse.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    status?: "approved" | "rejected";
    admin_note?: string;
  } | null;

  const id = String(body?.id || "").trim();
  const status = body?.status;
  if (!id || (status !== "approved" && status !== "rejected")) {
    return NextResponse.json({ error: "無效參數" }, { status: 400 });
  }
  const adminNote = String(body?.admin_note || "").trim();
  if (status === "rejected" && !adminNote) {
    return NextResponse.json({ error: "未通過前請填寫原因" }, { status: 400 });
  }

  const list = await loadAdoptionAgencies();
  const idx = list.findIndex((a) => a.id === id);
  if (idx === -1) return NextResponse.json({ error: "找不到該機構申請" }, { status: 404 });

  const updated = {
    ...list[idx],
    status,
    admin_note: adminNote || null,
    reviewed_by: guard.user.email || guard.user.id,
    reviewed_at: new Date().toISOString(),
  };
  await saveAdoptionAgencies(list.map((a, i) => (i === idx ? updated : a)));

  if (updated.user_email) {
    const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
    void sendDayDayPetEmail({
      to: updated.user_email,
      subject:
        status === "approved"
          ? `【日日寵 DayDayPet】貴機構「${updated.org_name}」已獲批領養機構工作台權限！`
          : `【日日寵 DayDayPet】貴機構「${updated.org_name}」領養機構申請未通過`,
      heading:
        status === "approved"
          ? `恭喜！「${updated.org_name}」已開通領養機構工作台`
          : `「${updated.org_name}」領養機構申請未通過`,
      bodyLines:
        status === "approved"
          ? [
              `管理員已批核貴機構「${updated.org_name}」嘅認證申請。`,
              "你而家可以直接進入「領養機構工作台」自主上架及編輯待領養毛孩資料。",
            ]
          : [
              `貴機構「${updated.org_name}」嘅領養機構申請暫未能通過。`,
              `原因：${adminNote}`,
              "如有需要補充資料，歡迎重新提交或 WhatsApp 9359 7785 聯絡我們。",
            ],
      ctaLabel: "前往領養機構工作台",
      ctaUrl: `${siteUrl}/adopt/agency`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, item: updated });
}
