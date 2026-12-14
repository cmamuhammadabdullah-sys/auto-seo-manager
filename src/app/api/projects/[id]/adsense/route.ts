import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { generateRawText } from "@/lib/ai/gemini-client";
import { decryptSecrets } from "@/lib/security/encryption";
import { CloudflareEdgeConnector } from "@/lib/connectors/adapters/cloudflare-edge";
export const maxDuration = 60;
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const admin = getSupabaseAdmin();
  if (body.action === "generate_trust_pages") {
    const pageType = String(body.pageType || "privacy-policy");
    const prompt = `Write a clean, AdSense-compliant HTML page (${pageType}) for ${project.brand_name} (${project.root_url}, niche: ${project.niche}). If privacy-policy, explicitly include Google AdSense third-party vendor cookie disclosures, DART/personalized ads opt-out notice, and EEA/UK GDPR consent notice. If terms/disclaimer, include calculator/informational disclaimer. Output clean HTML <article>...</article>.`;
    const out = await generateRawText({ stepKey: "adsense_trust_page", tier: "fast", system: "Output clean HTML inside <article>...</article> only.", prompt });
    return NextResponse.json({ ok: true, pageType, html: out.text });
  }
  const rawPub = String(body.adsensePubId || "").trim().replace(/^ca-/i, "");
  const status = ["not_applied", "pending_review", "approved"].includes(body.adsenseStatus) ? body.adsenseStatus : "not_applied";
  await admin.from("projects").update({ adsense_pub_id: rawPub || null, adsense_status: status }).eq("id", id);
  let edgeSynced = false;
  if (rawPub && status === "approved") {
    const { data: conn } = await admin.from("site_connections").select("*").eq("project_id", id).eq("platform", "cloudflare_edge").maybeSingle();
    if (conn) {
      try {
        const secrets = decryptSecrets<{ signingSecret: string }>(conn.encrypted_secrets);
        const edge = new CloudflareEdgeConnector({ edgeEndpoint: String(conn.connector_config.edgeEndpoint || project.root_url), signingSecret: secrets.signingSecret });
        const adsTxt = `google.com, ${rawPub}, DIRECT, f08c47fec0942fa0\\n`;
        edgeSynced = await edge.syncAdSenseConfig(adsTxt, `ca-${rawPub}`);
      } catch {}
    }
  }
  return NextResponse.json({ ok: true, adsensePubId: rawPub || null, adsenseStatus: status, edgeSynced });
}
