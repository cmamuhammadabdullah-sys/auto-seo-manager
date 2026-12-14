"use client";
import { useState } from "react";
import type { AdSenseAuditReport } from "@/lib/seo/adsense-audit";
export function AdSensePanel({ projectId, initialPubId, initialStatus, audit }: { projectId: string; initialPubId: string | null; initialStatus: string; audit: AdSenseAuditReport; }) {
  const [pubId, setPubId] = useState(initialPubId || "");
  const [status, setStatus] = useState(initialStatus || "not_applied");
  const [saving, setSaving] = useState(false);
  const [trustHtml, setTrustHtml] = useState<{ type: string; html: string } | null>(null);
  const [busyTrust, setBusyTrust] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function saveAdSense(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/adsense`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adsensePubId: pubId, adsenseStatus: status }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Save failed");
      setMsg(j.edgeSynced ? "AdSense saved & /ads.txt + <head> synced to Edge Worker!" : "AdSense settings saved!");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setSaving(false); }
  }
  async function generateTrust(pageType: string) {
    setBusyTrust(pageType); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/adsense`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate_trust_pages", pageType }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      setTrustHtml({ type: pageType, html: j.html });
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyTrust(null); }
  }
  const cleanPub = pubId.trim().replace(/^ca-/i, "");
  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-emerald-300">Google AdSense Pre & Post-Approval Engine</h2><p className="text-xs text-slate-400">6-Gate Compliance Score: {audit.score}% • {audit.readyToApply ? "Ready to Apply!" : "Complete missing gates below first"}</p></div>
        <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200">{status}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {audit.gates.map((g) => (<div key={g.key} className={`rounded-xl border p-2.5 text-xs ${g.passed ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}`}><div className="font-semibold text-slate-200">{g.passed ? "PASS" : "TODO"} • {g.label}</div><div className="text-[11px] text-slate-400 mt-0.5">{g.detail}</div></div>))}
      </div>
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-300">1-Click Trust & Legal Pages Generator (AdSense & GDPR Compliant)</div>
        <div className="flex flex-wrap gap-2">
          {["privacy-policy", "about", "contact", "terms"].map((t) => (<button key={t} type="button" disabled={busyTrust === t} onClick={() => generateTrust(t)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200">{busyTrust === t ? "Generating..." : `Generate /${t}`}</button>))}
        </div>
        {trustHtml && (<div className="space-y-1.5"><pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 max-h-36 overflow-auto text-[11px] text-slate-300 whitespace-pre-wrap">{trustHtml.html}</pre><button type="button" onClick={() => navigator.clipboard.writeText(trustHtml.html)} className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-xs text-emerald-300">Copy /{trustHtml.type} HTML</button></div>)}
      </div>
      <form onSubmit={saveAdSense} className="space-y-2.5 border-t border-slate-800 pt-3">
        <div className="text-xs font-bold text-slate-200">Post-Approval AdSense & Zero-CLS Setup</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input placeholder="Publisher ID (e.g. pub-1234567890123456)" value={pubId} onChange={(e) => setPubId(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"><option value="not_applied">Not Applied</option><option value="pending_review">Pending Review</option><option value="approved">Approved (Live Ads)</option></select>
        </div>
        {cleanPub && (<div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-1"><div><span className="text-emerald-400 font-semibold">/ads.txt line:</span> google.com, {cleanPub}, DIRECT, f08c47fec0942fa0</div><div><span className="text-sky-400 font-semibold">Zero-CLS Container:</span> Wrap ads in &lt;div style="min-height:280px"&gt; outside calculator buttons + enable Google CMP (EEA/UK).</div></div>)}
        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
        <button type="submit" disabled={saving} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-xs">{saving ? "Saving..." : "Save AdSense & Sync Edge /ads.txt"}</button>
      </form>
    </section>
  );
}
