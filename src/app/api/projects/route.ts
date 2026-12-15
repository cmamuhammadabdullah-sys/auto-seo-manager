import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { encryptSecrets } from "@/lib/security/encryption";
import { getSystemSettings } from "@/lib/system-settings";
import { normalizeProjectBaseUrl } from "@/lib/connectors/types";
import { autoDetectSiteMetadata } from "@/lib/seo/site-autodetect";
export const maxDuration = 60;
const CreateProjectSchema = z.object({
  rootUrl: z.string().min(3), brandName: z.string().optional().default(""), niche: z.string().optional().default(""),
  targetLocations: z.string().optional().default(""), primaryLanguages: z.string().optional().default(""),
  competitors: z.string().optional().default(""), brandStory: z.string().optional().default(""),
  automationMode: z.enum(["safe_autopilot", "copilot"]).default("safe_autopilot"),
  isAgencyHub: z.boolean().default(false),
  platform: z.enum(["cloudflare_edge", "wordpress", "shopify", "github_pr", "js_fallback"]).default("js_fallback"),
  githubRepo: z.string().optional().default(""), wpSiteUrl: z.string().optional().default(""),
  wpUsername: z.string().optional().default(""), wpAppPassword: z.string().optional().default(""),
});
export async function POST(req: Request) {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rawBody = await req.json().catch(() => null);
  const parsed = CreateProjectSchema.safeParse(rawBody);
  if (!parsed.success) return NextResponse.json({ error: "Please enter a valid website URL." }, { status: 400 });
  const input = parsed.data;
  let normalizedUrl = input.rootUrl.trim();
  if (!/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = `https://${normalizedUrl}`;
  try { await assertSafePublicUrl(normalizedUrl); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid URL" }, { status: 400 }); }
  const baseUrl = normalizeProjectBaseUrl(normalizedUrl);
  const detected = (!input.brandName.trim() || !input.niche.trim()) ? await autoDetectSiteMetadata(baseUrl) : null;
  const admin = getSupabaseAdmin();
  let { data: membership } = await admin.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!membership) {
    const { data: ws } = await admin.from("workspaces").insert({ name: "My Workspace" }).select("id").single();
    if (ws) { await admin.from("workspace_members").insert({ workspace_id: ws.id, user_id: user.id, role: "owner" }); membership = { workspace_id: ws.id }; }
  }
  if (!membership) return NextResponse.json({ error: "Workspace unavailable" }, { status: 500 });
  const settings = await getSystemSettings();
  const maxPages = input.isAgencyHub ? 120 : (settings.enforce_tier_limits ? 60 : 100);
  const splitList = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
  const langs = splitList(input.primaryLanguages); const locs = splitList(input.targetLocations);
  const { data: project, error: projErr } = await admin.from("projects").insert({
    workspace_id: membership.workspace_id, brand_name: input.brandName.trim() || detected?.brandName || "My Website",
    root_url: baseUrl, niche: input.niche.trim() || detected?.niche || "Online Business",
    target_locations: locs.length ? locs : (detected?.targetLocations ?? ["Global"]),
    primary_languages: langs.length ? langs : [detected?.primaryLanguage || "en"],
    competitors: splitList(input.competitors).slice(0, 3),
    brand_context: { story: input.brandStory.trim() || detected?.brandStory || "" },
    automation_mode: input.automationMode, is_agency_hub: input.isAgencyHub, max_crawl_pages: maxPages, site_status: "active",
  }).select("id").single();
  if (projErr || !project) return NextResponse.json({ error: projErr?.message ?? "Create failed" }, { status: 500 });
  let finalPlatform = input.platform;
  let secretsObj: Record<string, string> = {};
  let configObj: Record<string, string> = { rootUrl: baseUrl };
  if (input.githubRepo.includes("/")) {
    const [owner, repo] = input.githubRepo.trim().split("/");
    finalPlatform = "github_pr";
    configObj = { rootUrl: baseUrl, owner, repo, baseBranch: "main" };
  } else if (input.platform === "wordpress" && input.wpUsername && input.wpAppPassword) {
    secretsObj = { username: input.wpUsername.trim(), appPassword: input.wpAppPassword.trim() };
    configObj = { siteUrl: (input.wpSiteUrl || baseUrl).trim() };
  }
  await admin.from("site_connections").insert({ project_id: project.id, platform: finalPlatform, connector_config: configObj, encrypted_secrets: encryptSecrets(secretsObj), is_verified: finalPlatform === "github_pr", health_status: finalPlatform === "github_pr" ? "github_connected" : Object.keys(secretsObj).length ? "credentials_saved" : "pending_setup" });
  return NextResponse.json({ ok: true, projectId: project.id });
}
