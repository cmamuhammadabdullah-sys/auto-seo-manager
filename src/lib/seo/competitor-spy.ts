import * as cheerio from "cheerio";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
export interface CompetitorSnapshot { domain: string; title: string; h1: string; topH2s: string[]; wordCount: number; hasTables: boolean; hasInputs: boolean; }
export async function spyCompetitors(competitors: string[]): Promise<CompetitorSnapshot[]> {
  const snapshots: CompetitorSnapshot[] = [];
  for (const raw of competitors.slice(0, 3)) {
    try {
      const urlStr = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const safe = await assertSafePublicUrl(urlStr);
      const res = await fetch(safe.origin, { headers: { "User-Agent": "AutoSEOBot/1.0" }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const html = await res.text();
      const $ = cheerio.load(html);
      const title = $("title").first().text().trim();
      const h1 = $("h1").first().text().trim();
      const topH2s: string[] = [];
      $("h2").each((_, el) => { const t = $(el).text().trim(); if (t && topH2s.length < 6) topH2s.push(t); });
      const hasTables = $("table").length > 0;
      const hasInputs = $("input, select").length > 0;
      $("script, style, noscript, svg").remove();
      const words = $("body").text().replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
      snapshots.push({ domain: safe.hostname, title, h1, topH2s, wordCount: words, hasTables, hasInputs });
    } catch {}
  }
  return snapshots;
}
