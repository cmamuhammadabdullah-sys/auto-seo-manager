import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { decryptSecrets } from "@/lib/security/encryption";
import { fetchGscAnalytics, refreshGscAccessToken } from "@/lib/seo/gsc-client";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: conn } = await admin.from("site_connections").select("gsc_encrypted_tokens, gsc_property_uri").eq("project_id", id).not("gsc_encrypted_tokens", "is", null).limit(1).maybeSingle();
  if (!conn?.gsc_encrypted_tokens || !conn.gsc_property_uri) return NextResponse.json({ error: "Google Search Console not connected yet" }, { status: 400 });
  try {
    const { refresh_token } = decryptSecrets<{ refresh_token: string }>(conn.gsc_encrypted_tokens);
    const accessToken = await refreshGscAccessToken(refresh_token);
    const summary = await fetchGscAnalytics(accessToken, conn.gsc_property_uri);
    const nextCtx = { ...((project.brand_context as Record<string, unknown>) || {}), gscSummary: summary };
    await admin.from("projects").update({ brand_context: nextCtx }).eq("id", id);
    return NextResponse.json({ ok: true, summary });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 500 }); }
}
