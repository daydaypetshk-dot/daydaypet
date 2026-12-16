"use client";

import { useEffect, useState } from "react";

const INSTALL_DISMISS_KEY = "ddp_install_prompt_dismissed_at";
const PUSH_DISMISS_KEY = "ddp_push_prompt_dismissed_at";
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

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
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [browserKind, setBrowserKind] = useState<"ios" | "firefox" | "chromium" | "other">("other");
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [appScope, setAppScope] = useState<"main" | "admin" | "merchant">("main");

  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [requestingPush, setRequestingPush] = useState(false);

  const installDismissKey =
    appScope === "admin"
      ? `${INSTALL_DISMISS_KEY}_admin`
      : appScope === "merchant"
        ? `${INSTALL_DISMISS_KEY}_merchant`
        : INSTALL_DISMISS_KEY;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pathname = window.location.pathname;
    const scope: "main" | "admin" | "merchant" = pathname.startsWith("/admin")
      ? "admin"
      : pathname.startsWith("/merchant")
        ? "merchant"
        : "main";
    setAppScope(scope);

    const dismissKey =
      scope === "admin"
        ? `${INSTALL_DISMISS_KEY}_admin`
        : scope === "merchant"
          ? `${INSTALL_DISMISS_KEY}_merchant`
          : INSTALL_DISMISS_KEY;

    // Register service worker so Android Chrome fires native beforeinstallprompt
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const ua = window.navigator.userAgent || "";
    const iosDevice = /iPhone|iPad|iPod/i.test(ua);
    const isFirefox = /Firefox|FxiOS/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const mobileDevice = iosDevice || isAndroid || /Mobile/i.test(ua);
    const supportsNativeInstall = isAndroid && !isFirefox && /Chrome|EdgA|SamsungBrowser|CriOS/i.test(ua);

    setBrowserKind(
      iosDevice ? "ios" : isFirefox ? "firefox" : supportsNativeInstall ? "chromium" : "other",
    );

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

    // Push notification prompt on public site only (skip on /admin)
    const canAskPush =
      scope !== "admin" &&
      "Notification" in window &&
      window.Notification.permission === "default" &&
      !isDismissedRecently(PUSH_DISMISS_KEY);

    let pushTimer: number | null = null;
    if (canAskPush) {
      pushTimer = window.setTimeout(() => {
        setShowPushPrompt(true);
      }, 2800);
    }

    let installTimer: number | null = null;
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!standalone && !isDismissedRecently(dismissKey)) {
        setShowInstallBanner(true);
      }
    };

    const onAppInstalled = () => {
      setShowInstallBanner(false);
      setDeferredPrompt(null);
      markDismissed(dismissKey);
    };

    if (mobileDevice && !standalone && !isDismissedRecently(dismissKey)) {
      window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.addEventListener("appinstalled", onAppInstalled);

      // ONLY browsers that do NOT support 1-tap native install (iPhone Safari / Firefox Mobile)
      // show the manual steps banner on a timer. Android Chrome waits strictly for beforeinstallprompt!
      if (!supportsNativeInstall) {
        installTimer = window.setTimeout(() => {
          setShowInstallBanner(true);
        }, canAskPush ? 6000 : 2200);
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      if (pushTimer) window.clearTimeout(pushTimer);
      if (installTimer) window.clearTimeout(installTimer);
    };
  }, []);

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
    const appTitle =
      appScope === "admin"
        ? "「日日寵後台」"
        : appScope === "merchant"
          ? "「日日寵商戶」"
          : "「日日寵」";

    return (
      <div className="fixed inset-x-3 bottom-4 z-[9990] mx-auto max-w-md rounded-3xl border border-emerald-200 bg-white p-5 shadow-2xl ring-1 ring-black/10">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-2xl">
            📲
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-black text-slate-900">
              將{appTitle}放上電話桌面，一撳即用
            </div>
            <p className="mt-1 text-sm font-medium leading-relaxed text-slate-600">
              免下載 App、唔佔手機容量，10 秒放上電話桌面即刻用。
            </p>
          </div>
        </div>

        {/* Manual steps ONLY for browsers that do not support 1-tap install (iPhone Safari / Firefox) */}
        {!hasOneTap && showManualSteps ? (
          <div className="mt-3 rounded-2xl bg-emerald-50/80 p-3.5 text-sm font-semibold leading-relaxed text-slate-800">
            {browserKind === "ios" ? (
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  點選畫面下方中間嘅 <strong>「分享」圖示（方格加向上箭嘴 ⬆️）</strong>
                </li>
                <li>
                  向下滑揀選 <strong>「加入主畫面」</strong>
                </li>
                <li>
                  按右上角 <strong>「加入」</strong> 就放好上電話桌面！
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
                  按 <strong>「新增」</strong> 就放好上電話桌面！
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
              className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
            >
              📲 立即加入主畫面
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowManualSteps((prev) => !prev)}
              className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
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
