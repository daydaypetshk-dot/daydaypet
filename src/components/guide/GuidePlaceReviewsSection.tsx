"use client";

import { useCallback, useEffect, useState } from "react";

type ReviewItem = {
  id: string;
  place_id: string;
  user_id: string;
  author_name: string;
  author_avatar_url: string | null;
  rating: number;
  content: string;
  is_hidden: boolean;
  merchant_reply: string | null;
  merchant_replied_at: string | null;
  created_at: string;
};

type ViewerState = {
  userId: string | null;
  isAdmin: boolean;
  isMerchant: boolean;
};

type GuidePlaceReviewsSectionProps = {
  placeId: string;
  placeName: string;
  googleMapsHref: string;
  googleRating: number | null;
  googleReviewCount: number | null;
  onRequestLogin?: () => void;
  onSummaryChange?: (summary: { count: number; averageRating: number | null }) => void;
};

function formatDate(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function StarRow({ value, interactive = false, onSelect }: { value: number; interactive?: boolean; onSelect?: (n: number) => void }) {
  return (
    <div className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= value;
        if (!interactive) {
          return (
            <span key={star} className={filled ? "text-amber-500" : "text-slate-300"}>
              ★
            </span>
          );
        }
        return (
          <button
            key={star}
            type="button"
            onClick={() => onSelect?.(star)}
            aria-label={`${star} 粒星`}
            className={[
              "text-xl transition hover:scale-110",
              filled ? "text-amber-500" : "text-slate-300 hover:text-amber-300",
            ].join(" ")}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

/**
 * Platform reviews section with user submission, official merchant/clinic replies (no delete rights), and admin moderation.
 */
export default function GuidePlaceReviewsSection({
  placeId,
  placeName,
  googleMapsHref,
  googleRating,
  googleReviewCount,
  onRequestLogin,
  onSummaryChange,
}: GuidePlaceReviewsSectionProps) {
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [summary, setSummary] = useState<{ count: number; averageRating: number | null }>({
    count: 0,
    averageRating: null,
  });
  const [viewer, setViewer] = useState<ViewerState>({ userId: null, isAdmin: false, isMerchant: false });
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newRating, setNewRating] = useState(5);
  const [newContent, setNewContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [replyingReviewId, setReplyingReviewId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [savingReply, setSavingReply] = useState(false);

  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [editContent, setEditContent] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [reloadNonce, setReloadNonce] = useState(0);

  const reloadReviews = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setReviews([]);
    setSummary({ count: 0, averageRating: null });
    setErrorMsg(null);

    const run = async () => {
      try {
        const res = await fetch(`/api/guide-places/${encodeURIComponent(placeId)}/reviews`, {
          method: "GET",
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as {
          reviews?: ReviewItem[];
          summary?: { count: number; averageRating: number | null };
          viewer?: ViewerState;
          migrationPending?: boolean;
          error?: string;
        } | null;
        if (!res.ok) throw new Error(json?.error || "讀取評論失敗");
        if (cancelled) return;
        const nextSummary = json?.summary ?? { count: 0, averageRating: null };
        setReviews(Array.isArray(json?.reviews) ? json.reviews : []);
        setSummary(nextSummary);
        onSummaryChange?.(nextSummary);
        setViewer(json?.viewer ?? { userId: null, isAdmin: false, isMerchant: false });
        setMigrationPending(Boolean(json?.migrationPending));
        setErrorMsg(null);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error && err.message ? err.message : "讀取評論失敗");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [placeId, reloadNonce]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (newContent.trim().length < 2) {
      setErrorMsg("請輸入至少 2 字評論內容。");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/guide-places/${encodeURIComponent(placeId)}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: newRating, content: newContent.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "發表評論失敗");
      setNewContent("");
      setNewRating(5);
      reloadReviews();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "發表評論失敗");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMerchantReply = async (reviewId: string) => {
    if (savingReply) return;
    if (!replyText.trim()) {
      setErrorMsg("請輸入官方回覆內容。");
      return;
    }
    setSavingReply(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/guide-places/${encodeURIComponent(placeId)}/reviews`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewId,
          action: "merchant_reply",
          merchantReply: replyText.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交官方回覆失敗");
      setReplyingReviewId(null);
      setReplyText("");
      reloadReviews();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "提交官方回覆失敗");
    } finally {
      setSavingReply(false);
    }
  };

  const handleAdminSaveEdit = async (reviewId: string) => {
    if (savingEdit) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/guide-places/${encodeURIComponent(placeId)}/reviews`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewId,
          action: "admin_update",
          rating: editRating,
          content: editContent.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新評論失敗");
      setEditingReviewId(null);
      reloadReviews();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "更新評論失敗");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAdminToggleHidden = async (review: ReviewItem) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/guide-places/${encodeURIComponent(placeId)}/reviews`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewId: review.id,
          action: "admin_update",
          isHidden: !review.is_hidden,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新顯示狀態失敗");
      reloadReviews();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "更新顯示狀態失敗");
    }
  };

  const handleAdminDelete = async (review: ReviewItem) => {
    const ok = window.confirm(`確定要永久刪除「${review.author_name}」的評論嗎？`);
    if (!ok) return;
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/guide-places/${encodeURIComponent(placeId)}/reviews?reviewId=${encodeURIComponent(review.id)}`,
        { method: "DELETE" },
      );
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除評論失敗");
      reloadReviews();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : "刪除評論失敗");
    }
  };

  return (
    <section className="mt-7 rounded-3xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/70 via-emerald-50/20 to-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100/90 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-black text-white shadow-sm">
              🐾 家長真實評價
            </span>
            <h3 className="text-lg font-black text-slate-900">日日寵用戶評論與商戶回覆</h3>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
            {loading ? (
              <span className="inline-flex items-center rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-500 ring-1 ring-slate-200">
                載入平台評分中…
              </span>
            ) : summary.averageRating != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-3 py-1 text-xs font-black text-amber-900 ring-1 ring-amber-200">
                ⭐ {summary.averageRating.toFixed(1)} / 5 · 共 {summary.count} 則平台評論
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                暫未有平台評論 · 歡迎搶先分享
              </span>
            )}
            {googleRating != null ? (
              <span className="inline-flex items-center rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                Google 參考 ⭐ {googleRating.toFixed(1)}
                {googleReviewCount != null ? `（${googleReviewCount} 則）` : ""}
              </span>
            ) : null}
          </div>
        </div>
        <a
          href={googleMapsHref}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-xl bg-white px-3.5 py-2 text-xs font-black text-slate-800 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          查看 Google 原生評論 ↗
        </a>
      </div>

      {migrationPending ? (
        <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
          評論資料表 `guide_place_reviews` 尚未建立，請先在 Supabase SQL Editor 執行 `supabase/migrations/045_guide_place_reviews.sql`。
        </div>
      ) : null}

      {errorMsg ? (
        <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-xs font-bold text-red-700 ring-1 ring-red-200">
          {errorMsg}
        </div>
      ) : null}

      {!migrationPending ? (
        <div className="mt-4 rounded-2xl border border-emerald-200/70 bg-white p-4 shadow-sm">
          {loading ? (
            <div className="py-2 text-xs font-semibold text-slate-500">載入評論與會員狀態中…</div>
          ) : viewer.userId ? (
            <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-black text-slate-900">✍️ 撰寫你的真實體驗</div>
                <div className="flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 ring-1 ring-amber-200/80">
                  <span className="text-xs font-black text-amber-900">你的評分：</span>
                  <StarRow value={newRating} interactive onSelect={setNewRating} />
                </div>
              </div>
              <textarea
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                rows={3}
                placeholder={`分享你帶毛孩到訪「${placeName}」的體驗、服務態度或收費透明度…`}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-slate-500">
                  🔒 所有評論公開透明，商戶只能以官方名義回覆，不可自行刪除評論。
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className={[
                    "rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black text-white shadow-sm transition",
                    submitting ? "opacity-60" : "hover:bg-emerald-700",
                  ].join(" ")}
                >
                  {submitting ? "提交中…" : "發表評論"}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-700">
                登入日日寵會員後，即可為「{placeName}」評分及撰寫真實體驗。
              </div>
              {onRequestLogin ? (
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
                >
                  🔑 登入寫評論
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {loading ? (
          <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-5 text-center text-sm font-semibold text-slate-500">
            載入評論中…
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-200 bg-white/80 px-5 py-6 text-center">
            <div className="text-2xl">💬</div>
            <div className="mt-1 text-sm font-black text-slate-800">暫時未有平台評論</div>
            <div className="mt-0.5 text-xs font-semibold text-slate-500">
              歡迎成為第一位分享體驗的毛孩家長，幫更多香港主人參考！
            </div>
          </div>
        ) : (
          reviews.map((review) => {
            const canOfficialReply = viewer.isMerchant || viewer.isAdmin;
            const isReplying = replyingReviewId === review.id;
            const isEditing = editingReviewId === review.id;

            return (
              <div
                key={review.id}
                className={[
                  "rounded-2xl border p-4 shadow-sm",
                  review.is_hidden
                    ? "border-amber-200 bg-amber-50/50"
                    : "border-slate-200/90 bg-white",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-black text-emerald-800">
                      {review.author_name.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{review.author_name}</span>
                        <StarRow value={review.rating} />
                        {review.is_hidden ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-800">
                            已隱藏（僅管理員可見）
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
                        {formatDate(review.created_at)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canOfficialReply ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingReviewId(isReplying ? null : review.id);
                          setReplyText(review.merchant_reply || "");
                        }}
                        className="rounded-xl bg-sky-50 px-2.5 py-1.5 text-[11px] font-black text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100"
                      >
                        🏥 {review.merchant_reply ? "修改官方回覆" : "以診所名義回覆"}
                      </button>
                    ) : null}
                    <a
                      href={`https://wa.me/85293597785?text=${encodeURIComponent(
                        `你好，我想舉報日日寵「${placeName}」一則疑涉假評論／粗口／人身攻擊嘅評論（評論 ID：${review.id}）。`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
                      title="舉報假評論、粗口或人身攻擊（平台核實後可隱藏違規評論）"
                    >
                      🚩 舉報
                    </a>
                    {viewer.isAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReviewId(isEditing ? null : review.id);
                            setEditRating(review.rating);
                            setEditContent(review.content);
                          }}
                          className="rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-200"
                        >
                          ✏️ 編輯
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdminToggleHidden(review)}
                          className="rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-black text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                        >
                          {review.is_hidden ? "👁️ 顯示" : "🙈 隱藏"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdminDelete(review)}
                          className="rounded-xl bg-red-50 px-2.5 py-1.5 text-[11px] font-black text-red-700 ring-1 ring-red-200 hover:bg-red-100"
                        >
                          🗑️ 刪除
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>

                {isEditing && viewer.isAdmin ? (
                  <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-600">調整星級：</span>
                      <StarRow value={editRating} interactive onSelect={setEditRating} />
                    </div>
                    <textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={3}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleAdminSaveEdit(review.id)}
                        disabled={savingEdit}
                        className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white"
                      >
                        {savingEdit ? "儲存中…" : "儲存修改"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingReviewId(null)}
                        className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-slate-700 ring-1 ring-slate-200"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 whitespace-pre-wrap text-sm font-medium leading-relaxed text-slate-800">
                    {review.content}
                  </div>
                )}

                {review.merchant_reply ? (
                  <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-sky-800">
                        🏥 {placeName} · 官方回覆
                      </span>
                      {review.merchant_replied_at ? (
                        <span className="text-[11px] font-semibold text-sky-700/70">
                          {formatDate(review.merchant_replied_at)}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1.5 whitespace-pre-wrap text-sm font-medium leading-relaxed text-slate-800">
                      {review.merchant_reply}
                    </div>
                  </div>
                ) : null}

                {isReplying && canOfficialReply ? (
                  <div className="mt-3 space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
                    <div className="text-xs font-black text-sky-900">
                      以「{placeName}」官方名義回覆（商戶不可刪除用戶評論）
                    </div>
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      rows={3}
                      placeholder="輸入診所／商戶官方回覆內容…"
                      className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveMerchantReply(review.id)}
                        disabled={savingReply}
                        className="rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-black text-white hover:bg-sky-700"
                      >
                        {savingReply ? "發送中…" : "發送官方回覆"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyingReviewId(null)}
                        className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-slate-700 ring-1 ring-slate-200"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
