import { buildZipBuffer, type ZipEntryInput } from "@/lib/backup/zip-builder";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const BACKUP_BUCKET = "platform-backups";
export const BACKUP_STATUS_KEY = "platform_backup_status_v1";
const MAX_STORED_BACKUPS = 6;
const MAX_STORAGE_BYTES_PER_BACKUP = 38 * 1024 * 1024; // 38MB safety cap for serverless memory/upload

const DB_TABLES = [
  "pets",
  "guide_places",
  "guide_categories",
  "guide_subcategories",
  "facility_tags",
  "pet_services",
  "pet_adoptions",
  "secondhand_items",
  "merchant_products",
  "merchant_coupons",
  "coupon_claims",
  "merchant_claim_requests",
  "guide_place_reviews",
  "pet_passports",
  "articles",
  "notifications",
  "user_profiles",
  "pet_breeds",
  "system_settings",
  "staged_places",
  "guide_place_submissions",
  "push_subscriptions",
  "notification_dispatch_logs",
] as const;

export type BackupStatusRecord = {
  lastBackupAt: string;
  fileName: string;
  sizeBytes: number;
  dbTablesCount: number;
  dbTotalRows: number;
  storageFilesCount: number;
  storageSkippedCount: number;
  storageBuckets: string[];
  trigger: "manual" | "weekly_cron";
  triggeredBy: string;
};

export type StoredBackupFile = {
  name: string;
  sizeBytes: number;
  createdAt: string;
};

async function ensureBackupBucket(admin: ReturnType<typeof supabaseAdmin>) {
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = (buckets ?? []).some((b) => b.id === BACKUP_BUCKET || b.name === BACKUP_BUCKET);
  if (!exists) {
    await admin.storage.createBucket(BACKUP_BUCKET, {
      public: false,
      fileSizeLimit: 50 * 1024 * 1024,
    });
  }
}

