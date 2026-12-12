import crypto from "node:crypto";
import * as cheerio from "cheerio";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { normalizePathname } from "@/lib/connectors/types";
export type PageIntent = "money_page" | "bridge_page" | "support_pillar" | "utility";
export interface InternalEdge { fromUrl: string; toUrl: string; anchorText: string; isContextual: boolean; }
export interface CrawledPageResult {
  url: string;
  normalizedPath: string;
  httpStatus: number;
  title: string;
  metaDescription: string;
  canonicalUrl: string;
  h1: string;
  wordCount: number;
  contentHash: string;
  pageIntent: PageIntent;
  issues: string[];
  serpFingerprint: { wordCount: number; h2Count: number; questionH2Count: number; tableCount: number; hasInteractiveInputs: boolean; jsonLdTypes: string[] };
  outboundInternal: InternalEdge[];
  needsJsRender: boolean;
}
export interface RobotsAudit { found: boolean; sitemaps: string[]; blockedAiSearchBots: string[]; blockedGooglebot: boolean; }
export async function auditRobotsAndDiscover(rootUrl: string, maxPages: number): Promise<{ robots: RobotsAudit; seedUrls: string[] }> {
  const safe = await assertSafePublicUrl(rootUrl);
  const origin = safe.origin;
  const robots: RobotsAudit = { found: false, sitemaps: [], blockedAiSearchBots: [], blockedGooglebot: false };
  const discovered = new Set<string>([`${origin}/`]);
  try {
    const rRes = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(5000) });
    if (rRes.ok) {
      robots.found = true;
      const txt = await rRes.text();
      let currentAgent = "";
      for (const rawLine of txt.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const lower = line.toLowerCase();
        if (lower.startsWith("sitemap:")) { const sm = line.slice(8).trim(); if (sm) robots.sitemaps.push(sm); }
        else if (lower.startsWith("user-agent:")) { currentAgent = line.slice(11).trim().toLowerCase(); }
        else if (lower === "disallow: /") {
          if (currentAgent === "googlebot") robots.blockedGooglebot = true;
          if (["oai-searchbot", "perplexitybot", "claudebot"].includes(currentAgent)) robots.blockedAiSearchBots.push(currentAgent);
        }
      }
    }
  } catch {}
  const smCandidates = robots.sitemaps.length ? robots.sitemaps.slice(0, 2) : [`${origin}/sitemap.xml`];
  for (const smUrl of smCandidates) {
    if (discovered.size >= maxPages) break;
    try {
      await assertSafePublicUrl(smUrl);
      const smRes = await fetch(smUrl, { signal: AbortSignal.timeout(5000) });
      if (!smRes.ok) continue;
      const xml = await smRes.text();
      const $ = cheerio.load(xml, { xmlMode: true });
      $("url > loc").each((_, el) => {
        if (discovered.size >= maxPages) return;
        const loc = $(el).text().trim();
        if (loc.startsWith(origin)) discovered.add(loc.split("#")[0]);
      });
    } catch {}
  }
  return { robots, seedUrls: Array.from(discovered).slice(0, maxPages) };
}
function classifyIntent(path: string, title: string, hasInputs: boolean): PageIntent {
  const p = path.toLowerCase(); const t = title.toLowerCase();
  if (/^\/(privacy|terms|cookie|legal|login|signup|cart|account|404|tag|author)/.test(p)) return "utility";
  if (/\/(pricing|services|product|products|shop|buy|book|demo|contact|calculator|generator|tool|estimator|builder)/.test(p) || hasInputs || /\b(pricing|buy|hire|book|calculator|generator)\b/.test(t)) return "money_page";
  if (/\b(best|top|vs|versus|compare|comparison|alternative|alternatives|review)\b/.test(p + " " + t)) return "bridge_page";
  return "support_pillar";
}
export async function crawlSinglePage(targetUrl: string, origin: string): Promise<CrawledPageResult> {
  const safe = await assertSafePublicUrl(targetUrl);
  const res = await fetch(safe.href, { headers: { "User-Agent": "AutoSEOBot/1.0 (+https://auto-seo-manager.vercel.app)" }, signal: AbortSignal.timeout(6500) });
  const html = await res.text();
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();
  const metaDescription = $("meta[name=description]").attr("content")?.trim() || "";
  const canonicalUrl = $("link[rel=canonical]").attr("href")?.trim() || "";
  const robotsMeta = ($("meta[name=robots]").attr("content") || "").toLowerCase();
  const h1 = $("h1").first().text().trim();
  const jsonLdTypes: string[] = [];
  $("script[type=\"application/ld+json\"]").each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text());
      if (parsed?.["@type"]) jsonLdTypes.push(String(parsed["@type"]));
    } catch {}
  });
  let ssrWords = "";
  const nextData = $("#__NEXT_DATA__").text();
  if (nextData) { ssrWords = nextData.replace(/<[^>]+>/g, " ").slice(0, 4000); }
  const h2Count = $("h2").length;
  let questionH2Count = 0;
  $("h2").each((_, el) => { if (/\?|^(how|what|why|when|where|which|can|does)\b/i.test($(el).text().trim())) questionH2Count++; });
  const tableCount = $("table").length;
  const hasInteractiveInputs = $("input, select, textarea").length > 0;
  const outboundInternal: InternalEdge[] = [];
  const seenOut = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    try {
      const abs = new URL(href, safe.href);
      if (abs.origin !== origin) return;
      const norm = `${origin}${normalizePathname(abs.pathname)}`;
      if (seenOut.has(norm)) return;
      seenOut.add(norm);
      const inNavOrFooter = $(el).closest("nav, header, footer").length > 0;
      outboundInternal.push({ fromUrl: `${origin}${normalizePathname(safe.pathname)}`, toUrl: norm, anchorText: $(el).text().trim().slice(0, 80), isContextual: !inNavOrFooter });
    } catch {}
  });
  $("script, style, noscript, svg").remove();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const wordCount = bodyText ? bodyText.split(" ").length : 0;
  const normPath = normalizePathname(safe.pathname);
  const contentHash = crypto.createHash("sha256").update(`${title}|${metaDescription}|${h1}|${bodyText.slice(0, 8000)}`).digest("hex");
  const issues: string[] = [];
  if (res.status >= 400) issues.push(`http_${res.status}`);
  if (!title) issues.push("missing_title");
  else if (title.length < 25 || title.length > 65) issues.push("title_length_suboptimal");
  if (!metaDescription) issues.push("missing_meta_description");
  if (!h1) issues.push("missing_h1");
  if (robotsMeta.includes("noindex")) issues.push("noindex_detected");
  if (canonicalUrl && !canonicalUrl.includes(normPath) && normPath !== "/") issues.push("canonical_mismatch");
  const missingAltCount = $("img:not([alt]), img[alt=\"\"]").length;
  if (missingAltCount > 0) issues.push(`missing_image_alt_${missingAltCount}`);
  if (wordCount < 150 && !ssrWords) issues.push("thin_or_csr_shell");
  return {
    url: `${origin}${normPath}`,
    normalizedPath: normPath,
    httpStatus: res.status,
    title,
    metaDescription,
    canonicalUrl,
    h1,
    wordCount,
    contentHash,
    pageIntent: classifyIntent(normPath, title, hasInteractiveInputs),
    issues,
    serpFingerprint: { wordCount, h2Count, questionH2Count, tableCount, hasInteractiveInputs, jsonLdTypes },
    outboundInternal,
    needsJsRender: wordCount < 120 && !ssrWords,
  };
}
