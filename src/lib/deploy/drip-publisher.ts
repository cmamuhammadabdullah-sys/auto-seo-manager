import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateRawText } from "@/lib/ai/gemini-client";
import { generateToolIdeaForProject } from "@/lib/seo/tool-scout";
import { buildSiteSupportFiles, renderAgencyPageShell } from "@/lib/seo/site-design-system";
import { commitFilesToExistingRepo, listRepoHtmlPaths } from "@/lib/deploy/github-deployer";
import { pingIndexNow } from "@/lib/seo/indexnow";
function extractTag(text: string, tag: string, fallback = ""): string {
  const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? m[1].trim() : fallback;
}
export async function dripPublishNextPage(projectId: string) {
  const admin = getSupabaseAdmin();
  const { data: project } = await admin.from("projects").select("*").eq("id", projectId).single();
  if (!project || project.site_status !== "active") throw new Error("Project inactive");
  const { data: ghConn } = await admin.from("site_connections").select("*").eq("project_id", projectId).eq("platform", "github_pr").maybeSingle();
  if (!ghConn || !ghConn.connector_config?.owner || !ghConn.connector_config?.repo) {
    throw new Error("Connect a GitHub repository (github_pr) first to auto-publish pages.");
  }
  let { data: idea } = await admin.from("daily_tool_ideas").select("*").eq("project_id", projectId).eq("status", "pending").order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!idea) {
    const scouted = await generateToolIdeaForProject(projectId);
    idea = scouted.idea;
  }
  if (!idea) throw new Error("No eligible non-duplicate page to publish");
  const cleanSlug = String(idea.proposed_slug || "tool-page").replace(/^\/+|\.html$/g, "");
  const pageUrl = `${project.root_url.replace(/\/+$/, "")}/${cleanSlug}`;
  const year = new Date().getUTCFullYear();
  const prompt = `Current Year: ${year}. Build page for ${project.brand_name} (${project.root_url}). Title: ${idea.proposed_title}. Keyword: ${idea.target_keyword}. Hook: ${idea.unique_value_hook}. Math Spec: ${JSON.stringify(idea.math_formula_spec)}. Output using EXACT tags:\n<PAGE_TITLE>55-60 char title</PAGE_TITLE>\n<META_DESC>145-155 char description</META_DESC>\n<H1>${idea.proposed_title}</H1>\n<AEO_ANSWER>45-word bold direct answer</AEO_ANSWER>\n<TOOL_HTML><div id="calc-box">working HTML inputs, calculate button, output, and <script>...</script></div></TOOL_HTML>\n<GUIDE_HTML><h2>Guide</h2><p>800+ words deep explanation + comparison <table> + link to <a href="/">Home</a></p></GUIDE_HTML>\n<FAQ_JSON>[{"q":"Question?","a":"Answer"}]</FAQ_JSON>`;
  const aiOut = await generateRawText({ stepKey: "drip_publish", tier: "reasoning", system: "Output ONLY the requested XML-tagged sections cleanly.", prompt });
  let faqItems: Array<{ q: string; a: string }> = [];
  try { faqItems = JSON.parse(extractTag(aiOut.text, "FAQ_JSON", "[]")); } catch {}
  const html = renderAgencyPageShell({
    siteName: project.brand_name, siteUrl: project.root_url,
    pageTitle: extractTag(aiOut.text, "PAGE_TITLE", `${idea.proposed_title} | ${project.brand_name}`),
    metaDescription: extractTag(aiOut.text, "META_DESC", `Free ${idea.target_keyword} calculator and guide.`),
    canonicalUrl: pageUrl, h1: extractTag(aiOut.text, "H1", idea.proposed_title),
    aeoAnswer: extractTag(aiOut.text, "AEO_ANSWER", idea.unique_value_hook),
    toolSectionHtml: extractTag(aiOut.text, "TOOL_HTML", ""),
    guideHtml: extractTag(aiOut.text, "GUIDE_HTML", `<p>${idea.unique_value_hook}</p>`),
    faqItems, adsensePubId: project.adsense_pub_id,
  });
  const owner = String(ghConn.connector_config.owner);
  const repo = String(ghConn.connector_config.repo);
  const existingPaths = await listRepoHtmlPaths(owner, repo);
  const allPaths = Array.from(new Set([...existingPaths, `/${cleanSlug}`]));
  const sup = buildSiteSupportFiles({ siteName: project.brand_name, siteUrl: project.root_url, niche: project.niche, pagePaths: allPaths, adsensePubId: project.adsense_pub_id });
  const files = [{ path: `${cleanSlug}.html`, content: html }, { path: "sitemap.xml", content: sup.sitemap }, { path: "llms.txt", content: sup.llms }, { path: "robots.txt", content: sup.robots }];
  if (sup.adsTxt) files.push({ path: "ads.txt", content: sup.adsTxt });
  const pushed = await commitFilesToExistingRepo({ owner, repo, files, commitMessage: `AutoSEO Drip: Publish ${cleanSlug}.html` });
  await admin.from("daily_tool_ideas").update({ status: "built", math_formula_spec: { ...(idea.math_formula_spec as Record<string, unknown>), builtHtml: html } }).eq("id", idea.id);
  await admin.from("change_logs").insert({ project_id: projectId, connection_id: ghConn.id, target_url: pageUrl, change_type: "new_article", status: "applied", previous_state: { existed: false }, new_state: { slug: cleanSlug, commitSha: pushed.commitSha }, external_reference: `gh:${owner}/${repo}:${pushed.commitSha.slice(0, 7)}`, applied_by: "system:drip_publisher", applied_at: new Date().toISOString() });
  if (process.env.INDEXNOW_KEY) {
    const host = new URL(project.root_url).hostname;
    await pingIndexNow({ host, key: process.env.INDEXNOW_KEY, keyLocation: `https://${host}/${process.env.INDEXNOW_KEY}.txt`, urlList: [pageUrl] }).catch(() => null);
  }
  return { ok: true, publishedUrl: pageUrl, slug: cleanSlug, commitSha: pushed.commitSha };
}
