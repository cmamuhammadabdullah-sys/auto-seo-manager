import * as cheerio from "cheerio";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
export interface AutoDetectedSite { brandName: string; niche: string; primaryLanguage: string; targetLocations: string[]; brandStory: string; }
export async function autoDetectSiteMetadata(baseUrl: string): Promise<AutoDetectedSite> {
  const u = await assertSafePublicUrl(baseUrl);
  const slugFallback = u.pathname.split("/").filter(Boolean).pop() || u.hostname.replace(/^www\./, "").split(".")[0];
  const cleanFallback = slugFallback.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  let title = ""; let desc = ""; let h1 = ""; let ogSite = ""; let lang = "en"; let snippet = "";
  try {
    const res = await fetch(baseUrl, { headers: { "User-Agent": "AutoSEOBot/1.0" }, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      title = $("title").first().text().trim();
      desc = $("meta[name=description]").attr("content")?.trim() || "";
      h1 = $("h1").first().text().trim();
      ogSite = $("meta[property=\"og:site_name\"]").attr("content")?.trim() || "";
      lang = ($("html").attr("lang") || "en").split("-")[0].toLowerCase() || "en";
      $("script, style, noscript, svg").remove();
      snippet = $("body").text().replace(/\s+/g, " ").trim().slice(0, 1200);
    }
  } catch {}
  try {
    const prompt = `Infer concise SEO metadata for website ${baseUrl}. Signals: title="${title}", ogSite="${ogSite}", h1="${h1}", meta="${desc}", text="${snippet}". Return strict JSON: {"brandName":"short clean brand name","niche":"2-5 word business niche","primaryLanguage":"${lang}","targetLocations":["Global"],"brandStory":"1-2 sentence real summary from signals"}`;
    const out = await generateStructuredJson<AutoDetectedSite>({ stepKey: "connect_autodetect", tier: "fast", prompt });
    return {
      brandName: out.data.brandName || ogSite || cleanFallback,
      niche: out.data.niche || "Digital Business",
      primaryLanguage: out.data.primaryLanguage || lang,
      targetLocations: Array.isArray(out.data.targetLocations) && out.data.targetLocations.length ? out.data.targetLocations : ["Global"],
      brandStory: out.data.brandStory || desc || title,
    };
  } catch {
    return { brandName: ogSite || title.split(/[-|]/)[0]?.trim() || cleanFallback, niche: "Online Business", primaryLanguage: lang, targetLocations: ["Global"], brandStory: desc || title };
  }
}
