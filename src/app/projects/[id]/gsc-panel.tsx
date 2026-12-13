"use client";
import { useState } from "react";
import type { GscSummary } from "@/lib/seo/gsc-client";
export function GscPanel({ projectId, initialGsc, gscConfigured, errorHint }: { projectId: string; initialGsc: GscSummary | null; gscConfigured: boolean; errorHint?: string | null }) {
  const [gsc, setGsc] = useState<GscSummary | null>(initialGsc);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<string | null>(errorHint || null);
  async function syncNow() {
    setSyncing(true); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/gsc-sync`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Sync failed");
      setGsc(j.summary); setMsg("GSC live data synced!");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Sync error"); } finally { setSyncing(false); }
  }
  return (
    <section className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-sky-300">Google Search Console ($0 Live Feedback)</h2><p className="text-xs text-slate-400">{gsc ? `Connected: ${gsc.propertyUri}` : "Connect GSC for live clicks, impressions & pos #6-25 quick wins"}</p></div>
        {!gsc ? (
          <a href={`/api/gsc/connect?projectId=${projectId}`} className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold px-3.5 py-2 text-xs">Connect Search Console</a>
        ) : (
          <button type="button" onClick={syncNow} disabled={syncing} className="rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 font-semibold px-3.5 py-2 text-xs">{syncing ? "Syncing..." : "Sync GSC Now"}</button>
        )}
      </div>
      {!gscConfigured && !gsc && <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-400">Optional Setup: Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel to enable 1-click OAuth.</div>}
      {msg && <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-300">{msg}</div>}
      {gsc && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5"><div className="text-[11px] text-slate-400">28d Clicks</div><div className="text-base font-bold text-emerald-300">{gsc.totalClicks}</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5"><div className="text-[11px] text-slate-400">Impressions</div><div className="text-base font-bold">{gsc.totalImpressions}</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5"><div className="text-[11px] text-slate-400">Avg Pos</div><div className="text-base font-bold text-sky-300">{gsc.avgPosition}</div></div>
          </div>
          {gsc.strikingDistance.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-300">Striking-Distance Queries (Pos #6-25)</div>
              <div className="space-y-1">{gsc.strikingDistance.slice(0, 6).map((r, i) => (<div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs"><span className="text-slate-200 truncate">{r.query}</span><span className="shrink-0 text-emerald-400">Pos {r.position} • {r.impressions} imp</span></div>))}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