async function fetchAllRows(admin: ReturnType<typeof supabaseAdmin>, table: string): Promise<unknown[] | null> {
  const all: unknown[] = [];
  const pageSize = 1000;
  for (let from = 0; from < 50000; from += pageSize) {
    const { data, error } = await admin.from(table).select("*").range(from, from + pageSize - 1);
    if (error) {
      // Gracefully skip non-existent tables
      if (from === 0) return null;
      break;
    }
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return all;
}

async function listBucketFilesRecursive(
  admin: ReturnType<typeof supabaseAdmin>,
  bucket: string,
  prefix = "",
): Promise<Array<{ path: string; size: number }>> {
  const results: Array<{ path: string; size: number }> = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error || !data || data.length === 0) break;

    for (const item of data) {
      if (!item.name || item.name === ".emptyFolderPlaceholder") continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Folders in Supabase Storage have id === null or metadata === null
      if (item.id === null || !item.metadata) {
        const sub = await listBucketFilesRecursive(admin, bucket, fullPath);
        results.push(...sub);
      } else {
        const size = Number((item.metadata as { size?: number })?.size ?? 0) || 0;
        results.push({ path: fullPath, size });
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return results;
}

function formatHktTimestampForFile(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const pick = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}_${pick("hour")}${pick("minute")}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function getBackupStatusAndList(): Promise<{
  status: BackupStatusRecord | null;
  files: StoredBackupFile[];
}> {
  const admin = supabaseAdmin();
  const [{ data: statusRow }, bucketsRes] = await Promise.all([
    admin.from("system_settings").select("value").eq("key", BACKUP_STATUS_KEY).maybeSingle(),
    admin.storage.listBuckets(),
  ]);

  let status: BackupStatusRecord | null = null;
  const rawVal = statusRow?.value;
  if (rawVal && typeof rawVal === "object" && !Array.isArray(rawVal)) {
    status = rawVal as BackupStatusRecord;
  } else if (typeof rawVal === "string") {
    try {
      status = JSON.parse(rawVal) as BackupStatusRecord;
    } catch {}
  }

  const bucketExists = (bucketsRes.data ?? []).some(
    (b) => b.id === BACKUP_BUCKET || b.name === BACKUP_BUCKET,
  );
  if (!bucketExists) {
    return { status, files: [] };
  }

  const { data: listed } = await admin.storage.from(BACKUP_BUCKET).list("", {
    limit: 50,
    sortBy: { column: "created_at", order: "desc" },
  });

  const files: StoredBackupFile[] = (listed ?? [])
    .filter((f) => f.name && f.name.endsWith(".zip"))
    .map((f) => ({
      name: f.name,
      sizeBytes: Number((f.metadata as { size?: number } | null)?.size ?? 0) || 0,
      createdAt: String(f.created_at || f.updated_at || ""),
    }))
    .sort((a, b) => Date.parse(b.createdAt || "0") - Date.parse(a.createdAt || "0"));

  return { status, files };
}

export async function runPlatformBackup(opts: {
  trigger: "manual" | "weekly_cron";
  triggeredBy: string;
  origin?: string;
}): Promise<BackupStatusRecord> {
  const admin = supabaseAdmin();
  await ensureBackupBucket(admin);

  const startedAt = new Date();
  const entries: ZipEntryInput[] = [];

  // 1. Export all database tables
  const dbDump: Record<string, unknown[]> = {};
  let dbTotalRows = 0;
  const tableCounts: Record<string, number> = {};

  for (const table of DB_TABLES) {
    const rows = await fetchAllRows(admin, table);
    if (rows !== null) {
      dbDump[table] = rows;
      tableCounts[table] = rows.length;
      dbTotalRows += rows.length;
    }
  }

  // Also export auth users summary (safe fields only, no passwords)
  const authUsers: Array<{ id: string; email: string | null; created_at: string; user_metadata: unknown }> = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      authUsers.push({
        id: u.id,
        email: u.email ?? null,
        created_at: u.created_at,
        user_metadata: u.user_metadata ?? {},
      });
    }
    if (data.users.length < 200) break;
  }
  dbDump.auth_users_summary = authUsers;
  tableCounts.auth_users_summary = authUsers.length;
  dbTotalRows += authUsers.length;

  const dbJsonBuf = Buffer.from(
    JSON.stringify(
      {
        exported_at: startedAt.toISOString(),
        project: "daydaypethk.com",
        trigger: opts.trigger,
        table_counts: tableCounts,
        tables: dbDump,
      },
      null,
      2,
    ),
    "utf8",
  );
  entries.push({ name: "database/daydaypet-database.json", data: dbJsonBuf, storeOnly: false });

  // 2. Export all Storage buckets (excluding platform-backups itself)
  const { data: allBuckets } = await admin.storage.listBuckets();
  const targetBuckets = (allBuckets ?? [])
    .map((b) => b.name || b.id)
    .filter((name): name is string => Boolean(name) && name !== BACKUP_BUCKET);

  const storageManifest: Array<{
    bucket: string;
    path: string;
    size: number;
    included: boolean;
    reason?: string;
  }> = [];

  let storageFilesCount = 0;
  let storageSkippedCount = 0;
  let packedStorageBytes = 0;

  for (const bucket of targetBuckets) {
    const files = await listBucketFilesRecursive(admin, bucket);
    // Download in parallel batches of 6
    const batchSize = 6;
    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      const downloaded = await Promise.all(
        batch.map(async (f) => {
          if (packedStorageBytes + f.size > MAX_STORAGE_BYTES_PER_BACKUP) {
            return { file: f, buf: null as Buffer | null, reason: "exceeded_zip_size_cap" };
          }
          try {
            const { data: blob, error } = await admin.storage.from(bucket).download(f.path);
            if (error || !blob) {
              return { file: f, buf: null as Buffer | null, reason: error?.message || "download_failed" };
            }
            const ab = await blob.arrayBuffer();
            return { file: f, buf: Buffer.from(ab), reason: undefined };
          } catch (err) {
            return {
              file: f,
              buf: null as Buffer | null,
              reason: err instanceof Error ? err.message : "download_error",
            };
          }
        }),
      );

      for (const res of downloaded) {
        if (res.buf && packedStorageBytes + res.buf.length <= MAX_STORAGE_BYTES_PER_BACKUP) {
          const isCompressedImg = /\.(jpg|jpeg|png|webp|gif|avif|heic|pdf|zip)$/i.test(res.file.path);
          entries.push({
            name: `storage/${bucket}/${res.file.path}`,
            data: res.buf,
            storeOnly: isCompressedImg,
          });
          packedStorageBytes += res.buf.length;
          storageFilesCount += 1;
          storageManifest.push({
            bucket,
            path: res.file.path,
            size: res.buf.length,
            included: true,
          });
        } else {
          storageSkippedCount += 1;
          storageManifest.push({
            bucket,
            path: res.file.path,
            size: res.file.size,
            included: false,
            reason: res.reason || "skipped",
          });
        }
      }
    }
  }

  entries.push({
    name: "storage/storage-manifest.json",
    data: Buffer.from(
      JSON.stringify(
        {
          exported_at: startedAt.toISOString(),
          buckets: targetBuckets,
          included_count: storageFilesCount,
          skipped_count: storageSkippedCount,
          files: storageManifest,
        },
        null,
        2,
      ),
      "utf8",
    ),
    storeOnly: false,
  });

  // 3. Build single ZIP archive & upload to private platform-backups bucket
  const zipBuf = buildZipBuffer(entries);
  const fileName = `daydaypet-backup-${formatHktTimestampForFile(startedAt)}.zip`;

  const { error: uploadErr } = await admin.storage.from(BACKUP_BUCKET).upload(fileName, zipBuf, {
    contentType: "application/zip",
    upsert: true,
  });
  if (uploadErr) {
    throw new Error(`上載備份檔失敗：${uploadErr.message}`);
  }

  // Prune old backups beyond MAX_STORED_BACKUPS
  try {
    const { data: existingList } = await admin.storage.from(BACKUP_BUCKET).list("", {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" },
    });
    const zips = (existingList ?? [])
      .filter((f) => f.name && f.name.endsWith(".zip"))
      .sort((a, b) => Date.parse(b.created_at || "0") - Date.parse(a.created_at || "0"));
    if (zips.length > MAX_STORED_BACKUPS) {
      const toRemove = zips.slice(MAX_STORED_BACKUPS).map((f) => f.name);
      if (toRemove.length > 0) {
        await admin.storage.from(BACKUP_BUCKET).remove(toRemove);
      }
    }
  } catch {}

  const record: BackupStatusRecord = {
    lastBackupAt: startedAt.toISOString(),
    fileName,
    sizeBytes: zipBuf.length,
    dbTablesCount: Object.keys(dbDump).length,
    dbTotalRows,
    storageFilesCount,
    storageSkippedCount,
    storageBuckets: targetBuckets,
    trigger: opts.trigger,
    triggeredBy: opts.triggeredBy,
  };

  await admin
    .from("system_settings")
    .upsert({ key: BACKUP_STATUS_KEY, value: record }, { onConflict: "key" });

  // 4. Notify admin via Telegram + Email
  const siteUrl = getCanonicalSiteUrl(opts.origin);
  const adminUrl = `${siteUrl}/admin/dashboard?tab=settings`;
  const triggerLabel = opts.trigger === "weekly_cron" ? "每星期自動備份" : "管理員手動匯出";
  const sizeLabel = formatBytes(zipBuf.length);

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (botToken && chatId) {
    const tgText = [
      `💾 【日日寵平台備份完成】（${triggerLabel}）`,
      `檔案：${fileName}（${sizeLabel}）`,
      `資料庫：${record.dbTablesCount} 張表，共 ${record.dbTotalRows.toLocaleString("en-HK")} 筆紀錄`,
      `相片檔案：已打包 ${storageFilesCount} 個檔案（${targetBuckets.join("、")}）${storageSkippedCount > 0 ? `；略過 ${storageSkippedCount} 個` : ""}`,
      `📥 前往後台下載：${adminUrl}`,
    ].join("\n");
    void fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: tgText }),
    }).catch(() => {});
  }

  const adminNotifyEmail = process.env.ADMIN_NOTIFY_EMAIL || "info@daydaypethk.com";
  await sendDayDayPetEmail({
    to: adminNotifyEmail,
    subject: `💾 【日日寵】平台完整備份已完成（${fileName}）`,
    heading: `日日寵平台備份已完成（${triggerLabel}）`,
    bodyLines: [
      `備份檔案：${fileName}（大小：${sizeLabel}）`,
      `資料庫匯出：${record.dbTablesCount} 張資料表，共 ${record.dbTotalRows.toLocaleString("en-HK")} 筆紀錄`,
      `相片／文件匯出：共打包 ${storageFilesCount} 個檔案（涵蓋 ${targetBuckets.join("、")}）`,
      `備份已加密保存於平台私人備份空間（保留最近 ${MAX_STORED_BACKUPS} 份），你可隨時登入後台一鍵下載保存至本地或 Google Drive。`,
    ],
    ctaLabel: "📥 前往後台下載備份檔",
    ctaUrl: adminUrl,
  }).catch(() => {});

  return record;
}
