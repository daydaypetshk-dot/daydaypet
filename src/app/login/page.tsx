"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { supabaseBrowser } from "@/lib/supabase/browser";

function sanitizeNextPath(raw: string | null): string {
  const clean = String(raw || "").trim();
  if (!clean.startsWith("/") || clean.startsWith("//")) return "/";
  return clean;
}

function MemberLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => {
        if (!active) return;
        if (data.user) {
          router.replace(nextPath);
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [nextPath, router]);

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}${nextPath}` : nextPath;

  return (
    <main className="mx-auto max-w-md px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-black text-slate-900">🐾 登入／註冊日日寵會員</h1>
        <p className="mt-1 text-sm text-slate-600">
          登入後會自動返去你剛才瀏覽嘅頁面。
        </p>

        <div className="mt-5">
          {checking ? (
            <div className="py-8 text-center text-sm font-semibold text-slate-500">
              檢查登入狀態中…
            </div>
          ) : (
            <UnifiedAuthPanel
              context="member"
              redirectTo={redirectTo}
              onSuccessLogin={() => {
                router.replace(nextPath);
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}

export default function MemberLoginPage() {
  return (
    <div className="min-h-screen bg-[#faf8f5] text-slate-900">
      <UnifiedSiteHeader activeNav="sos" />
      <Suspense
        fallback={
          <main className="mx-auto max-w-md px-4 py-12 text-center text-sm text-slate-500">
            載入中…
          </main>
        }
      >
        <MemberLoginContent />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
