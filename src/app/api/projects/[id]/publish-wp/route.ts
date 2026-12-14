import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { decryptSecrets } from "@/lib/security/encryption";
import { WordPressConnector } from "@/lib/connectors/adapters/wordpress";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: conn } = await getSupabaseAdmin().from("site_connections").select("*").eq("project_id", id).eq("platform", "wordpress").maybeSingle();
  if (!conn) return NextResponse.json({ error: "WordPress bridge not connected" }, { status: 400 });
  const secrets = decryptSecrets<{ username: string; appPassword: string }>(conn.encrypted_secrets);
  const wp = new WordPressConnector({ siteUrl: String(conn.connector_config.siteUrl || project.root_url), username: secrets.username, appPassword: secrets.appPassword });
  const body = await req.json().catch(() => ({}));
  const title = String(body.title || "New SEO Page");
  const slug = String(body.slug || "new-seo-page").replace(/^\/+/, "");
  const htmlContent = String(body.htmlContent || "");
  const postType = body.postType === "pages" ? "pages" : "posts";
  if (!htmlContent) return NextResponse.json({ error: "Empty HTML content" }, { status: 400 });
  try {
    const created = await wp.publishPost({ title, slug, htmlContent, status: "draft", type: postType });
    return NextResponse.json({ ok: true, ...created });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "WP publish failed" }, { status: 500 }); }
}
