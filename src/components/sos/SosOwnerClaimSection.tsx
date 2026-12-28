"use client";

import { useCallback, useEffect, useState } from "react";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { uploadPetImage, validatePetImageFile } from "@/lib/pets/image-upload";
import { getClaimantRoleMeta, resolveClaimantRoleFromCaseType } from "@/lib/pets/claimant-role";
import { supabaseBrowser } from "@/lib/supabase/browser";

type UserClaimItem = {
  id: string;
  pet_id: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  contact_phone: string;
  proof_note: string;
  proof_image_url: string | null;
  appeal_count: number;
  created_at: string;
};

type SosOwnerClaimSectionProps = {
  petId: string;
  petTitle: string;
  caseType?: string | null;
  showToast: (msg: string, tone?: "error" | "success") => void;
};

export default function SosOwnerClaimSection({
  petId,
  petTitle,
  caseType,
  showToast,
}: SosOwnerClaimSectionProps) {
  const roleMeta = getClaimantRoleMeta(resolveClaimantRoleFromCaseType(caseType));
  const [userChecked, setUserChecked] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [myClaim, setMyClaim] = useState<UserClaimItem | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [contactPhone, setContactPhone] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchMyClaim = useCallback(async (): Promise<UserClaimItem | null> => {
    try {
      const res = await fetch(`/api/pets/owner-claims?petId=${encodeURIComponent(petId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const json = (await res.json().catch(() => ({}))) as { claims?: UserClaimItem[] };
      const first = json.claims?.[0] ?? null;
      setMyClaim(first);
      return first;
    } catch {
      return null;
    }
  }, [petId]);

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();

    const init = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        const user = data.user;
        setLoggedIn(Boolean(user));
        setUserChecked(true);
        if (user) {
          const existing = await fetchMyClaim();
          if (!active) return;
          if (
            !existing &&
            typeof window !== "undefined" &&
            new URLSearchParams(window.location.search).get("claimOwner") === "1"
          ) {
            setFormOpen(true);
          }
        }
      } catch {
        if (active) setUserChecked(true);
      }
    };
    void init();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const hasUser = Boolean(session?.user);
      setLoggedIn(hasUser);
      if (hasUser) {
        setAuthModalOpen(false);
        void fetchMyClaim();
      } else {
        setMyClaim(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [petId, fetchMyClaim]);

  const handleUploadProof = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      validatePetImageFile(file);
      const url = await uploadPetImage(supabaseBrowser(), file, {
        folder: "sos-owner-claims",
      });
      setProofImageUrl(url);
      showToast("已上載證明相片", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "上載相片失敗", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitClaim = async () => {
    if (submitting) return;
    if (contactPhone.replace(/\D/g, "").length < 8) {
      showToast("請填寫有效聯絡電話（至少 8 位數字）", "error");
      return;
    }
    if (!proofNote.trim() && !proofImageUrl) {
      showToast("請提供證明相片或簡單文字證明", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/pets/owner-claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petId,
          contactPhone: contactPhone.trim(),
          proofNote: proofNote.trim(),
          proofImageUrl,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { claim?: UserClaimItem; error?: string };
      if (!res.ok) throw new Error(json.error || "提交失敗");
      setMyClaim(json.claim ?? null);
      setFormOpen(false);
      setProofNote("");
      setProofImageUrl(null);
      showToast(`✅ 已提交${roleMeta.label}認領申請，管理員核實後會電郵通知你！`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "提交失敗", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAppeal = async () => {
    if (submitting || !myClaim) return;
    if (!proofNote.trim() && !proofImageUrl) {
      showToast("請填寫補充資料或上載新證明相片", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/pets/owner-claims", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimId: myClaim.id,
          appealNote: proofNote.trim(),
          proofImageUrl,
          contactPhone: contactPhone.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { claim?: UserClaimItem; error?: string };
      if (!res.ok) throw new Error(json.error || "提交申訴失敗");
      setMyClaim(json.claim ?? null);
      setAppealOpen(false);
      setProofNote("");
      setProofImageUrl(null);
      showToast("✅ 已提交補資料申訴，管理員會盡快重新審批！", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "提交申訴失敗", "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!userChecked) return null;

  if (myClaim?.status === "approved") {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
        ✅ 你已認領此個案，可於「我的尋寵報料」編輯資料、補充目擊或標記已尋回。
      </div>
    );
  }

  if (myClaim?.status === "pending") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
        ⏳ 你已提交「{petTitle}」個案認領申請（身份：{roleMeta.label}），管理員審批中（批核結果將以電郵及站內通知發送）。
      </div>
    );
  }

  const returnToCaseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?petId=${encodeURIComponent(petId)}&claimOwner=1`
      : `/?petId=${encodeURIComponent(petId)}&claimOwner=1`;

  return (
    <div className="space-y-2">
      {myClaim?.status === "rejected" ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
          <div className="font-black">⚠️ 你嘅個案認領申請未通過</div>
          {myClaim.admin_note ? (
            <div className="mt-1 font-semibold">原因：{myClaim.admin_note}</div>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setContactPhone(myClaim.contact_phone || "");
              setProofNote("");
              setProofImageUrl(null);
              setAppealOpen((v) => !v);
            }}
            className="mt-2.5 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-rose-700"
          >
            📝 補資料申訴
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (!loggedIn) {
              setAuthModalOpen((v) => !v);
              return;
            }
            setFormOpen((v) => !v);
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-black text-amber-900 shadow-sm transition hover:bg-amber-100"
        >
          {roleMeta.buttonLabel}
        </button>
      )}

      {/* 未登入時直接喺個案詳情彈窗內顯示登入／註冊框，登入後自動返去同一宗個案繼續認領 */}
      {authModalOpen && !loggedIn ? (
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-md">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-black text-slate-900">
                🔐 請先登入或註冊，再認領「{petTitle}」
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                登入後會自動留喺呢宗個案繼續填寫認領表格，唔會跳走。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200"
            >
              收起
            </button>
          </div>
          <UnifiedAuthPanel
            context="member"
            redirectTo={returnToCaseUrl}
            onSuccessLogin={async () => {
              setLoggedIn(true);
              setAuthModalOpen(false);
              const existing = await fetchMyClaim();
              if (!existing) {
                setFormOpen(true);
              }
              showToast("✅ 登入成功！請繼續填寫認領資料。", "success");
            }}
          />
        </div>
      ) : null}

      {(formOpen || appealOpen) && loggedIn ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-black text-slate-900">
              {appealOpen ? "📝 補交證明資料申訴" : "🙋 認領個案（身份核實）"}
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setAppealOpen(false);
              }}
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600"
            >
              收起
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            批核通過後，個案會綁定落你嘅帳戶，你可以自己改資料、加目擊同埋標記已尋回結案（資料只供管理員核實，唔會公開）。
          </p>

          <div className="mt-3 space-y-3">
            <label className="block">
              <div className="text-xs font-black text-slate-700">聯絡電話（必填）</div>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="例：9123 4567"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-900"
              />
            </label>

            <label className="block">
              <div className="text-xs font-black text-slate-700">
                {appealOpen ? "補充說明" : roleMeta.proofHint}
              </div>
              <textarea
                rows={3}
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder={roleMeta.proofPlaceholder}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900"
              />
            </label>

            <div>
              <div className="text-xs font-black text-slate-700">📸 上載證明相片（與毛孩合照或原帖截圖）</div>
              <label className="mt-1.5 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100">
                <span>
                  {uploading
                    ? "上載中…"
                    : proofImageUrl
                      ? "✅ 已上載證明相片（按此更換）"
                      : "點擊選擇相片（JPG / PNG / WEBP）"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadProof(e.target.files?.[0])}
                />
              </label>
              {proofImageUrl ? (
                <div className="mt-2 flex items-center gap-2">
                  <img
                    src={proofImageUrl}
                    alt="證明相片預覽"
                    className="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setProofImageUrl(null)}
                    className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600"
                  >
                    移除相片
                  </button>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={submitting || uploading}
                onClick={() => void (appealOpen ? handleSubmitAppeal() : handleSubmitClaim())}
                className="min-h-[44px] flex-1 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {submitting ? "提交中…" : appealOpen ? "📤 提交申訴" : "📤 提交認領申請"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
