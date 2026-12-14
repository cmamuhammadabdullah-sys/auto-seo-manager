import crypto from "node:crypto";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { ApplyResult, LivePageSnapshot, PagePatch, SeoMutation, SiteConnector, computeShardId, normalizePathname } from "../types";
interface EdgeConfig { edgeEndpoint: string; signingSecret: string; }
export class CloudflareEdgeConnector implements SiteConnector {
  readonly platform = "cloudflare_edge" as const;
  readonly supportsRawHtmlRewrite = true;
  constructor(private readonly cfg: EdgeConfig) {}
  private sign(timestamp: string, rawBody: string): string {
    return crypto.createHmac("sha256", this.cfg.signingSecret).update(`${timestamp}.${rawBody}`).digest("hex");
  }
  private async signedFetch(pathAndQuery: string, method: "GET" | "PUT", bodyObj?: unknown): Promise<Response> {
    const base = await assertSafePublicUrl(this.cfg.edgeEndpoint);
    const target = `${base.origin}${pathAndQuery}`;
    const timestamp = String(Date.now());
    const rawBody = bodyObj ? JSON.stringify(bodyObj) : "";
    return fetch(target, { method, headers: { "Content-Type": "application/json", "X-AutoSEO-Timestamp": timestamp, "X-AutoSEO-Signature": this.sign(timestamp, rawBody) }, body: method === "PUT" ? rawBody : undefined });
  }
  async syncAdSenseConfig(adsTxt: string, adsenseClientId: string) {
    const res = await this.signedFetch("/__autoseo/config", "PUT", { adsTxt, adsenseClientId });
    return res.ok;
  }
  async healthCheck() {
    try {
      const res = await this.signedFetch("/__autoseo/health", "GET");
      if (!res.ok) return { healthy: false, message: `Worker HTTP ${res.status}` };
      const json = (await res.json()) as { ok?: boolean; mode?: string };
      return { healthy: Boolean(json.ok), message: json.ok ? `Connected (${json.mode || "16-shard-kv"})` : "Unhealthy" };
    } catch (e) { return { healthy: false, message: e instanceof Error ? e.message : "Health check failed" }; }
  }
  private async readShard(shardId: string): Promise<Record<string, PagePatch>> {
    const res = await this.signedFetch(`/__autoseo/shards?shard=${shardId}`, "GET");
    if (!res.ok) throw new Error(`Read shard ${shardId} HTTP ${res.status}`);
    const json = (await res.json()) as { patches?: Record<string, PagePatch> };
    return json.patches ?? {};
  }
  private async writeShard(shardId: string, patches: Record<string, PagePatch>): Promise<void> {
    const res = await this.signedFetch("/__autoseo/shards", "PUT", { shard: shardId, patches });
    if (!res.ok) throw new Error(`Write shard ${shardId} HTTP ${res.status}`);
  }
  async fetchCurrentState(targetUrl: string): Promise<LivePageSnapshot> {
    const normalizedPath = normalizePathname(targetUrl);
    const shardId = computeShardId(normalizedPath);
    const shardMap = await this.readShard(shardId);
    return { capturedAt: new Date().toISOString(), targetUrl, normalizedPath, shardId, patch: shardMap[normalizedPath] ?? null };
  }
  async applyMutation(mutation: SeoMutation): Promise<ApplyResult> {
    const previousState = await this.fetchCurrentState(mutation.targetUrl);
    const shardId = previousState.shardId!;
    const shardMap = await this.readShard(shardId);
    const existing: PagePatch = shardMap[previousState.normalizedPath] ?? { updatedAt: new Date().toISOString() };
    const nextPatch: PagePatch = mutation.type === "meta_tags"
      ? { ...existing, title: mutation.title ?? existing.title, metaDescription: mutation.metaDescription ?? existing.metaDescription, canonicalUrl: mutation.canonicalUrl ?? existing.canonicalUrl, ogTitle: mutation.ogTitle ?? existing.ogTitle, ogDescription: mutation.ogDescription ?? existing.ogDescription, updatedAt: new Date().toISOString() }
      : { ...existing, jsonLd: mutation.schemaPayload, updatedAt: new Date().toISOString() };
    shardMap[previousState.normalizedPath] = nextPatch;
    await this.writeShard(shardId, shardMap);
    return { success: true, previousState, newState: nextPatch as unknown as Record<string, unknown>, externalReference: `kv:shard:${shardId}:${previousState.normalizedPath}` };
  }
  async rollbackMutation(previousState: LivePageSnapshot): Promise<{ success: boolean; error?: string }> {
    try {
      const shardId = previousState.shardId || computeShardId(previousState.normalizedPath);
      const shardMap = await this.readShard(shardId);
      if (previousState.patch) { shardMap[previousState.normalizedPath] = previousState.patch; } else { delete shardMap[previousState.normalizedPath]; }
      await this.writeShard(shardId, shardMap);
      return { success: true };
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : "Rollback failed" }; }
  }
}
