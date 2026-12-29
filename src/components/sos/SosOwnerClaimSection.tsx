"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { uploadPetImage, validatePetImageFile } from "@/lib/pets/image-upload";
import {
  getClaimantRoleMeta,
  isFoundOrSpottedCase,
  resolveClaimantRoleFromCaseType,
  type SosClaimantRole,
} from "@/lib/pets/claimant-role";
import { supabaseBrowser } from "@/lib/supabase/browser";

type UserClaimItem = {
  id: string;
  pet_id: string;
  claimant_role?: SosClaimantRole;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  contact_phone: string;
  proof_note: string;
  proof_image_url: string | null;
  appeal_count: number;
  created_at: string;
};

type SavedClaimDraft = {
  role: SosClaimantRole;
  contactPhone: string;
  proofNote: string;
  autoSubmit: boolean;
};

type SosOwnerClaimSectionProps = {
  petId: string;
  petTitle: string;
  caseType?: string | null;
  hasOwnerUserId?: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
};

export default function SosOwnerClaimSection({
  petId,
  petTitle,
  caseType,
  hasOwnerUserId = false,
  showToast,
}: SosOwnerClaimSectionProps) {
  const foundOrSpotted = isFoundOrSpottedCase(caseType);
  const reporterRole: SosClaimantRole = resolveClaimantRoleFromCaseType(caseType);
  const draftKey = `ddp_sos_claim_draft_${petId}`;

  const [userChecked, setUserChecked] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [myClaim, setMyClaim] = useState<UserClaimItem | null>(null);

  const [selectedRole, setSelectedRole] = useState<SosClaimantRole>("owner");
  const [formOpen, setFormOpen] = useState(false);
  const [authStepOpen, setAuthStepOpen] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);

  const [contactPhone, setContactPhone] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [pendingProofFile, setPendingProofFile] = useState<File | null>(null);
  const [pendingProofPreview, setPendingProofPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const autoSubmitTriggeredRef = useRef(false);

  const roleMeta = getClaimantRoleMeta(selectedRole);

  useEffect(() => {
    return () => {
      if (pendingProofPreview) URL.revokeObjectURL(pendingProofPreview);
    };
  }, [pendingProofPreview]);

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

  const submitClaimToServer = useCallback(
    async (opts: {
      role: SosClaimantRole;
      phone: string;
      note: string;
      uploadedUrl: string | null;
      localFile: File | null;
    }) => {
      setSubmitting(true);
      try {
        let finalProofUrl = opts.uploadedUrl;
        if (!finalProofUrl && opts.localFile) {
          validatePetImageFile(opts.localFile);
          finalProofUrl = await uploadPetImage(supabaseBrowser(), opts.localFile, {
            folder: "sos-owner-claims",
          });
        }

        const res = await fetch("/api/pets/owner-claims", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            petId,
            claimantRole: opts.role,
            contactPhone: opts.phone.trim(),
            proofNote: opts.note.trim(),
            proofImageUrl: finalProofUrl,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { claim?: UserClaimItem; error?: string };
        if (!res.ok) throw new Error(json.error || "提交失敗");

        setMyClaim(json.claim ?? null);
        setFormOpen(false);
        setAuthStepOpen(false);
        setProofNote("");
        setProofImageUrl(null);
        setPendingProofFile(null);
        if (pendingProofPreview) {
          URL.revokeObjectURL(pendingProofPreview);
          setPendingProofPreview(null);
        }
        try {
          sessionStorage.removeItem(draftKey);
        } catch {}

        const submittedMeta = getClaimantRoleMeta(opts.role);
        showToast(
          `✅ 已提交${submittedMeta.label}認領申請，管理員核實後會電郵通知你！`,
          "success",
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : "提交失敗", "error");
      } finally {
        setSubmitting(false);
      }
    },
    [draftKey, pendingProofPreview, petId, showToast],
  );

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

        // Restore saved draft if user returned from OAuth/magic-link login
        let savedDraft: SavedClaimDraft | null = null;
        try {
          const raw = sessionStorage.getItem(draftKey);
          if (raw) savedDraft = JSON.parse(raw) as SavedClaimDraft;
        } catch {}

        if (user) {
          const existing = await fetchMyClaim();
          if (!active) return;
          if (!existing && savedDraft && savedDraft.autoSubmit && !autoSubmitTriggeredRef.current) {
            autoSubmitTriggeredRef.current = true;
            setSelectedRole(savedDraft.role);
            setContactPhone(savedDraft.contactPhone);
            setProofNote(savedDraft.proofNote);
            setFormOpen(true);
            await submitClaimToServer({
              role: savedDraft.role,
              phone: savedDraft.contactPhone,
              note: savedDraft.proofNote,
              uploadedUrl: null,
              localFile: null,
            });
          } else if (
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
        setAuthStepOpen(false);
        void fetchMyClaim();
      } else {
        setMyClaim(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [draftKey, fetchMyClaim, petId, submitClaimToServer]);

  const handleSelectProofFile = async (file?: File) => {
    if (!file) return;
    try {
      validatePetImageFile(file);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "相片格式不支援", "error");
      return;
    }

    if (!loggedIn) {
      // Hold photo locally so guest can fill out the entire form BEFORE logging in
      if (pendingProofPreview) URL.revokeObjectURL(pendingProofPreview);
      setPendingProofFile(file);
      setPendingProofPreview(URL.createObjectURL(file));
      showToast("已選取證明相片，登入提交時會自動上載", "success");
      return;
    }

    setUploading(true);
    try {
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

  const handleSubmitClaimClick = async () => {
    if (submitting) return;
    if (contactPhone.replace(/\D/g, "").length < 8) {
      showToast("請填寫有效聯絡電話（至少 8 位數字）", "error");
      return;
    }
    if (!proofNote.trim() && !proofImageUrl && !pendingProofFile) {
      showToast("請提供證明相片或簡單文字證明", "error");
      return;
    }

    if (!loggedIn) {
      // Save draft so if user logs in via Google / Magic Link redirect, it auto-submits without re-filling
      try {
        const draft: SavedClaimDraft = {
          role: selectedRole,
          contactPhone: contactPhone.trim(),
          proofNote: proofNote.trim(),
          autoSubmit: true,
        };
        sessionStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {}
      setAuthStepOpen(true);
      showToast("資料已保留！請完成登入／註冊，系統會自動幫你提交呢份認領表。", "success");
      return;
    }

    await submitClaimToServer({
      role: selectedRole,
      phone: contactPhone,
      note: proofNote,
      uploadedUrl: proofImageUrl,
      localFile: pendingProofFile,
    });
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

  const openClaimFormForRole = (role: SosClaimantRole) => {
    if (formOpen && selectedRole === role) {
      setFormOpen(false);
      setAuthStepOpen(false);
      return;
    }
    setSelectedRole(role);
    setFormOpen(true);
    setAuthStepOpen(false);
  };

  if (!userChecked) return null;

  // On lost cases that already have a bound owner account, no claim button is needed
  if (!foundOrSpotted && hasOwnerUserId) {
    return null;
  }

  if (myClaim?.status === "approved") {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
        ✅ 你已認領此個案，可於「我的尋寵報料」編輯資料、補充目擊或標記已尋回。
      </div>
    );
  }

  if (myClaim?.status === "pending") {
    const submittedRoleLabel = getClaimantRoleMeta(myClaim.claimant_role || selectedRole).label;
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
        ⏳ 你已提交「{petTitle}」個案認領申請（身份：{submittedRoleLabel}），管理員審批中（批核結果將以電郵及站內通知發送）。
      </div>
    );
  }

  const returnToCaseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?petId=${encodeURIComponent(petId)}&claimOwner=1`
      : `/?petId=${encodeURIComponent(petId)}&claimOwner=1`;

  const activePreviewUrl = proofImageUrl || pendingProofPreview;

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
      ) : foundOrSpotted ? (
        <div className="space-y-2.5">
          {/* Primary big button for true pet owner */}
          <button
            type="button"
            onClick={() => openClaimFormForRole("owner")}
            className="flex min-h-[56px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 px-4 py-3.5 text-[18px] font-black leading-snug text-white shadow-md transition hover:from-orange-700 hover:to-amber-600"
          >
            🙋 我係主人，呢隻係我嘅毛孩
          </button>

          {/* Secondary smaller button for reporter/finder to manage case (only when unbound) */}
          {!hasOwnerUserId ? (
            <button
              type="button"
              onClick={() => openClaimFormForRole(reporterRole)}
              className="flex min-h-[46px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-[15px] font-bold leading-snug text-slate-700 transition hover:bg-slate-100"
            >
              我係報料人，管理呢宗個案
            </button>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => openClaimFormForRole("owner")}
          className="flex min-h-[48px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-[16px] font-black leading-snug text-amber-900 shadow-sm transition hover:bg-amber-100"
        >
          🙋 我係主人・認領呢宗個案
        </button>
      )}

      {/* Fill-first claim form (guests can fill completely BEFORE logging in!) */}
      {formOpen || appealOpen ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-black text-slate-900">
              {appealOpen
                ? "📝 補交證明資料申訴"
                : selectedRole === "owner" && foundOrSpotted
                  ? "🙋 主人認領毛孩（身份核實）"
                  : selectedRole === "owner"
                    ? "🙋 認領個案（主人身份核實）"
                    : "🛠️ 報料人管理個案（身份核實）"}
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setAppealOpen(false);
                setAuthStepOpen(false);
              }}
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600"
            >
              收起
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {selectedRole === "owner" && foundOrSpotted
              ? "填好資料同簡單證明後，管理員會盡快核實並協助聯絡報料人（資料只供管理員核實，唔會公開）。"
              : "批核通過後，個案會綁定落你嘅帳戶，你可以自己改資料、加目擊同埋標記已尋回結案（資料只供管理員核實，唔會公開）。"}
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
              <div className="text-xs font-black text-slate-700">
                📸 上載證明相片（與毛孩合照或原帖截圖）
              </div>
              <label className="mt-1.5 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100">
                <span>
                  {uploading
                    ? "上載中…"
                    : activePreviewUrl
                      ? "✅ 已選取證明相片（按此更換）"
                      : "點擊選擇相片（JPG / PNG / WEBP）"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleSelectProofFile(e.target.files?.[0])}
                />
              </label>
              {activePreviewUrl ? (
                <div className="mt-2 flex items-center gap-2">
                  <img
                    src={activePreviewUrl}
                    alt="證明相片預覽"
                    className="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setProofImageUrl(null);
                      setPendingProofFile(null);
                      if (pendingProofPreview) {
                        URL.revokeObjectURL(pendingProofPreview);
                        setPendingProofPreview(null);
                      }
                    }}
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
                onClick={() => void (appealOpen ? handleSubmitAppeal() : handleSubmitClaimClick())}
                className="min-h-[44px] flex-1 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {submitting
                  ? "提交中…"
                  : appealOpen
                    ? "📤 提交申訴"
                    : loggedIn
                      ? "📤 提交認領申請"
                      : "📤 下一步：登入並提交"}
              </button>
            </div>
            {!loggedIn && !appealOpen ? (
              <div className="text-[11px] font-semibold text-slate-500">
                免登入可以先填好以上資料，按下一步登入後會直接幫你提交，唔使重填。
              </div>
            ) : null}
          </div>

          {/* Step 2: Inline Login ONLY after user finishes filling the form */}
          {authStepOpen && !loggedIn ? (
            <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-slate-900">
                    🔐 最後一步：登入或註冊以提交認領
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-600">
                    你剛才填好嘅資料已經保留，登入成功後系統會即時自動幫你提交！
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthStepOpen(false)}
                  className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  返回改表
                </button>
              </div>
              <UnifiedAuthPanel
                context="member"
                redirectTo={returnToCaseUrl}
                onSuccessLogin={async () => {
                  setLoggedIn(true);
                  setAuthStepOpen(false);
                  const existing = await fetchMyClaim();
                  if (!existing) {
                    await submitClaimToServer({
                      role: selectedRole,
                      phone: contactPhone,
                      note: proofNote,
                      uploadedUrl: proofImageUrl,
                      localFile: pendingProofFile,
                    });
                  }
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
