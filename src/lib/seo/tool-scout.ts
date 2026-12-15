import { getSupabaseAdmin } from "@/lib/supabase/server";
import { embedText768, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
import { findNearDuplicate } from "@/lib/seo/dedupe-guard";
interface ScoutIdeaJson {
  target_keyword: string; proposed_title: string; proposed_slug: string; niche_category: string; unique_value_hook: string;
  monetization_strategy: { offerType: string; estimatedRpmTier: string; affiliateAngle: string };
  math_formula_spec: { inputs: string[]; formulaLogic: string; outputs: string[]; edgeCases: string[] };
  embed_widget_spec: { badgeTitle: string; citeStatText: string }; ready_to_use_build_prompt: string;
}
export async function generateToolIdeaForProject(projectId: string) {
  const admin = getSupabaseAdmin();
  const [{ data: project }, { data: pages }, { data: prevIdeas }] = await Promise.all([
    admin.from("projects").select("id, brand_name, root_url, niche, target_locations").eq("id", projectId).single(),
    admin.from("crawl_pages").select("url, title, page_intent, internal_link_rank").eq("project_id", projectId).order("internal_link_rank", { ascending: false }).limit(20),
    admin.from("daily_tool_ideas").select("target_keyword, proposed_title, proposed_slug").eq("project_id", projectId).order("created_at", { ascending: false }).limit(30),
  ]);
  if (!project) throw new Error("Project missing");
  const year = new Date().getUTCFullYear();
  const niche = project.niche;
  const suggestMap = await fetchSuggestBatch([`${niche} calculator`, `${niche} estimator`, `${niche} roi checker`, `${niche} comparison`], 4);
  const existingTitles = [...(pages ?? []).map((p) => p.title || ""), ...(prevIdeas ?? []).map((i) => `${i.proposed_title} ${i.target_keyword}`)].filter(Boolean);
  let rejectedHint = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = `Current Year: ${year}. SEO & Micro-Tool Strategist for ${project.brand_name} (${project.root_url}, Niche: ${niche}). Suggest: ${JSON.stringify(suggestMap)}. STRICT ANTI-DUPLICATE RULE: DO NOT repeat or paraphrase any of these existing topics (for example, Cost Calculator vs Cost Estimator is FORBIDDEN): ${JSON.stringify(existingTitles.slice(0, 25))}. ${rejectedHint} Pick ONE brand-new problem/formula client-side tool. Return strict JSON: {"target_keyword":"...","proposed_title":"...","proposed_slug":"unique-slug","niche_category":"...","unique_value_hook":"...","monetization_strategy":{"offerType":"...","estimatedRpmTier":"High ($20-$50+)","affiliateAngle":"..."},"math_formula_spec":{"inputs":["..."],"formulaLogic":"...","outputs":["..."],"edgeCases":["..."]},"embed_widget_spec":{"badgeTitle":"...","citeStatText":"..."},"ready_to_use_build_prompt":"..."}`;
    const aiOut = await generateStructuredJson<ScoutIdeaJson>({ stepKey: "rnd_tool_scout", tier: "reasoning", prompt });
    const idea = aiOut.data;
    const stemCheck = findNearDuplicate(`${idea.proposed_title} ${idea.target_keyword}`, existingTitles, 0.55);
    const vec = await embedText768(`${idea.target_keyword} ${idea.proposed_title}`);
    let maxSim = 0;
    if (vec) {
      const { data: matches } = await admin.rpc("match_crawl_pages", { p_project_id: projectId, p_query_embedding: vec, p_match_threshold: 0.5, p_match_count: 1 });
      if (Array.isArray(matches) && matches.length > 0) maxSim = Number(matches[0].similarity ?? 0);
    }
    if ((stemCheck.duplicate || maxSim >= 0.68) && attempt === 0) {
      rejectedHint = `PREVIOUS CANDIDATE "${idea.proposed_title}" WAS REJECTED AS NEAR-DUPLICATE OF "${stemCheck.matched || "existing page"}". Pick a completely different sub-problem!`;
      continue;
    }
    const linkTargets = (pages ?? []).filter((p) => p.page_intent === "support_pillar" || p.page_intent === "money_page").slice(0, 4).map((p) => ({ url: p.url, title: p.title || p.url, intent: p.page_intent }));
    const cleanSlug = String(idea.proposed_slug || "smart-tool").replace(/^\/+/, "").toLowerCase().replace(/[^a-z0-9-]/g, "-");
    const { data: saved, error } = await admin.from("daily_tool_ideas").insert({
      project_id: projectId, target_keyword: idea.target_keyword, proposed_title: idea.proposed_title, proposed_slug: cleanSlug,
      niche_category: idea.niche_category || niche, unique_value_hook: idea.unique_value_hook,
      monetization_strategy: idea.monetization_strategy ?? {}, math_formula_spec: idea.math_formula_spec ?? {},
      internal_link_targets: linkTargets, embed_widget_spec: idea.embed_widget_spec ?? {},
      ready_to_use_build_prompt: idea.ready_to_use_build_prompt, max_similarity_score: Math.max(maxSim, stemCheck.score), status: "pending",
    }).select("*").single();
    if (error) throw new Error(error.message);
    return { idea: saved, modelUsed: aiOut.modelUsed, cannibalizationWarning: false };
  }
  throw new Error("Could not find non-duplicate tool idea");
}
