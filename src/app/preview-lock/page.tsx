"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function PreviewLockInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !password.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/preview-unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "密碼不正確");
      }
      const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "驗證失敗，請重試");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-[#faf8f5] p-4 text-slate-900">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-3xl ring-1 ring-amber-200/80">
          🐾
        </div>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900">
          日日寵 DayDayPet
        </h1>
        <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-500">
          香港寵物指南及尋寵平台正積極籌備及內部測試中，敬請期待！
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3 text-left">
          <div>
            <label className="mb-1.5 block text-xs font-black text-slate-700">
              內部測試密碼
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="請輸入預覽密碼"
              autoFocus
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {errorMsg ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !password.trim()}
            className="w-full rounded-2xl bg-slate-900 px-5 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "驗證中…" : "進入內部預覽 →"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function PreviewLockPage() {
  return (
    <Suspense fallback={<div className="min-h-[100svh] bg-[#faf8f5]" />}>
      <PreviewLockInner />
    </Suspense>
  );
}
