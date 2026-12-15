"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function LifecyclePanel({ projectId, initialBrand, initialNiche, initialMode, initialHub, initialStatus, isOwner }: { projectId: string; initialBrand: string; initialNiche: string; initialMode: "safe_autopilot" | "copilot"; initialHub: boolean; initialStatus: string; isOwner: boolean; }) {
  const router = useRouter();
  const [brandName, setBrandName] = useState(initialBrand);
  const [niche, setNiche] = useState(initialNiche);
  const [automationMode, setAutomationMode] = useState(initialMode);
  const [isAgencyHub, setIsAgencyHub] = useState(initialHub);
  const [customDomain, setCustomDomain] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function saveEdits(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const res = await fetch(`/api/projects/${projectId}/lifecycle`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brandName, niche, automationMode, isAgencyHub }) });
    setBusy(false);
    if (res.ok) { setMsg("Site settings updated!"); router.refresh(); } else { setMsg("Update failed"); }
  }
  async function attachDomain() {
    if (!customDomain.trim()) return; setBusy(true); setMsg(null);
    const res = await fetch(`/api/projects/${projectId}/attach-domain`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customDomainUrl: customDomain }) });
    const j = await res.json(); setBusy(false);
    if (res.ok) { setMsg(j.repoUpdated ? `Domain switched to ${j.rootUrl} & GitHub sitemap/robots updated!` : `Domain updated to ${j.rootUrl}!`); setCustomDomain(""); router.refresh(); } else { setMsg(j.error || "Failed"); }
  }
  async function dripPublishNow() {
    setBusy(true); setMsg(null);
    const res = await fetch(`/api/projects/${projectId}/drip-publish`, { method: "POST" });
    const j = await res.json(); setBusy(false);
    if (res.ok) { setMsg(`Drip-Published ${j.slug}.html to GitHub & updated sitemap!`); router.refresh(); } else { setMsg(j.error || "Failed"); }
  }
  async function transferSite() {
    if (!buyerEmail) return; setBusy(true); setMsg(null);
    const res = await fetch(`/api/projects/${projectId}/lifecycle`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "transfer_buyer", buyerEmail }) });
    const j = await res.json(); setBusy(false);
    setMsg(res.ok ? `Transferred to ${j.transferredTo}!` : (j.error || "Transfer failed"));
  }
  async function detachSold() {
    if (!window.confirm("Wipe all stored credentials & detach this sold site?")) return;
    setBusy(true);
    const res = await fetch(`/api/projects/${projectId}/lifecycle`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "detach_sold" }) });
    setBusy(false);
    if (res.ok) { setMsg("Site detached & secrets wiped! Log sale in /brief CFO."); router.refresh(); }
  }
  async function deleteSite() {
    if (!window.confirm("Permanently delete this site and all logs?")) return;
    const res = await fetch(`/api/projects/${projectId}/lifecycle`, { method: "DELETE" });
    if (res.ok) window.location.assign("/");
  }
  return (
    <section className="rounded-2xl border border-rose-500/25 bg-slate-900/75 p-4 space-y-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-slate-100">Site Settings, Domain Attach & Flip</h2><span className="text-xs text-slate-400">Status: {initialStatus}</span></div>
      <form onSubmit={saveEdits} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Brand Name" className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" /><input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Niche" className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" /></div>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={automationMode} onChange={(e) => setAutomationMode(e.target.value as "safe_autopilot" | "copilot")} className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"><option value="safe_autopilot">Safe Auto-Pilot</option><option value="copilot">Co-Pilot</option></select>
          <button type="button" onClick={() => setIsAgencyHub(!isAgencyHub)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${isAgencyHub ? "border-amber-500/40 bg-amber-500/15 text-amber-300" : "border-slate-700 text-slate-400"}`}>Owned Hub: {isAgencyHub ? "ON" : "OFF"}</button>
        </div>
        <button type="submit" disabled={busy} className="w-full rounded-xl border border-slate-700 hover:bg-slate-800 py-2 text-xs font-semibold text-slate-200">Save Site Settings</button>
      </form>
      <div className="border-t border-slate-800 pt-3 space-y-2.5">
        <div className="text-xs font-bold text-emerald-300">Autonomous GitHub Drip & Custom Domain Switch</div>
        <button type="button" disabled={busy} onClick={dripPublishNow} className="w-full rounded-xl bg-emerald-500/15 border border-emerald-500/40 py-2 text-xs font-semibold text-emerald-300">Drip-Publish Next Silo Page to GitHub Now</button>
        <div className="flex gap-2"><input placeholder="Attach bought domain (https://mynewsite.com)" value={customDomain} onChange={(e) => setCustomDomain(e.target.value)} className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" /><button type="button" onClick={attachDomain} disabled={busy} className="rounded-xl bg-sky-500 text-slate-950 font-semibold px-3 py-2 text-xs">Attach Domain</button></div>
      </div>
      <div className="border-t border-slate-800 pt-3 space-y-2.5">
        <div className="text-xs font-bold text-amber-300">Selling / Flipping This Website?</div>
        <a href={`/api/projects/${projectId}/handover`} className="block text-center rounded-xl bg-sky-500/15 border border-sky-500/40 py-2 text-xs font-semibold text-sky-300">Download 1-Site Buyer Handover Pack (.json)</a>
        {isOwner && (<div className="flex gap-2"><input placeholder="Buyer email (from /owner)" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" /><button type="button" onClick={transferSite} disabled={busy} className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-300">Transfer</button></div>)}
        <div className="flex gap-2">
          <button type="button" onClick={detachSold} disabled={busy} className="flex-1 rounded-xl bg-amber-500/15 border border-amber-500/40 py-2 text-xs font-semibold text-amber-300">Detach & Wipe Keys (Sold)</button>
          <button type="button" onClick={deleteSite} disabled={busy} className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300">Delete</button>
        </div>
      </div>
      {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
    </section>
  );
}
