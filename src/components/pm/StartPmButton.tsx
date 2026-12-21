"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { PmSourceType } from "@/lib/pm/store";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Props = {
  sourceType: PmSourceType;
  sourceId: string;
  sourceTitle: string;
  sourceUrl: string;
  ownerUserId: string | null | undefined;
  ownerLabel: string;
  buttonLabel: string;
  className?: string;
  onRequireLogin?: () => void;
};

export default function StartPmButton({
  sourceType,
  sourceId,
  sourceTitle,
  sourceUrl,
  ownerUserId,
  ownerLabel,
  buttonLabel,
  className,
  onRequireLogin,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [viewerId, setViewerId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => {
        if (active) setViewerId(data.user?.id ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Never show PM button on user's own post (Item #7)
  if (!ownerUserId || (viewerId && viewerId === ownerUserId)) return null;

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const { data: sessionData } = await supabaseBrowser().auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        if (onRequireLogin) {
          onRequireLogin();
        } else {
          router.push(`/?mode=sos&login=1`);
        }
        return;
      }

      const res = await fetch("/api/pm/conversations", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_type: sourceType,
          source_id: sourceId,
          source_title: sourceTitle,
          source_url: sourceUrl,
          owner_user_id: ownerUserId,
          owner_label: ownerLabel,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        conversation?: { id: string };
        error?: string;
      } | null;

      if (res.status === 401) {
        if (onRequireLogin) onRequireLogin();
        else router.push(`/?mode=sos&login=1`);
        return;
      }
      if (!res.ok || !json?.ok || !json.conversation?.id) {
        throw new Error(json?.error || "無法開啟站內對話");
      }
      router.push(`/messages?c=${encodeURIComponent(json.conversation.id)}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "無法開啟對話");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleClick()}
        className={
          className ||
          "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
        }
      >
        {busy ? "開啟對話中…" : buttonLabel}
      </button>
      {err ? <div className="text-xs font-bold text-red-600">{err}</div> : null}
    </div>
  );
}
