import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const cooldownMap = new Map<string, number>();

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      email?: string;
      next?: string;
    } | null;

    const email = String(body?.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "請輸入有效嘅電郵地址。" }, { status: 400 });
    }

    const now = Date.now();
    const last = cooldownMap.get(email) || 0;
    if (now - last < 30_000) {
      return NextResponse.json({ ok: false, error: "剛已寄出重設密碼連結，請等 30 秒後再試。" }, { status: 429 });
    }

    const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${siteUrl}/auth/reset-password` },
    });

    if (error || !data?.properties?.hashed_token) {
      const msg = String(error?.message || "");
      if (/not found|no user/i.test(msg)) {
        return NextResponse.json(
          { ok: false, error: "搵唔到呢個電郵嘅帳戶紀錄，請先註冊新帳戶或使用免密碼連結登入。" },
          { status: 404 },
        );
      }
      return NextResponse.json({ ok: false, error: msg || "無法產生重設密碼連結，請稍後再試。" }, { status: 500 });
    }

    const returnTo = body?.next && body.next.startsWith("/") && !body.next.startsWith("//") ? body.next : "/";
    const confirmUrl = new URL("/auth/confirm", siteUrl);
    confirmUrl.searchParams.set("token_hash", data.properties.hashed_token);
    confirmUrl.searchParams.set("type", "recovery");
    confirmUrl.searchParams.set("next", `/auth/reset-password?next=${encodeURIComponent(returnTo)}`);

    const sendRes = await sendDayDayPetEmail({
      to: email,
      from: "日日寵 DayDayPet <info@daydaypethk.com>",
      replyTo: "info@daydaypethk.com",
      subject: "日日寵 DayDayPet — 設定／重設帳戶密碼連結",
      heading: "設定或重設你的日日寵密碼",
      bodyLines: [
        "你好！我們收到你為此電郵帳戶設定或重設密碼嘅申請。",
        "請點擊下方按鈕前往日日寵頁面設定新密碼（連結於 1 小時內有效，僅限使用一次）：",
        "如非你本人操作，請忽略此電郵，你的原密碼不會被更改。",
      ],
      ctaLabel: "前往設定新密碼",
      ctaUrl: confirmUrl.toString(),
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        { ok: false, error: `重設密碼信寄送失敗（${sendRes.reason || "電郵服務暫時無法連線"}），請稍後再試。` },
        { status: 502 },
      );
    }

    cooldownMap.set(email, now);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "寄送重設密碼連結失敗，請稍後再試。" },
      { status: 500 },
    );
  }
}
