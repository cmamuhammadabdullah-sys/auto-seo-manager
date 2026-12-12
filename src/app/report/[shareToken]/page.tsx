import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/server";
async function ReportBody({ params }: { params: Promise<{ shareToken: string }> }) {
  await connection();
  const { shareToken } = await params;
  const { data: project } = await getSupabaseAdmin().from("projects").select("brand_name, root_url, seo_health_score").eq("report_share_token", shareToken).maybeSingle();
  if (!project) notFound();
  return <div className="min-h-screen bg-slate-950 text-slate-100 p-6"><div className="max-w-2xl mx-auto rounded-2xl border border-slate-800 bg-slate-900 p-6"><span className="text-xs text-emerald-400 uppercase tracking-wider">Verified Client SEO Audit</span><h1 className="text-2xl font-bold mt-2">{project.brand_name}</h1><p className="text-sm text-slate-400">{project.root_url}</p><div className="mt-4 text-lg font-semibold">Health Score: {project.seo_health_score ?? "Pending Crawl"}</div></div></div>;
}
export default function PublicReportPage({ params }: { params: Promise<{ shareToken: string }> }) { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading report...</div>}><ReportBody params={params} /></Suspense>; }
