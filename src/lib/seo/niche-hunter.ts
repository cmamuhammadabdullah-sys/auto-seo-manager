import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateRawText, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
import { findNearDuplicate } from "@/lib/seo/dedupe-guard";
import { verifyDomainsRdap } from "@/lib/seo/rdap-checker";
import { buildSiteSupportFiles, renderAgencyPageShell } from "@/lib/seo/site-design-system";
import { deploySiteToGitHubRepo } from "@/lib/deploy/github-deployer";
interface NicheCandidate {
  niche_name: string; opportunity_score: number; competition_level: string; monetization_model: string;
  estimated_rpm: string; suggested_domains: string[];
  flagship_homepage_spec: { title: string; targetKeyword: string; calculatorHook: string; suggestProof: string[] };
  expansion_roadmap: Array<{ pageNumber: number; title: string; slug: string; intent: string }>;
}
function extractTag(text: string, tag: string, fallback = ""): string {
  const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? m[1].trim() : fallback;
}
export async function runDeepNicheResearch(focusArea: string) {
  const admin = getSupabaseAdmin();
  const { data: prevBlueprints } = await admin.from("niche_blueprints").select("niche_name").order("created_at", { ascending: false }).limit(30);
  const existingNiches = (prevBlueprints ?? []).map((b) => b.niche_name);
  const year = new Date().getUTCFullYear();
  const cleanFocus = focusArea.trim() || "B2B tools home services ecommerce freelance";
  const seeds = focusArea.trim() ? [`${cleanFocus} calculator`, `${cleanFocus} cost estimator`, `${cleanFocus} roi tool`, `${cleanFocus} sizing chart`] : ["contractor quote calculator", "ecommerce profit calculator", "solar battery sizing calculator", "saas churn calculator"];
  const suggestMap = await fetchSuggestBatch(seeds, 4);
  const prompt = `Current Year: ${year}. Venture SEO Researcher. Focus: "${cleanFocus}". Google Suggest: ${JSON.stringify(suggestMap)}. Avoid mega-saturated niches (credit cards/insurance/crypto) AND DO NOT repeat any prior niches: ${JSON.stringify(existingNiches)}. Find 3 distinct Goldilocks micro-niches ($15-$50+ RPM, low-medium competition). Propose 2 short .com/.org names per niche under $10/yr. Return strict JSON: {"niches":[{"niche_name":"...","opportunity_score":88,"competition_level":"Low","monetization_model":"AdSense + Affiliate","estimated_rpm":"$20-$45","suggested_domains":["shortbrandcalc.com","shortbrandtool.org"],"flagship_homepage_spec":{"title":"...","targetKeyword":"...","calculatorHook":"...","suggestProof":["kw1"]},"expansion_roadmap":[{"pageNumber":1,"title":"...","slug":"/","intent":"flagship_tool"},{"pageNumber":2,"title":"...","slug":"/guide-1","intent":"aeo_guide"}]}]}`;
  const out = await generateStructuredJson<{ niches: NicheCandidate[] }>({ stepKey: "niche_hunter", tier: "reasoning", prompt });
  const inserted = [];
  for (const n of (out.data.niches ?? []).slice(0, 3)) {
    if (findNearDuplicate(n.niche_name, [...existingNiches, ...inserted.map((x) => x.niche_name)], 0.55).duplicate) continue;
    const rdap = await verifyDomainsRdap(n.suggested_domains ?? []);
    const verifiedLabels = rdap.map((r) => `${r.domain} (${r.available === true ? `AVAILABLE ${r.priceHint}` : r.available === false ? "Taken" : r.priceHint})`);
    const { data: row } = await admin.from("niche_blueprints").insert({ focus_area: focusArea.trim() || "all", niche_name: n.niche_name, opportunity_score: Math.max(1, Math.min(100, Number(n.opportunity_score) || 80)), competition_level: n.competition_level || "Low", monetization_model: n.monetization_model || "AdSense + Affiliates", estimated_rpm: n.estimated_rpm || "$20+", suggested_domains: verifiedLabels, flagship_homepage_spec: { ...(n.flagship_homepage_spec ?? {}), rdap }, expansion_roadmap: n.expansion_roadmap ?? [] }).select("*").single();
    if (row) inserted.push(row);
  }
  return { blueprints: inserted, modelUsed: out.modelUsed };
}
export async function buildAndLaunchStandaloneSite(blueprintId: string, launchRepo: boolean) {
  const admin = getSupabaseAdmin();
  const { data: bp } = await admin.from("niche_blueprints").select("*").eq("id", blueprintId).single();
  if (!bp) throw new Error("Blueprint missing");
  const spec = (bp.flagship_homepage_spec || {}) as Record<string, unknown>;
  const year = new Date().getUTCFullYear();
  const brandName = String(bp.niche_name).replace(/calculator|estimator|tool/gi, "").trim().split(" ").slice(0, 3).join(" ") || "CalcHub";
  const repoSlug = String(bp.niche_name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42);
  const siteUrl = `https://${repoSlug}.vercel.app`;
  const prompt = `Current Year: ${year}. Build content for "${bp.niche_name}" (${String(spec.title || bp.niche_name)}). Hook: ${String(spec.calculatorHook || "")}. Output using these EXACT XML tags:\n<PAGE_TITLE>55-60 char SEO title</PAGE_TITLE>\n<META_DESC>145-155 char meta description</META_DESC>\n<H1>Main H1 heading</H1>\n<AEO_ANSWER>45-word direct answer</AEO_ANSWER>\n<TOOL_HTML><div id="calc-box">Interactive HTML inputs, Calculate button, results div, and clean vanilla <script>...</script></div></TOOL_HTML>\n<GUIDE_HTML><h2>How It Works</h2><p>800+ words deep guide with 1 clean <table> comparison</p></GUIDE_HTML>\n<FAQ_JSON>[{"q":"Question 1?","a":"Answer 1"},{"q":"Question 2?","a":"Answer 2"}]</FAQ_JSON>`;
  const aiOut = await generateRawText({ stepKey: "niche_site_builder", tier: "reasoning", system: "Output ONLY the requested XML-tagged sections cleanly.", prompt });
  const pageTitle = extractTag(aiOut.text, "PAGE_TITLE", `${bp.niche_name} | ${brandName}`);
  const metaDescription = extractTag(aiOut.text, "META_DESC", `Free ${bp.niche_name} interactive calculator and guide.`);
  const h1 = extractTag(aiOut.text, "H1", bp.niche_name);
  const aeoAnswer = extractTag(aiOut.text, "AEO_ANSWER", `${bp.niche_name} helps you calculate accurate estimates in seconds.`);
  const toolSectionHtml = extractTag(aiOut.text, "TOOL_HTML", "");
  const guideHtml = extractTag(aiOut.text, "GUIDE_HTML", `<p>${aiOut.text.slice(0, 2000)}</p>`);
  let faqItems: Array<{ q: string; a: string }> = [];
  try { faqItems = JSON.parse(extractTag(aiOut.text, "FAQ_JSON", "[]")); } catch {}
  const indexHtml = renderAgencyPageShell({ siteName: brandName, siteUrl, pageTitle, metaDescription, canonicalUrl: `${siteUrl}/`, h1, aeoAnswer, toolSectionHtml, guideHtml, faqItems });
  await admin.from("niche_blueprints").update({ homepage_html: indexHtml }).eq("id", blueprintId);
  if (!launchRepo) return { html: indexHtml, modelUsed: aiOut.modelUsed, launched: null };
  const makeLegal = (title: string, desc: string, body: string) => renderAgencyPageShell({ siteName: brandName, siteUrl, pageTitle: `${title} | ${brandName}`, metaDescription: desc, canonicalUrl: `${siteUrl}/${title.toLowerCase().replace(/\s+/g, "-")}`, h1: title, aeoAnswer: desc, guideHtml: body });
  const aboutHtml = makeLegal("About Us", `Learn about ${brandName} and our ${bp.niche_name} methodology.`, `<p>${brandName} builds transparent, data-backed ${bp.niche_name} calculators and guides updated for ${year}.</p>`);
  const contactHtml = makeLegal("Contact", `Contact the ${brandName} editorial team.`, `<p>Questions or feedback? Reach us anytime via our editorial desk for ${siteUrl}.</p>`);
  const privacyHtml = makeLegal("Privacy Policy", `Privacy and cookie disclosures for ${brandName}.`, `<p>${brandName} respects visitor privacy. Third-party vendors, including Google, use cookies to serve ads based on prior visits. EEA/UK users can manage consent preferences anytime.</p>`);
  const termsHtml = makeLegal("Terms and Disclaimer", `Terms of service and estimator disclaimers for ${brandName}.`, `<p>Calculations on ${brandName} are for informational estimation only.</p>`);
  const sup = buildSiteSupportFiles({ siteName: brandName, siteUrl, niche: bp.niche_name, pagePaths: ["/", "/about", "/contact", "/privacy-policy", "/terms"] });
  const deployed = await deploySiteToGitHubRepo({ repoSlug, description: `${bp.niche_name} - Built autonomously by AutoSEO`, commitMessage: "Launch high-design AdSense-ready multi-page niche site", files: [{ path: "index.html", content: indexHtml }, { path: "about.html", content: aboutHtml }, { path: "contact.html", content: contactHtml }, { path: "privacy-policy.html", content: privacyHtml }, { path: "terms.html", content: termsHtml }, { path: "robots.txt", content: sup.robots }, { path: "sitemap.xml", content: sup.sitemap }, { path: "llms.txt", content: sup.llms }, { path: "vercel.json", content: sup.vercelJson }] });
  return { html: indexHtml, modelUsed: aiOut.modelUsed, launched: deployed };
}
