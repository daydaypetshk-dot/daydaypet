#!/usr/bin/env node
/**
 * DayDayPet Supabase JSON Backup Script
 * Exports all core tables to backups/daydaypet-backup-YYYY-MM-DD.json
 * Usage: node scripts/backup-supabase.mjs
 */
import fs from "node:fs";
import path from "node:path";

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

const TABLES = [
  "pets",
  "guide_places",
  "guide_categories",
  "guide_subcategories",
  "facility_tags",
  "pet_breeds",
  "pet_services",
  "merchant_claim_requests",
  "merchant_products",
  "guide_submissions",
  "adoption_listings",
  "adoption_applications",
  "merchant_coupons",
  "coupon_claims",
  "pet_articles",
  "pet_passports",
  "secondhand_items",
  "system_settings",
  "user_roles",
];

async function fetchAllRows(url, serviceKey, table) {
  const all = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const res = await fetch(`${url}/rest/v1/${table}?select=*&limit=${pageSize}&offset=${offset}`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!res.ok) {
      return { error: `HTTP ${res.status}`, rows: [] };
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return { error: null, rows: all };
}

async function main() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const outDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `daydaypet-backup-${stamp}.json`);

  const payload = {
    exportedAt: new Date().toISOString(),
    tables: {},
  };

  for (const table of TABLES) {
    const { error, rows } = await fetchAllRows(url, serviceKey, table);
    if (error) {
      console.log(`[SKIP] ${table}: ${error}`);
    } else {
      payload.tables[table] = rows;
      console.log(`[OK]   ${table}: ${rows.length} rows`);
    }
  }

  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), "utf8");
  console.log(`\nBackup saved to ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
