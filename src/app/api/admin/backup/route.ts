export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import {
  BACKUP_BUCKET,
  getBackupStatusAndList,
  runPlatformBackup,
} from "@/lib/backup/platform-backup";
import { supabaseAdmin } from "@/lib/supabase/admin";

const SAFE_ZIP_NAME_RE = /^daydaypet-backup-[0-9_-]+\.zip$/;

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const downloadFile = String(url.searchParams.get("download") || "").trim();

  if (downloadFile) {
    if (!SAFE_ZIP_NAME_RE.test(downloadFile)) {
      return NextResponse.json({ error: "無效的備份檔名" }, { status: 400 });
    }
    const admin = supabaseAdmin();
    const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(downloadFile);
    if (error || !data) {
      return NextResponse.json({ error: error?.message || "找不到該備份檔案" }, { status: 404 });
    }
    const buf = Buffer.from(await data.arrayBuffer());
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${downloadFile}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  try {
    const info = await getBackupStatusAndList();
    return NextResponse.json(
      { ok: true, ...info },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "讀取備份紀錄失敗" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  try {
    const record = await runPlatformBackup({
      trigger: "manual",
      triggeredBy: guard.user.email || guard.user.id,
      origin: req.headers.get("origin") || undefined,
    });
    const info = await getBackupStatusAndList();
    return NextResponse.json(
      { ok: true, record, ...info },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "匯出備份失敗" },
      { status: 500 },
    );
  }
}
