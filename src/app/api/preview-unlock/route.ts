export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { computePreviewAccessToken, PREVIEW_COOKIE_NAME } from "@/lib/auth/preview-lock";

export async function POST(req: NextRequest) {
  const expected = process.env.SITE_PREVIEW_PASSWORD?.trim() || "";
  if (!expected) {
    return NextResponse.json({ ok: true });
  }

  const body = (await req.json().catch(() => null)) as { password?: string } | null;
  const input = String(body?.password ?? "").trim();
  if (!input || input !== expected) {
    return NextResponse.json({ error: "密碼不正確，請重新輸入。" }, { status: 401 });
  }

  const token = await computePreviewAccessToken(expected);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PREVIEW_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
  return res;
}
