"use client";
import { useState } from "react";
import Link from "next/link";
import type { TreasurySummary } from "@/lib/dept6/cfo-treasury";
interface BriefItem { id: string; brief_date: string; summary_markdown: string; telegram_sent: boolean; }
interface PlaybookItem { id: string; tactic_key: string; category: string; rule_instruction: string; confidence_score: number; win_count: number; }
interface SignalItem { id: string; source_name: string; title: string; url: string; ai_action_summary: string | null; }
interface AlertItem { id: string; competitor_domain: string; diff_alert: string | null; captured_at: string; }
export function BriefClient({ initialBriefs, initialTreasury, playbooks, signals, alerts, telegramReady }: { initialBriefs: BriefItem[]; initialTreasury: TreasurySummary; playbooks: PlaybookItem[]; signals: SignalItem[]; alerts: AlertItem[]; telegramReady: boolean; }) {
  const [briefs, setBriefs] = useState<BriefItem[]>(initialBriefs);
  const [treasury, setTreasury] = useState<TreasurySummary>(initialTreasury);
  const [running, setRunning] = useState(false);
  const [entryType, setEntryType] = useState<"revenue_pkr" | "domain_purchase_pkr" | "rd_spend_pkr">("revenue_pkr");
  const [amountPkr, setAmountPkr] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  async function runBriefNow() {
    setRunning(true); setMsg(null);
    try {
      const res = await fetch("/api/owner/brief", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      if (j.brief) setBriefs([j.brief, ...briefs.filter((b) => b.brief_date !== j.brief.brief_date)]);
      setMsg(j.telegramSent ? "Daily brief generated & sent to Telegram!" : "Daily brief generated! (Add Telegram keys in Vercel for phone push)");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setRunning(false); }
  }
  async function logTreasury(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    const res = await fetch("/api/owner/treasury", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entryType, amountPkr: Number(amountPkr), note }) });
    const j = await res.json();
    if (res.ok && j.summary) { setTreasury(j.summary); setAmountPkr(""); setNote(""); setMsg("Treasury updated cleanly!"); }
    else setMsg(j.error || "Failed");
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 pb-14">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div><span className="text-xs font-semibold uppercase tracking-wider text-violet-400">Dept 6 Chief of Staff & CFO</span><h1 className="text-xl font-bold mt-0.5">10 PM CEO Brief & Treasury</h1></div>
          <Link href="/" className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Back to Dashboard</Link>
        </header>
        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">{msg}</div>}
        <section className="rounded-2xl border border-violet-500/30 bg-slate-900/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-sm font-bold text-violet-300">Daily 10:00 PM PKT Executive Brief</h2><p className="text-xs text-slate-400">Telegram Push: {telegramReady ? "Active" : "Optional (Add TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID in Vercel)"}</p></div>
            <button type="button" onClick={runBriefNow} disabled={running} className="rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold px-3.5 py-2 text-xs">{running ? "Generating..." : "Run 10 PM Brief Now"}</button>
          </div>
          {briefs.length === 0 ? (<p className="text-xs text-slate-400">No briefs generated yet. Tap Run 10 PM Brief Now to generate your first report!</p>) : (
            <div className="space-y-3">{briefs.map((b) => (<div key={b.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-1.5"><div className="flex justify-between text-xs"><span className="font-bold text-emerald-300">{b.brief_date} (10 PM PKT)</span><span className="text-slate-400">{b.telegram_sent ? "Telegram Sent" : "Web Log"}</span></div><pre className="whitespace-pre-wrap text-xs text-slate-200 font-sans leading-relaxed">{b.summary_markdown}</pre></div>))}</div>
          )}
        </section>
        <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-4 space-y-4">
          <div><h2 className="text-sm font-bold text-emerald-300">CFO Treasury & 10% R&D Upgrade Vault</h2><p className="text-xs text-slate-300 mt-1">{treasury.nextMilestone}</p></div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-[11px] text-slate-400">Starting Cap</div><div className="text-sm font-bold">{treasury.initialCapitalPkr} PKR</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-[11px] text-slate-400">Total Earned</div><div className="text-sm font-bold text-sky-300">{treasury.totalRevenuePkr} PKR</div></div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3"><div className="text-[11px] text-slate-400">R&D Available</div><div className="text-sm font-bold text-emerald-400">{treasury.availableRdBudgetPkr} PKR</div></div>
          </div>
          <form onSubmit={logTreasury} className="space-y-2.5 pt-1">
            <select value={entryType} onChange={(e) => setEntryType(e.target.value as typeof entryType)} className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs">
              <option value="revenue_pkr">Log Client / Ad Revenue (Auto-saves 10% to R&D Fund)</option>
              <option value="domain_purchase_pkr">Log Domain / Hosting Purchase</option>
              <option value="rd_spend_pkr">Log R&D / Paid API Spend</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" required min="1" placeholder="Amount (PKR)" value={amountPkr} onChange={(e) => setAmountPkr(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" />
              <input type="text" required placeholder="Note (e.g. Client #1)" value={note} onChange={(e) => setNote(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-xs">Record in CFO Ledger</button>
          </form>
        </section>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="text-sm font-bold text-sky-300">Self-Learning SEO/AEO/GEO Playbooks</h2>
          <div className="space-y-2">{playbooks.map((p) => (<div key={p.id} className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1"><div className="flex justify-between"><span className="font-bold text-emerald-300">{p.tactic_key} ({p.category.toUpperCase()})</span><span className="text-slate-400">Confidence {Math.round(Number(p.confidence_score) * 100)}% • Wins {p.win_count}</span></div><p className="text-slate-300">{p.rule_instruction}</p></div>))}</div>
        </section>
        {(signals.length > 0 || alerts.length > 0) && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-sm font-bold text-amber-300">Competitor Radar & Google Algorithm Signals</h2>
            {alerts.map((a) => (<div key={a.id} className="rounded-xl bg-slate-950 border border-amber-500/30 p-3 text-xs text-amber-200">{a.diff_alert}</div>))}
            {signals.map((s) => (<div key={s.id} className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1"><div className="font-bold text-sky-300">{s.title}</div><p className="text-slate-300">{s.ai_action_summary}</p></div>))}
          </section>
        )}
      </div>
    </main>
  );
}
