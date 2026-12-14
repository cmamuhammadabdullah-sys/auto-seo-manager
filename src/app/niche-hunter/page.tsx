import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { NicheHunterClient } from "./niche-hunter-client";
async function NicheContent() {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  if (settings.owner_user_id !== user.id) redirect("/");
  const { data } = await getSupabaseAdmin().from("niche_blueprints").select("*").order("created_at", { ascending: false }).limit(15);
  return <NicheHunterClient initialBlueprints={data ?? []} />;
}
export default function NicheHunterPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading Niche Hunter...</div>}><NicheContent /></Suspense>; }
