import dns from "node:dns/promises";
import net from "node:net";
function isPrivateIP(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    return low === "::1" || low.startsWith("fe80:") || low.startsWith("fc") || low.startsWith("fd");
  }
  return true;
}
export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Unsupported protocol");
  if (net.isIP(parsed.hostname)) {
    if (isPrivateIP(parsed.hostname)) throw new Error("SSRF blocked: private IP");
    return parsed;
  }
  const records = await dns.lookup(parsed.hostname, { all: true });
  if (records.length === 0) throw new Error("DNS resolution failed");
  for (const r of records) { if (isPrivateIP(r.address)) throw new Error("SSRF blocked: private DNS target"); }
  return parsed;
}
