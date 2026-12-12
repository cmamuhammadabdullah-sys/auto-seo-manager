import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSystemSettings } from "@/lib/system-settings";
import { SignOutButton } from "@/components/sign-out-button";
async function DashboardContent() {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  const isOwner = settings.owner_user_id === user.id;
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-5">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><h1 className="text-xl font-bold">{settings.agency_brand_name}</h1><p className="text-xs text-slate-400">{user.email}</p></div>
          <div className="flex items-center gap-2">
            {isOwner && <Link href="/owner" className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300">Owner Panel</Link>}
            <SignOutButton />
          </div>
        </header>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">{isOwner ? "Owner Access Active" : "Client Access"}</div>
          <h2 className="text-lg font-bold mt-1">Private Agency Workspace Ready</h2>
          <p className="text-sm text-slate-400 mt-1">Public signups are currently {settings.public_signup_enabled ? "OPEN" : "LOCKED"}. Next up: Owner Control Panel (/owner) & Connect Site Wizard.</p>
        </section>
      </div>
    </main>
  );
}
export default function DashboardHome() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading workspace...</div>}><DashboardContent /></Suspense>; }
