"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
interface RunRecord { id: string; status: string; current_department: string | null; progress_pct: number; error_message?: string | null; }
interface StepRecord { id: string; step_key: string; department_number: number; status: string; status_message: string | null; }
export function RunPanel({ projectId, initialRun, initialSteps }: { projectId: string; initialRun: RunRecord | null; initialSteps: StepRecord[]; }) {
  const router = useRouter();
  const [run, setRun] = useState<RunRecord | null>(initialRun);
  const [steps, setSteps] = useState<StepRecord[]>(initialSteps);
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const prevStatusRef = useRef<string | undefined>(initialRun?.status);
  const isActive = run && (run.status === "queued" || run.status === "running");
  useEffect(() => {
    if (prevStatusRef.current !== "completed" && run?.status === "completed") { router.refresh(); }
    prevStatusRef.current = run?.status;
  }, [run?.status, router]);
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/projects/${projectId}/runs`);
      if (res.ok) { const j = await res.json(); setRun(j.run); setSteps(j.steps || []); }
    }, 2500);
    return () => clearInterval(timer);
  }, [isActive, projectId]);
  async function startRun() {
    setStarting(true); setErr(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/runs`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start run");
      setRun(j.run); setSteps(j.steps || []);
    } catch (e) { setErr(e instanceof Error ? e.message : "Start failed"); } finally { setStarting(false); }
  }
  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-emerald-300">Autonomous 5-Department SEO Loop</h2><p className="text-xs text-slate-400">{run ? `${run.status.toUpperCase()} • ${run.current_department || ""}` : "Ready to launch durable background pipeline"}</p></div>
        <button type="button" onClick={startRun} disabled={starting || Boolean(isActive)} className="rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold px-4 py-2 text-xs">{starting ? "Starting..." : isActive ? `Running ${run?.progress_pct ?? 0}%` : "Run Deep SEO Loop"}</button>
      </div>
      {run && (<div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden"><div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${run.progress_pct}%` }} /></div>)}
      {run?.status === "failed" && run.error_message && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{run.error_message}</div>}
      {err && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{err}</div>}
      {steps.length > 0 && (<div className="space-y-1.5 pt-1">{steps.map((s) => (<div key={s.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs"><div><span className="font-semibold text-slate-200">Dept {s.department_number}: </span><span className="text-slate-400">{s.status_message}</span></div><span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${s.status === "completed" ? "bg-emerald-500/15 text-emerald-300" : s.status === "running" ? "bg-amber-500/15 text-amber-300" : "bg-slate-800 text-slate-400"}`}>{s.status}</span></div>))}</div>)}
    </section>
  );
}
