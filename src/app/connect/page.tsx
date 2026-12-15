import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { ConnectWizard } from "./connect-wizard";
async function ConnectGate({ searchParams }: { searchParams: Promise<{ url?: string; brand?: string; niche?: string; hub?: string; repo?: string }> }) {
  await connection();
  const [sb, sp] = await Promise.all([createSupabaseServerClient(), searchParams]);
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  return <ConnectWizard prefill={{ url: sp.url, brand: sp.brand, niche: sp.niche, hub: sp.hub === "1", repo: sp.repo }} />;
}
export default function ConnectPage({ searchParams }: { searchParams: Promise<{ url?: string; brand?: string; niche?: string; hub?: string; repo?: string }> }) { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading wizard...</div>}><ConnectGate searchParams={searchParams} /></Suspense>; }
