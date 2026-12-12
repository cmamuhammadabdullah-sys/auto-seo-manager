interface CrawledPageItem { id: string; url: string; title: string | null; http_status: number | null; word_count: number | null; click_depth: number | null; inbound_links_count: number | null; outbound_links_count: number | null; internal_link_rank: number | null; page_intent: string; issues: string[]; }
export function CrawlPagesPanel({ pages }: { pages: CrawledPageItem[] }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-slate-100">Crawled Pages & Internal Link Graph</h2><span className="text-xs text-slate-400">{pages.length} URLs</span></div>
      {pages.length === 0 ? (<p className="text-xs text-slate-400">Run the Deep SEO Loop above to populate LinkRank, Click Depth, and page issues.</p>) : (
        <div className="space-y-2.5">
          {pages.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-emerald-300 break-all">{p.url}</div>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">{p.page_intent}</span>
              </div>
              <div className="text-xs text-slate-300">{p.title || "Missing Title"}</div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                <span>HTTP {p.http_status ?? "?"}</span>
                <span>Words: {p.word_count ?? 0}</span>
                <span>Depth: {p.click_depth === 99 ? "Orphan" : p.click_depth ?? "?"}</span>
                <span>In/Out: {p.inbound_links_count ?? 0}/{p.outbound_links_count ?? 0}</span>
                <span>LinkRank: {Number(p.internal_link_rank ?? 0).toFixed(3)}</span>
              </div>
              {Array.isArray(p.issues) && p.issues.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {p.issues.map((iss, idx) => (<span key={idx} className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] text-amber-300">{iss}</span>))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
