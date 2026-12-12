import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
async function ProjectWorkspace({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  const isOwner = settings.owner_user_id === user.id;
  const admin = getSupabaseAdmin();
  const { data: project } = await admin.from("projects").select("*, site_connections(platform, health_status, is_verified)").eq("id", id).maybeSingle();
  if (!project) notFound();
  if (!isOwner) {
    const { data: mem } = await admin.from("workspace_members").select("role").eq("workspace_id", project.workspace_id).eq("user_id", user.id).maybeSingle();
    if (!mem) notFound();
  }
  const conn = Array.isArray(project.site_connections) ? project.site_connections[0] : null;
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-12">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><span className="text-xs text-emerald-400 uppercase tracking-wider font-semibold">{project.niche}</span><h1 className="text-xl font-bold">{project.brand_name}</h1><p className="text-xs text-slate-400">{project.root_url}</p></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">All Sites</Link>
        </header>
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">SEO Health</div><div className="text-xl font-bold mt-1">{project.seo_health_score ?? "Pending"}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Mode</div><div className="text-sm font-bold mt-1 text-emerald-300">{project.automation_mode}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 col-span-2 sm:col-span-1"><div className="text-xs text-slate-400">Bridge</div><div className="text-sm font-bold mt-1">{conn?.platform ?? "none"} ({conn?.health_status ?? "pending"})</div></div>
        </section>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-300">Public Client Report Link (Shareable Without Login)</div>
          <Link href={`/report/${project.report_share_token}`} className="block break-all rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-emerald-400 hover:border-emerald-500">/report/{project.report_share_token}</Link>
        </section>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-1">
          <h2 className="text-sm font-bold">Upcoming Modules (Levels 4-8)</h2>
          <p className="text-xs text-slate-400">Next we connect the 16-Shard Cloudflare Edge & WordPress Rollback bridge (Level 4), then launch the 30-Minute Deep Crawler & AI Engine!</p>
        </section>
      </div>
    </main>
  );
}
export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading site workspace...</div>}><ProjectWorkspace params={params} /></Suspense>; }
