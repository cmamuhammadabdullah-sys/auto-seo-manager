"use client";
import { useState } from "react";
import { PlatformType } from "@/lib/connectors/types";
interface ChangeItem { id: string; target_url: string; change_type: string; status: string; new_state: Record<string, unknown>; applied_at: string | null; }
interface Props { projectId: string; rootUrl: string; initialPlatform: PlatformType; initialConfig: Record<string, unknown>; initialVerified: boolean; initialHealth: string; initialChanges: ChangeItem[]; }
export function BridgePanel({ projectId, rootUrl, initialPlatform, initialConfig, initialVerified, initialHealth, initialChanges }: Props) {
  const [platform, setPlatform] = useState<PlatformType>(initialPlatform);
  const [edgeEndpoint, setEdgeEndpoint] = useState(String(initialConfig.edgeEndpoint || rootUrl));
  const [signingSecret, setSigningSecret] = useState("");
  const [wpSiteUrl, setWpSiteUrl] = useState(String(initialConfig.siteUrl || rootUrl));
  const [wpUsername, setWpUsername] = useState("");
  const [wpAppPassword, setWpAppPassword] = useState("");
  const [healthMsg, setHealthMsg] = useState(`${initialVerified ? "Verified" : "Pending"} (${initialHealth})`);
  const [checking, setChecking] = useState(false);
  const [testTitle, setTestTitle] = useState("");
  const [testDesc, setTestDesc] = useState("");
  const [applying, setApplying] = useState(false);
  const [changes, setChanges] = useState<ChangeItem[]>(initialChanges);
  const [feedback, setFeedback] = useState<string | null>(null);
  async function saveAndVerify(e: React.FormEvent) {
    e.preventDefault(); setChecking(true); setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/connection`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform, edgeEndpoint, signingSecret, wpSiteUrl, wpUsername, wpAppPassword }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Check failed");
      setHealthMsg(`${json.health.healthy ? "Verified" : "Error"}: ${json.health.message}`);
      setFeedback(json.health.message);
    } catch (err) { setFeedback(err instanceof Error ? err.message : "Failed"); } finally { setChecking(false); }
  }
  async function runTestApply(e: React.FormEvent) {
    e.preventDefault(); setApplying(true); setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/test-apply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUrl: rootUrl, title: testTitle, metaDescription: testDesc }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Apply failed");
      setChanges([json.change, ...changes]); setTestTitle(""); setTestDesc("");
      setFeedback("Applied with rollback snapshot saved!");
    } catch (err) { setFeedback(err instanceof Error ? err.message : "Apply error"); } finally { setApplying(false); }
  }
  async function handleRollback(changeId: string) {
    setFeedback(null);
    const res = await fetch(`/api/projects/${projectId}/changes/${changeId}/rollback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "1-click owner rollback" }) });
    const json = await res.json();
    if (res.ok) {
      setChanges(changes.map((c) => (c.id === changeId ? { ...c, status: "rolled_back" } : c)));
      setFeedback("Rolled back cleanly to previous snapshot!");
    } else { setFeedback(json.error || "Rollback failed"); }
  }
  return (
    <div className="space-y-5">
      <form onSubmit={saveAndVerify} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-emerald-300">Connection Bridge & Health Check</h2><span className="text-xs text-slate-400">{healthMsg}</span></div>
        <select value={platform} onChange={(e) => setPlatform(e.target.value as PlatformType)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm">
          <option value="cloudflare_edge">Cloudflare 16-Shard Edge Worker</option>
          <option value="wordpress">WordPress REST API</option>
          <option value="js_fallback">Universal Patch Mode (Vercel / Wix / No-DNS)</option>
        </select>
        {platform === "cloudflare_edge" && (<div className="space-y-2"><input placeholder="Worker Endpoint URL (e.g. https://yourdomain.com)" value={edgeEndpoint} onChange={(e) => setEdgeEndpoint(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" /><input type="password" placeholder="AUTOSEO_SECRET (from Cloudflare Worker env)" value={signingSecret} onChange={(e) => setSigningSecret(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" /><a href="/autoseo-worker.js" target="_blank" className="inline-block text-xs text-sky-400 underline">View / Copy 16-Shard Worker Code (/autoseo-worker.js)</a></div>)}
        {platform === "wordpress" && (<div className="space-y-2"><input placeholder="WordPress URL" value={wpSiteUrl} onChange={(e) => setWpSiteUrl(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" /><input placeholder="WP Username" value={wpUsername} onChange={(e) => setWpUsername(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" /><input type="password" placeholder="WP Application Password" value={wpAppPassword} onChange={(e) => setWpAppPassword(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" /></div>)}
        {platform === "js_fallback" && (<div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300">Universal Patch API live at: <span className="text-emerald-400 break-all">/api/public/patch/{projectId}</span></div>)}
        <button type="submit" disabled={checking} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-sm">{checking ? "Testing Bridge..." : "Save & Test Connection"}</button>
      </form>
      <form onSubmit={runTestApply} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-100">Test Snapshot, Apply & 1-Click Rollback</h2>
        <input placeholder="Test Meta Title (optional)" value={testTitle} onChange={(e) => setTestTitle(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" />
        <input placeholder="Test Meta Description (optional)" value={testDesc} onChange={(e) => setTestDesc(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm" />
        <button type="submit" disabled={applying} className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-semibold py-2 text-sm">{applying ? "Applying..." : "Apply Test Patch & Save Rollback Snapshot"}</button>
        {feedback && <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-300">{feedback}</div>}
      </form>
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="text-sm font-bold">Change Log & 1-Click Rollback History</h2>
        {changes.length === 0 ? (<p className="text-xs text-slate-400">No changes applied yet.</p>) : changes.map((c) => (
          <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-wrap items-center justify-between gap-2">
            <div><div className="text-xs font-semibold text-slate-200">{c.change_type} • {c.status}</div><div className="text-[11px] text-slate-400 break-all">{c.target_url}</div></div>
            {c.status === "applied" && <button type="button" onClick={() => handleRollback(c.id)} className="rounded-lg bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-300">1-Click Undo</button>}
          </div>
        ))}
      </section>
    </div>
  );
}
