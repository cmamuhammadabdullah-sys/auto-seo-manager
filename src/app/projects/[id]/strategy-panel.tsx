interface RecItem { id: string; target_url: string; change_type: string; risk_level: string; impact_score: number | null; effort_score: number | null; rationale: string; proposed_payload: Record<string, unknown>; }
interface Props { recommendations: RecItem[]; summary: Record<string, unknown> | null; }
export function StrategyPanel({ recommendations, summary }: Props) {
  const kws = Array.isArray(summary?.keywordOpportunities) ? (summary.keywordOpportunities as Array<{ keyword: string; intent: string; priority: string }>) : [];
  const citations = Array.isArray(summary?.offPageCitations) ? (summary.offPageCitations as string[]) : [];
  const llms = typeof summary?.llmsTxtSnippet === "string" ? summary.llmsTxtSnippet : null;
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-emerald-300">AI Strategy, E-E-A-T & QA Plan</h2><span className="text-xs text-slate-400">{recommendations.length} QA tasks</span></div>
      {kws.length > 0 && (<div className="space-y-1.5"><div className="text-xs font-semibold text-slate-300">Top Keyword Opportunities</div><div className="flex flex-wrap gap-1.5">{kws.slice(0, 8).map((k, i) => (<span key={i} className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1 text-[11px] text-slate-200">{k.keyword} <span className="text-emerald-400">({k.priority})</span></span>))}</div></div>)}
      {recommendations.length === 0 ? (<p className="text-xs text-slate-400">Run the 5-Department SEO Loop to generate QA-scored fixes & E-E-A-T briefs.</p>) : (
        <div className="space-y-2.5">
          {recommendations.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-300">{r.change_type} • Impact {r.impact_score ?? 8}/10</span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{r.risk_level}</span>
              </div>
              <div className="text-[11px] text-emerald-400 break-all">{r.target_url}</div>
              <p className="text-xs text-slate-300">{r.rationale}</p>
              {typeof r.proposed_payload?.proposedTitle === "string" && <div className="text-[11px] text-slate-400">New Title: <span className="text-slate-200">{r.proposed_payload.proposedTitle}</span></div>}
              {typeof r.proposed_payload?.geoAnswerBlock === "string" && <div className="text-[11px] text-slate-400">GEO Answer: <span className="text-slate-200">{r.proposed_payload.geoAnswerBlock}</span></div>}
            </div>
          ))}
        </div>
      )}
      {citations.length > 0 && (<div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1"><div className="text-xs font-semibold text-amber-300">Off-Page Citation & Digital PR Targets</div><ul className="list-disc list-inside text-xs text-slate-300 space-y-0.5">{citations.map((c, idx) => (<li key={idx}>{c}</li>))}</ul></div>)}
      {llms && (<div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1"><div className="text-xs font-semibold text-slate-300">Suggested /llms.txt</div><pre className="text-[11px] text-emerald-300 whitespace-pre-wrap">{llms}</pre></div>)}
    </section>
  );
}
