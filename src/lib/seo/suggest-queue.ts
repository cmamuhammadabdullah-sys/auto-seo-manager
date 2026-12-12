function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }
export async function fetchSuggestBatch(seeds: string[], maxRequests = 5): Promise<Record<string, string[]>> {
  const results: Record<string, string[]> = {};
  const capped = seeds.filter((s) => s.trim().length > 1).slice(0, maxRequests);
  for (let i = 0; i < capped.length; i++) {
    const query = capped[i].trim();
    let attempt = 0;
    while (attempt < 2) {
      try {
        const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(query)}`;
        const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(4500) });
        if (res.status === 429 || res.status === 503) {
          attempt++;
          await sleep(2500 * attempt);
          continue;
        }
        if (res.ok) {
          const json = (await res.json()) as [string, string[]];
          results[query] = Array.isArray(json[1]) ? json[1].slice(0, 8) : [];
        }
        break;
      } catch { break; }
    }
    if (i < capped.length - 1) {
      const jitter = 1200 + Math.floor(Math.random() * 1600);
      await sleep(jitter);
    }
  }
  return results;
}
