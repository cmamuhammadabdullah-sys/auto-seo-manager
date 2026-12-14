"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
interface PendingChange { id: string; target_url: string; change_type: string; status: string; previous_state: Record<string, unknown>; new_state: Record<string, unknown>; }
interface BriefItem { id: string; target_url: string; change_type: string; rationale: string; proposed_payload: Record<string, unknown>; }
export function ApprovalPanel({ projectId, initialPending, contentBriefs, isWordPress }: { projectId: string; initialPending: PendingChange[]; contentBriefs: BriefItem[]; isWordPress: boolean; }) {
  const router = useRouter();
  const [pending, setPending] = useState<PendingChange[]>(initialPending);
  const [briefs, setBriefs] = useState<BriefItem[]>(contentBriefs);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  async function act(changeId: string, action: "approve" | "reject") {
    setBusyId(changeId); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/changes/${changeId}/${action}`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Action failed");
      setPending(pending.filter((p) => p.id !== changeId));
      setMsg(action === "approve" ? "Approved & deployed with rollback snapshot!" : "Change rejected.");
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusyId(null); }
  }
  async function generateDraft(recId: string) {
    setBusyId(recId); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/recommendations/${recId}/draft`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Draft failed");
      setBriefs(briefs.map((b) => (b.id === recId ? { ...b, proposed_payload: j.draft } : b)));
      setMsg("Full AEO/GEO HTML page generated!");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Draft failed"); } finally { setBusyId(null); }
  }
  async function pushToWp(recId: string, title: string, slug: string, htmlContent: string) {
    setBusyId(recId); setMsg(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/publish-wp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, slug, htmlContent, postType: "posts" }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "WP publish failed");
      setMsg(`Sent to WordPress as Draft (#${j.wpId})!`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "WP error"); } finally { setBusyId(null); }
  }
  async function copyHtml(id: string, html: string) { await navigator.clipboard.writeText(html); setCopiedId(id); setTimeout(() => setCopiedId(null), 2000); }
  return (
    <section className="rounded-2xl border border-amber-500/30 bg-slate-900/80 p-4 space-y-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-amber-300">Co-Pilot Approval Queue</h2><span className="text-xs text-slate-400">{pending.length} pending</span></div>
      {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
      {pending.length === 0 ? (<p className="text-xs text-slate-400">No pending technical/schema approvals right now.</p>) : (
        <div className="space-y-3">
          {pending.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-sky-300">{c.change_type}</span><span className="text-[11px] text-emerald-400 break-all">{c.target_url}</span></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-2"><div className="text-slate-400 font-semibold mb-1">Before (Snapshot)</div><pre className="whitespace-pre-wrap break-all text-slate-400 max-h-24 overflow-auto">{JSON.stringify(c.previous_state, null, 2)}</pre></div>
                <div className="rounded-lg bg-slate-900 border border-emerald-500/30 p-2"><div className="text-emerald-300 font-semibold mb-1">After (AI Upgrade)</div><pre className="whitespace-pre-wrap break-all text-slate-200 max-h-24 overflow-auto">{JSON.stringify(c.new_state, null, 2)}</pre></div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button type="button" disabled={busyId === c.id} onClick={() => act(c.id, "approve")} className="flex-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-1.5 text-xs">{busyId === c.id ? "Working..." : "Approve & Deploy"}</button>
                <button type="button" disabled={busyId === c.id} onClick={() => act(c.id, "reject")} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Reject</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {briefs.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="text-xs font-bold text-slate-200">AEO/GEO Article & Page Drafts</div>
          {briefs.map((b) => {
            const html = typeof b.proposed_payload?.fullHtmlDraft === "string" ? b.proposed_payload.fullHtmlDraft : null;
            const title = String(b.proposed_payload?.title || b.target_url);
            return (
              <div key={b.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                <div className="text-xs font-semibold text-emerald-300">{title}</div>
                <div className="text-[11px] text-slate-400">{b.rationale}</div>
                {!html ? (
                  <button type="button" disabled={busyId === b.id} onClick={() => generateDraft(b.id)} className="rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300">{busyId === b.id ? "Writing AEO/GEO HTML..." : "Generate Full Publishable HTML"}</button>
                ) : (
                  <div className="space-y-2">
                    <div className="rounded-lg bg-slate-900 border border-slate-800 p-2 max-h-36 overflow-auto text-[11px] text-slate-300 whitespace-pre-wrap">{html}</div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => copyHtml(b.id, html)} className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300">{copiedId === b.id ? "Copied HTML!" : "Copy Publishable HTML"}</button>
                      {isWordPress && <button type="button" disabled={busyId === b.id} onClick={() => pushToWp(b.id, title, b.target_url, html)} className="rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 px-3 py-1.5 text-xs font-semibold">Send to WP as Draft</button>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
