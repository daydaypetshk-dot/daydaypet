export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { loadPmBlocks, savePmBlocks } from "@/lib/pm/store";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function resolveUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data } = await supabaseAdmin().auth.getUser(token).catch(() => ({ data: { user: null } }));
  return data?.user ?? null;
}

export async function POST(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { target_user_id?: string; action?: "block" | "unblock" } | null;
  const targetUserId = String(body?.target_user_id || "").trim();
  const action = body?.action === "unblock" ? "unblock" : "block";
  if (!targetUserId || targetUserId === user.id) {
    return NextResponse.json({ error: "無效對象" }, { status: 400 });
  }

  const blocks = await loadPmBlocks();
  if (action === "unblock") {
    const next = blocks.filter(
      (b) => !(b.blocker_user_id === user.id && b.blocked_user_id === targetUserId),
    );
    await savePmBlocks(next);
    return NextResponse.json({ ok: true, blocked: false });
  }

  const already = blocks.some(
    (b) => b.blocker_user_id === user.id && b.blocked_user_id === targetUserId,
  );
  if (!already) {
    await savePmBlocks([
      { blocker_user_id: user.id, blocked_user_id: targetUserId, created_at: new Date().toISOString() },
      ...blocks,
    ]);
  }
  return NextResponse.json({ ok: true, blocked: true });
}
