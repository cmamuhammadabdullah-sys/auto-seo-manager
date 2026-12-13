import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { getTreasurySummary } from "@/lib/dept6/cfo-treasury";
import { BriefClient } from "./brief-client";
async function BriefContent() {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const settings = await getSystemSettings();
  if (settings.owner_user_id !== user.id) redirect("/");
  const admin = getSupabaseAdmin();
  const [treasury, { data: briefs }, { data: playbooks }, { data: signals }, { data: alerts }] = await Promise.all([
    getTreasurySummary(),
    admin.from("ceo_daily_briefs").select("id, brief_date, summary_markdown, telegram_sent").order("brief_date", { ascending: false }).limit(7),
    admin.from("seo_playbooks").select("id, tactic_key, category, rule_instruction, confidence_score, win_count").order("confidence_score", { ascending: false }),
    admin.from("seo_industry_signals").select("id, source_name, title, url, ai_action_summary").order("created_at", { ascending: false }).limit(5),
    admin.from("competitor_snapshots").select("id, competitor_domain, diff_alert, captured_at").not("diff_alert", "is", null).order("captured_at", { ascending: false }).limit(5),
  ]);
  const telegramReady = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
  return <BriefClient initialBriefs={briefs ?? []} initialTreasury={treasury} playbooks={playbooks ?? []} signals={signals ?? []} alerts={alerts ?? []} telegramReady={telegramReady} />;
}
export default function BriefPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Loading 10 PM CEO Brief & CFO...</div>}><BriefContent /></Suspense>; }
