import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const emailCooldown = new Map<string, number>();
const ipBucket = new Map<string, { count: number; resetAt: number }>();

const EMAIL_COOLDOWN_MS = 30_000;
const IP_WINDOW_MS = 10 * 60_000;
const IP_MAX_REQUESTS = 15;

const ALLOWED_REDIRECT_HOSTS = new Set([
  "daydaypethk.com",
  "www.daydaypethk.com",
  "traedaydaypet2026059um9.vercel.app",
  "localhost",
  "127.0.0.1",
]);

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip") || "unknown";
}

function sanitizeRedirectUrl(raw: unknown, req: NextRequest): string {
  const fallback = getCanonicalSiteUrl(req.nextUrl.origin);
  const str = String(raw || "").trim();
  if (!str) return fallback;
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return fallback;
    const reqHost = req.nextUrl.hostname;
    if (ALLOWED_REDIRECT_HOSTS.has(parsed.hostname) || parsed.hostname === reqHost) {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return fallback;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      email?: string;
      redirectTo?: string;
      context?: "member" | "merchant" | "sos";
    } | null;

    const email = String(body?.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "請輸入有效嘅電郵地址。" }, { status: 400 });
    }

    const now = Date.now();
    const ip = getClientIp(req);
    const ipEntry = ipBucket.get(ip);
    if (ipEntry && now < ipEntry.resetAt) {
      if (ipEntry.count >= IP_MAX_REQUESTS) {
        return NextResponse.json(
          { ok: false, error: "操作過於頻繁，請幾分鐘後再試。" },
          { status: 429 },
        );
      }
      ipEntry.count += 1;
    } else {
      ipBucket.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    }

    const lastSent = emailCooldown.get(email) || 0;
    const waitSec = Math.ceil((EMAIL_COOLDOWN_MS - (now - lastSent)) / 1000);
    if (now - lastSent < EMAIL_COOLDOWN_MS) {
      return NextResponse.json(
        { ok: false, error: `剛已寄出登入連結，請等 ${waitSec} 秒後再重試。` },
        { status: 429 },
      );
    }

    const redirectTo = sanitizeRedirectUrl(body?.redirectTo, req);
    const context = body?.context === "merchant" || body?.context === "sos" ? body.context : "member";

    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: {
        redirectTo,
      },
    });

    const hashedToken = data?.properties?.hashed_token;
    if (error || !hashedToken) {
      return NextResponse.json(
        { ok: false, error: error?.message || "無法產生登入驗證連結，請稍後再試。" },
        { status: 500 },
      );
    }

    // Build a same-domain confirmation URL so Yahoo/Outlook link scanners do NOT consume the 1-time OTP token
    // AND the link domain matches From: info@daydaypethk.com for better inbox deliverability.
    let targetOrigin = getCanonicalSiteUrl(req.nextUrl.origin);
    let nextPath = "/";
    try {
      const parsedRedirect = new URL(redirectTo);
      targetOrigin = parsedRedirect.origin;
      nextPath = `${parsedRedirect.pathname}${parsedRedirect.search}` || "/";
    } catch {
      // keep fallback
    }

    const confirmUrl = new URL("/auth/confirm", targetOrigin);
    confirmUrl.searchParams.set("token_hash", hashedToken);
    confirmUrl.searchParams.set("type", "magiclink");
    confirmUrl.searchParams.set("next", nextPath);

    const isMerchant = context === "merchant";

    const sendRes = await sendDayDayPetEmail({
      to: email,
      from: "日日寵 DayDayPet <info@daydaypethk.com>",
      replyTo: "info@daydaypethk.com",
      subject: isMerchant
        ? "日日寵 DayDayPet — 商戶中心登入連結"
        : "日日寵 DayDayPet — 你的登入驗證連結",
      heading: isMerchant ? "日日寵商戶中心登入連結" : "日日寵 DayDayPet 登入連結",
      bodyLines: [
        isMerchant
          ? "你好！我們收到你透過此電郵申請登入「日日寵 DayDayPet 商戶中心」。"
          : "你好！我們收到你透過此電郵申請登入「日日寵 DayDayPet」。",
        "請點擊下方按鈕前往日日寵確認頁面完成登入（連結於 1 小時內有效，僅限使用一次）：",
        "如非你本人操作，請忽略此電郵，你的帳戶資料不會受任何影響。",
      ],
      ctaLabel: isMerchant ? "前往日日寵商戶中心登入" : "前往日日寵 DayDayPet 登入",
      ctaUrl: confirmUrl.toString(),
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        { ok: false, error: `驗證信寄送失敗（${sendRes.reason || "電郵服務暫時無法連線"}），請稍後再試。` },
        { status: 502 },
      );
    }

    emailCooldown.set(email, now);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "寄送登入連結失敗，請稍後再試。" },
      { status: 500 },
    );
  }
}
