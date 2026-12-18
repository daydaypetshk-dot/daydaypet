import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const cooldownMap = new Map<string, number>();

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      email?: string;
      password?: string;
      redirectTo?: string;
    } | null;

    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "請輸入有效嘅電郵地址。" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ ok: false, error: "密碼最少需要 8 個字元。" }, { status: 400 });
    }

    const now = Date.now();
    const last = cooldownMap.get(email) || 0;
    if (now - last < 30_000) {
      return NextResponse.json({ ok: false, error: "剛已寄出確認信，請等 30 秒後再試。" }, { status: 429 });
    }

    const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
    let nextPath = "/";
    if (body?.redirectTo) {
      try {
        const u = new URL(body.redirectTo);
        nextPath = `${u.pathname}${u.search}` || "/";
      } catch {
        if (body.redirectTo.startsWith("/") && !body.redirectTo.startsWith("//")) {
          nextPath = body.redirectTo;
        }
      }
    }

    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { redirectTo: `${siteUrl}${nextPath}` },
    });

    if (error || !data?.properties?.hashed_token) {
      const msg = String(error?.message || "");
      if (/already|registered|exists/i.test(msg)) {
        return NextResponse.json(
          {
            ok: false,
            error: "此電郵已經註冊過帳戶。請直接用密碼登入，或按「忘記或設定密碼」重新設定密碼。",
          },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: false, error: msg || "註冊失敗，請稍後再試。" }, { status: 500 });
    }

    const confirmUrl = new URL("/auth/confirm", siteUrl);
    confirmUrl.searchParams.set("token_hash", data.properties.hashed_token);
    confirmUrl.searchParams.set("type", "signup");
    confirmUrl.searchParams.set("next", nextPath);

    const sendRes = await sendDayDayPetEmail({
      to: email,
      from: "日日寵 DayDayPet <info@daydaypethk.com>",
      replyTo: "info@daydaypethk.com",
      subject: "日日寵 DayDayPet — 請確認電郵以開通帳戶",
      heading: "歡迎加入日日寵 DayDayPet！",
      bodyLines: [
        "多謝你註冊日日寵 DayDayPet 帳戶。",
        "為確保電郵真確，請點擊下方按鈕確認電郵地址，確認後即可正式開通並使用電郵及密碼登入：",
        "如非你本人註冊，請忽略此電郵。",
      ],
      ctaLabel: "確認電郵並開通帳戶",
      ctaUrl: confirmUrl.toString(),
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        { ok: false, error: `確認信寄送失敗（${sendRes.reason || "電郵服務暫時無法連線"}），請稍後再試。` },
        { status: 502 },
      );
    }

    cooldownMap.set(email, now);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "註冊失敗，請稍後再試。" },
      { status: 500 },
    );
  }
}
