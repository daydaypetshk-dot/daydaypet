export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const ALLOWED_STATUSES = new Set(["approved", "pending", "resolved"]);

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const statusParam = String(url.searchParams.get("status") || "approved").trim();
  const status = ALLOWED_STATUSES.has(statusParam) ? statusParam : "approved";

  const admin = supabaseAdmin();
  const query = admin.from("pets").select("*").order("created_at", { ascending: false }).limit(500);
  const { data, error } =
    status === "resolved"
      ? await query.in("status", ["resolved", "reunited"])
      : await query.eq("status", status);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, items: data ?? [] });
}
