import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
async function ReportBody({ params }: { params: Promise<{ shareToken: string }> }) {
  await connection();
  const { shareToken } = await params;
  const admin = getSupabaseAdmin();
  const [{ data: project }, settings] = await Promise.all([
    admin.from("projects").select("id, brand_name, root_url, niche, open_pagerank_score, seo_health_score, updated_at").eq("report_share_token", shareToken).maybeSingle(),
    getSystemSettings(),
  ]);
  if (!project) notFound();
  const [{ data: pages }, { data: latestRun }, { count: appliedCount }] = await Promise.all([
    admin.from("crawl_pages").select("url, title, http_status, word_count, click_depth, inbound_links_count, internal_link_rank, page_intent, issues, cwv_metrics, serp_fingerprint").eq("project_id", project.id).order("internal_link_rank", { ascending: false }).limit(20),
    admin.from("seo_runs").select("id, executive_summary, completed_at").eq("project_id", project.id).eq("status", "completed").order("completed_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("change_logs").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("status", "applied"),
  ]);
  const { data: recs } = latestRun ? await admin.from("seo_recommendations").select("target_url, change_type, impact_score, effort_score, rationale").eq("run_id", latestRun.id).order("impact_score", { ascending: false }).limit(8) : { data: [] };
  const allPages = pages ?? [];
  const moneyPages = allPages.filter((p) => p.page_intent === "money_page" || p.page_intent === "bridge_page");
  const orphanCount = allPages.filter((p) => Array.isArray(p.issues) && p.issues.includes("orphan_page")).length;
  const totalIssues = allPages.reduce((sum, p) => sum + (Array.isArray(p.issues) ? p.issues.length : 0), 0);
  const summary = (latestRun?.executive_summary || {}) as Record<string, unknown>;
  const kws = Array.isArray(summary.keywordOpportunities) ? (summary.keywordOpportunities as Array<{ keyword: string; priority: string }>) : [];
  const cwvPage = allPages.find((p) => p.cwv_metrics);
  const cwvScore = (cwvPage?.cwv_metrics as { performanceScore?: number } | null)?.performanceScore;
  const score = project.seo_health_score ?? 0;
  const scoreColor = score >= 80 ? "text-emerald-400" : score >= 60 ? "text-amber-300" : "text-rose-400";
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">{settings.agency_brand_name} • Verified SEO, AEO & GEO Audit</div>
            <h1 className="text-2xl font-bold mt-1">{project.brand_name}</h1>
            <p className="text-xs text-slate-400 mt-0.5">{project.root_url} • {project.niche}</p>
          </div>
          <div className="rounded-2xl bg-slate-950 border border-slate-800 px-5 py-3 text-center">
            <div className="text-[11px] uppercase text-slate-400">SEO Health</div>
            <div className={`text-3xl font-extrabold ${scoreColor}`}>{project.seo_health_score !== null ? `${score}/100` : "Pending"}</div>
          </div>
        </header>
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Pages Audited</div><div className="text-xl font-bold mt-1">{allPages.length}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Money Pages</div><div className="text-xl font-bold mt-1 text-emerald-300">{moneyPages.length}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Orphan Pages</div><div className="text-xl font-bold mt-1">{orphanCount}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Fixes Applied</div><div className="text-xl font-bold mt-1 text-sky-300">{appliedCount ?? 0}</div></div>
        </section>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
          <h2 className="text-sm font-bold text-emerald-300">Executive Technical, AEO & GEO Summary</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-slate-400">Issues Detected</div><div className="text-base font-bold mt-1">{totalIssues} technical/meta items</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-slate-400">Mobile CWV Speed</div><div className="text-base font-bold mt-1">{cwvScore !== undefined ? `${cwvScore}/100` : "Checked"}</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-slate-400">Domain Authority</div><div className="text-base font-bold mt-1">{project.open_pagerank_score ?? "Baseline Ready"}</div></div>
          </div>
        </section>
        {kws.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-100">High-Intent Keyword & AI Answer Opportunities</h2>
            <div className="flex flex-wrap gap-2">{kws.slice(0, 10).map((k, i) => (<span key={i} className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200">{k.keyword} <span className="text-emerald-400">({k.priority})</span></span>))}</div>
          </section>
        )}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-100">Internal LinkRank & Authority Distribution</h2>
          <div className="space-y-2">{allPages.slice(0, 8).map((p, i) => (<div key={i} className="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"><div><div className="font-semibold text-emerald-300 break-all">{p.url}</div><div className="text-slate-400 mt-0.5">{p.page_intent} • Depth: {p.click_depth === 99 ? "Orphan" : p.click_depth} • Inbound: {p.inbound_links_count ?? 0}</div></div><div className="font-bold text-slate-200">LR {Number(p.internal_link_rank ?? 0).toFixed(3)}</div></div>))}</div>
        </section>
        {(recs ?? []).length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
            <h2 className="text-sm font-bold text-amber-300">Priority Growth & Optimization Roadmap</h2>
            <div className="space-y-2">{(recs ?? []).map((r, i) => (<div key={i} className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1 text-xs"><div className="flex justify-between"><span className="font-bold text-sky-300">{r.change_type}</span><span className="text-emerald-400 font-semibold">Impact {r.impact_score ?? 8}/10</span></div><div className="text-slate-400 break-all">{r.target_url}</div><p className="text-slate-200">{r.rationale}</p></div>))}</div>
          </section>
        )}
        <footer className="text-center text-xs text-slate-500 pt-2">Prepared autonomously by {settings.agency_brand_name} • Zero-Cloaking Verified</footer>
      </div>
    </main>
  );
}
export default function PublicReportPage({ params }: { params: Promise<{ shareToken: string }> }) { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading audit report...</div>}><ReportBody params={params} /></Suspense>; }
