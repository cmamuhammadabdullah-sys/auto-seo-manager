import * as cheerio from "cheerio";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
const POLICY_FEEDS = [
  { name: "Google Search Central", url: "https://feeds.feedburner.com/blogspot/amDG" },
  { name: "Search Engine Land", url: "https://searchengineland.com/feed" },
];
export async function syncSearchCentralSignals(): Promise<number> {
  const admin = getSupabaseAdmin();
  let added = 0;
  for (const feed of POLICY_FEEDS) {
    try {
      const res = await fetch(feed.url, { signal: AbortSignal.timeout(5500) });
      if (!res.ok) continue;
      const xml = await res.text();
      const $ = cheerio.load(xml, { xmlMode: true });
      const entries: Array<{ title: string; url: string; published: string }> = [];
      $("entry, item").each((_, el) => {
        if (entries.length >= 2) return;
        const title = $(el).find("title").first().text().trim();
        const link = $(el).find("link[rel=alternate]").attr("href") || $(el).find("link").first().attr("href") || $(el).find("link").first().text().trim();
        const pub = $(el).find("published, pubDate").first().text().trim();
        if (title && link) entries.push({ title, url: link, published: pub });
      });
      for (const e of entries) {
        const { data: exists } = await admin.from("seo_industry_signals").select("id").eq("url", e.url).maybeSingle();
        if (exists) continue;
        let summary = "Review update for SEO/AEO/GEO impact."; let mustApply = false; let ruleKey = ""; let category: "seo" | "aeo" | "geo" | "linking" = "seo";
        try {
          const ai = await generateStructuredJson<{ actionSummary: string; mustApplyRetroactively: boolean; category: "seo" | "aeo" | "geo" | "linking"; tacticKey: string }>({ stepKey: "evolution_rss", tier: "fast", prompt: `Analyze this ${feed.name} update: "${e.title}". Is it a concrete policy/ranking change that existing websites should check? Return strict JSON: {"actionSummary":"1 actionable rule","mustApplyRetroactively":false,"category":"seo|aeo|geo|linking","tacticKey":"short_snake_key"}` });
          summary = ai.data.actionSummary || summary;
          mustApply = Boolean(ai.data.mustApplyRetroactively);
          category = ai.data.category || "seo";
          ruleKey = String(ai.data.tacticKey || "").toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
        } catch {}
        await admin.from("seo_industry_signals").insert({ source_name: feed.name, title: e.title, url: e.url, ai_action_summary: summary, impact_level: mustApply ? "mandatory" : "info", published_at: e.published ? new Date(e.published).toISOString() : new Date().toISOString() });
        if (mustApply && ruleKey) {
          await admin.from("seo_playbooks").upsert({ tactic_key: ruleKey, category, rule_instruction: summary, applies_retroactively: true, last_tuned_at: new Date().toISOString() }, { onConflict: "tactic_key" });
        }
        added++;
      }
    } catch {}
  }
  return added;
}
export async function runRetroactivePolicySweep(): Promise<number> {
  const admin = getSupabaseAdmin();
  const staleCutoff = new Date(Date.now() - 180 * 86400000).toISOString();
  const { data: activeProjects } = await admin.from("projects").select("id").eq("site_status", "active").limit(10);
  let queued = 0;
  for (const p of activeProjects ?? []) {
    const { data: conn } = await admin.from("site_connections").select("id").eq("project_id", p.id).limit(1).maybeSingle();
    if (!conn) continue;
    const { data: stalePages } = await admin.from("crawl_pages").select("url, title").eq("project_id", p.id).lt("last_crawled_at", staleCutoff).limit(2);
    for (const sp of stalePages ?? []) {
      await admin.from("change_logs").insert({ project_id: p.id, connection_id: conn.id, target_url: sp.url, change_type: "page_rewrite", status: "pending_approval", previous_state: { targetUrl: sp.url }, new_state: { reason: "Retroactive Freshness & Policy Sweep (>180 days since last update)" }, applied_by: "system:dept6_policy_sweep" });
      queued++;
    }
  }
  return queued;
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
      await admin.from("seo_playbooks").update({ win_count: count, confidence_score: Math.min(0.99, Number(pb.confidence_score) + 0.02), last_tuned_at: new Date().toISOString() }).eq("id", pb.id);
    }
  }
  return tracked;
}
