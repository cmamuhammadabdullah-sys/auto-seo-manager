import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { OwnerPanel } from "./owner-panel";
async function OwnerContent() {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  if (settings.owner_user_id !== user.id) redirect("/");
  const admin = getSupabaseAdmin();
  const [p, cp, r, cl] = await Promise.all([
    admin.from("projects").select("id", { count: "exact", head: true }),
    admin.from("crawl_pages").select("id", { count: "exact", head: true }),
    admin.from("seo_runs").select("id", { count: "exact", head: true }),
    admin.from("change_logs").select("id", { count: "exact", head: true }),
  ]);
  return <OwnerPanel initialSettings={settings} stats={{ projects: p.count ?? 0, pages: cp.count ?? 0, runs: r.count ?? 0, changes: cl.count ?? 0 }} />;
}
export default function OwnerPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading Owner Control Panel...</div>}><OwnerContent /></Suspense>; }
