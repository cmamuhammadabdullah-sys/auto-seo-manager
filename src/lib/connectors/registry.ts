import { decryptSecrets } from "@/lib/security/encryption";
import { PlatformType, SiteConnector } from "./types";
import { CloudflareEdgeConnector } from "./adapters/cloudflare-edge";
import { WordPressConnector } from "./adapters/wordpress";
import { UniversalPatchConnector } from "./adapters/universal-patch";
export interface ConnectionRow { id: string; platform: PlatformType; connector_config: Record<string, unknown>; encrypted_secrets: string; }
export function createConnector(row: ConnectionRow): SiteConnector {
  const secrets = decryptSecrets<Record<string, string>>(row.encrypted_secrets);
  if (row.platform === "cloudflare_edge") {
    return new CloudflareEdgeConnector({ edgeEndpoint: String(row.connector_config.edgeEndpoint || row.connector_config.rootUrl || ""), signingSecret: String(secrets.signingSecret || "") });
  }
  if (row.platform === "wordpress") {
    return new WordPressConnector({ siteUrl: String(row.connector_config.siteUrl || row.connector_config.rootUrl || ""), username: String(secrets.username || ""), appPassword: String(secrets.appPassword || "") });
  }
  return new UniversalPatchConnector(String(row.connector_config.rootUrl || ""));
}
