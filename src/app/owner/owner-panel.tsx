"use client";
import { useState } from "react";
import Link from "next/link";
import type { SystemSettings } from "@/lib/system-settings";
interface Stats { projects: number; pages: number; runs: number; changes: number; }
function ToggleRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="w-full flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-left hover:border-slate-700 transition">
      <div><div className="text-sm font-semibold text-slate-100">{label}</div><div className="text-xs text-slate-400 mt-0.5">{hint}</div></div>
      <div className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${checked ? "bg-emerald-500" : "bg-slate-700"}`}><div className={`w-5 h-5 rounded-full bg-white transition transform ${checked ? "translate-x-5" : "translate-x-0"}`} /></div>
    </button>
  );
}
export function OwnerPanel({ initialSettings, stats }: { initialSettings: SystemSettings; stats: Stats }) {
  const [settings, setSettings] = useState(initialSettings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [clientEmail, setClientEmail] = useState("");
  const [clientPass, setClientPass] = useState("");
  const [clientName, setClientName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);
  async function saveFlags(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setMsg(null);
    try {
      const res = await fetch("/api/owner/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      setSettings(json.settings);
      setMsg("Control flags updated live!");
    } catch (err) { setMsg(err instanceof Error ? err.message : "Error saving"); } finally { setSaving(false); }
  }
  async function inviteClient(e: React.FormEvent) {
    e.preventDefault(); setInviting(true); setInviteMsg(null);
    try {
      const res = await fetch("/api/owner/invite-client", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: clientEmail, password: clientPass, fullName: clientName }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Invite failed");
      setInviteMsg(`Client created: ${json.email}`); setClientEmail(""); setClientPass(""); setClientName("");
    } catch (err) { setInviteMsg(err instanceof Error ? err.message : "Error inviting"); } finally { setInviting(false); }
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-12">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">Owner Mission Control</span><h1 className="text-xl font-bold mt-0.5">/owner Control Panel</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">Back to Dashboard</Link>
        </header>
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Client Sites</div><div className="text-2xl font-bold mt-1">{stats.projects}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Crawled Pages</div><div className="text-2xl font-bold mt-1">{stats.pages}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">SEO Runs</div><div className="text-2xl font-bold mt-1">{stats.runs}</div></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"><div className="text-xs text-slate-400">Changes Logged</div><div className="text-2xl font-bold mt-1">{stats.changes}</div></div>
        </section>
        <form onSubmit={saveFlags} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div><h2 className="text-base font-bold">Commercialization & Quota Switches</h2><p className="text-xs text-slate-400">Keep all 4 OFF for Private Agency Mode. Flip ON anytime to launch Public SaaS.</p></div>
          <div><label className="block text-xs font-medium text-slate-300 mb-1">Agency Brand Name</label><input type="text" value={settings.agency_brand_name} onChange={(e) => setSettings({ ...settings, agency_brand_name: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm outline-none focus:border-emerald-500" /></div>
          <div className="space-y-2.5">
            <ToggleRow label="Public SaaS Signup" hint="Unlocks /signup & /pricing for strangers" checked={settings.public_signup_enabled} onChange={(v) => setSettings({ ...settings, public_signup_enabled: v })} />
            <ToggleRow label="Enforce Tier Limits" hint="Applies page & MAX_HEADLESS_PAGES=20 caps" checked={settings.enforce_tier_limits} onChange={(v) => setSettings({ ...settings, enforce_tier_limits: v })} />
            <ToggleRow label="Require BYOK on Free Tier" hint="Asks free users for their own Gemini API key" checked={settings.require_byok_for_free} onChange={(v) => setSettings({ ...settings, require_byok_for_free: v })} />
            <ToggleRow label="Billing Gate Active" hint="Requires active paid plan for Pro automation" checked={settings.billing_gate_active} onChange={(v) => setSettings({ ...settings, billing_gate_active: v })} />
          </div>
          {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 text-sm transition">{saving ? "Saving..." : "Save Control Switches"}</button>
        </form>
        <form onSubmit={inviteClient} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
          <div><h2 className="text-base font-bold">Create Private Client Account</h2><p className="text-xs text-slate-400">Onboard paying agency clients while public signup stays locked.</p></div>
          <input type="text" placeholder="Client Brand / Name" value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm outline-none focus:border-emerald-500" />
          <input type="email" required placeholder="client@company.com" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm outline-none focus:border-emerald-500" />
          <input type="password" required minLength={8} placeholder="Temporary password (min 8 chars)" value={clientPass} onChange={(e) => setClientPass(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-sm outline-none focus:border-emerald-500" />
          {inviteMsg && <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-300">{inviteMsg}</div>}
          <button type="submit" disabled={inviting} className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-semibold py-2.5 text-sm transition">{inviting ? "Creating..." : "Create Client Login"}</button>
        </form>
        <section className="rounded-2xl border border-sky-500/30 bg-slate-900/70 p-5 space-y-2.5">
          <h2 className="text-base font-bold text-sky-300">Sovereign Cloud Portability & Backup</h2>
          <p className="text-xs text-slate-400">Download your entire platform brain (encrypted credentials stay safe). Move to any Pakistani VPS anytime using Dockerfile + SOVEREIGN_MIGRATION.md.</p>
          <a href="/api/owner/export-backup" className="inline-block rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold px-4 py-2 text-xs">Download Full Sovereign Backup (.json)</a>
        </section>
      </div>
    </main>
  );
}
