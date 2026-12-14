import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { SignOutButton } from "@/components/sign-out-button";
import { PwaRegister } from "@/components/pwa-register";
async function DashboardContent() {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  const isOwner = settings.owner_user_id === user.id;
  const admin = getSupabaseAdmin();
  let projects: Array<{ id: string; brand_name: string; root_url: string; niche: string; automation_mode: string; is_agency_hub: boolean; site_status: string; seo_health_score: number | null; report_share_token: string }> = [];
  if (isOwner) {
    const { data } = await admin.from("projects").select("id, brand_name, root_url, niche, automation_mode, is_agency_hub, site_status, seo_health_score, report_share_token").order("created_at", { ascending: false });
    projects = data ?? [];
  } else {
    const { data: mems } = await admin.from("workspace_members").select("workspace_id").eq("user_id", user.id);
    const wsIds = (mems ?? []).map((m) => m.workspace_id);
    if (wsIds.length > 0) {
      const { data } = await admin.from("projects").select("id, brand_name, root_url, niche, automation_mode, is_agency_hub, site_status, seo_health_score, report_share_token").in("workspace_id", wsIds).order("created_at", { ascending: false });
      projects = data ?? [];
    }
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <PwaRegister />
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><h1 className="text-xl font-bold">{settings.agency_brand_name}</h1><p className="text-xs text-slate-400">{user.email}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/connect" className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-semibold">+ Connect Site</Link>
            {isOwner && <Link href="/niche-hunter" className="rounded-xl bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-medium text-sky-300">Niche Hunter</Link>}
            {isOwner && <Link href="/brief" className="rounded-xl bg-violet-500/15 border border-violet-500/40 px-3 py-1.5 text-xs font-medium text-violet-300">CEO Brief & CFO</Link>}
            {isOwner && <Link href="/owner" className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300">Owner Panel</Link>}
            <SignOutButton />
          </div>
        </header>
        {projects.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
            <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">{isOwner ? "Owner Access Active" : "Client Access"}</div>
            <h2 className="text-lg font-bold">Connect Your First Website in 10 Seconds</h2>
            <p className="text-sm text-slate-400">Paste any URL or use Niche Hunter to launch a high-RPM flagship site.</p>
            <Link href="/connect" className="inline-block rounded-xl bg-emerald-500 text-slate-950 font-semibold px-5 py-2.5 text-sm">+ Connect Website</Link>
          </section>
        ) : (
          <div className="space-y-3">
            {projects.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-bold">{p.brand_name}</h2>{p.is_agency_hub && <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] text-amber-300">Owned Hub</span>}{p.site_status !== "active" && <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] text-rose-300">{p.site_status}</span>}</div>
                  <p className="text-xs text-slate-400 break-all">{p.root_url} • {p.niche}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/report/${p.report_share_token}`} className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Client Report</Link>
                  <Link href={`/projects/${p.id}`} className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300">Open</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
export default function DashboardHome() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading workspace...</div>}><DashboardContent /></Suspense>; }
