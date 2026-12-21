"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { SiteFooter } from "@/components/SiteFooterNotice";
import type { PmConversation, PmMessage, PmSourceType } from "@/lib/pm/store";
import { supabaseBrowser } from "@/lib/supabase/browser";

type EnrichedConv = PmConversation & {
  my_unread_count: number;
  other_user_id: string;
  other_user_label: string;
  is_blocked: boolean;
  source_status: "active" | "sold" | "adopted" | "reunited" | "removed";
  source_status_label: string | null;
};

const SOURCE_LABELS: Record<PmSourceType, string> = {
  secondhand: "♻️ 二手市集",
  adoption: "❤️ 寵物領養",
  merchant_product: "🛍️ 商戶產品",
  sos: "🚨 走失尋寵",
};

export default function MessagesClient() {
  const sp = useSearchParams();
  const initialConvId = sp.get("c") || "";

  const [authed, setAuthed] = useState<boolean | null>(null);
  const [viewerUserId, setViewerUserId] = useState<string>("");
  const [conversations, setConversations] = useState<EnrichedConv[]>([]);
  const [activeId, setActiveId] = useState<string>(initialConvId);
  const activeIdRef = useRef<string>(initialConvId);
  activeIdRef.current = activeId;
  const [activeConv, setActiveConv] = useState<EnrichedConv | null>(null);
  const [messages, setMessages] = useState<PmMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState("");

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);

  const getHeaders = useCallback(async () => {
    const h: Record<string, string> = {};
    try {
      const sessionRes = await Promise.race([
        supabaseBrowser().auth.getSession(),
        new Promise<{ data: { session: null } }>((resolve) =>
          window.setTimeout(() => resolve({ data: { session: null } }), 2500),
        ),
      ]);
      if (sessionRes?.data?.session?.access_token) {
        h.Authorization = `Bearer ${sessionRes.data.session.access_token}`;
      }
    } catch {}
    return h;
  }, []);

  const loadConversations = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoadingList(true);
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/pm/conversations", {
        cache: "no-store",
        credentials: "include",
        headers,
      });
      if (res.status === 401) {
        setAuthed(false);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        conversations?: EnrichedConv[];
        viewerUserId?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取對話失敗");
      setAuthed(true);
      setViewerUserId(json.viewerUserId || "");
      const list = Array.isArray(json.conversations) ? json.conversations : [];
      setConversations(list);
      if (!activeIdRef.current && list.length > 0) {
        activeIdRef.current = list[0].id;
        setActiveId(list[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "讀取失敗");
    } finally {
      setLoadingList(false);
    }
  }, [getHeaders]);

  const loadThread = useCallback(
    async (convId: string) => {
      if (!convId) return;
      setLoadingThread(true);
      setErrorMsg("");
      try {
        const headers = await getHeaders();
        const res = await fetch(`/api/pm/conversations/${encodeURIComponent(convId)}/messages`, {
          cache: "no-store",
          credentials: "include",
          headers,
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          conversation?: EnrichedConv;
          messages?: PmMessage[];
          error?: string;
        } | null;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取訊息失敗");
        setActiveConv(json.conversation ?? null);
        setMessages(Array.isArray(json.messages) ? json.messages : []);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, my_unread_count: 0 } : c)),
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "讀取訊息失敗");
      } finally {
        setLoadingThread(false);
      }
    },
    [getHeaders],
  );

  useEffect(() => {
    void loadConversations();
    const { data: sub } = supabaseBrowser().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        void loadConversations({ silent: true });
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [loadConversations]);

  useEffect(() => {
    if (activeId && authed) {
      void loadThread(activeId);
    }
  }, [activeId, authed, loadThread]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !draft.trim() || sending) return;
    setSending(true);
    setErrorMsg("");
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/pm/conversations/${encodeURIComponent(activeId)}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: PmMessage; error?: string } | null;
      if (!res.ok || !json?.ok || !json.message) throw new Error(json?.error || "傳送失敗");
      setMessages((prev) => [...prev, json.message!]);
      setDraft("");
      void loadConversations({ silent: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "傳送失敗");
    } finally {
      setSending(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConv) return;
    const action = activeConv.is_blocked ? "unblock" : "block";
    if (
      action === "block" &&
      !window.confirm(`確定要封鎖「${activeConv.other_user_label}」嗎？封鎖後對方將無法再開新對話或向你傳送訊息。`)
    ) {
      return;
    }
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/pm/blocks", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ target_user_id: activeConv.other_user_id, action }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; blocked?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "操作失敗");
      setToast(json.blocked ? "🚫 已封鎖此用戶" : "✅ 已解除封鎖");
      window.setTimeout(() => setToast(""), 3000);
      await loadThread(activeConv.id);
      await loadConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "操作失敗");
    }
  };

  const handleSubmitReport = async () => {
    if (!activeConv || !reportReason.trim() || reporting) return;
    setReporting(true);
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/pm/reports", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ conversation_id: activeConv.id, reason: reportReason.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "舉報失敗");
      setReportOpen(false);
      setReportReason("");
      setToast("🚩 已提交舉報，管理員會審視此段對話並跟進處理。");
      window.setTimeout(() => setToast(""), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "舉報失敗");
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="none" />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-black text-slate-900">💬 站內訊息</h1>
            <p className="text-sm font-semibold text-slate-600">
              無需公開電郵或電話，直接透過日日寵站內安全聯絡賣家、發佈人、商戶或尋寵主人。
            </p>
          </div>
        </div>

        {toast ? (
          <div className="mb-4 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow">
            {toast}
          </div>
        ) : null}

        {authed === false ? (
          <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">請先登入查看站內訊息</h2>
            <p className="mt-1 text-sm font-semibold text-slate-600">
              為保障雙方私隱同防範詐騙，站內私訊需要先登入日日寵會員。
            </p>
            <div className="mt-4">
              <UnifiedAuthPanel context="member" onSuccessLogin={() => void loadConversations()} />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
            {/* Conversation List */}
            <aside className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-black text-slate-900">對話列表（{conversations.length}）</span>
                <button
                  type="button"
                  onClick={() => void loadConversations()}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700"
                >
                  重新整理
                </button>
              </div>
              {loadingList ? (
                <div className="py-8 text-center text-sm font-semibold text-slate-500">載入中…</div>
              ) : conversations.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 p-6 text-center text-sm font-semibold text-slate-500">
                  暫時未有站內對話。你可以喺二手市集、領養牆、商戶產品或尋寵個案頁按聯絡按鈕開啟對話。
                </div>
              ) : (
                <div className="space-y-2">
                  {conversations.map((c) => {
                    const selected = c.id === activeId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        className={[
                          "w-full rounded-2xl border p-3 text-left transition",
                          selected
                            ? "border-emerald-500 bg-emerald-50/60 shadow-sm"
                            : "border-slate-200 bg-white hover:bg-slate-50",
                        ].join(" ")}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-black text-slate-900">{c.other_user_label}</span>
                          {c.my_unread_count > 0 ? (
                            <span className="shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-xs font-black text-white">
                              {c.my_unread_count}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 truncate text-xs font-bold text-emerald-800">
                          {SOURCE_LABELS[c.source_type]} · {c.source_title}
                        </div>
                        <div className="mt-1 truncate text-xs font-medium text-slate-500">
                          {c.last_message_preview}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* Active Conversation Thread */}
            <section className="flex min-h-[520px] flex-col rounded-3xl border border-slate-200 bg-white shadow-sm">
              {!activeConv ? (
                <div className="flex flex-1 items-center justify-center p-8 text-center text-base font-semibold text-slate-500">
                  {loadingThread ? "載入對話中…" : "請喺左邊選擇一段對話"}
                </div>
              ) : (
                <>
                  {/* Source Header */}
                  <div className="border-b border-slate-100 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-slate-900">{activeConv.other_user_label}</span>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">
                            {SOURCE_LABELS[activeConv.source_type]}
                          </span>
                        </div>
                        <Link
                          href={
                            activeConv.source_type === "adoption" && activeConv.source_id
                              ? `/adopt?pet=${encodeURIComponent(activeConv.source_id)}`
                              : activeConv.source_type === "sos" && activeConv.source_id
                                ? `/sos/${encodeURIComponent(activeConv.source_id)}`
                                : activeConv.source_url || "/"
                          }
                          className="mt-1 inline-block text-sm font-bold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                        >
                          來源：{activeConv.source_title} ↗
                        </Link>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleBlock()}
                          className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
                        >
                          {activeConv.is_blocked ? "解除封鎖" : "🚫 封鎖用戶"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReportReason("");
                            setReportOpen(true);
                          }}
                          className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-black text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
                        >
                          🚩 舉報對話
                        </button>
                      </div>
                    </div>

                    {activeConv.source_status_label ? (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm font-black text-amber-950">
                        {activeConv.source_status_label}
                      </div>
                    ) : null}
                  </div>

                  {/* Messages */}
                  <div className="flex-1 space-y-3 overflow-y-auto p-4">
                    {messages.length === 0 ? (
                      <div className="py-8 text-center text-sm font-semibold text-slate-400">
                        對話已開啟，喺下方輸入訊息即可開始聯絡對方。
                      </div>
                    ) : (
                      messages.map((m) => {
                        const mine = m.sender_user_id === viewerUserId;
                        return (
                          <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                            <div
                              className={[
                                "max-w-[82%] rounded-2xl px-4 py-2.5 text-base font-medium leading-relaxed whitespace-pre-wrap",
                                mine
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-900",
                              ].join(" ")}
                            >
                              {m.body}
                            </div>
                            {m.has_link ? (
                              <div className="mt-1.5 max-w-[82%] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-950">
                                ⚠️ 安全提醒：唔好隨便撳陌生連結，唔好轉錢／俾驗證碼
                              </div>
                            ) : null}
                            <span className="mt-1 text-[11px] font-semibold text-slate-400">
                              {new Date(m.created_at).toLocaleString("zh-HK")}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {errorMsg ? (
                    <div className="mx-4 mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                      {errorMsg}
                    </div>
                  ) : null}

                  {/* Composer */}
                  <form onSubmit={(e) => void handleSend(e)} className="border-t border-slate-100 p-4">
                    {activeConv.is_blocked ? (
                      <div className="rounded-2xl bg-slate-100 p-3 text-center text-sm font-bold text-slate-600">
                        🚫 雙方已封鎖，無法傳送訊息。
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          placeholder="輸入站內訊息…（切勿向陌生人提供驗證碼或銀行資料）"
                          className="flex-1 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-base font-medium outline-none focus:border-emerald-500"
                        />
                        <button
                          type="submit"
                          disabled={sending || !draft.trim()}
                          className="min-h-[44px] shrink-0 rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {sending ? "傳送中…" : "傳送"}
                        </button>
                      </div>
                    )}
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      {reportOpen ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setReportOpen(false)}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900">🚩 舉報此對話</h3>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              舉報後管理員只會審視呢段被舉報嘅對話紀錄以作處理，保障其他用戶私隱。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {["懷疑詐騙／要求預先轉帳", "發送可疑陌生連結", "騷擾或辱罵", "違規商業買賣／推銷"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReportReason(preset)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-amber-50"
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="請說明舉報原因（必填）…"
              className="mt-3 w-full rounded-2xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setReportOpen(false)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700">取消</button>
              <button
                type="button"
                disabled={reporting || !reportReason.trim()}
                onClick={() => void handleSubmitReport()}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50"
              >
                {reporting ? "提交中…" : "確認舉報"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <SiteFooter />
    </div>
  );
}
