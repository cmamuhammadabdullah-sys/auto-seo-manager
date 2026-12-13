"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
interface ToolIdea {
  id: string; target_keyword: string; proposed_title: string; proposed_slug: string; unique_value_hook: string;
  monetization_strategy: Record<string, unknown>; math_formula_spec: Record<string, unknown>;
  internal_link_targets: Array<{ url: string; title?: string }>; ready_to_use_build_prompt: string; max_similarity_score: number | null; status: string;
}
export function ToolScoutPanel({ projectId, initialIdeas }: { projectId: string; initialIdeas: ToolIdea[] }) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<ToolIdea[]>(initialIdeas);
  const [scouting, setScouting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function safeJson(res: Response) { const txt = await res.text(); try { return txt ? JSON.parse(txt) : {}; } catch { return { error: `Server returned HTTP ${res.status}` }; } }
  async function scoutNow() {
    setScouting(true); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/tool-ideas`, { method: "POST" });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Scout failed");
      setIdeas([j.idea, ...ideas]);
      setMsg(`New high-RPM tool blueprint scouted (${j.modelUsed})!`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setScouting(false); }
  }
  async function buildHtml(ideaId: string) {
    setBusyId(ideaId); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/tool-ideas/${ideaId}/build-html`, { method: "POST" });
      const j = await safeJson(res);
      if (!res.ok) throw new Error(j.error || "Build failed");
      setIdeas(ideas.map((i) => (i.id === ideaId ? { ...i, math_formula_spec: { ...i.math_formula_spec, builtHtml: j.builtHtml } } : i)));
      setMsg("Interactive HTML+JS tool built cleanly!");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyId(null); }
  }
  async function updateStatus(ideaId: string, status: "built" | "skipped") {
    setBusyId(ideaId); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/tool-ideas/${ideaId}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      if (!res.ok) throw new Error("Update failed");
      setIdeas(ideas.map((i) => (i.id === ideaId ? { ...i, status } : i)));
      if (status === "built") { setMsg("Marked as Built! Internal links queued & scan triggered."); router.refresh(); }
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyId(null); }
  }
  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text); setCopiedKey(key); setTimeout(() => setCopiedKey(null), 2000);
  }
  return (
    <section className="rounded-2xl border border-violet-500/30 bg-slate-900/80 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-violet-300">R&D Micro-Tool & Asset Factory</h2><p className="text-xs text-slate-400">High-RPM, non-cannibalizing interactive assets (Mon/Wed/Fri + On-Demand)</p></div>
        <button type="button" onClick={scoutNow} disabled={scouting} className="rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-slate-950 font-semibold px-3.5 py-2 text-xs">{scouting ? "Scouting..." : "Scout High-RPM Tool Now"}</button>
      </div>
      {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
      {ideas.length === 0 ? (<p className="text-xs text-slate-400">Tap Scout High-RPM Tool Now to discover a winning interactive calculator/tool idea for this niche.</p>) : (
        <div className="space-y-3">
          {ideas.map((idea) => {
            const builtHtml = typeof idea.math_formula_spec?.builtHtml === "string" ? idea.math_formula_spec.builtHtml : null;
            const rpm = String(idea.monetization_strategy?.estimatedRpmTier || "High Commercial");
            return (
              <div key={idea.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-emerald-300">{idea.proposed_title}</span><span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{idea.status} • {rpm}</span></div>
                <div className="text-[11px] text-sky-300">KW: {idea.target_keyword} • /{idea.proposed_slug} • Similarity: {Number(idea.max_similarity_score ?? 0).toFixed(2)}</div>
                <p className="text-xs text-slate-300"><span className="font-semibold text-amber-300">Winning Hook: </span>{idea.unique_value_hook}</p>
                <div className="flex flex-wrap gap-2">
                  {!builtHtml ? (
                    <button type="button" disabled={busyId === idea.id} onClick={() => buildHtml(idea.id)} className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-1.5 text-xs">{busyId === idea.id ? "Building HTML+JS..." : "Build Full HTML+JS Tool"}</button>
                  ) : (
                    <button type="button" onClick={() => copyText(`html-${idea.id}`, builtHtml)} className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold px-3 py-1.5 text-xs">{copiedKey === `html-${idea.id}` ? "Copied Tool HTML!" : "Copy Tool HTML+JS"}</button>
                  )}
                  <button type="button" onClick={() => copyText(`prm-${idea.id}`, idea.ready_to_use_build_prompt)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200">{copiedKey === `prm-${idea.id}` ? "Copied Prompt!" : "Copy AI Prompt"}</button>
                  {idea.status === "pending" && (<>
                    <button type="button" disabled={busyId === idea.id} onClick={() => updateStatus(idea.id, "built")} className="rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs text-sky-300">Mark as Built</button>
                    <button type="button" disabled={busyId === idea.id} onClick={() => updateStatus(idea.id, "skipped")} className="rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400">Skip</button>
                  </>)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
