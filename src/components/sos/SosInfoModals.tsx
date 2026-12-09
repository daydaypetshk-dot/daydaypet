"use client";

type NotificationHelpModalProps = {
  open: boolean;
  onClose: () => void;
};

/**
 * 3-step guide modal showing users how to re-enable browser notification permissions.
 */
export function NotificationHelpModal({ open, onClose }: NotificationHelpModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[1460] flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xl font-black text-slate-900">開通通知，黃金24小時全速搜救！</div>
            <div className="mt-1 text-sm font-semibold leading-relaxed text-slate-600">
              跟住以下 3 步做，之後你的關注分區一有突發案件，就能第一時間收到提醒。
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-black text-slate-900"
          >
            關閉
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-100">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-lg">
                🔒
              </div>
              <div>
                <div className="text-sm font-black text-slate-900">步驟 1</div>
                <div className="mt-1 text-sm font-semibold leading-relaxed text-slate-700">
                  看向瀏覽器最上方網址列左側，點擊 [鎖頭 🔒] 或 [調整] 圖標。
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-lg">
                🔔
              </div>
              <div>
                <div className="text-sm font-black text-slate-900">步驟 2</div>
                <div className="mt-1 text-sm font-semibold leading-relaxed text-slate-700">
                  找到「通知」選項，將它切換為 [允許]。
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-100">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-400 text-lg">
                🔄
              </div>
              <div>
                <div className="text-sm font-black text-slate-900">步驟 3</div>
                <div className="mt-1 text-sm font-semibold leading-relaxed text-slate-700">
                  重新整理網頁，即可開始接收關注分區的突發案件！
                </div>
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-2xl bg-red-600 px-4 py-4 text-base font-black text-white shadow-lg"
        >
          知道了，我去開啟
        </button>
      </div>
    </div>
  );
}

type ScamWarningModalProps = {
  open: boolean;
  countdown: number;
  onClose: () => void;
  onConfirm: () => void;
};

/**
 * Anti-scam countdown interstitial shown before revealing direct WhatsApp/phone contact for privacy-protected cases.
 */
export function ScamWarningModal({
  open,
  countdown,
  onClose,
  onConfirm,
}: ScamWarningModalProps) {
  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999999,
        backgroundColor: "rgba(0, 0, 0, 0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-red-100 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-3xl">
            ⚠️
          </div>
          <div className="flex-1">
            <div className="text-xl font-black text-slate-900">聯絡主人前，請先閱讀防騙提示</div>
            <div className="mt-3 rounded-2xl bg-red-50 p-4 ring-1 ring-red-100">
              <p className="text-base leading-relaxed text-gray-700">
                <span className="mb-2 block text-lg font-bold text-red-600">⚠️ 警惕騙徒：</span>
                無論任何情況，在
                <span className="bg-yellow-50 px-1 font-bold text-red-600 underline">親眼見到寵物</span>
                前，
                <span className="bg-yellow-50 px-1 font-bold text-red-600">切勿轉賬</span>
                任何費用。
                <br className="my-2" />
                <span className="font-bold text-red-600">不要</span>
                因對方的藉口（如
                <span className="font-bold text-gray-900">車資</span>、
                <span className="font-bold text-gray-900">急需醫藥費</span>、
                <span className="font-bold text-gray-900">報酬</span>
                等）而
                <span className="font-bold text-red-600">先轉賬任何錢財</span>。
              </p>
            </div>
            <div className="mt-3 text-sm font-semibold leading-relaxed text-slate-600">
              請先冷靜閱讀以上提示，倒數結束後再決定是否正式聯絡。
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-base font-black text-slate-700 transition hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={countdown > 0}
            className={[
              "rounded-2xl px-5 py-3 text-base font-black text-white shadow-lg transition",
              countdown > 0 ? "cursor-not-allowed bg-slate-400" : "bg-red-600 hover:bg-red-700",
            ].join(" ")}
          >
            {countdown > 0 ? `請閱讀提示 (${countdown}s)` : "已了解風險，繼續聯絡"}
          </button>
        </div>
      </div>
    </div>
  );
}
