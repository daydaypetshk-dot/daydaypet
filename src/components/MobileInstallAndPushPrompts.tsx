"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/browser";

const INSTALL_DISMISS_KEY = "ddp_install_prompt_dismissed_at";
const PUSH_DISMISS_KEY = "ddp_push_prompt_dismissed_at";
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type AppScope = "main" | "admin" | "merchant";

function getAppScope(pathname: string): AppScope {
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/merchant")) return "merchant";
  return "main";
}

function getDismissKey(scope: AppScope): string {
  if (scope === "admin") return `${INSTALL_DISMISS_KEY}_admin`;
  if (scope === "merchant") return `${INSTALL_DISMISS_KEY}_merchant`;
  return INSTALL_DISMISS_KEY;
}

function isDismissedRecently(key: string): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markDismissed(key: string) {
  try {
    window.localStorage.setItem(key, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

export default function MobileInstallAndPushPrompts() {
  const pathname = usePathname() || "/";
  const appScope = getAppScope(pathname);
  const isAdminLogin = pathname.startsWith("/admin/login");
  const installDismissKey = getDismissKey(appScope);

  const [isSignedIn, setIsSignedIn] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [browserKind, setBrowserKind] = useState<"ios" | "firefox" | "chromium" | "other">("other");
  const [showManualSteps, setShowManualSteps] = useState(false);

  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [requestingPush, setRequestingPush] = useState(false);

  // Track real login state so /admin & /merchant install prompts appear ONLY AFTER login
  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) {
          setIsSignedIn(Boolean(data.user));
          setAuthChecked(true);
        }
      })
      .catch(() => {
        if (active) setAuthChecked(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setIsSignedIn(Boolean(session?.user));
        setAuthChecked(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isAdminLogin) {
      setShowInstallBanner(false);
      setShowPushPrompt(false);
      return;
    }

    // For /admin and /merchant, wait until auth check confirms user is logged in
    if ((appScope === "admin" || appScope === "merchant") && (!authChecked || !isSignedIn)) {
      setShowInstallBanner(false);
      return;
    }

    // Register service worker so Android Chrome fires native beforeinstallprompt
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const ua = window.navigator.userAgent || "";
    const iosDevice = /iPhone|iPad|iPod/i.test(ua);
    const isFirefox = /Firefox|FxiOS/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const mobileDevice = iosDevice || isAndroid || /Mobile/i.test(ua);
    const supportsNativeInstall =
      isAndroid && !isFirefox && /Chrome|EdgA|SamsungBrowser|CriOS/i.test(ua);

    setBrowserKind(
      iosDevice ? "ios" : isFirefox ? "firefox" : supportsNativeInstall ? "chromium" : "other",
    );

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

    // Push notification prompt on public site only (skip on /admin & /merchant)
    const canAskPush =
      appScope === "main" &&
      "Notification" in window &&
      window.Notification.permission === "default" &&
      !isDismissedRecently(PUSH_DISMISS_KEY);

    let pushTimer: number | null = null;
    if (canAskPush) {
      pushTimer = window.setTimeout(() => {
        setShowPushPrompt(true);
      }, 2800);
    } else {
      setShowPushPrompt(false);
    }

    let installTimer: number | null = null;
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!standalone && !isDismissedRecently(installDismissKey)) {
        setShowInstallBanner(true);
      }
    };

    const onAppInstalled = () => {
      setShowInstallBanner(false);
      setDeferredPrompt(null);
      markDismissed(installDismissKey);
    };

    if (mobileDevice && !standalone && !isDismissedRecently(installDismissKey)) {
      window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.addEventListener("appinstalled", onAppInstalled);

      // ONLY browsers that do NOT support 1-tap native install (iPhone Safari / Firefox Mobile)
      // show the manual steps banner on a timer. Android Chrome waits strictly for beforeinstallprompt!
      if (!supportsNativeInstall) {
        installTimer = window.setTimeout(() => {
          setShowInstallBanner(true);
        }, canAskPush ? 6000 : 1800);
      } else if (deferredPrompt) {
        setShowInstallBanner(true);
      }
    } else {
      setShowInstallBanner(false);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      if (pushTimer) window.clearTimeout(pushTimer);
      if (installTimer) window.clearTimeout(installTimer);
    };
  }, [appScope, authChecked, deferredPrompt, installDismissKey, isAdminLogin, isSignedIn]);

  const handleNativeOneTapInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setShowInstallBanner(false);
        markDismissed(installDismissKey);
      }
    } catch {
      // ignore
    } finally {
      setDeferredPrompt(null);
    }
  };

  const handleDismissInstall = () => {
    markDismissed(installDismissKey);
    setShowInstallBanner(false);
    setShowManualSteps(false);
  };

  const handleEnablePush = async () => {
    if (requestingPush || typeof window === "undefined" || !("Notification" in window)) return;
    setRequestingPush(true);
    try {
      const permission = await window.Notification.requestPermission();
      if (permission === "granted" || permission === "denied") {
        setShowPushPrompt(false);
      }
    } catch {
      setShowPushPrompt(false);
    } finally {
      setRequestingPush(false);
    }
  };

  const handleDismissPush = () => {
    markDismissed(PUSH_DISMISS_KEY);
    setShowPushPrompt(false);
  };

  // Prioritize Push prompt first so banners never stack on top of each other
  if (showPushPrompt) {
    return (
      <div className="fixed inset-x-3 bottom-4 z-[9990] mx-auto max-w-md rounded-3xl border border-amber-200 bg-white p-5 shadow-2xl ring-1 ring-black/10">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-2xl">
            🔔
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-black text-slate-900">開啟「街坊搜救推播」通知？</div>
            <p className="mt-1 text-sm font-medium leading-relaxed text-slate-600">
              關注地區有毛孩走失／被目擊，即使關閉網頁都收到緊急推播，幫附近毛孩多一雙眼。
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleDismissPush}
            className="min-h-[44px] flex-1 rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200"
          >
            唔開／稍後
          </button>
          <button
            type="button"
            disabled={requestingPush}
            onClick={() => void handleEnablePush()}
            className="min-h-[44px] flex-1 rounded-2xl bg-amber-500 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-600 disabled:opacity-60"
          >
            {requestingPush ? "開啟中…" : "🔔 立即開啟推播"}
          </button>
        </div>
      </div>
    );
  }

  if (showInstallBanner) {
    const hasOneTap = Boolean(deferredPrompt);
    const isPortal = appScope === "admin" || appScope === "merchant";
    const appName =
      appScope === "admin"
        ? "日日寵後台"
        : appScope === "merchant"
          ? "日日寵商戶"
          : "日日寵";

    const accentBorder =
      appScope === "admin"
        ? "border-slate-300"
        : appScope === "merchant"
          ? "border-orange-200"
          : "border-emerald-200";
    const accentBadge =
      appScope === "admin"
        ? "bg-slate-900 text-white"
        : appScope === "merchant"
          ? "bg-orange-100 text-orange-700"
          : "bg-emerald-100 text-emerald-700";
    const accentBtn =
      appScope === "admin"
        ? "bg-slate-900 hover:bg-slate-800"
        : appScope === "merchant"
          ? "bg-orange-600 hover:bg-orange-700"
          : "bg-emerald-600 hover:bg-emerald-700";

    return (
      <div
        className={[
          "fixed inset-x-3 bottom-4 z-[9990] mx-auto max-w-md rounded-3xl border bg-white p-5 shadow-2xl ring-1 ring-black/10",
          accentBorder,
        ].join(" ")}
      >
        <div className="flex items-start gap-3">
          <div
            className={[
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-2xl",
              accentBadge,
            ].join(" ")}
          >
            {appScope === "admin" ? "🛠️" : appScope === "merchant" ? "🏪" : "📲"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-black text-slate-900">
              {isPortal ? `將「${appName}」加入主畫面` : `將「${appName}」放上電話桌面，一撳即用`}
            </div>
            <p className="mt-1 text-sm font-medium leading-relaxed text-slate-600">
              {isPortal
                ? `加入主畫面，之後一㩒就入到「${appName}」（獨立圖示，唔會同主站撈亂）。`
                : "免下載 App、唔佔手機容量，10 秒放上電話桌面即刻用。"}
            </p>
          </div>
        </div>

        {/* Manual steps ONLY for browsers that do not support 1-tap install (iPhone Safari / Firefox) */}
        {!hasOneTap && showManualSteps ? (
          <div className="mt-3 rounded-2xl bg-slate-50 p-3.5 text-sm font-semibold leading-relaxed text-slate-800 ring-1 ring-slate-200/70">
            {browserKind === "ios" ? (
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  點選畫面下方中間嘅 <strong>「分享」圖示（方格加向上箭嘴 ⬆️）</strong>
                </li>
                <li>
                  向下滑揀選 <strong>「加入主畫面」</strong>
                </li>
                <li>
                  確認名稱為 <strong>「{appName}」</strong>，按右上角 <strong>「加入」</strong> 即完成！
                </li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  點選 Firefox 瀏覽器右上角／右下角 <strong>「⋮」選單</strong>
                </li>
                <li>
                  揀選 <strong>「加入主畫面」</strong>（Add to Home screen）
                </li>
                <li>
                  確認名稱為 <strong>「{appName}」</strong>，按 <strong>「新增」</strong> 即完成！
                </li>
              </ol>
            )}
          </div>
        ) : null}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleDismissInstall}
            className="min-h-[44px] flex-1 rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200"
          >
            唔使啦／稍後
          </button>
          {hasOneTap ? (
            <button
              type="button"
              onClick={() => void handleNativeOneTapInstall()}
              className={[
                "min-h-[44px] flex-1 rounded-2xl px-4 py-2.5 text-sm font-black text-white shadow-sm",
                accentBtn,
              ].join(" ")}
            >
              📲 立即加入主畫面
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowManualSteps((prev) => !prev)}
              className={[
                "min-h-[44px] flex-1 rounded-2xl px-4 py-2.5 text-sm font-black text-white shadow-sm",
                accentBtn,
              ].join(" ")}
            >
              {showManualSteps ? "收起步驟" : "📲 睇 3 步加入方法"}
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
