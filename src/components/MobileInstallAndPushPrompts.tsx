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
  const [isIos, setIsIos] = useState(false);
  const [showIosSteps, setShowIosSteps] = useState(false);

  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [requestingPush, setRequestingPush] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Skip prompts on /admin routes
    if (window.location.pathname.startsWith("/admin")) return;

    const ua = window.navigator.userAgent || "";
    const iosDevice = /iPhone|iPad|iPod/i.test(ua);
    const mobileDevice = iosDevice || /Android|Mobile/i.test(ua);
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

    setIsIos(iosDevice);

    // Item 11: Push notification prompt if supported & not yet granted/denied & not dismissed
    const canAskPush =
      "Notification" in window &&
      window.Notification.permission === "default" &&
      !isDismissedRecently(PUSH_DISMISS_KEY);

    let pushTimer: number | null = null;
    if (canAskPush) {
      pushTimer = window.setTimeout(() => {
        setShowPushPrompt(true);
      }, 2800);
    }

    // Item 1: Mobile Add-to-Home-Screen prompt (never show if already standalone or dismissed)
    let installTimer: number | null = null;
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!standalone && !isDismissedRecently(INSTALL_DISMISS_KEY)) {
        setShowInstallBanner(true);
      }
    };

    if (mobileDevice && !standalone && !isDismissedRecently(INSTALL_DISMISS_KEY)) {
      window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      // On iOS Safari (no beforeinstallprompt) or Android browsers without event yet, show gentle banner
      installTimer = window.setTimeout(() => {
        setShowInstallBanner(true);
      }, canAskPush ? 6000 : 2200);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      if (pushTimer) window.clearTimeout(pushTimer);
      if (installTimer) window.clearTimeout(installTimer);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setShowInstallBanner(false);
          markDismissed(INSTALL_DISMISS_KEY);
        }
      } catch {
        // fallback to instructions
        setShowIosSteps(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowIosSteps((prev) => !prev);
  };

  const handleDismissInstall = () => {
    markDismissed(INSTALL_DISMISS_KEY);
    setShowInstallBanner(false);
    setShowIosSteps(false);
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

  // Never overlap both cards simultaneously; prioritize Push prompt first, then Install banner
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
    return (
      <div className="fixed inset-x-3 bottom-4 z-[9990] mx-auto max-w-md rounded-3xl border border-emerald-200 bg-white p-5 shadow-2xl ring-1 ring-black/10">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-2xl">
            📲
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-black text-slate-900">放上電話桌面，一撳即用</div>
            <p className="mt-1 text-sm font-medium leading-relaxed text-slate-600">
              免下載 App、唔佔手機容量，10 秒放上電話桌面即刻用。
            </p>
          </div>
        </div>

        {showIosSteps ? (
          <div className="mt-3 rounded-2xl bg-emerald-50/80 p-3.5 text-sm font-semibold leading-relaxed text-slate-800">
            {isIos ? (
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
                  點選瀏覽器右上角 <strong>「⋮」選單</strong>
                </li>
                <li>
                  揀選 <strong>「加至主畫面」</strong> 或 <strong>「安裝應用程式」</strong>
                </li>
                <li>
                  按 <strong>「新增」</strong> 就完成！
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
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
          >
            {deferredPrompt
              ? "📲 立即加入主畫面"
              : showIosSteps
                ? "收起步驟"
                : "📲 睇 3 步加入方法"}
          </button>
        </div>
      </div>
    );
  }

  return null;
}
