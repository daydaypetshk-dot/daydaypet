export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import QRCode from "qrcode";

import { getSignedInUserServer } from "@/lib/auth/role";
import {
  buildOtpAuthUri,
  extractTotpMeta,
  generateBackupCodes,
  generateBase32Secret,
  hashBackupCode,
  signTwoFactorCookie,
  TWO_FACTOR_COOKIE_NAME,
  verifyTotpCode,
  verifyTwoFactorCookie,
  type TotpAppMetadata,
} from "@/lib/security/totp";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function saveTotpMeta(userId: string, existingAppMeta: Record<string, unknown>, nextTotp: TotpAppMetadata) {
  const admin = supabaseAdmin();
  const { error } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: {
      ...existingAppMeta,
      totp_2fa: nextTotp,
    },
  });
  if (error) throw new Error(error.message);
}

export async function GET() {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入帳戶" }, { status: 401 });

  const totp = extractTotpMeta(user.app_metadata);
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(TWO_FACTOR_COOKIE_NAME)?.value;
  const verifiedThisSession = !totp.enabled || verifyTwoFactorCookie(cookieVal, user.id);

  return NextResponse.json({
    ok: true,
    enabled: Boolean(totp.enabled),
    enrolledAt: totp.enrolledAt ?? null,
    backupCodesRemaining: Array.isArray(totp.backupCodeHashes) ? totp.backupCodeHashes.length : 0,
    verifiedThisSession,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入帳戶" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    action?: "setup" | "confirm" | "verify" | "disable";
    code?: string;
  } | null;

  const action = body?.action;
  const code = String(body?.code || "").trim();
  const existingAppMeta =
    user.app_metadata && typeof user.app_metadata === "object"
      ? (user.app_metadata as Record<string, unknown>)
      : {};
  const totp = extractTotpMeta(existingAppMeta);

  // 1. Start 2FA setup: generate pendingSecret + QR code (does NOT lock account!)
  if (action === "setup") {
    const pendingSecret = generateBase32Secret(20);
    await saveTotpMeta(user.id, existingAppMeta, {
      ...totp,
      pendingSecret,
    });
    const otpauthUri = buildOtpAuthUri({
      secret: pendingSecret,
      email: user.email || user.id,
      issuer: "日日寵 DayDayPet",
    });
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
      width: 240,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    return NextResponse.json({
      ok: true,
      secret: pendingSecret,
      otpauthUri,
      qrDataUrl,
    });
  }

  // 2. Confirm setup with 6-digit code -> activate 2FA & return one-time backup codes ONCE
  if (action === "confirm") {
    const pendingSecret = String(totp.pendingSecret || "");
    if (!pendingSecret) {
      return NextResponse.json({ error: "請先按「開始設定」生成 QR code。" }, { status: 400 });
    }
    if (!verifyTotpCode(pendingSecret, code)) {
      return NextResponse.json(
        { error: "6 位驗證碼不正確或已過期，請核對手機驗證 App 最新數字再試。" },
        { status: 400 },
      );
    }

    const backupCodes = generateBackupCodes(8);
    const backupCodeHashes = backupCodes.map(hashBackupCode);

    await saveTotpMeta(user.id, existingAppMeta, {
      enabled: true,
      secret: pendingSecret,
      pendingSecret: null,
      backupCodeHashes,
      enrolledAt: new Date().toISOString(),
    });

    const res = NextResponse.json({
      ok: true,
      enabled: true,
      backupCodes,
    });
    res.cookies.set(TWO_FACTOR_COOKIE_NAME, signTwoFactorCookie(user.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  }

  // 3. Verify 6-digit TOTP code OR one-time backup code for current session (used by /merchant gate)
  if (action === "verify") {
    if (!totp.enabled || !totp.secret) {
      return NextResponse.json({ ok: true, usedBackupCode: false });
    }
    let valid = verifyTotpCode(totp.secret, code);
    let usedBackupCode = false;
    let remainingHashes = Array.isArray(totp.backupCodeHashes) ? [...totp.backupCodeHashes] : [];

    if (!valid && code.length >= 6) {
      const candidateHash = hashBackupCode(code);
      const idx = remainingHashes.indexOf(candidateHash);
      if (idx !== -1) {
        valid = true;
        usedBackupCode = true;
        remainingHashes.splice(idx, 1);
        await saveTotpMeta(user.id, existingAppMeta, {
          ...totp,
          backupCodeHashes: remainingHashes,
        });
      }
    }

    if (!valid) {
      return NextResponse.json(
        { error: "驗證碼或後備碼不正確，請重新輸入。" },
        { status: 401 },
      );
    }

    const res = NextResponse.json({
      ok: true,
      usedBackupCode,
      backupCodesRemaining: remainingHashes.length,
    });
    res.cookies.set(TWO_FACTOR_COOKIE_NAME, signTwoFactorCookie(user.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  }

  // 4. Disable 2FA (requires valid current 6-digit TOTP code or backup code)
  if (action === "disable") {
    if (!totp.enabled || !totp.secret) {
      return NextResponse.json({ ok: true, enabled: false });
    }
    const hashes = Array.isArray(totp.backupCodeHashes) ? totp.backupCodeHashes : [];
    const valid =
      verifyTotpCode(totp.secret, code) || hashes.includes(hashBackupCode(code));
    if (!valid) {
      return NextResponse.json(
        { error: "請輸入正確嘅 6 位驗證碼或後備碼以確認停用雙重驗證。" },
        { status: 401 },
      );
    }
    await saveTotpMeta(user.id, existingAppMeta, {
      enabled: false,
      secret: null,
      pendingSecret: null,
      backupCodeHashes: [],
      enrolledAt: null,
    });
    const res = NextResponse.json({ ok: true, enabled: false });
    res.cookies.delete(TWO_FACTOR_COOKIE_NAME);
    return res;
  }

  return NextResponse.json({ error: "不支援的操作" }, { status: 400 });
}
