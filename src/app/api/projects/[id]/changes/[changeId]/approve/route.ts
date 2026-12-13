import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
import { SeoMutation } from "@/lib/connectors/types";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; changeId: string }> }) {
  await connection();
  const { id, changeId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: change } = await admin.from("change_logs").select("*").eq("id", changeId).eq("project_id", id).maybeSingle();
  if (!change) return NextResponse.json({ error: "Change missing" }, { status: 404 });
  if (change.status !== "pending_approval") return NextResponse.json({ error: "Change is not pending" }, { status: 400 });
  const { data: conn } = await admin.from("site_connections").select("*").eq("id", change.connection_id).single();
  if (!conn) return NextResponse.json({ error: "Connection missing" }, { status: 404 });
  const connector = createConnector(conn as unknown as ConnectionRow);
  const ns = (change.new_state || {}) as Record<string, unknown>;
  const mutation: SeoMutation = change.change_type === "json_ld"
    ? { type: "json_ld", targetUrl: change.target_url, schemaPayload: ns }
    : { type: "meta_tags", targetUrl: change.target_url, title: typeof ns.proposedTitle === "string" ? ns.proposedTitle : typeof ns.title === "string" ? ns.title : undefined, metaDescription: typeof ns.proposedMetaDescription === "string" ? ns.proposedMetaDescription : typeof ns.metaDescription === "string" ? ns.metaDescription : undefined };
  const res = await connector.applyMutation(mutation);
  if (!res.success) return NextResponse.json({ error: res.error || "Deploy failed" }, { status: 500 });
  const { data: updated, error: upErr } = await admin.from("change_logs").update({ status: "applied", previous_state: res.previousState, new_state: res.newState, external_reference: res.externalReference, applied_by: `user:${user.id}`, applied_at: new Date().toISOString() }).eq("id", changeId).select("*").single();
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
  return NextResponse.json({ ok: true, change: updated });
}
