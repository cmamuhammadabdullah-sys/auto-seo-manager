import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { ConnectWizard } from "./connect-wizard";
async function ConnectGate() {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  return <ConnectWizard />;
}
export default function ConnectPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading wizard...</div>}><ConnectGate /></Suspense>; }
