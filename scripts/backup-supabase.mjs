#!/usr/bin/env node
/**
 * DayDayPet Weekly Supabase Backup Script
 * - Exports all 23 core database tables (individual JSONs + combined JSON) + auth users summary
 * - Exports Storage bucket files (within 38MB safety cap) + storage manifest
 * - Packages everything into a standard ZIP archive
 * - Uploads the ZIP into Supabase private bucket `platform-backups` (keeping latest 6)
 * - Updates `system_settings.platform_backup_status_v1` so Admin Dashboard reflects the latest backup
 * - Saves a local copy in `backups/` for GitHub Actions artifact retention
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BACKUP_BUCKET = "platform-backups";
const BACKUP_STATUS_KEY = "platform_backup_status_v1";
const MAX_STORED_BACKUPS = 6;
const MAX_STORAGE_BYTES_PER_BACKUP = 38 * 1024 * 1024; // 38MB safety cap (under 50MB bucket limit)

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
];

function loadEnvLocal() {
  const env = { ...process.env };
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const idx = line.indexOf("=");
      if (idx > 0 && !line.startsWith("#")) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
        if (!env[key]) env[key] = val;
      }
    }
  }
  return env;
}

// --- Pure Node.js ZIP builder (UTF-8 filenames, STORE + DEFLATE) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(d) {
  const year = Math.max(1980, d.getFullYear());
  const dosTime =
    ((d.getHours() & 0x1f) << 11) |
    ((d.getMinutes() & 0x3f) << 5) |
    (Math.floor(d.getSeconds() / 2) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((d.getMonth() + 1) & 0x0f) << 5) |
    (d.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZipBuffer(entries) {
  const { dosTime, dosDate } = toDosTimeDate(new Date());
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, "").replace(/\\/g, "/");
    const nameBuf = Buffer.from(cleanName, "utf8");
    const uncompressed = entry.data;
    const crc = crc32(uncompressed);
    const method = entry.storeOnly ? 0 : 8;
    const compressed =
      method === 8 ? zlib.deflateRawSync(uncompressed, { level: 6 }) : uncompressed;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localChunks.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralChunks.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function formatHktTimestampForFile(d) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const pick = (t) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}_${pick("hour")}${pick("minute")}`;
}

async function fetchAllRows(url, serviceKey, table) {
  const all = [];
  const pageSize = 1000;
  let offset = 0;
  while (offset < 50000) {
    const res = await fetch(
      `${url}/rest/v1/${encodeURIComponent(table)}?select=*&limit=${pageSize}&offset=${offset}`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
      },
    );
    if (!res.ok) {
      if (offset === 0) {
        return { error: `HTTP ${res.status}`, rows: [] };
      }
      break;
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return { error: null, rows: all };
}

async function fetchAuthUsersSummary(url, serviceKey) {
  const users = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!res.ok) break;
    const data = await res.json();
    const list = Array.isArray(data?.users) ? data.users : [];
    if (list.length === 0) break;
    for (const u of list) {
      users.push({
        id: u.id,
        email: u.email ?? null,
        created_at: u.created_at,
        user_metadata: u.user_metadata ?? {},
      });
    }
    if (list.length < 200) break;
  }
  return users;
}

async function ensureBackupBucket(url, serviceKey) {
  const listRes = await fetch(`${url}/storage/v1/bucket`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!listRes.ok) {
    throw new Error(`Failed to list storage buckets: HTTP ${listRes.status}`);
  }
  const buckets = await listRes.json();
  const exists = Array.isArray(buckets) && buckets.some((b) => b.id === BACKUP_BUCKET || b.name === BACKUP_BUCKET);
  if (!exists) {
    const createRes = await fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: BACKUP_BUCKET,
        name: BACKUP_BUCKET,
        public: false,
        file_size_limit: 50 * 1024 * 1024,
      }),
    });
    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(`Failed to create private bucket ${BACKUP_BUCKET}: HTTP ${createRes.status} ${errText}`);
    }
    console.log(`[OK] Created private bucket: ${BACKUP_BUCKET}`);
  }
  return (Array.isArray(buckets) ? buckets : [])
    .map((b) => b.name || b.id)
    .filter((name) => Boolean(name) && name !== BACKUP_BUCKET);
}

async function listBucketFilesRecursive(url, serviceKey, bucket, prefix = "") {
  const results = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const res = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) break;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;

    for (const item of data) {
      if (!item.name || item.name === ".emptyFolderPlaceholder") continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null || !item.metadata) {
        const sub = await listBucketFilesRecursive(url, serviceKey, bucket, fullPath);
        results.push(...sub);
      } else {
        const size = Number(item.metadata?.size ?? 0) || 0;
        results.push({ path: fullPath, size });
      }
    }
    if (data.length < limit) break;
    offset += limit;
  }
  return results;
}

async function main() {
  const env = loadEnvLocal();
  const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const startedAt = new Date();
  const entries = [];
  const dbDump = {};
  const tableCounts = {};
  let dbTotalRows = 0;

  // 1. Export all 23 core tables (each as its own JSON file + combined dump)
  for (const table of DB_TABLES) {
    const { error, rows } = await fetchAllRows(url, serviceKey, table);
    if (error) {
      console.log(`[WARN] ${table}: ${error} (saving empty array placeholder)`);
      dbDump[table] = [];
      tableCounts[table] = 0;
    } else {
      dbDump[table] = rows;
      tableCounts[table] = rows.length;
      dbTotalRows += rows.length;
      console.log(`[OK]   ${table}: ${rows.length} rows`);
    }
    entries.push({
      name: `database/tables/${table}.json`,
      data: Buffer.from(JSON.stringify(dbDump[table], null, 2), "utf8"),
      storeOnly: false,
    });
  }

  // Export auth users summary (safe fields only)
  const authUsers = await fetchAuthUsersSummary(url, serviceKey);
  dbDump.auth_users_summary = authUsers;
  tableCounts.auth_users_summary = authUsers.length;
  dbTotalRows += authUsers.length;
  console.log(`[OK]   auth_users_summary: ${authUsers.length} users`);

  entries.push({
    name: "database/daydaypet-database.json",
    data: Buffer.from(
      JSON.stringify(
        {
          exported_at: startedAt.toISOString(),
          project: "daydaypethk.com",
          trigger: "weekly_cron",
          core_tables_count: DB_TABLES.length,
          table_counts: tableCounts,
          tables: dbDump,
        },
        null,
        2,
      ),
      "utf8",
    ),
    storeOnly: false,
  });

  // 2. Ensure private platform-backups bucket & pack storage buckets
  const targetBuckets = await ensureBackupBucket(url, serviceKey);
  const storageManifest = [];
  let storageFilesCount = 0;
  let storageSkippedCount = 0;
  let packedStorageBytes = 0;

  for (const bucket of targetBuckets) {
    const files = await listBucketFilesRecursive(url, serviceKey, bucket);
    console.log(`[STORAGE] ${bucket}: ${files.length} files`);
    const batchSize = 6;
    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      const downloaded = await Promise.all(
        batch.map(async (f) => {
          if (packedStorageBytes + f.size > MAX_STORAGE_BYTES_PER_BACKUP) {
            return { file: f, buf: null, reason: "exceeded_zip_size_cap" };
          }
          try {
            const encodedPath = f.path.split("/").map(encodeURIComponent).join("/");
            const res = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`, {
              headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
            });
            if (!res.ok) return { file: f, buf: null, reason: `HTTP ${res.status}` };
            const buf = Buffer.from(await res.arrayBuffer());
            return { file: f, buf, reason: undefined };
          } catch (err) {
            return { file: f, buf: null, reason: err instanceof Error ? err.message : "download_error" };
          }
        }),
      );

      for (const res of downloaded) {
        if (res.buf && packedStorageBytes + res.buf.length <= MAX_STORAGE_BYTES_PER_BACKUP) {
          const isCompressed = /\.(jpg|jpeg|png|webp|gif|avif|heic|pdf|zip)$/i.test(res.file.path);
          entries.push({
            name: `storage/${bucket}/${res.file.path}`,
            data: res.buf,
            storeOnly: isCompressed,
          });
          packedStorageBytes += res.buf.length;
          storageFilesCount += 1;
          storageManifest.push({ bucket, path: res.file.path, size: res.buf.length, included: true });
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

  // 3. Build ZIP & save local copy for GitHub Actions Artifact
  const zipBuf = buildZipBuffer(entries);
  const fileName = `daydaypet-backup-${formatHktTimestampForFile(startedAt)}.zip`;
  const outDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(outDir, { recursive: true });
  const localZipPath = path.join(outDir, fileName);
  fs.writeFileSync(localZipPath, zipBuf);
  console.log(`[OK] Built ZIP: ${fileName} (${(zipBuf.length / (1024 * 1024)).toFixed(2)} MB)`);

  // 4. Upload ZIP to Supabase private bucket `platform-backups`
  const uploadRes = await fetch(
    `${url}/storage/v1/object/${encodeURIComponent(BACKUP_BUCKET)}/${encodeURIComponent(fileName)}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/zip",
        "x-upsert": "true",
      },
      body: zipBuf,
    },
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Upload to ${BACKUP_BUCKET} failed: HTTP ${uploadRes.status} ${errText}`);
  }
  console.log(`[OK] Uploaded to Supabase private bucket ${BACKUP_BUCKET}/${fileName}`);

  // Prune older ZIPs beyond MAX_STORED_BACKUPS
  try {
    const listRes = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(BACKUP_BUCKET)}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix: "", limit: 100, sortBy: { column: "created_at", order: "desc" } }),
    });
    if (listRes.ok) {
      const existing = await listRes.json();
      const zips = (Array.isArray(existing) ? existing : [])
        .filter((f) => f.name && f.name.endsWith(".zip"))
        .sort((a, b) => Date.parse(b.created_at || "0") - Date.parse(a.created_at || "0"));
      if (zips.length > MAX_STORED_BACKUPS) {
        const prefixes = zips.slice(MAX_STORED_BACKUPS).map((f) => f.name);
        await fetch(`${url}/storage/v1/object/${encodeURIComponent(BACKUP_BUCKET)}`, {
          method: "DELETE",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prefixes }),
        });
        console.log(`[OK] Pruned ${prefixes.length} old backup(s)`);
      }
    }
  } catch {}

  // 5. Update platform_backup_status_v1 in system_settings (no updated_at column)
  const statusRecord = {
    lastBackupAt: startedAt.toISOString(),
    fileName,
    sizeBytes: zipBuf.length,
    dbTablesCount: DB_TABLES.length,
    dbTotalRows,
    storageFilesCount,
    storageSkippedCount,
    storageBuckets: targetBuckets,
    trigger: "weekly_cron",
    triggeredBy: "github-actions-weekly-backup",
  };

  await fetch(`${url}/rest/v1/system_settings?on_conflict=key`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify({
      key: BACKUP_STATUS_KEY,
      value: statusRecord,
      description: "Latest automated platform backup status",
    }),
  });

  console.log(`[DONE] Weekly backup complete: ${fileName} (${zipBuf.length} bytes, ${DB_TABLES.length} tables, ${dbTotalRows} rows, ${storageFilesCount} storage files)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
