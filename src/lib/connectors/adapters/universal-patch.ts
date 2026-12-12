import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { ApplyResult, LivePageSnapshot, SeoMutation, SiteConnector, normalizePathname } from "../types";
export class UniversalPatchConnector implements SiteConnector {
  readonly platform = "js_fallback" as const;
  readonly supportsRawHtmlRewrite = false;
  constructor(private readonly rootUrl: string) {}
  async healthCheck() {
    try {
      const safe = await assertSafePublicUrl(this.rootUrl);
      const res = await fetch(safe.origin, { method: "GET" });
      return { healthy: res.ok, message: res.ok ? "Site reachable (Universal Patch Mode ready)" : `HTTP ${res.status}` };
    } catch (e) { return { healthy: false, message: e instanceof Error ? e.message : "Unreachable" }; }
  }
  async fetchCurrentState(targetUrl: string): Promise<LivePageSnapshot> {
    return { capturedAt: new Date().toISOString(), targetUrl, normalizedPath: normalizePathname(targetUrl), patch: null };
  }
  async applyMutation(mutation: SeoMutation): Promise<ApplyResult> {
    const previousState = await this.fetchCurrentState(mutation.targetUrl);
    return { success: true, previousState, newState: mutation as unknown as Record<string, unknown>, externalReference: "universal_patch_sheet" };
  }
  async rollbackMutation(): Promise<{ success: boolean }> { return { success: true }; }
}
