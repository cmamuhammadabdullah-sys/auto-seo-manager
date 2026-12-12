export async function fetchPageSpeedMobile(url: string): Promise<{ performanceScore: number; lcpMs: number | null; cls: number | null } | null> {
  try {
    const apiKey = process.env.PAGESPEED_API_KEY ? `&key=${encodeURIComponent(process.env.PAGESPEED_API_KEY)}` : "";
    const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance${apiKey}`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, { numericValue?: number }> } };
    const perf = json.lighthouseResult?.categories?.performance?.score;
    const audits = json.lighthouseResult?.audits;
    return {
      performanceScore: typeof perf === "number" ? Math.round(perf * 100) : 0,
      lcpMs: audits?.["largest-contentful-paint"]?.numericValue ?? null,
      cls: audits?.["cumulative-layout-shift"]?.numericValue ?? null,
    };
  } catch { return null; }
}
