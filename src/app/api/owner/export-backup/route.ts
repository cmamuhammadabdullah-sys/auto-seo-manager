import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
export async function GET() {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  const settings = await getSystemSettings();
  if (!user || settings.owner_user_id !== user.id) return NextResponse.json({ error: "Owner only" }, { status: 403 });
  const admin = getSupabaseAdmin();
  const [ws, proj, conn, recs, logs, ideas, playbooks, exp, treasury, briefs] = await Promise.all([
    admin.from("workspaces").select("*"),
    admin.from("projects").select("*"),
    admin.from("site_connections").select("id, project_id, platform, connector_config, encrypted_secrets, gsc_encrypted_tokens, gsc_property_uri, is_verified, health_status"),
    admin.from("seo_recommendations").select("*").limit(500),
    admin.from("change_logs").select("*").limit(500),
    admin.from("daily_tool_ideas").select("*").limit(200),
    admin.from("seo_playbooks").select("*"),
    admin.from("experiment_outcomes").select("*").limit(500),
    admin.from("treasury_ledger").select("*"),
    admin.from("ceo_daily_briefs").select("*").limit(90),
  ]);
  const payload = { exportedAt: new Date().toISOString(), formatVersion: "1.0", note: "Secrets remain AES-256-GCM encrypted. Keep CREDENTIAL_MASTER_KEY_V1 safe.", systemSettings: settings, workspaces: ws.data ?? [], projects: proj.data ?? [], siteConnections: conn.data ?? [], recommendations: recs.data ?? [], changeLogs: logs.data ?? [], toolIdeas: ideas.data ?? [], playbooks: playbooks.data ?? [], experiments: exp.data ?? [], treasuryLedger: treasury.data ?? [], dailyBriefs: briefs.data ?? [] };
  const dateStr = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="autoseo-sovereign-backup-${dateStr}.json"` },
  });
}
