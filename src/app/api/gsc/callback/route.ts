import { NextResponse, connection } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { encryptSecrets } from "@/lib/security/encryption";
import { exchangeGscCode, fetchGscAnalytics, pickMatchingGscProperty, verifyGscState } from "@/lib/seo/gsc-client";
export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const code = url.searchParams.get("code") || "";
  const stateStr = url.searchParams.get("state") || "";
  const verified = verifyGscState(stateStr);
  if (!verified || !code) return NextResponse.redirect(new URL("/?gsc_error=invalid_state", url.origin));
  const { projectId } = verified;
  try {
    const admin = getSupabaseAdmin();
    const { data: project } = await admin.from("projects").select("id, root_url, brand_context").eq("id", projectId).single();
    if (!project) throw new Error("Project not found");
    const tokens = await exchangeGscCode(code, url.origin);
    if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Revoke app access & retry.");
    const propertyUri = await pickMatchingGscProperty(tokens.access_token, project.root_url);
    const summary = await fetchGscAnalytics(tokens.access_token, propertyUri);
    const gscEncrypted = encryptSecrets({ refresh_token: tokens.refresh_token });
    const { data: conn } = await admin.from("site_connections").select("id").eq("project_id", projectId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (conn) {
      await admin.from("site_connections").update({ gsc_encrypted_tokens: gscEncrypted, gsc_property_uri: propertyUri, updated_at: new Date().toISOString() }).eq("id", conn.id);
    } else {
      await admin.from("site_connections").insert({ project_id: projectId, platform: "js_fallback", connector_config: { rootUrl: project.root_url }, encrypted_secrets: encryptSecrets({}), gsc_encrypted_tokens: gscEncrypted, gsc_property_uri: propertyUri });
    }
    const nextCtx = { ...((project.brand_context as Record<string, unknown>) || {}), gscSummary: summary };
    await admin.from("projects").update({ brand_context: nextCtx }).eq("id", projectId);
    return NextResponse.redirect(new URL(`/projects/${projectId}?gsc=connected`, url.origin));
  } catch (e) {
    const msg = encodeURIComponent(e instanceof Error ? e.message : "GSC error");
    return NextResponse.redirect(new URL(`/projects/${projectId}?gsc_error=${msg}`, url.origin));
  }
}
