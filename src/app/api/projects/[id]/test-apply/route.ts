import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const targetUrl = String(body.targetUrl || project.root_url).trim();
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : `${project.brand_name} | ${project.niche}`;
  const metaDescription = typeof body.metaDescription === "string" ? body.metaDescription.trim() : "";
  const admin = getSupabaseAdmin();
  const { data: conn } = await admin.from("site_connections").select("*").eq("project_id", id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!conn) return NextResponse.json({ error: "No connection configured" }, { status: 400 });
  const connector = createConnector(conn as unknown as ConnectionRow);
  const result = await connector.applyMutation({ type: "meta_tags", targetUrl, title, metaDescription: metaDescription || undefined });
  if (!result.success) return NextResponse.json({ error: result.error || "Apply failed" }, { status: 500 });
  const { data: logRow, error: logErr } = await admin.from("change_logs").insert({ project_id: id, connection_id: conn.id, target_url: targetUrl, change_type: "meta_tags", status: "applied", previous_state: result.previousState, new_state: result.newState, external_reference: result.externalReference, applied_by: `user:${user.id}`, applied_at: new Date().toISOString() }).select("*").single();
  if (logErr) return NextResponse.json({ error: logErr.message }, { status: 500 });
  return NextResponse.json({ ok: true, change: logRow });
}
