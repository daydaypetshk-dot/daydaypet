export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";

import { runPlatformBackup } from "@/lib/backup/platform-backup";

function isAuthorizedCron(req: NextRequest): boolean {
  // Vercel Cron automatically injects x-vercel-cron header and Authorization: Bearer <CRON_SECRET>
  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  const auth = req.headers.get("authorization") || "";
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  if (req.headers.get("x-vercel-cron") === "1") return true;
  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  try {
    const record = await runPlatformBackup({
      trigger: "weekly_cron",
      triggeredBy: "vercel-weekly-cron",
      origin: "https://www.daydaypethk.com",
    });
    return NextResponse.json({ ok: true, record });
  } catch (err) {
    console.error("[weekly-backup] cron failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Weekly backup failed" },
      { status: 500 },
    );
  }
}
