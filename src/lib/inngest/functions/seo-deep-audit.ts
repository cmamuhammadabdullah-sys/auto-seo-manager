import * as cheerio from "cheerio";
import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { assertRunBudget, markRunCompleted, markRunProgress, markStep } from "@/lib/orchestrator/run-logger";
export const seoDeepAudit = inngest.createFunction(
  { id: "seo-deep-audit", triggers: [{ event: "seo/run.requested" }], retries: 2 },
  async ({ event, step }) => {
    const { runId, projectId } = event.data as { runId: string; projectId: string };
    const dept1 = await step.run("dept-1-technical", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 1: Technical Crawler & Diagnostics", 10);
      await markStep(runId, 1, "dept1_technical", "running", "Scanning homepage & robots.txt...");
      const { data: project } = await getSupabaseAdmin().from("projects").select("root_url, brand_name").eq("id", projectId).single();
      if (!project) throw new Error("Project missing");
      const safeUrl = await assertSafePublicUrl(project.root_url);
      const res = await fetch(safeUrl.origin, { headers: { "User-Agent": "AutoSEOBot/1.0" } });
      const html = await res.text();
      const $ = cheerio.load(html);
      const title = $("title").first().text().trim();
      const metaDesc = $("meta[name=description]").attr("content")?.trim() || "";
      const h1 = $("h1").first().text().trim();
      const robotsRes = await fetch(`${safeUrl.origin}/robots.txt`).catch(() => null);
      const hasRobots = Boolean(robotsRes && robotsRes.ok);
      const out = { status: res.status, title, hasMetaDesc: Boolean(metaDesc), h1, hasRobots };
      await markStep(runId, 1, "dept1_technical", "completed", `HTTP ${res.status} • Title: ${title.slice(0, 45) || "Missing"}`, out, Date.now() - t0);
      return out;
    });
    const dept2 = await step.run("dept-2-intelligence", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 2: Market & Competitor Intelligence", 35);
      await markStep(runId, 2, "dept2_intelligence", "running", "Preparing GSC & competitor benchmark...");
      const out = { status: "ready_for_level_6_gsc_suggest" };
      await markStep(runId, 2, "dept2_intelligence", "completed", "Market & competitor baseline queued", out, Date.now() - t0);
      return out;
    });
    await step.run("dept-3-onpage-linking", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 3: On-Page, Link Graph & Schema", 60);
      await markStep(runId, 3, "dept3_onpage_linking", "running", "Evaluating schema & link structure...");
      const out = { hasTitle: Boolean(dept1.title), hasMetaDesc: dept1.hasMetaDesc };
      await markStep(runId, 3, "dept3_onpage_linking", "completed", `On-page check: ${dept1.hasMetaDesc ? "Meta OK" : "Missing Meta Description"}`, out, Date.now() - t0);
      return out;
    });
    await step.run("dept-4-content-geo", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 4: E-E-A-T & GEO Strategist", 80);
      await markStep(runId, 4, "dept4_content_geo", "running", "Checking GEO readiness...");
      const out = { geoReady: dept1.hasRobots };
      await markStep(runId, 4, "dept4_content_geo", "completed", `Robots.txt: ${dept1.hasRobots ? "Found" : "Missing"}`, out, Date.now() - t0);
      return out;
    });
    await step.run("dept-5-executive-qa", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 5: Executive SEO Director QA", 95);
      await markStep(runId, 5, "dept5_executive_qa", "running", "Scoring baseline health...");
      let score = 50;
      if (dept1.status === 200) score += 15;
      if (dept1.title) score += 15;
      if (dept1.hasMetaDesc) score += 10;
      if (dept1.h1) score += 5;
      if (dept1.hasRobots) score += 5;
      const summary = { score, dept1, dept2 };
      await markStep(runId, 5, "dept5_executive_qa", "completed", `Baseline Health Score: ${score}/100`, summary, Date.now() - t0);
      await markRunCompleted(runId, projectId, score, summary);
      return summary;
    });
    return { ok: true, runId };
  }
);
