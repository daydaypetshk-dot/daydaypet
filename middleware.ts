import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { computePreviewAccessToken, PREVIEW_COOKIE_NAME } from "@/lib/auth/preview-lock";
import { createSupabaseMiddlewareClient } from "@/lib/supabase/middleware";

const PREVIEW_PUBLIC_PATHS = [
  "/preview-lock",
  "/auth",
  "/auth/callback",
  "/auth/confirm",
  "/auth/reset-password",
  "/manifest.json",
  "/sw.js",
  "/logo.png",
  "/robots.txt",
];

function isPreviewPublicPath(pathname: string): boolean {
  if (PREVIEW_PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }
  if (/\.(png|jpg|jpeg|webp|svg|ico|json|xml|txt|webmanifest)$/i.test(pathname)) {
    return true;
  }
  return false;
}

const SOCIAL_PREVIEW_BOT_RE =
  /(WhatsApp|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Line|Discordbot|Slackbot|LinkedInBot|Threads|Meta-ExternalAgent)/i;

function isSocialPreviewAllowed(req: NextRequest, pathname: string): boolean {
  if (!pathname.startsWith("/sos/") && !pathname.startsWith("/guide/")) {
    return false;
  }
  const ua = req.headers.get("user-agent") || "";
  return SOCIAL_PREVIEW_BOT_RE.test(ua);
}

export async function middleware(req: NextRequest) {
  const previewPassword = process.env.SITE_PREVIEW_PASSWORD?.trim() || "";

  if (previewPassword) {
    const { pathname, search } = req.nextUrl;
    if (!isPreviewPublicPath(pathname) && !isSocialPreviewAllowed(req, pathname)) {
      const cookieVal = req.cookies.get(PREVIEW_COOKIE_NAME)?.value || "";
      const expectedToken = await computePreviewAccessToken(previewPassword);
      if (cookieVal !== expectedToken) {
        const lockUrl = req.nextUrl.clone();
        lockUrl.pathname = "/preview-lock";
        lockUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
        const redirectRes = NextResponse.redirect(lockUrl);
        redirectRes.headers.set("X-Robots-Tag", "noindex, nofollow");
        return redirectRes;
      }
    }
  }

  try {
    const { supabase, res } = createSupabaseMiddlewareClient(req);
    await supabase.auth.getUser();
    if (previewPassword) {
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return res;
  } catch {
    const nextRes = NextResponse.next();
    if (previewPassword) {
      nextRes.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return nextRes;
  }
}

export const config = {
  matcher: "/((?!api|_next/static|_next/image|favicon.ico).*)",
};
