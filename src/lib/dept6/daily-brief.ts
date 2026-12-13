import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getTreasurySummary } from "./cfo-treasury";
import { generateRawText } from "@/lib/ai/gemini-client";
function getPktDateString(): string {
  const pktMs = Date.now() + 5 * 3600 * 1000;
  return new Date(pktMs).toISOString().slice(0, 10);
}
export async function sendTelegramMessage(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch { return false; }
}
export async function generateAndSendDailyBrief() {
  const admin = getSupabaseAdmin();
  const todayPkt = getPktDateString();
  const last24h = new Date(Date.now() - 86400000).toISOString();
  const [treasury, { data: projects }, { count: runs24h }, { count: applied24h }, { count: pendingCount }, { data: alerts }, { data: signals }, { data: ideas }] = await Promise.all([
    getTreasurySummary(),
    admin.from("projects").select("brand_name, root_url, seo_health_score").order("updated_at", { ascending: false }).limit(10),
    admin.from("seo_runs").select("id", { count: "exact", head: true }).gte("created_at", last24h),
    admin.from("change_logs").select("id", { count: "exact", head: true }).eq("status", "applied").gte("applied_at", last24h),
    admin.from("change_logs").select("id", { count: "exact", head: true }).eq("status", "pending_approval"),
    admin.from("competitor_snapshots").select("competitor_domain, diff_alert").not("diff_alert", "is", null).gte("captured_at", last24h).limit(5),
    admin.from("seo_industry_signals").select("title, ai_action_summary").order("created_at", { ascending: false }).limit(2),
    admin.from("daily_tool_ideas").select("proposed_title, status").eq("status", "pending").limit(3),
  ]);
  const metrics = {
    sitesCount: projects?.length ?? 0,
    runs24h: runs24h ?? 0,
    applied24h: applied24h ?? 0,
    pendingApprovals: pendingCount ?? 0,
    competitorAlerts: alerts ?? [],
    pendingToolIdeas: ideas ?? [],
    treasury,
  };
  let briefText = "";
  try {
    const prompt = `Write a sharp, concise 10:00 PM PKT Daily CEO Briefing for our Autonomous SEO/AEO/GEO Agency. Date: ${todayPkt}. Metrics: ${JSON.stringify(metrics)}. Projects: ${JSON.stringify(projects ?? [])}. Latest Google Signals: ${JSON.stringify(signals ?? [])}. Format with 4 short sections: 1) TODAY PERFORMANCE 2) COMPETITOR & R&D RADAR 3) CFO TREASURY (3000 PKR & 10% R&D FUND) 4) TOMORROW PLAN & EXACT CEO ACTION (15 mins max). Keep total under 1600 characters, plain readable text.`;
    const out = await generateRawText({ stepKey: "ceo_daily_brief", tier: "fast", system: "You are an elite AI Chief of Staff & CFO. Be concise, honest, and action-oriented.", prompt });
    briefText = out.text;
  } catch {
    briefText = `CEO DAILY BRIEF (${todayPkt})\\nSites: ${metrics.sitesCount} | Runs 24h: ${metrics.runs24h} | Applied: ${metrics.applied24h} | Pending Approvals: ${metrics.pendingApprovals}\\nTreasury Available R&D: ${treasury.availableRdBudgetPkr} PKR (Revenue: ${treasury.totalRevenuePkr} PKR)\\nNext Milestone: ${treasury.nextMilestone}`;
  }
  const telegramSent = await sendTelegramMessage(briefText);
  const { data: saved } = await admin.from("ceo_daily_briefs").upsert({ brief_date: todayPkt, summary_markdown: briefText, metrics_json: metrics, telegram_sent: telegramSent }, { onConflict: "brief_date" }).select("*").single();
  return { brief: saved, telegramSent };
}
