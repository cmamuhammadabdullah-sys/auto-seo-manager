import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateAndSendDailyBrief } from "@/lib/dept6/daily-brief";
import { runCompetitorRadarForProject } from "@/lib/dept6/competitor-radar";
import { evaluateExperimentsAndTunePlaybooks, runRetroactivePolicySweep, syncSearchCentralSignals } from "@/lib/dept6/evolution-lab";
export const ceoDailyBriefCron = inngest.createFunction(
  { id: "ceo-daily-brief-10pm-pkt", triggers: [{ cron: "0 17 * * *" }, { event: "seo/daily-brief.requested" }], retries: 1 },
  async ({ step }) => {
    await step.run("supabase-heartbeat", async () => { await getSupabaseAdmin().from("system_settings").select("id").eq("id", 1).maybeSingle(); });
    const result = await step.run("build-and-send-brief", async () => await generateAndSendDailyBrief());
    return { ok: true, telegramSent: result.telegramSent };
  }
);
export const weeklyLifetimeLoop = inngest.createFunction(
  { id: "weekly-lifetime-loop", triggers: [{ cron: "0 3 * * 1" }], concurrency: [{ limit: 1 }], retries: 1 },
  async ({ step }) => {
    const radarCount = await step.run("competitor-radar-all", async () => {
      const { data: projects } = await getSupabaseAdmin().from("projects").select("id, competitors").eq("site_status", "active").limit(10);
      let totalAlerts = 0;
      for (const p of projects ?? []) {
        const comps = Array.isArray(p.competitors) ? (p.competitors as string[]) : [];
        if (comps.length > 0) { const alerts = await runCompetitorRadarForProject(p.id, comps); totalAlerts += alerts.length; }
      }
      return totalAlerts;
    });
    const evolution = await step.run("evolution-lab-and-prune", async () => {
      const admin = getSupabaseAdmin();
      const [signalsAdded, tracked, sweepQueued] = await Promise.all([syncSearchCentralSignals(), evaluateExperimentsAndTunePlaybooks(), runRetroactivePolicySweep()]);
      await admin.rpc("cleanup_old_run_checkpoints", { p_days: 30 });
      return { signalsAdded, tracked, sweepQueued };
    });
    const queuedAudits = await step.run("dispatch-weekly-audits", async () => {
      const admin = getSupabaseAdmin();
      const { data: projects } = await admin.from("projects").select("id").eq("site_status", "active").limit(5);
      let count = 0;
      for (const p of projects ?? []) {
        const { data: run } = await admin.from("seo_runs").insert({ project_id: p.id, trigger_type: "scheduled_weekly", status: "queued", current_department: "Weekly Lifetime Delta Loop", progress_pct: 0 }).select("id").single();
        if (run) { await inngest.send({ name: "seo/run.requested", data: { runId: run.id, projectId: p.id } }); count++; }
      }
      return count;
    });
    return { ok: true, radarCount, evolution, queuedAudits };
  }
);
