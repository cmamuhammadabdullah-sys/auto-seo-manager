import { getSupabaseAdmin } from "@/lib/supabase/server";
import { embedText768, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
interface ScoutIdeaJson {
  target_keyword: string;
  proposed_title: string;
  proposed_slug: string;
  niche_category: string;
  unique_value_hook: string;
  monetization_strategy: { offerType: string; estimatedRpmTier: string; affiliateAngle: string };
  math_formula_spec: { inputs: string[]; formulaLogic: string; outputs: string[]; edgeCases: string[] };
  embed_widget_spec: { badgeTitle: string; citeStatText: string };
  ready_to_use_build_prompt: string;
}
export async function generateToolIdeaForProject(projectId: string) {
  const admin = getSupabaseAdmin();
  const [{ data: project }, { data: pages }, { data: prevIdeas }] = await Promise.all([
    admin.from("projects").select("id, brand_name, root_url, niche, target_locations").eq("id", projectId).single(),
    admin.from("crawl_pages").select("url, title, page_intent, internal_link_rank").eq("project_id", projectId).order("internal_link_rank", { ascending: false }).limit(12),
    admin.from("daily_tool_ideas").select("target_keyword, proposed_slug").eq("project_id", projectId).order("created_at", { ascending: false }).limit(15),
  ]);
  if (!project) throw new Error("Project missing");
  const niche = project.niche;
  const suggestMap = await fetchSuggestBatch([`${niche} calculator`, `${niche} estimator`, `${niche} cost checker`, `${niche} generator`], 4);
  const existingSlugs = (prevIdeas ?? []).map((x) => x.proposed_slug);
  const prompt = `You are a Principal SEO & Micro-Tool R&D Strategist. Brand: ${project.brand_name} (${project.root_url}). Niche: ${niche}. Locations: ${JSON.stringify(project.target_locations)}. Suggest data: ${JSON.stringify(suggestMap)}. Avoid duplicating existing URLs: ${JSON.stringify((pages ?? []).map((p) => p.url))} or prior ideas: ${JSON.stringify(existingSlugs)}. Pick ONE high-RPM, low-competition, 100% client-side JS interactive calculator/estimator/checker tool. Include a unique_value_hook competitors lack (like instant scenario comparison table + exportable breakdown). Return strict JSON: {"target_keyword":"...","proposed_title":"...","proposed_slug":"my-tool-slug","niche_category":"...","unique_value_hook":"...","monetization_strategy":{"offerType":"...","estimatedRpmTier":"High ($20-$50+)","affiliateAngle":"..."},"math_formula_spec":{"inputs":["..."],"formulaLogic":"...","outputs":["..."],"edgeCases":["..."]},"embed_widget_spec":{"badgeTitle":"...","citeStatText":"..."},"ready_to_use_build_prompt":"Detailed prompt including 45-word GEO answer block, comparison table, math formula, and embed badge"}`;
  const aiOut = await generateStructuredJson<ScoutIdeaJson>({ stepKey: "rnd_tool_scout", tier: "reasoning", prompt });
  const idea = aiOut.data;
  const vec = await embedText768(`${idea.target_keyword} ${idea.proposed_title}`);
  let maxSim = 0;
  if (vec) {
    const { data: matches } = await admin.rpc("match_crawl_pages", { p_project_id: projectId, p_query_embedding: vec, p_match_threshold: 0.5, p_match_count: 1 });
    if (Array.isArray(matches) && matches.length > 0) maxSim = Number(matches[0].similarity ?? 0);
  }
  const linkTargets = (pages ?? []).filter((p) => p.page_intent === "support_pillar" || p.page_intent === "money_page").slice(0, 4).map((p) => ({ url: p.url, title: p.title || p.url, intent: p.page_intent }));
  const cleanSlug = String(idea.proposed_slug || "smart-calculator").replace(/^\/+/, "").toLowerCase().replace(/[^a-z0-9-]/g, "-");
  const { data: saved, error } = await admin.from("daily_tool_ideas").insert({
    project_id: projectId,
    target_keyword: idea.target_keyword,
    proposed_title: idea.proposed_title,
    proposed_slug: cleanSlug,
    niche_category: idea.niche_category || niche,
    unique_value_hook: idea.unique_value_hook,
    monetization_strategy: idea.monetization_strategy ?? {},
    math_formula_spec: idea.math_formula_spec ?? {},
    internal_link_targets: linkTargets,
    embed_widget_spec: idea.embed_widget_spec ?? {},
    ready_to_use_build_prompt: idea.ready_to_use_build_prompt,
    max_similarity_score: maxSim,
    status: "pending",
  }).select("*").single();
  if (error) throw new Error(error.message);
  return { idea: saved, modelUsed: aiOut.modelUsed, cannibalizationWarning: maxSim > 0.75 };
}
