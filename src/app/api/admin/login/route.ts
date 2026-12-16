export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/security/rate-limit";
import {
  extractTotpMeta,
  hashBackupCode,
  signTwoFactorCookie,
  TWO_FACTOR_COOKIE_NAME,
  verifyTotpCode,
} from "@/lib/security/totp";
import { supabaseAdmin } from "@/lib/supabase/admin";

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; totpCode?: string };
  try {
    body = (await req.json()) as { email?: string; password?: string; totpCode?: string };
  } catch {
    return NextResponse.json({ error: "無效請求格式" }, { status: 400 });
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const totpCode = String(body.totpCode || "").trim();
  if (!email || !password) {
    return NextResponse.json({ error: "請輸入電子郵件及密碼" }, { status: 400 });
  }

  const ip = getClientIp(req);
  const ipKey = `admin-login:ip:${ip}`;
  const emailKey = `admin-login:email:${email}`;

  const ipLimit = checkLoginRateLimit(ipKey);
  const emailLimit = checkLoginRateLimit(emailKey);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    const waitSec = Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds);
    const waitMin = Math.max(1, Math.ceil(waitSec / 60));
    return NextResponse.json(
      {
        error: `登入失敗次數過多，為保障安全帳號已暫時鎖定，請於約 ${waitMin} 分鐘後再試。`,
        retryAfterSeconds: waitSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(waitSec) },
      },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Missing Supabase env." }, { status: 500 });
  }

  const cookieStore = await cookies();
  const cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }> = [];
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(list) {
        for (const item of list) {
          cookiesToSet.push(item);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    const f1 = recordLoginFailure(ipKey);
    const f2 = recordLoginFailure(emailKey);
    const remaining = Math.min(f1.remainingAttempts, f2.remainingAttempts);
    if (f1.locked || f2.locked) {
      return NextResponse.json(
        {
          error: "登入失敗次數過多（已連續 5 次失敗），為保障安全已暫時鎖定 15 分鐘。",
          retryAfterSeconds: Math.max(f1.retryAfterSeconds, f2.retryAfterSeconds),
        },
        { status: 429 },
      );
    }
    return NextResponse.json(
      {
        error: `帳號或密碼不正確（尚餘 ${remaining} 次嘗試機會）。`,
      },
      { status: 401 },
    );
  }

  // Check if TOTP 2FA is enabled for this admin account
  const existingAppMeta =
    data.user.app_metadata && typeof data.user.app_metadata === "object"
      ? (data.user.app_metadata as Record<string, unknown>)
      : {};
  const totp = extractTotpMeta(existingAppMeta);

  if (totp.enabled && totp.secret) {
    if (!totpCode) {
      // Step 1 passed (password OK), do NOT set session cookies yet; prompt for 6-digit TOTP or backup code
      return NextResponse.json({
        ok: false,
        require2fa: true,
        message: "請輸入手機驗證 App 顯示嘅 6 位數字（或使用後備碼）。",
      });
    }

    let verified = verifyTotpCode(totp.secret, totpCode);
    let usedBackupCode = false;

    if (!verified && totpCode.length >= 6) {
      const hashes = Array.isArray(totp.backupCodeHashes) ? [...totp.backupCodeHashes] : [];
      const idx = hashes.indexOf(hashBackupCode(totpCode));
      if (idx !== -1) {
        verified = true;
        usedBackupCode = true;
        hashes.splice(idx, 1);
        const admin = supabaseAdmin();
        await admin.auth.admin.updateUserById(data.user.id, {
          app_metadata: {
            ...existingAppMeta,
            totp_2fa: {
              ...totp,
              backupCodeHashes: hashes,
            },
          },
        });
      }
    }

    if (!verified) {
      const f1 = recordLoginFailure(ipKey);
      const f2 = recordLoginFailure(emailKey);
      const remaining = Math.min(f1.remainingAttempts, f2.remainingAttempts);
      return NextResponse.json(
        {
          ok: false,
          require2fa: true,
          error: `6 位驗證碼或後備碼不正確（尚餘 ${remaining} 次嘗試機會）。`,
        },
        { status: 401 },
      );
    }

    clearLoginFailures(ipKey);
    clearLoginFailures(emailKey);

    const res = NextResponse.json({
      ok: true,
      userId: data.user.id,
      email: data.user.email,
      usedBackupCode,
    });
    for (const c of cookiesToSet) {
      res.cookies.set(c.name, c.value, c.options as Parameters<typeof res.cookies.set>[2]);
    }
    res.cookies.set(TWO_FACTOR_COOKIE_NAME, signTwoFactorCookie(data.user.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  }

  // Zero lockout: if admin has NOT completed 2FA setup yet, allow login and flag needs2faSetup
  clearLoginFailures(ipKey);
  clearLoginFailures(emailKey);

  const res = NextResponse.json({
    ok: true,
    userId: data.user.id,
    email: data.user.email,
    needs2faSetup: true,
  });
  for (const c of cookiesToSet) {
    res.cookies.set(c.name, c.value, c.options as Parameters<typeof res.cookies.set>[2]);
  }
  return res;
}
