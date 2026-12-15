export interface DomainCheckResult { domain: string; available: boolean | null; priceHint: string; }
async function checkSingleRdap(domain: string): Promise<DomainCheckResult> {
  const clean = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim();
  if (!clean.includes(".")) return { domain: clean, available: null, priceHint: "Invalid" };
  const tld = clean.split(".").pop() || "";
  const priceHint = tld === "com" ? "~$8-$10.50/yr" : tld === "org" || tld === "net" ? "~$9-$11/yr" : "~$25+/yr";
  const endpoint = tld === "com" ? `https://rdap.verisign.com/com/v1/domain/${clean}` : tld === "net" ? `https://rdap.verisign.com/net/v1/domain/${clean}` : `https://rdap.org/domain/${clean}`;
  try {
    const res = await fetch(endpoint, { headers: { Accept: "application/rdap+json" }, signal: AbortSignal.timeout(3500) });
    if (res.status === 404) return { domain: clean, available: true, priceHint };
    if (res.ok) return { domain: clean, available: false, priceHint: "Taken" };
    return { domain: clean, available: null, priceHint };
  } catch { return { domain: clean, available: null, priceHint }; }
}
export async function verifyDomainsRdap(domains: string[]): Promise<DomainCheckResult[]> {
  const unique = Array.from(new Set(domains.map((d) => d.toLowerCase().trim()).filter(Boolean))).slice(0, 6);
  const checked = await Promise.all(unique.map(checkSingleRdap));
  return checked.sort((a, b) => (a.available === true ? -1 : 1) - (b.available === true ? -1 : 1));
}
