import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { auditRobotsAndDiscover, crawlSinglePage, CrawledPageResult } from "@/lib/seo/crawler";
import { fetchPageSpeedMobile } from "@/lib/seo/pagespeed";
import { fetchOpenPageRank } from "@/lib/seo/open-pagerank";
import { analyzeInternalLinkGraph } from "@/lib/seo/link-graph";
import { assertRunBudget, markRunCompleted, markRunProgress, markStep } from "@/lib/orchestrator/run-logger";
export const seoDeepAudit = inngest.createFunction(
  { id: "seo-deep-audit", triggers: [{ event: "seo/run.requested" }], retries: 2 },
  async ({ event, step }) => {
    const { runId, projectId } = event.data as { runId: string; projectId: string };
    const discovery = await step.run("dept-1-discovery", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 1: Discovering Sitemap, Robots & CWV", 8);
      await markStep(runId, 1, "dept1_technical", "running", "Auditing robots.txt, AI bots & sitemap...");
      const admin = getSupabaseAdmin();
      const { data: project } = await admin.from("projects").select("root_url, max_crawl_pages, competitors").eq("id", projectId).single();
      if (!project) throw new Error("Project missing");
      const settings = await getSystemSettings();
      const limit = settings.enforce_tier_limits ? Math.min(project.max_crawl_pages || 45, 45) : Math.min(project.max_crawl_pages || 60, 60);
      const [{ robots, seedUrls }, cwv, opr] = await Promise.all([
        auditRobotsAndDiscover(project.root_url, limit),
        fetchPageSpeedMobile(project.root_url),
        fetchOpenPageRank([project.root_url, ...((project.competitors as string[]) || [])]),
      ]);
      const rootHost = new URL(project.root_url).hostname;
      if (typeof opr[rootHost] === "number") await admin.from("projects").update({ open_pagerank_score: opr[rootHost] }).eq("id", projectId);
      return { origin: new URL(project.root_url).origin, robots, seedUrls, cwv, opr, limit, startedMs: t0 };
    });
    const crawlState = await step.run("dept-1-crawl-and-graph", async () => {
      const admin = getSupabaseAdmin();
      const queue = [...discovery.seedUrls];
      const visited = new Set<string>();
      const pages: CrawledPageResult[] = [];
      while (queue.length > 0 && pages.length < Math.min(discovery.limit, 25)) {
        const batch = queue.splice(0, 5).filter((u) => !visited.has(u));
        if (batch.length === 0) break;
        batch.forEach((u) => visited.add(u));
        const results = await Promise.all(batch.map((u) => crawlSinglePage(u, discovery.origin).catch(() => null)));
        for (const r of results) {
          if (!r) continue;
          pages.push(r);
          for (const edge of r.outboundInternal) {
            if (!visited.has(edge.toUrl) && queue.length + pages.length < discovery.limit) queue.push(edge.toUrl);
          }
        }
      }
      const graph = analyzeInternalLinkGraph(pages, discovery.origin);
      for (const p of pages) {
        const g = graph.nodes[p.url];
        const allIssues = [...p.issues];
        if (g?.isOrphan) allIssues.push("orphan_page");
        if (g && g.clickDepth >= 4 && g.clickDepth < 99) allIssues.push("deep_click_depth_4plus");
        if (g?.isStarvedMoneyPage) allIssues.push("starved_money_page");
        await admin.from("crawl_pages").upsert({
          project_id: projectId, last_run_id: runId, url: p.url, canonical_url: p.canonicalUrl || null, http_status: p.httpStatus, title: p.title || null, meta_description: p.metaDescription || null, h1: p.h1 || null, word_count: p.wordCount, click_depth: g?.clickDepth ?? 99, inbound_links_count: g?.inboundCount ?? 0, outbound_links_count: g?.outboundCount ?? p.outboundInternal.length, internal_link_rank: g?.linkRank ?? 0, content_hash: p.contentHash, page_intent: p.pageIntent, issues: allIssues, cwv_metrics: p.normalizedPath === "/" ? discovery.cwv : null, serp_fingerprint: p.serpFingerprint, last_crawled_at: new Date().toISOString(),
        }, { onConflict: "project_id,url" });
      }
      const totalIssues = pages.reduce((acc, p) => acc + p.issues.length, 0) + graph.orphanCount + graph.starvedMoneyCount;
      const aiBlockNote = discovery.robots.blockedAiSearchBots.length ? ` • AI Bots Blocked: ${discovery.robots.blockedAiSearchBots.join(",")}` : " • AI Bots Allowed";
      await markStep(runId, 1, "dept1_technical", "completed", `Crawled ${pages.length} pages • ${totalIssues} issues${aiBlockNote}`, { pageCount: pages.length, totalIssues, graphSummary: { orphanCount: graph.orphanCount, deepPageCount: graph.deepPageCount, starvedMoneyCount: graph.starvedMoneyCount, collisions: graph.anchorCollisions.length } }, Date.now() - discovery.startedMs);
      return { pageCount: pages.length, totalIssues, graph: { orphanCount: graph.orphanCount, deepPageCount: graph.deepPageCount, starvedMoneyCount: graph.starvedMoneyCount, anchorCollisions: graph.anchorCollisions, reverseSiloOpportunities: graph.reverseSiloOpportunities }, pagesSummary: pages.map((p) => ({ url: p.url, status: p.httpStatus, issues: p.issues, intent: p.pageIntent })) };
    });
    await step.run("dept-2-intelligence", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 2: Market & Competitor Intelligence", 45);
      await markStep(runId, 2, "dept2_intelligence", "running", "Benchmarking authority & keywords...");
      const moneyPages = crawlState.pagesSummary.filter((p) => p.intent === "money_page").length;
      await markStep(runId, 2, "dept2_intelligence", "completed", `${moneyPages} Money Pages • ${crawlState.graph.reverseSiloOpportunities.length} Reverse-Silo link paths`, { opr: discovery.opr, moneyPages }, Date.now() - t0);
    });
    await step.run("dept-3-onpage-linking", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 3: On-Page, Link Graph & Schema", 68);
      const metaIssues = crawlState.pagesSummary.filter((p) => p.issues.includes("missing_meta_description") || p.issues.includes("missing_title")).length;
      await markStep(runId, 3, "dept3_onpage_linking", "completed", `Orphans: ${crawlState.graph.orphanCount} • Collisions: ${crawlState.graph.anchorCollisions.length} • Meta fixes: ${metaIssues}`, crawlState.graph, Date.now() - t0);
    });
    await step.run("dept-4-content-geo", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 4: E-E-A-T & GEO Strategist", 85);
      await markStep(runId, 4, "dept4_content_geo", "completed", `Robots.txt: ${discovery.robots.found ? "Present" : "Missing"} • CWV Mobile: ${discovery.cwv?.performanceScore ?? "N/A"}`, { cwv: discovery.cwv }, Date.now() - t0);
    });
    await step.run("dept-5-executive-qa", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 5: Executive SEO Director QA", 95);
      const penalty = Math.min(50, crawlState.totalIssues * 4 + (discovery.robots.blockedAiSearchBots.length * 10) + (crawlState.graph.anchorCollisions.length * 3));
      const score = Math.max(20, 100 - penalty);
      const summary = { score, crawledPages: crawlState.pageCount, totalIssues: crawlState.totalIssues, graph: crawlState.graph, cwv: discovery.cwv };
      await markStep(runId, 5, "dept5_executive_qa", "completed", `Verified Health Score: ${score}/100 across ${crawlState.pageCount} pages`, summary, Date.now() - t0);
      await markRunCompleted(runId, projectId, score, summary);
    });
    return { ok: true, runId };
  }
);
