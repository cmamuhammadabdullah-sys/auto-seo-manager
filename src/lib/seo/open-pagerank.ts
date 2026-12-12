export async function fetchOpenPageRank(domains: string[]): Promise<Record<string, number>> {
  const apiKey = process.env.OPEN_PAGERANK_API_KEY;
  if (!apiKey || domains.length === 0) return {};
  try {
    const qs = domains.slice(0, 10).map((d) => `domains[]=${encodeURIComponent(d.replace(/^https?:\/\//i, "").split("/")[0])}`).join("&");
    const res = await fetch(`https://openpagerank.com/api/v1.0/getPageRank?${qs}`, { headers: { "API-OPR": apiKey }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return {};
    const json = (await res.json()) as { response?: Array<{ domain?: string; page_rank_decimal?: number }> };
    const map: Record<string, number> = {};
    for (const row of json.response ?? []) {
      if (row.domain && typeof row.page_rank_decimal === "number") map[row.domain] = row.page_rank_decimal;
    }
    return map;
  } catch { return {}; }
}
