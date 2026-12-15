"use client";
import { useState } from "react";
import Link from "next/link";
interface Blueprint {
  id: string; focus_area: string; niche_name: string; opportunity_score: number; competition_level: string;
  monetization_model: string; estimated_rpm: string; suggested_domains: string[];
  flagship_homepage_spec: Record<string, unknown>; homepage_html: string | null;
  expansion_roadmap: Array<{ pageNumber?: number; title?: string; slug?: string; intent?: string }>;
}
export function NicheHunterClient({ initialBlueprints }: { initialBlueprints: Blueprint[] }) {
  const [items, setItems] = useState<Blueprint[]>(initialBlueprints);
  const [focus, setFocus] = useState("");
  const [hunting, setHunting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [launchedMap, setLaunchedMap] = useState<Record<string, { owner: string; repo: string; repoUrl: string; vercelImportUrl: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  async function safeJson(res: Response) { const t = await res.text(); try { return t ? JSON.parse(t) : {}; } catch { return { error: `HTTP ${res.status}` }; } }
  async function huntNow(e: React.FormEvent) {
    e.preventDefault(); setHunting(true); setMsg(null);
    try {
      const res = await fetch("/api/niche-hunter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ focusArea: focus }) });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Research failed");
      setItems([...(j.blueprints || []), ...items]);
      setMsg(`Found ${j.blueprints?.length ?? 0} non-duplicate niches + RDAP verified domains!`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setHunting(false); }
  }
  async function buildOrLaunch(id: string, action: "build_homepage" | "launch_site") {
    setBusyId(id); setMsg(null);
    try {
      const res = await fetch("/api/niche-hunter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, blueprintId: id }) });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Failed");
      setItems(items.map((x) => (x.id === id ? { ...x, homepage_html: j.html } : x)));
      if (j.launched) {
        setLaunchedMap({ ...launchedMap, [id]: j.launched });
        setMsg("Repo created with 9 multi-page AdSense-ready files! Tap Deploy Live below, then Connect to AutoSEO.");
      } else { setMsg("High-Design Flagship Homepage built cleanly!"); }
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyId(null); }
  }
  async function copyHtml(id: string, html: string) { await navigator.clipboard.writeText(html); setCopiedId(id); setTimeout(() => setCopiedId(null), 2000); }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-violet-400">RDAP + 100x Design System</span><h1 className="text-xl font-bold mt-0.5">Deep Niche Hunter</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Back to Dashboard</Link>
        </header>
        <form onSubmit={huntNow} className="rounded-2xl border border-violet-500/30 bg-slate-900/80 p-4 space-y-3">
          <p className="text-xs text-slate-300">Finds zero-duplicate Goldilocks niches, checks live RDAP domain availability under $10, and launches a 9-file multi-page site into GitHub automatically!</p>
          <input placeholder="Optional focus (e.g. Fitness, HVAC, Shopify, Finance)" value={focus} onChange={(e) => setFocus(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-violet-500" />
          <button type="submit" disabled={hunting} className="w-full rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold py-2.5 text-sm">{hunting ? "Checking Suggest + Live RDAP Domains..." : "Run Deep Niche Research ($0)"}</button>
          {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
        </form>
        <div className="space-y-4">
          {items.map((bp) => {
            const spec = bp.flagship_homepage_spec || {};
            const launched = launchedMap[bp.id];
            const repoParam = launched ? `&repo=${encodeURIComponent(`${launched.owner}/${launched.repo}`)}&url=${encodeURIComponent(`https://${launched.repo}.vercel.app`)}` : "";
            const connectHref = `/connect?niche=${encodeURIComponent(bp.niche_name)}&brand=${encodeURIComponent(bp.niche_name.split(" ")[0] || "Hub")}&hub=1${repoParam}`;
            return (
              <section key={bp.id} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-emerald-300">{bp.niche_name}</h2><span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-300">Score {bp.opportunity_score}/100 • {bp.estimated_rpm}</span></div>
                <div className="text-xs text-slate-400">Competition: <span className="text-slate-200">{bp.competition_level}</span> • Model: <span className="text-slate-200">{bp.monetization_model}</span></div>
                {Array.isArray(bp.suggested_domains) && bp.suggested_domains.length > 0 && (<div className="text-xs text-sky-300 space-y-0.5">{bp.suggested_domains.map((d, i) => (<div key={i}>{d}</div>))}</div>)}
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
                  <div className="font-semibold text-amber-300">Flagship Homepage: {String(spec.title || bp.niche_name)}</div>
                  <div className="text-slate-400">Hook: {String(spec.calculatorHook || "")}</div>
                  {Array.isArray(bp.expansion_roadmap) && bp.expansion_roadmap.length > 0 && (<div className="pt-1 text-[11px] text-slate-400">10-Page Silo: {bp.expansion_roadmap.slice(0, 5).map((r) => r.slug).join(" → ")} ...</div>)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busyId === bp.id} onClick={() => buildOrLaunch(bp.id, "launch_site")} className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3.5 py-2 text-xs">{busyId === bp.id ? "Building & Pushing Repo..." : "Auto-Create Full Site Repo (GitHub)"}</button>
                  <button type="button" disabled={busyId === bp.id} onClick={() => buildOrLaunch(bp.id, "build_homepage")} className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200">Build HTML Only</button>
                  {bp.homepage_html && <button type="button" onClick={() => copyHtml(bp.id, bp.homepage_html!)} className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-300">{copiedId === bp.id ? "Copied HTML!" : "Copy HTML"}</button>}
                  <Link href={connectHref} className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300">Connect to AutoSEO</Link>
                </div>
                {launched && (<div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs space-y-1.5"><div className="text-emerald-300 font-semibold">Repo Created: {launched.repoUrl}</div><div className="flex flex-wrap gap-2"><a href={launched.vercelImportUrl} target="_blank" className="inline-block rounded-lg bg-white text-slate-950 font-bold px-3 py-1.5 text-xs">1-Tap Deploy Free on Vercel</a><Link href={connectHref} className="inline-block rounded-lg bg-emerald-500 text-slate-950 font-bold px-3 py-1.5 text-xs">Auto-Connect Repo to AutoSEO</Link></div></div>)}
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
