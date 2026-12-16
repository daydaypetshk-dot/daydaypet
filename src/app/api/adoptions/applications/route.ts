export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { ok: true, items: [], message: "日日寵已停用平台內收集領養／暫托申請表，請直接聯絡負責機構。" },
    { status: 200 },
  );
}

export async function POST() {
  return NextResponse.json(
    { error: "為保障個人私隱，日日寵不再收集領養／暫托申請表，請直接聯絡負責機構。" },
    { status: 410 },
  );
}

export async function PATCH() {
  return NextResponse.json(
    { error: "此功能已停用，請由機構自行聯絡申請人。" },
    { status: 410 },
  );
}
