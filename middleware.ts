import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { createSupabaseMiddlewareClient } from "@/lib/supabase/middleware";

const PRIVATE_NOINDEX_PREFIXES = [
  "/admin",
  "/auth",
  "/messages",
  "/merchant",
  "/preview-lock",
];

function isPrivateNoindexPath(pathname: string): boolean {
  return PRIVATE_NOINDEX_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPrivate = isPrivateNoindexPath(pathname);
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");

  const applyHeaders = (response: NextResponse) => {
    if (isPrivate) {
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    if (isAdminPath) {
      response.headers.set(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, proxy-revalidate",
      );
      response.headers.set("Pragma", "no-cache");
      response.headers.set("Expires", "0");
    }
    return response;
  };

  try {
    const { supabase, res } = createSupabaseMiddlewareClient(req);
    await supabase.auth.getUser();
    return applyHeaders(res);
  } catch {
    return applyHeaders(NextResponse.next());
  }
}

export const config = {
  matcher: "/((?!api|_next/static|_next/image|favicon.ico).*)",
};
