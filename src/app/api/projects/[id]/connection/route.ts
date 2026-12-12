import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { encryptSecrets } from "@/lib/security/encryption";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
import { PlatformType } from "@/lib/connectors/types";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const platform = (body.platform || "js_fallback") as PlatformType;
  let config: Record<string, string> = { rootUrl: project.root_url };
  let secrets: Record<string, string> = {};
  if (platform === "cloudflare_edge") {
    config = { rootUrl: project.root_url, edgeEndpoint: String(body.edgeEndpoint || project.root_url).trim() };
    secrets = { signingSecret: String(body.signingSecret || "").trim() };
  } else if (platform === "wordpress") {
    config = { rootUrl: project.root_url, siteUrl: String(body.wpSiteUrl || project.root_url).trim() };
    secrets = { username: String(body.wpUsername || "").trim(), appPassword: String(body.wpAppPassword || "").trim() };
  }
  const encrypted = encryptSecrets(secrets);
  const admin = getSupabaseAdmin();
  const { data: conn, error } = await admin.from("site_connections").upsert({ project_id: project.id, platform, connector_config: config, encrypted_secrets: encrypted, updated_at: new Date().toISOString() }, { onConflict: "project_id,platform" }).select("*").single();
  if (error || !conn) return NextResponse.json({ error: error?.message ?? "Save failed" }, { status: 500 });
  const connector = createConnector(conn as unknown as ConnectionRow);
  const health = await connector.healthCheck();
  await admin.from("site_connections").update({ is_verified: health.healthy, health_status: health.healthy ? "verified" : "error", last_health_check_at: new Date().toISOString() }).eq("id", conn.id);
  return NextResponse.json({ ok: true, health, connectionId: conn.id });
}
