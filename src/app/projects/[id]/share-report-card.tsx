"use client";
import { useState } from "react";
import Link from "next/link";
export function ShareReportCard({ projectId, initialToken }: { projectId: string; initialToken: string }) {
  const [token, setToken] = useState(initialToken);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const path = `/report/${token}`;
  async function copyFullLink() {
    const full = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function rotateToken() {
    setRotating(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/rotate-share-token`, { method: "POST" });
      const j = await res.json();
      if (res.ok && j.reportShareToken) setToken(j.reportShareToken);
    } finally { setRotating(false); }
  }
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
      <div className="text-xs font-semibold text-slate-300">Public Client Report Link (Shareable Without Login)</div>
      <div className="break-all rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-emerald-400">{path}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copyFullLink} className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-1.5 text-xs">{copied ? "Copied Full Link!" : "Copy Client Link"}</button>
        <Link href={path} target="_blank" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-200">Preview Report</Link>
        <button type="button" disabled={rotating} onClick={rotateToken} className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">{rotating ? "Revoking..." : "Revoke & New Link"}</button>
      </div>
    </section>
  );
}
