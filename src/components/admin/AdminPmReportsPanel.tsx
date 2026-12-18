"use client";

import { useCallback, useEffect, useState } from "react";
import type { PmConversation, PmMessage, PmReport } from "@/lib/pm/store";

type EnrichedReport = PmReport & {
  conversation: PmConversation | null;
  thread_messages: PmMessage[];
};

export default function AdminPmReportsPanel({
  visible,
  showToast,
}: {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
}) {
  const [items, setItems] = useState<EnrichedReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/pm-reports", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; items?: EnrichedReport[]; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取舉報紀錄失敗");
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "讀取失敗", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  if (!visible) return null;

  const handleResolve = async (id: string, status: "resolved" | "dismissed") => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, admin_note: noteById[id] || "" }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新失敗");
      showToast(status === "resolved" ? "✅ 已標記處理並留底紀錄" : "已撤銷舉報並留底紀錄", "success");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="space-y-4 rounded-3xl bg-white p-5 shadow-xl ring-1 ring-black/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-black text-slate-900">🚩 站內訊息舉報處理（私隱保護模式）</h2>
          <p className="mt-1 text-xs font-semibold text-slate-500">
            只會顯示用戶主動舉報嘅該段對話，管理員無法瀏覽未受舉報嘅其他用戶私訊；所有處理結果均會留底紀錄。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
        >
          {loading ? "讀取中…" : "重新整理"}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 p-8 text-center text-sm font-semibold text-slate-500">
          目前未有站內訊息舉報紀錄。
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((r) => (
            <div key={r.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={[
                      "rounded-full px-2.5 py-0.5 text-xs font-black",
                      r.status === "open"
                        ? "bg-rose-100 text-rose-800"
                        : r.status === "resolved"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700",
                    ].join(" ")}
                  >
                    {r.status === "open" ? "🚨 待處理" : r.status === "resolved" ? "✅ 已處理" : "已撤銷"}
                  </span>
                  <span className="text-sm font-black text-slate-900">
                    來源：{r.conversation?.source_title || r.conversation_id}
                  </span>
                </div>
                <span className="text-xs font-semibold text-slate-400">
                  {new Date(r.created_at).toLocaleString("zh-HK")}
                </span>
              </div>

              <div className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-900">
                舉報原因：{r.reason}（舉報人：{r.reporter_email || r.reporter_user_id}）
              </div>

              <div className="max-h-60 space-y-2 overflow-y-auto rounded-2xl bg-slate-50 p-3">
                <div className="text-[11px] font-black text-slate-500">被舉報對話內容（共 {r.thread_messages.length} 則）：</div>
                {r.thread_messages.map((m) => (
                  <div key={m.id} className="rounded-xl bg-white p-2.5 text-xs ring-1 ring-slate-200">
                    <div className="flex justify-between font-bold text-slate-600">
                      <span>{m.sender_label}</span>
                      <span>{new Date(m.created_at).toLocaleString("zh-HK")}</span>
                    </div>
                    <div className="mt-1 whitespace-pre-wrap text-slate-900">{m.body}</div>
                  </div>
                ))}
              </div>

              {r.handled_by_email ? (
                <div className="text-xs font-semibold text-slate-500">
                  處理人：{r.handled_by_email}
                  {r.handled_at ? ` · 時間：${new Date(r.handled_at).toLocaleString("zh-HK")}` : ""}
                  {r.admin_note ? ` · 處理備註：${r.admin_note}` : ""}
                </div>
              ) : null}

              {r.status === "open" ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={noteById[r.id] || ""}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    placeholder="填寫處理備註（例如：已警告／已封鎖詐騙帳戶）…"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                  />
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleResolve(r.id, "resolved")}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    ✅ 標記已處理
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleResolve(r.id, "dismissed")}
                    className="rounded-xl bg-slate-200 px-4 py-2 text-xs font-black text-slate-800 hover:bg-slate-300 disabled:opacity-60"
                  >
                    撤銷舉報
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
