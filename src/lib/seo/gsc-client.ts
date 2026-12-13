import crypto from "node:crypto";
export interface GscRow { query: string; page: string; clicks: number; impressions: number; ctr: number; position: number; }
export interface GscSummary { syncedAt: string; propertyUri: string; totalClicks: number; totalImpressions: number; avgPosition: number; strikingDistance: GscRow[]; }
function getSigningSecret() { return process.env.CREDENTIAL_MASTER_KEY_V1 || "fallback-state-secret"; }
export function signGscState(projectId: string, userId: string): string {
  const payload = Buffer.from(JSON.stringify({ projectId, userId, ts: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}
export function verifyGscState(state: string): { projectId: string; userId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
  if (sig !== expected) return null;
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { projectId: string; userId: string; ts: number };
  if (Date.now() - parsed.ts > 900000) return null;
  return { projectId: parsed.projectId, userId: parsed.userId };
}
export function getGscAuthUrl(projectId: string, userId: string, origin: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const redirectUri = `${origin}/api/gsc/callback`;
  const state = signGscState(projectId, userId);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
export async function exchangeGscCode(code: string, origin: string): Promise<{ refresh_token?: string; access_token: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: `${origin}/api/gsc/callback`,
      grant_type: "authorization_code",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || json.error || "Token exchange failed");
  return json;
}
export async function refreshGscAccessToken(refreshToken: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(json.error_description || "Refresh failed");
  return json.access_token;
}
export async function pickMatchingGscProperty(accessToken: string, projectRootUrl: string): Promise<string> {
  const res = await fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error("Could not list Search Console properties");
  const json = (await res.json()) as { siteEntry?: Array<{ siteUrl: string }> };
  const entries = (json.siteEntry ?? []).map((e) => e.siteUrl);
  const host = new URL(projectRootUrl).hostname.replace(/^www\./, "");
  const match = entries.find((s) => s.includes(host));
  if (!match && entries.length === 0) throw new Error("No verified properties found in this Google Search Console account");
  return match || entries[0];
}
export async function fetchGscAnalytics(accessToken: string, propertyUri: string): Promise<GscSummary> {
  const end = new Date();
  const start = new Date(Date.now() - 28 * 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propertyUri)}/searchAnalytics/query`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ startDate: fmt(start), endDate: fmt(end), dimensions: ["query", "page"], rowLimit: 50 }),
  });
  const json = (await res.json()) as { rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> };
  const rows: GscRow[] = (json.rows ?? []).map((r) => ({ query: r.keys[0] || "", page: r.keys[1] || "", clicks: r.clicks || 0, impressions: r.impressions || 0, ctr: Number(((r.ctr || 0) * 100).toFixed(2)), position: Number((r.position || 0).toFixed(1)) }));
  const totalClicks = rows.reduce((s, r) => s + r.clicks, 0);
  const totalImpressions = rows.reduce((s, r) => s + r.impressions, 0);
  const avgPosition = rows.length ? Number((rows.reduce((s, r) => s + r.position, 0) / rows.length).toFixed(1)) : 0;
  const strikingDistance = rows.filter((r) => r.position >= 5.5 && r.position <= 25).sort((a, b) => b.impressions - a.impressions).slice(0, 15);
  return { syncedAt: new Date().toISOString(), propertyUri, totalClicks, totalImpressions, avgPosition, strikingDistance };
}
