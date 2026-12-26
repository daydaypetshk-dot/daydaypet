export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getPassportFoundingStats } from "@/lib/passport/registry";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  try {
    const stats = await getPassportFoundingStats();
    return NextResponse.json({ ok: true, ...stats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "讀取護照統計失敗" },
      { status: 500 },
    );
  }
}
