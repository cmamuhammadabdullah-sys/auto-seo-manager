import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
import { LivePageSnapshot } from "@/lib/connectors/types";
export async function POST(req: Request, { params }: { params: Promise<{ id: string; changeId: string }> }) {
  await connection();
  const { id, changeId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: change } = await admin.from("change_logs").select("*").eq("id", changeId).eq("project_id", id).maybeSingle();
  if (!change) return NextResponse.json({ error: "Change log missing" }, { status: 404 });
  if (change.status === "rolled_back") return NextResponse.json({ ok: true, alreadyRolledBack: true });
  const { data: conn } = await admin.from("site_connections").select("*").eq("id", change.connection_id).single();
  if (!conn) return NextResponse.json({ error: "Connection missing" }, { status: 404 });
  const connector = createConnector(conn as unknown as ConnectionRow);
  const rb = await connector.rollbackMutation(change.previous_state as LivePageSnapshot);
  if (!rb.success) return NextResponse.json({ error: rb.error || "Rollback failed" }, { status: 500 });
  const body = await req.json().catch(() => ({}));
  await admin.from("change_logs").update({ status: "rolled_back", rolled_back_at: new Date().toISOString(), rollback_reason: String(body?.reason || "1-click owner rollback") }).eq("id", changeId);
  return NextResponse.json({ ok: true });
}
