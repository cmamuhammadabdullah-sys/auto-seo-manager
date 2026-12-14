import { getSupabaseAdmin } from "@/lib/supabase/server";
export interface AdSenseGate { key: string; label: string; passed: boolean; detail: string; }
export interface AdSenseAuditReport { score: number; readyToApply: boolean; gates: AdSenseGate[]; }
export async function evaluateAdSenseReadiness(projectId: string, rootUrl: string, blockedAdsenseBot: boolean, hasAdsTxt: boolean): Promise<AdSenseAuditReport> {
  const { data: pages } = await getSupabaseAdmin().from("crawl_pages").select("url, http_status, word_count").eq("project_id", projectId);
  const list = pages ?? [];
  const u = new URL(rootUrl);
  const isCustomDomain = !u.hostname.endsWith(".vercel.app") && !u.hostname.endsWith(".github.io") && (u.pathname === "/" || u.pathname === "");
  const hasAbout = list.some((p) => /\/about/i.test(p.url));
  const hasContact = list.some((p) => /\/contact/i.test(p.url));
  const hasPrivacy = list.some((p) => /\/privacy/i.test(p.url));
  const hasTerms = list.some((p) => /\/(terms|disclaimer)/i.test(p.url));
  const trustDone = [hasAbout, hasContact, hasPrivacy, hasTerms].filter(Boolean).length;
  const richPages = list.filter((p) => (p.word_count ?? 0) >= 750).length;
  const brokenCount = list.filter((p) => (p.http_status ?? 200) >= 400).length;
  const gates: AdSenseGate[] = [
    { key: "domain", label: "Custom Root Domain", passed: isCustomDomain, detail: isCustomDomain ? `${u.hostname} eligible` : "Attach a custom domain before applying to AdSense" },
    { key: "trust", label: "4 Mandatory Trust Pages", passed: trustDone === 4, detail: `${trustDone}/4 found (About, Contact, Privacy, Terms)` },
    { key: "depth", label: "12+ Deep Pages (>=750 words)", passed: richPages >= 12, detail: `${richPages}/12 rich non-thin pages crawled` },
    { key: "errors", label: "Zero Broken Pages (4xx/5xx)", passed: list.length > 0 && brokenCount === 0, detail: list.length ? `${brokenCount} broken URLs` : "Run crawl first" },
    { key: "bot", label: "Mediapartners-Google Allowed", passed: !blockedAdsenseBot, detail: blockedAdsenseBot ? "Blocked in robots.txt!" : "AdSense bot allowed" },
    { key: "adstxt", label: "Live /ads.txt File", passed: hasAdsTxt, detail: hasAdsTxt ? "google.com entry detected" : "Add after AdSense approval" },
  ];
  const passedCount = gates.filter((g) => g.passed).length;
  const score = Math.round((passedCount / gates.length) * 100);
  const readyToApply = gates.slice(0, 5).every((g) => g.passed);
  return { score, readyToApply, gates };
}
