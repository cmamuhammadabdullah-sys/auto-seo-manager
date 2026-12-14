import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { fetchSuggestBatch } from "./suggest-queue";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
export async function discoverGroundedCompetitors(niche: string, ownHost: string, runId?: string): Promise<string[]> {
  const suggest = await fetchSuggestBatch([`${niche} alternatives`, `${niche} vs`, `best ${niche} software`], 3);
  const prompt = `From these real Google Suggest results for "${niche}", identify up to 5 real competing brand domains (NOT ${ownHost}, NOT wikipedia/youtube/reddit/amazon/forbes). Suggest results: ${JSON.stringify(suggest)}. Return strict JSON: {"domains":["example.com"]}`;
  try {
    const ai = await generateStructuredJson<{ domains: string[] }>({ runId, stepKey: "competitor_discovery", tier: "fast", prompt });
    const verified: string[] = [];
    for (const raw of (ai.data.domains ?? []).slice(0, 5)) {
      if (verified.length >= 3) break;
      const dom = String(raw).replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase().trim();
      if (!dom || dom.includes(ownHost) || !dom.includes(".")) continue;
      try {
        const safe = await assertSafePublicUrl(`https://${dom}`);
        const res = await fetch(safe.origin, { method: "GET", headers: { "User-Agent": "AutoSEOBot/1.0" }, signal: AbortSignal.timeout(4000) });
        if (res.ok) verified.push(safe.hostname);
      } catch {}
    }
    return verified;
  } catch { return []; }
}
