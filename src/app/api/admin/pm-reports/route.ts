export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import {
  loadPmConversations,
  loadPmMessages,
  loadPmReports,
  savePmReports,
} from "@/lib/pm/store";

// Privacy-preserving: Admins ONLY see conversations that have been explicitly reported.
export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const [reports, convs, msgs] = await Promise.all([
    loadPmReports(),
    loadPmConversations(),
    loadPmMessages(),
  ]);

  const convMap = new Map(convs.map((c) => [c.id, c]));
  const items = reports.map((r) => ({
    ...r,
    conversation: convMap.get(r.conversation_id) ?? null,
    thread_messages: msgs
      .filter((m) => m.conversation_id === r.conversation_id)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
  }));

  return NextResponse.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    status?: "resolved" | "dismissed";
    admin_note?: string;
  } | null;

  const id = String(body?.id || "").trim();
  const status = body?.status;
  if (!id || (status !== "resolved" && status !== "dismissed")) {
    return NextResponse.json({ error: "無效參數" }, { status: 400 });
  }

  const reports = await loadPmReports();
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return NextResponse.json({ error: "找不到該舉報紀錄" }, { status: 404 });

  const updated = {
    ...reports[idx],
    status,
    admin_note: String(body?.admin_note || "").trim() || null,
    handled_by: guard.user.id,
    handled_by_email: guard.user.email || "",
    handled_at: new Date().toISOString(),
  };

  await savePmReports(reports.map((r, i) => (i === idx ? updated : r)));
  return NextResponse.json({ ok: true, item: updated });
}
