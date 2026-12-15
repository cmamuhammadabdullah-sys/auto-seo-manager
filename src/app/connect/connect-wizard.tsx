"use client";
import { useState } from "react";
import Link from "next/link";
interface Prefill { url?: string; brand?: string; niche?: string; hub?: boolean; repo?: string; }
export function ConnectWizard({ prefill }: { prefill?: Prefill }) {
  const [rootUrl, setRootUrl] = useState(prefill?.url || "");
  const [automationMode, setAutomationMode] = useState<"safe_autopilot" | "copilot">("safe_autopilot");
  const [isAgencyHub, setIsAgencyHub] = useState(Boolean(prefill?.hub));
  const [showAdvanced, setShowAdvanced] = useState(Boolean(prefill?.brand || prefill?.niche || prefill?.repo));
  const [brandName, setBrandName] = useState(prefill?.brand || "");
  const [niche, setNiche] = useState(prefill?.niche || "");
  const [githubRepo, setGithubRepo] = useState(prefill?.repo || "");
  const [platform, setPlatform] = useState<"js_fallback" | "cloudflare_edge" | "wordpress" | "github_pr">(prefill?.repo ? "github_pr" : "js_fallback");
  const [wpUsername, setWpUsername] = useState("");
  const [wpAppPassword, setWpAppPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rootUrl, brandName, niche, githubRepo, automationMode, isAgencyHub, platform, wpUsername, wpAppPassword }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not connect site");
      window.location.assign(`/projects/${json.projectId}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); setSaving(false); }
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-xl mx-auto space-y-5">
        <header className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">10-Second Auto-Detect</span><h1 className="text-xl font-bold mt-0.5">Connect Any Website</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Cancel</Link>
        </header>
        <form onSubmit={handleSubmit} className="space-y-4">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <p className="text-xs text-slate-400">Paste any website or subpath URL. Brand, Niche, Language & Competitors auto-detect automatically!</p>
            <input required placeholder="https://your-site.com or https://.../s/apex-club" value={rootUrl} onChange={(e) => setRootUrl(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-3 text-sm outline-none focus:border-emerald-500" />
            <select value={automationMode} onChange={(e) => setAutomationMode(e.target.value as "safe_autopilot" | "copilot")} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500">
              <option value="safe_autopilot">Safe Auto-Pilot (Auto-fix meta/schema + Auto-drip on Hubs)</option>
              <option value="copilot">Co-Pilot (Approve every change before deploy)</option>
            </select>
            <button type="button" onClick={() => setIsAgencyHub(!isAgencyHub)} className="w-full flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 text-left">
              <div><div className="text-xs font-semibold text-slate-200">My Personal / Owned Site (Max Capacity Mode)</div><div className="text-xs text-slate-400">120-page crawl, 50% Pillar linking & Auto-Drip Publishing</div></div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${isAgencyHub ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-400"}`}>{isAgencyHub ? "ON" : "OFF"}</span>
            </button>
          </section>
          <button type="button" onClick={() => setShowAdvanced(!showAdvanced)} className="text-xs text-sky-400 underline">{showAdvanced ? "Hide Optional Overrides" : "Optional: Manual Brand / Niche / GitHub Repo / Bridge"}</button>
          {showAdvanced && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <input placeholder="Brand Name (optional)" value={brandName} onChange={(e) => setBrandName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" />
              <input placeholder="Business Niche (optional)" value={niche} onChange={(e) => setNiche(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" />
              <input placeholder="GitHub Repo for Auto-Publish (e.g. username/my-site)" value={githubRepo} onChange={(e) => setGithubRepo(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" />
              <select value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm">
                <option value="js_fallback">Universal Patch Mode (Vercel / Subpath / Wix)</option>
                <option value="github_pr">GitHub Auto-Publish Repo</option>
                <option value="cloudflare_edge">Cloudflare 16-Shard Edge Worker</option>
                <option value="wordpress">WordPress REST API</option>
              </select>
              {platform === "wordpress" && (<div className="space-y-2"><input placeholder="WordPress Username" value={wpUsername} onChange={(e) => setWpUsername(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" /><input type="password" placeholder="WordPress Application Password" value={wpAppPassword} onChange={(e) => setWpAppPassword(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" /></div>)}
            </section>
          )}
          {error && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{error}</div>}
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-3 text-sm transition">{saving ? "Auto-Detecting & Connecting..." : "Connect & Auto-Detect Site"}</button>
        </form>
      </div>
    </main>
  );
}
