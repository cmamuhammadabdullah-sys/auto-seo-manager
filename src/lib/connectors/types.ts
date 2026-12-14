import crypto from "node:crypto";
export type PlatformType = "wordpress" | "shopify" | "cloudflare_edge" | "github_pr" | "js_fallback";
export interface PagePatch { title?: string; metaDescription?: string; canonicalUrl?: string; ogTitle?: string; ogDescription?: string; jsonLd?: Record<string, unknown>; updatedAt: string; }
export type SeoMutation =
  | { type: "meta_tags"; targetUrl: string; title?: string; metaDescription?: string; canonicalUrl?: string; ogTitle?: string; ogDescription?: string }
  | { type: "json_ld"; targetUrl: string; schemaPayload: Record<string, unknown> };
export interface LivePageSnapshot { capturedAt: string; targetUrl: string; normalizedPath: string; shardId?: string; patch?: PagePatch | null; wpPostId?: number; wpPostType?: "posts" | "pages"; wpTitle?: string; wpExcerpt?: string; }
export interface ApplyResult { success: boolean; previousState: LivePageSnapshot; newState: Record<string, unknown>; externalReference?: string; error?: string; }
export interface SiteConnector {
  readonly platform: PlatformType;
  readonly supportsRawHtmlRewrite: boolean;
  healthCheck(): Promise<{ healthy: boolean; message: string }>;
  fetchCurrentState(targetUrl: string): Promise<LivePageSnapshot>;
  applyMutation(mutation: SeoMutation): Promise<ApplyResult>;
  rollbackMutation(previousState: LivePageSnapshot): Promise<{ success: boolean; error?: string }>;
}
export function normalizePathname(input: string): string {
  let path = input.trim();
  if (/^https?:\/\//i.test(path)) { path = new URL(path).pathname; }
  path = path.split("?")[0].split("#")[0].toLowerCase();
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}
export function normalizeProjectBaseUrl(raw: string): string {
  const u = new URL(raw.trim());
  const cleanPath = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
  return `${u.origin}${cleanPath}`;
}
export function computeShardId(normalizedPath: string): string {
  const hash = crypto.createHash("sha256").update(normalizedPath, "utf8").digest("hex");
  return hash[0];
}
