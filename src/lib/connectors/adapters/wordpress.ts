import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { ApplyResult, LivePageSnapshot, SeoMutation, SiteConnector, normalizePathname } from "../types";
interface WpConfig { siteUrl: string; username: string; appPassword: string; }
export class WordPressConnector implements SiteConnector {
  readonly platform = "wordpress" as const;
  readonly supportsRawHtmlRewrite = true;
  constructor(private readonly cfg: WpConfig) {}
  private authHeader() { return `Basic ${Buffer.from(`${this.cfg.username}:${this.cfg.appPassword}`).toString("base64")}`; }
  async healthCheck() {
    try {
      const base = await assertSafePublicUrl(this.cfg.siteUrl);
      const res = await fetch(`${base.origin}/wp-json/wp/v2/users/me`, { headers: { Authorization: this.authHeader() } });
      if (!res.ok) return { healthy: false, message: `WP REST returned HTTP ${res.status}` };
      const me = (await res.json()) as { name?: string };
      return { healthy: true, message: `Connected as ${me.name || "WP Admin"}` };
    } catch (e) { return { healthy: false, message: e instanceof Error ? e.message : "WP check failed" }; }
  }
  private async findWpEntity(targetUrl: string): Promise<{ id: number; type: "posts" | "pages"; title: string; excerpt: string }> {
    const base = await assertSafePublicUrl(this.cfg.siteUrl);
    const norm = normalizePathname(targetUrl);
    const slug = norm === "/" ? "" : norm.split("/").filter(Boolean).pop() || "";
    for (const type of ["pages", "posts"] as const) {
      const qs = slug ? `?slug=${encodeURIComponent(slug)}` : "?per_page=1";
      const res = await fetch(`${base.origin}/wp-json/wp/v2/${type}${qs}`, { headers: { Authorization: this.authHeader() } });
      if (!res.ok) continue;
      const items = (await res.json()) as Array<{ id: number; title?: { raw?: string; rendered?: string }; excerpt?: { raw?: string; rendered?: string } }>;
      if (items.length > 0) return { id: items[0].id, type, title: items[0].title?.raw ?? items[0].title?.rendered ?? "", excerpt: items[0].excerpt?.raw ?? items[0].excerpt?.rendered ?? "" };
    }
    throw new Error(`No matching WP post/page found for ${norm}`);
  }
  async fetchCurrentState(targetUrl: string): Promise<LivePageSnapshot> {
    const entity = await this.findWpEntity(targetUrl);
    return { capturedAt: new Date().toISOString(), targetUrl, normalizedPath: normalizePathname(targetUrl), wpPostId: entity.id, wpPostType: entity.type, wpTitle: entity.title, wpExcerpt: entity.excerpt };
  }
  async applyMutation(mutation: SeoMutation): Promise<ApplyResult> {
    const previousState = await this.fetchCurrentState(mutation.targetUrl);
    const base = await assertSafePublicUrl(this.cfg.siteUrl);
    const payload: Record<string, string> = {};
    if (mutation.type === "meta_tags") { if (mutation.title) payload.title = mutation.title; if (mutation.metaDescription) payload.excerpt = mutation.metaDescription; }
    const bridgeRes = await fetch(`${base.origin}/wp-json/autoseo/v1/meta`, {
      method: "POST",
      headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ postId: previousState.wpPostId, mutation }),
    }).catch(() => null);
    if (bridgeRes && bridgeRes.ok) return { success: true, previousState, newState: mutation as unknown as Record<string, unknown>, externalReference: `wp-head:${previousState.wpPostId}` };
    const res = await fetch(`${base.origin}/wp-json/wp/v2/${previousState.wpPostType}/${previousState.wpPostId}`, {
      method: "POST",
      headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { success: false, previousState, newState: payload, error: `WP update HTTP ${res.status}` };
    return { success: true, previousState, newState: payload, externalReference: `wp:${previousState.wpPostType}:${previousState.wpPostId}` };
  }
  async publishPost(params: { title: string; slug: string; htmlContent: string; status: "draft" | "publish"; type: "posts" | "pages" }) {
    const base = await assertSafePublicUrl(this.cfg.siteUrl);
    const res = await fetch(`${base.origin}/wp-json/wp/v2/${params.type}`, {
      method: "POST",
      headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: params.title, slug: params.slug, content: params.htmlContent, status: params.status }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || `WP publish HTTP ${res.status}`);
    return { wpId: json.id as number, link: String(json.link || "") };
  }
  async rollbackMutation(previousState: LivePageSnapshot): Promise<{ success: boolean; error?: string }> {
    try {
      if (!previousState.wpPostId || !previousState.wpPostType) throw new Error("Missing WP entity snapshot");
      const base = await assertSafePublicUrl(this.cfg.siteUrl);
      const res = await fetch(`${base.origin}/wp-json/wp/v2/${previousState.wpPostType}/${previousState.wpPostId}`, {
        method: "POST",
        headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ title: previousState.wpTitle ?? "", excerpt: previousState.wpExcerpt ?? "" }),
      });
      return res.ok ? { success: true } : { success: false, error: `WP rollback HTTP ${res.status}` };
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : "Rollback failed" }; }
  }
}
