"use client";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
export function LoginForm({ hasOwner, brandName }: { hasOwner: boolean; brandName: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!hasOwner) {
        const res = await fetch("/api/auth/bootstrap-owner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Bootstrap failed");
      }
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      if (signInErr) throw signInErr;
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally { setLoading(false); }
  }
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-400 mb-4">Private Agency Mode</div>
        <h1 className="text-2xl font-bold tracking-tight">{brandName}</h1>
        <p className="text-sm text-slate-400 mt-1">{hasOwner ? "Sign in to access your Autonomous SEO Manager." : "First-time setup: Create your permanent Agency Owner account."}</p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div><label className="block text-xs font-medium text-slate-300 mb-1">Email</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@domain.com" className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" /></div>
          <div><label className="block text-xs font-medium text-slate-300 mb-1">Password (min 8 chars)</label><input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" /></div>
          {error && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{error}</div>}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold py-2.5 text-sm transition">{loading ? "Working..." : hasOwner ? "Sign In" : "Claim Owner Account"}</button>
        </form>
      </div>
    </div>
  );
}
