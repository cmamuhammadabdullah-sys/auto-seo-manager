import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { getSystemSettings } from "@/lib/system-settings";
import { evaluateAdSenseReadiness } from "@/lib/seo/adsense-audit";
import { BridgePanel } from "./bridge-panel";
import { RunPanel } from "./run-panel";
import { ApprovalPanel } from "./approval-panel";
import { ToolScoutPanel } from "./tool-scout-panel";
import { GscPanel } from "./gsc-panel";
import { AdSensePanel } from "./adsense-panel";
import { LifecyclePanel } from "./lifecycle-panel";
import { CrawlPagesPanel } from "./crawl-pages-panel";
import { StrategyPanel } from "./strategy-panel";
import { ShareReportCard } from "./share-report-card";
import { PlatformType } from "@/lib/connectors/types";
import type { GscSummary } from "@/lib/seo/gsc-client";
async function ProjectWorkspace({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gsc_error?: string }> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const project = await verifyProjectAccess(id, user.id);
  if (!project) notFound();
  const [settings, admin] = await Promise.all([getSystemSettings(), Promise.resolve(getSupabaseAdmin())]);
  const isOwner = settings.owner_user_id === user.id;
  const [{ data: conn }, { data: logs }, { data: latestRun }, { data: crawledPages }, { data: toolIdeas }] = await Promise.all([
    admin.from("site_connections").select("platform, connector_config, is_verified, health_status").eq("project_id", id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("change_logs").select("id, target_url, change_type, status, previous_state, new_state, applied_at").eq("project_id", id).order("created_at", { ascending: false }).limit(30),
    admin.from("seo_runs").select("id, status, current_department, progress_pct, executive_summary").eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("crawl_pages").select("id, url, title, http_status, word_count, click_depth, inbound_links_count, outbound_links_count, internal_link_rank, page_intent, issues").eq("project_id", id).order("internal_link_rank", { ascending: false }).limit(60),
    admin.from("daily_tool_ideas").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  const [{ data: runSteps }, { data: recs }, adsenseAudit] = await Promise.all([
    latestRun ? admin.from("run_steps").select("id, step_key, department_number, status, status_message").eq("run_id", latestRun.id).order("department_number", { ascending: true }) : Promise.resolve({ data: [] }),
    latestRun ? admin.from("seo_recommendations").select("id, target_url, change_type, risk_level, impact_score, effort_score, rationale, proposed_payload").eq("run_id", latestRun.id).order("impact_score", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    evaluateAdSenseReadiness(id, project.root_url, false, Boolean(project.adsense_pub_id && project.adsense_status === "approved")),
  ]);
  const allLogs = logs ?? [];
  const pendingLogs = allLogs.filter((l) => l.status === "pending_approval");
  const contentBriefs = (recs ?? []).filter((r) => r.change_type === "new_article" || r.change_type === "page_rewrite");
  const gscSummary = ((project.brand_context as Record<string, unknown>)?.gscSummary as GscSummary | undefined) || null;
  const gscConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const errorHint = sp.gsc_error === "missing_oauth_env" ? "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Environment Variables first." : sp.gsc_error || null;
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><span className="text-xs text-emerald-400 uppercase tracking-wider font-semibold">{project.niche}</span><h1 className="text-xl font-bold">{project.brand_name}</h1><p className="text-xs text-slate-400 break-all">{project.root_url}</p></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">All Sites</Link>
        </header>
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">SEO Health</div><div className="text-xl font-bold mt-1">{project.seo_health_score !== null ? `${project.seo_health_score}/100` : "Pending"}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Mode</div><div className="text-sm font-bold mt-1 text-emerald-300">{project.automation_mode}</div></div>
        </section>
        <RunPanel projectId={project.id} initialRun={latestRun} initialSteps={runSteps ?? []} />
        <ApprovalPanel projectId={project.id} initialPending={pendingLogs} contentBriefs={contentBriefs} isWordPress={conn?.platform === "wordpress"} />
        <ToolScoutPanel projectId={project.id} initialIdeas={toolIdeas ?? []} />
        <AdSensePanel projectId={project.id} initialPubId={project.adsense_pub_id} initialStatus={project.adsense_status} audit={adsenseAudit} />
        <GscPanel projectId={project.id} initialGsc={gscSummary} gscConfigured={gscConfigured} errorHint={errorHint} />
        <StrategyPanel recommendations={recs ?? []} summary={(latestRun?.executive_summary || null) as Record<string, unknown> | null} />
        <CrawlPagesPanel pages={crawledPages ?? []} />
        <ShareReportCard projectId={project.id} initialToken={project.report_share_token} />
        <BridgePanel projectId={project.id} rootUrl={project.root_url} initialPlatform={(conn?.platform || "js_fallback") as PlatformType} initialConfig={(conn?.connector_config || {}) as Record<string, unknown>} initialVerified={Boolean(conn?.is_verified)} initialHealth={String(conn?.health_status || "pending")} initialChanges={allLogs} />
        <LifecyclePanel projectId={project.id} initialBrand={project.brand_name} initialNiche={project.niche} initialMode={project.automation_mode} initialHub={Boolean(project.is_agency_hub)} initialStatus={project.site_status || "active"} isOwner={isOwner} />
      </div>
    </main>
  );
}
export default function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gsc_error?: string }> }) { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading site workspace...</div>}><ProjectWorkspace params={params} searchParams={searchParams} /></Suspense>; }
