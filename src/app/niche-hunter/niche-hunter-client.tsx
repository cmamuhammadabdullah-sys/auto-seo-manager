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
  const [msg, setMsg] = useState<string | null>(null);
  async function safeJson(res: Response) { const t = await res.text(); try { return t ? JSON.parse(t) : {}; } catch { return { error: `HTTP ${res.status}` }; } }
  async function huntNow(e: React.FormEvent) {
    e.preventDefault(); setHunting(true); setMsg(null);
    try {
      const res = await fetch("/api/niche-hunter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ focusArea: focus }) });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Research failed");
      setItems([...(j.blueprints || []), ...items]);
      setMsg(`Discovered ${j.blueprints?.length ?? 0} Goldilocks niches (${j.modelUsed})!`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setHunting(false); }
  }
  async function buildHomepage(id: string) {
    setBusyId(id); setMsg(null);
    try {
      const res = await fetch("/api/niche-hunter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "build_homepage", blueprintId: id }) });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Build failed");
      setItems(items.map((x) => (x.id === id ? { ...x, homepage_html: j.html } : x)));
      setMsg("1-Page Flagship Tool Homepage built & AdSense-ready!");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyId(null); }
  }
  async function copyHtml(id: string, html: string) { await navigator.clipboard.writeText(html); setCopiedId(id); setTimeout(() => setCopiedId(null), 2000); }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-violet-400">Goldilocks Niche R&D</span><h1 className="text-xl font-bold mt-0.5">Deep Niche Hunter</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Back to Dashboard</Link>
        </header>
        <form onSubmit={huntNow} className="rounded-2xl border border-violet-500/30 bg-slate-900/80 p-4 space-y-3">
          <p className="text-xs text-slate-300">Enter an interest (or leave blank for best global high-RPM micro-niches). AI checks Google Suggest demand and outputs Top 3 Goldilocks niches + 10-page roadmaps!</p>
          <input placeholder="Optional focus (e.g. Fitness, HVAC, Shopify, AI Tools, Finance)" value={focus} onChange={(e) => setFocus(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm outline-none focus:border-violet-500" />
          <button type="submit" disabled={hunting} className="w-full rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold py-2.5 text-sm">{hunting ? "Running Deep Suggest & RPM Research..." : "Run Deep Niche Research ($0)"}</button>
          {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
        </form>
        <div className="space-y-4">
          {items.map((bp) => {
            const spec = bp.flagship_homepage_spec || {};
            const connectHref = `/connect?niche=${encodeURIComponent(bp.niche_name)}&brand=${encodeURIComponent(bp.niche_name.split(" ")[0] || "Hub")}&hub=1`;
            return (
              <section key={bp.id} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-emerald-300">{bp.niche_name}</h2><span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-300">Score {bp.opportunity_score}/100 • {bp.estimated_rpm}</span></div>
                <div className="text-xs text-slate-400">Competition: <span className="text-slate-200">{bp.competition_level}</span> • Model: <span className="text-slate-200">{bp.monetization_model}</span></div>
                {Array.isArray(bp.suggested_domains) && bp.suggested_domains.length > 0 && (<div className="text-xs text-sky-300">Domain Ideas: {bp.suggested_domains.join(" • ")}</div>)}
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
                  <div className="font-semibold text-amber-300">Flagship 1-Page Homepage: {String(spec.title || bp.niche_name)}</div>
                  <div className="text-slate-400">Hook: {String(spec.calculatorHook || "")}</div>
                  {Array.isArray(bp.expansion_roadmap) && bp.expansion_roadmap.length > 0 && (<div className="pt-1 text-[11px] text-slate-400">10-Page Silo Plan: {bp.expansion_roadmap.slice(0, 5).map((r) => r.slug).join(" → ")} ...</div>)}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!bp.homepage_html ? (
                    <button type="button" disabled={busyId === bp.id} onClick={() => buildHomepage(bp.id)} className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3.5 py-2 text-xs">{busyId === bp.id ? "Building 1-Page Site..." : "Build 1-Page Flagship Homepage"}</button>
                  ) : (
                    <button type="button" onClick={() => copyHtml(bp.id, bp.homepage_html!)} className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold px-3.5 py-2 text-xs">{copiedId === bp.id ? "Copied Homepage HTML!" : "Copy 1-Page Homepage HTML+JS"}</button>
                  )}
                  <Link href={connectHref} className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-300">Connect to AutoSEO</Link>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
