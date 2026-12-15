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
export async function runDeepNicheResearch(focusArea: string) {
  const admin = getSupabaseAdmin();
  const { data: prevBlueprints } = await admin.from("niche_blueprints").select("niche_name").order("created_at", { ascending: false }).limit(30);
  const existingNiches = (prevBlueprints ?? []).map((b) => b.niche_name);
  const year = new Date().getUTCFullYear();
  const cleanFocus = focusArea.trim() || "B2B tools home services ecommerce freelance";
  const seeds = focusArea.trim()
    ? [`${cleanFocus} calculator`, `${cleanFocus} cost estimator`, `${cleanFocus} roi tool`, `${cleanFocus} sizing chart`]
    : ["contractor quote calculator", "ecommerce profit calculator", "solar battery sizing calculator", "saas churn calculator"];
  const suggestMap = await fetchSuggestBatch(seeds, 4);
  const prompt = `Current Year: ${year}. Venture SEO Researcher. Focus: "${cleanFocus}". Google Suggest: ${JSON.stringify(suggestMap)}. Avoid mega-saturated niches (credit cards/insurance/crypto) AND DO NOT repeat any of these prior niches: ${JSON.stringify(existingNiches)}. Find 3 distinct Goldilocks micro-niches ($15-$50+ RPM, low-medium competition). For suggested_domains, propose 2 short .com/.org names per niche under $10/yr (no years in domain). Return strict JSON: {"niches":[{"niche_name":"...","opportunity_score":88,"competition_level":"Low","monetization_model":"AdSense + Affiliate","estimated_rpm":"$20-$45","suggested_domains":["shortbrandcalc.com","shortbrandtool.org"],"flagship_homepage_spec":{"title":"...","targetKeyword":"...","calculatorHook":"...","suggestProof":["kw1"]},"expansion_roadmap":[{"pageNumber":1,"title":"...","slug":"/","intent":"flagship_tool"},{"pageNumber":2,"title":"...","slug":"/guide-1","intent":"aeo_guide"}]}]}`;
  const out = await generateStructuredJson<{ niches: NicheCandidate[] }>({ stepKey: "niche_hunter", tier: "reasoning", prompt });
  const inserted = [];
  for (const n of (out.data.niches ?? []).slice(0, 3)) {
    if (findNearDuplicate(n.niche_name, [...existingNiches, ...inserted.map((x) => x.niche_name)], 0.55).duplicate) continue;
    const rdap = await verifyDomainsRdap(n.suggested_domains ?? []);
    const verifiedLabels = rdap.map((r) => `${r.domain} (${r.available === true ? `AVAILABLE ${r.priceHint}` : r.available === false ? "Taken" : r.priceHint})`);
    const { data: row } = await admin.from("niche_blueprints").insert({
      focus_area: focusArea.trim() || "all", niche_name: n.niche_name,
      opportunity_score: Math.max(1, Math.min(100, Number(n.opportunity_score) || 80)),
      competition_level: n.competition_level || "Low", monetization_model: n.monetization_model || "AdSense + Affiliates",
      estimated_rpm: n.estimated_rpm || "$20+", suggested_domains: verifiedLabels,
      flagship_homepage_spec: { ...(n.flagship_homepage_spec ?? {}), rdap }, expansion_roadmap: n.expansion_roadmap ?? [],
    }).select("*").single();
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
  const prompt = `Current Year: ${year}. Create semantic content & interactive vanilla JS calculator HTML for "${bp.niche_name}". Title: ${String(spec.title || bp.niche_name)}. Hook: ${String(spec.calculatorHook || "")}. Return strict JSON: {"pageTitle":"55-60 chars","metaDescription":"145-155 chars","h1":"...","aeoAnswer":"45-word bold direct answer","toolSectionHtml":"<div id=calc-box>working inputs, button, output div, and <script>...</script></div>","guideHtml":"<h2>...</h2><p>800+ words helpful guide with <table> comparison</p>","faqItems":[{"q":"...","a":"..."}]}`;
  const aiOut = await generateStructuredJson<{ pageTitle: string; metaDescription: string; h1: string; aeoAnswer: string; toolSectionHtml: string; guideHtml: string; faqItems: Array<{ q: string; a: string }> }>({ stepKey: "niche_site_builder", tier: "reasoning", prompt });
  const indexHtml = renderAgencyPageShell({ siteName: brandName, siteUrl, pageTitle: aiOut.data.pageTitle, metaDescription: aiOut.data.metaDescription, canonicalUrl: `${siteUrl}/`, h1: aiOut.data.h1, aeoAnswer: aiOut.data.aeoAnswer, toolSectionHtml: aiOut.data.toolSectionHtml, guideHtml: aiOut.data.guideHtml, faqItems: aiOut.data.faqItems });
  await admin.from("niche_blueprints").update({ homepage_html: indexHtml }).eq("id", blueprintId);
  if (!launchRepo) return { html: indexHtml, modelUsed: aiOut.modelUsed, launched: null };
  const makeLegal = (title: string, desc: string, body: string) => renderAgencyPageShell({ siteName: brandName, siteUrl, pageTitle: `${title} | ${brandName}`, metaDescription: desc, canonicalUrl: `${siteUrl}/${title.toLowerCase().replace(/\s+/g, "-")}`, h1: title, aeoAnswer: desc, guideHtml: body });
  const aboutHtml = makeLegal("About Us", `Learn about ${brandName} and our ${bp.niche_name} methodology.`, `<p>${brandName} builds transparent, data-backed ${bp.niche_name} calculators and guides updated for ${year}.</p>`);
  const contactHtml = makeLegal("Contact", `Contact the ${brandName} editorial team.`, `<p>Questions or feedback? Reach us anytime via our editorial desk or submit tool corrections for ${siteUrl}.</p>`);
  const privacyHtml = makeLegal("Privacy Policy", `Privacy and cookie disclosures for ${brandName}.`, `<p>${brandName} respects visitor privacy. Third-party vendors, including Google, use cookies to serve ads based on prior visits. Users in EEA/UK can manage consent preferences anytime.</p>`);
  const termsHtml = makeLegal("Terms and Disclaimer", `Terms of service and estimator disclaimers for ${brandName}.`, `<p>Calculations on ${brandName} are for informational estimation only. Verify critical financial or legal decisions with a licensed professional.</p>`);
  const sup = buildSiteSupportFiles({ siteName: brandName, siteUrl, niche: bp.niche_name, pagePaths: ["/", "/about", "/contact", "/privacy-policy", "/terms"] });
  const deployed = await deploySiteToGitHubRepo({
    repoSlug, description: `${bp.niche_name} - Built autonomously by AutoSEO`,
    commitMessage: "Launch high-design AdSense-ready multi-page niche site",
    files: [
      { path: "index.html", content: indexHtml }, { path: "about.html", content: aboutHtml },
      { path: "contact.html", content: contactHtml }, { path: "privacy-policy.html", content: privacyHtml },
      { path: "terms.html", content: termsHtml }, { path: "robots.txt", content: sup.robots },
      { path: "sitemap.xml", content: sup.sitemap }, { path: "llms.txt", content: sup.llms },
      { path: "vercel.json", content: sup.vercelJson },
    ],
  });
  return { html: indexHtml, modelUsed: aiOut.modelUsed, launched: deployed };
}
