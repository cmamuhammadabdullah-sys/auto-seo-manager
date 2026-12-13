import * as cheerio from "cheerio";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
export async function syncSearchCentralSignals(): Promise<number> {
  const admin = getSupabaseAdmin();
  let added = 0;
  try {
    const res = await fetch("https://feeds.feedburner.com/blogspot/amDG", { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return 0;
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const entries: Array<{ title: string; url: string; published: string }> = [];
    $("entry, item").each((_, el) => {
      if (entries.length >= 3) return;
      const title = $(el).find("title").first().text().trim();
      const link = $(el).find("link[rel=alternate]").attr("href") || $(el).find("link").first().attr("href") || $(el).find("link").first().text().trim();
      const pub = $(el).find("published, pubDate").first().text().trim();
      if (title && link) entries.push({ title, url: link, published: pub });
    });
    for (const e of entries) {
      const { data: exists } = await admin.from("seo_industry_signals").select("id").eq("url", e.url).maybeSingle();
      if (exists) continue;
      let summary = "Review new Google Search Central announcement for SEO/AEO impact.";
      try {
        const ai = await generateStructuredJson<{ actionSummary: string }>({ stepKey: "evolution_rss", tier: "fast", prompt: `Summarize this Google Search Central blog headline into 1 concrete SEO/AEO action rule in strict JSON {"actionSummary":"..."}: ${e.title}` });
        if (ai.data.actionSummary) summary = ai.data.actionSummary;
      } catch {}
      await admin.from("seo_industry_signals").insert({ source_name: "Google Search Central", title: e.title, url: e.url, ai_action_summary: summary, published_at: e.published ? new Date(e.published).toISOString() : new Date().toISOString() });
      added++;
    }
  } catch {}
  return added;
}
export async function evaluateExperimentsAndTunePlaybooks(): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data: playbooks } = await admin.from("seo_playbooks").select("*").eq("is_active", true);
  const { data: recentApplied } = await admin.from("change_logs").select("id, project_id, change_type, target_url").eq("status", "applied").limit(20);
  let tracked = 0;
  for (const ch of recentApplied ?? []) {
    const { data: exists } = await admin.from("experiment_outcomes").select("id").eq("change_log_id", ch.id).maybeSingle();
    if (exists) continue;
    const tacticKey = ch.change_type === "json_ld" ? "geo_unified_graph_schema" : "ctr_bracket_title_upgrade";
    await admin.from("experiment_outcomes").insert({ project_id: ch.project_id, change_log_id: ch.id, tactic_key: tacticKey, target_url: ch.target_url, outcome_status: "tracking" });
    tracked++;
  }
  for (const pb of playbooks ?? []) {
    const { count } = await admin.from("experiment_outcomes").select("id", { count: "exact", head: true }).eq("tactic_key", pb.tactic_key).eq("outcome_status", "won");
    if (count && count > pb.win_count) {
      const nextConf = Math.min(0.99, Number(pb.confidence_score) + 0.02);
      await admin.from("seo_playbooks").update({ win_count: count, confidence_score: nextConf, last_tuned_at: new Date().toISOString() }).eq("id", pb.id);
    }
  }
  return tracked;
}
