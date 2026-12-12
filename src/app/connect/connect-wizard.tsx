"use client";
import { useState } from "react";
import Link from "next/link";
export function ConnectWizard() {
  const [brandName, setBrandName] = useState("");
  const [rootUrl, setRootUrl] = useState("");
  const [niche, setNiche] = useState("");
  const [targetLocations, setTargetLocations] = useState("United States, United Kingdom");
  const [primaryLanguages, setPrimaryLanguages] = useState("en");
  const [competitors, setCompetitors] = useState("");
  const [brandStory, setBrandStory] = useState("");
  const [automationMode, setAutomationMode] = useState<"safe_autopilot" | "copilot">("safe_autopilot");
  const [isAgencyHub, setIsAgencyHub] = useState(false);
  const [platform, setPlatform] = useState<"cloudflare_edge" | "wordpress" | "shopify" | "github_pr" | "js_fallback">("cloudflare_edge");
  const [wpUsername, setWpUsername] = useState("");
  const [wpAppPassword, setWpAppPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brandName, rootUrl, niche, targetLocations, primaryLanguages, competitors, brandStory, automationMode, isAgencyHub, platform, wpUsername, wpAppPassword }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not connect site");
      window.location.assign(`/projects/${json.projectId}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); setSaving(false); }
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-2xl mx-auto space-y-5">
        <header className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">2-Minute Onboarding</span><h1 className="text-xl font-bold mt-0.5">Connect Website</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Cancel</Link>
        </header>
        <form onSubmit={handleSubmit} className="space-y-5">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-sm font-bold text-emerald-300">1. Website & Niche</h2>
            <input required placeholder="Brand Name (e.g. Apex Plumbing)" value={brandName} onChange={(e) => setBrandName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <input required placeholder="Website URL (e.g. https://example.com)" value={rootUrl} onChange={(e) => setRootUrl(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <input required placeholder="Business Niche (e.g. Emergency Plumber / SaaS)" value={niche} onChange={(e) => setNiche(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <button type="button" onClick={() => setIsAgencyHub(!isAgencyHub)} className="w-full flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 text-left">
              <div><div className="text-xs font-semibold text-slate-200">Owned Niche Hub (Daily R&D Scout)</div><div className="text-xs text-slate-400">Turn ON if you own this site and want 1 daily tool blueprint</div></div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${isAgencyHub ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-400"}`}>{isAgencyHub ? "ON" : "OFF"}</span>
            </button>
          </section>
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-sm font-bold text-emerald-300">2. Market, Competitors & E-E-A-T</h2>
            <input placeholder="Target Countries / Cities (comma separated)" value={targetLocations} onChange={(e) => setTargetLocations(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <input placeholder="Languages (e.g. en, es)" value={primaryLanguages} onChange={(e) => setPrimaryLanguages(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <input placeholder="Top 3 Competitors (comma separated domains)" value={competitors} onChange={(e) => setCompetitors(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
            <textarea rows={3} placeholder="Brand Story & Proof (years in business, unique advantages, key services — keeps AI non-spammy!)" value={brandStory} onChange={(e) => setBrandStory(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500" />
          </section>
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-sm font-bold text-emerald-300">3. Mode & Connection Bridge</h2>
            <select value={automationMode} onChange={(e) => setAutomationMode(e.target.value as "safe_autopilot" | "copilot")} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500">
              <option value="safe_autopilot">Safe Auto-Pilot (Auto-fix meta/schema + Queue articles)</option>
              <option value="copilot">Co-Pilot (Approve every change before deploy)</option>
            </select>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500">
              <option value="cloudflare_edge">Cloudflare 16-Shard Edge Injector (Recommended Custom/Next/Webflow)</option>
              <option value="wordpress">WordPress REST API (App Password)</option>
              <option value="shopify">Shopify Admin API</option>
              <option value="github_pr">GitHub Pull Request</option>
              <option value="js_fallback">Universal Patch / Script Mode (Wix/Squarespace/Audit First)</option>
            </select>
            {platform === "wordpress" && (<div className="space-y-2 pt-1"><input placeholder="WordPress Username (optional now)" value={wpUsername} onChange={(e) => setWpUsername(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" /><input type="password" placeholder="WordPress Application Password (encrypted AES-256)" value={wpAppPassword} onChange={(e) => setWpAppPassword(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm" /></div>)}
          </section>
          {error && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{error}</div>}
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-3 text-sm transition">{saving ? "Encrypting & Connecting..." : "Connect Website & Create Workspace"}</button>
        </form>
      </div>
    </main>
  );
}
