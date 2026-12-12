"use client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
export function SignOutButton() {
  async function handleSignOut() { const sb = createSupabaseBrowserClient(); await sb.auth.signOut(); window.location.assign("/login"); }
  return <button onClick={handleSignOut} className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">Sign Out</button>;
}
