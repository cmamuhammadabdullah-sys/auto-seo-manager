import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateRawText, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
interface NicheCandidate {
  niche_name: string; opportunity_score: number; competition_level: string; monetization_model: string;
  estimated_rpm: string; suggested_domains: string[];
  flagship_homepage_spec: { title: string; targetKeyword: string; calculatorHook: string; suggestProof: string[] };
  expansion_roadmap: Array<{ pageNumber: number; title: string; slug: string; intent: string }>;
}
export async function runDeepNicheResearch(focusArea: string) {
  const cleanFocus = focusArea.trim() || "business software home services finance";
  const seeds = focusArea.trim()
    ? [`${cleanFocus} calculator`, `${cleanFocus} cost estimator`, `best ${cleanFocus} tool`, `${cleanFocus} roi calculator`]
    : ["contractor cost calculator", "shopify profit calculator", "freelance tax estimator", "solar battery sizing calculator"];
  const suggestMap = await fetchSuggestBatch(seeds, 4);
  const prompt = `You are an elite SEO & Micro-Tool Venture Researcher. Focus area: "${cleanFocus}". Live Google Suggest demand: ${JSON.stringify(suggestMap)}. Avoid impossible giant niches like credit cards/insurance/crypto. Find 3 Goldilocks micro-niches where RPM & affiliate payouts are strong ($15-$50+ RPM) AND a focused interactive calculator/tool site can realistically rank. For EACH niche, include a complete 10-page topical silo roadmap (page 1 = flagship tool homepage, pages 2-10 = supporting tools & AEO guides). Return strict JSON: {"niches":[{"niche_name":"...","opportunity_score":88,"competition_level":"Low|Medium","monetization_model":"AdSense + SaaS/Lead Affiliate","estimated_rpm":"$20-$45","suggested_domains":["examplecalc.com","examplehub.io"],"flagship_homepage_spec":{"title":"...","targetKeyword":"...","calculatorHook":"...","suggestProof":["kw1","kw2"]},"expansion_roadmap":[{"pageNumber":1,"title":"...","slug":"/","intent":"flagship_tool"},{"pageNumber":2,"title":"...","slug":"/guide-1","intent":"aeo_guide"}]}]}`;
  const out = await generateStructuredJson<{ niches: NicheCandidate[] }>({ stepKey: "niche_hunter", tier: "reasoning", prompt });
  const admin = getSupabaseAdmin();
  const inserted = [];
  for (const n of (out.data.niches ?? []).slice(0, 3)) {
    const { data: row } = await admin.from("niche_blueprints").insert({
      focus_area: focusArea.trim() || "all",
      niche_name: n.niche_name,
      opportunity_score: Math.max(1, Math.min(100, Number(n.opportunity_score) || 80)),
      competition_level: n.competition_level || "Low",
      monetization_model: n.monetization_model || "AdSense + Affiliates",
      estimated_rpm: n.estimated_rpm || "$20+",
      suggested_domains: n.suggested_domains ?? [],
      flagship_homepage_spec: n.flagship_homepage_spec ?? {},
      expansion_roadmap: n.expansion_roadmap ?? [],
    }).select("*").single();
    if (row) inserted.push(row);
  }
  return { blueprints: inserted, modelUsed: out.modelUsed };
}
export async function buildFlagshipHomepageHtml(blueprintId: string) {
  const admin = getSupabaseAdmin();
  const { data: bp } = await admin.from("niche_blueprints").select("*").eq("id", blueprintId).single();
  if (!bp) throw new Error("Blueprint missing");
  const spec = (bp.flagship_homepage_spec || {}) as Record<string, unknown>;
  const prompt = `Build a complete, standalone, mobile-responsive 1-page Flagship Interactive Tool Homepage (<!doctype html>...</html>) for niche "${bp.niche_name}". Title: ${String(spec.title || bp.niche_name)}. Target Keyword: ${String(spec.targetKeyword || bp.niche_name)}. Hook: ${String(spec.calculatorHook || "Interactive scenario comparison + CSV export")}. Must include: (1) Working interactive calculator inputs + live JS output + CSV download, (2) 45-word bold AEO answer block under first <h2>, (3) 1 comparison <table> + 700-word helpful guide so Google AdSense approves it easily, (4) Zero-CLS reserved ad container <div style="min-height:280px" class="ad-slot"></div> placed away from buttons, (5) clean nav/footer links for /about /contact /privacy-policy /terms, and (6) Organization + FAQPage JSON-LD.`;
  const out = await generateRawText({ stepKey: "niche_homepage_html", tier: "fast", system: "Output ONLY valid standalone HTML starting with <!doctype html> and ending with </html>. No markdown fences.", prompt });
  await admin.from("niche_blueprints").update({ homepage_html: out.text }).eq("id", blueprintId);
  return { html: out.text, modelUsed: out.modelUsed };
}
