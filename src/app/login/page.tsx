import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSystemSettings } from "@/lib/system-settings";
import { LoginForm } from "./login-form";
async function LoginGate() {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/");
  const settings = await getSystemSettings();
  return <LoginForm hasOwner={Boolean(settings.owner_user_id)} brandName={settings.agency_brand_name} />;
}
export default function LoginPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading...</div>}><LoginGate /></Suspense>; }
