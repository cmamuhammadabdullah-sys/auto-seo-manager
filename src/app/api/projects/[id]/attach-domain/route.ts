import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { normalizeProjectBaseUrl } from "@/lib/connectors/types";
import { buildSiteSupportFiles } from "@/lib/seo/site-design-system";
import { commitFilesToExistingRepo, listRepoHtmlPaths } from "@/lib/deploy/github-deployer";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  let raw = String(body.customDomainUrl || "").trim();
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try { await assertSafePublicUrl(raw); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid domain" }, { status: 400 }); }
  const newBase = normalizeProjectBaseUrl(raw);
  const admin = getSupabaseAdmin();
  await admin.from("projects").update({ root_url: newBase, updated_at: new Date().toISOString() }).eq("id", id);
  let repoUpdated = false;
  const { data: ghConn } = await admin.from("site_connections").select("*").eq("project_id", id).eq("platform", "github_pr").maybeSingle();
  if (ghConn?.connector_config?.owner && ghConn?.connector_config?.repo) {
    try {
      const owner = String(ghConn.connector_config.owner); const repo = String(ghConn.connector_config.repo);
      const paths = await listRepoHtmlPaths(owner, repo);
      const sup = buildSiteSupportFiles({ siteName: project.brand_name, siteUrl: newBase, niche: project.niche, pagePaths: paths, adsensePubId: project.adsense_pub_id });
      const files = [{ path: "robots.txt", content: sup.robots }, { path: "sitemap.xml", content: sup.sitemap }, { path: "llms.txt", content: sup.llms }];
      if (sup.adsTxt) files.push({ path: "ads.txt", content: sup.adsTxt });
      await commitFilesToExistingRepo({ owner, repo, files, commitMessage: `Attach custom domain: ${newBase}` });
      repoUpdated = true;
    } catch {}
  }
  return NextResponse.json({ ok: true, rootUrl: newBase, repoUpdated });
}
