import * as cheerio from "cheerio";
import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { auditRobotsAndDiscover, crawlSinglePage, CrawledPageResult } from "@/lib/seo/crawler";
import { fetchPageSpeedMobile } from "@/lib/seo/pagespeed";
import { fetchOpenPageRank } from "@/lib/seo/open-pagerank";
import { analyzeInternalLinkGraph } from "@/lib/seo/link-graph";
import { embedText768, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
import { spyCompetitors } from "@/lib/seo/competitor-spy";
import { assertRunBudget, markRunCompleted, markRunProgress, markStep } from "@/lib/orchestrator/run-logger";
export const seoDeepAudit = inngest.createFunction(
  {
    id: "seo-deep-audit",
    triggers: [{ event: "seo/run.requested" }],
    retries: 1,
    onFailure: async ({ event, error }) => {
      const orig = (event.data as { event?: { data?: { runId?: string } } })?.event?.data;
      if (orig?.runId) {
        await getSupabaseAdmin().from("seo_runs").update({ status: "failed", current_department: "Failed", error_message: error.message.slice(0, 300) }).eq("id", orig.runId);
      }
    },
  },
  async ({ event, step }) => {
    const { runId, projectId } = event.data as { runId: string; projectId: string };
    const discovery = await step.run("dept-1-discovery", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 1: Discovering Sitemap, Robots & CWV", 8);
      await markStep(runId, 1, "dept1_technical", "running", "Auditing robots.txt, AI bots & sitemap...");
      const admin = getSupabaseAdmin();
      const { data: project } = await admin.from("projects").select("brand_name, root_url, niche, target_locations, competitors, brand_context, max_crawl_pages").eq("id", projectId).single();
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
      return { project, origin: new URL(project.root_url).origin, robots, seedUrls, cwv, opr, limit, startedMs: t0 };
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
      const upsertedIds: Array<{ id: string; url: string; linkRank: number; title: string; h1: string; intent: string }> = [];
      for (const p of pages) {
        const g = graph.nodes[p.url];
        const allIssues = [...p.issues];
        if (g?.isOrphan) allIssues.push("orphan_page");
        if (g && g.clickDepth >= 4 && g.clickDepth < 99) allIssues.push("deep_click_depth_4plus");
        if (g?.isStarvedMoneyPage) allIssues.push("starved_money_page");
        const vec = upsertedIds.length < 15 ? await embedText768(`${p.title} | ${p.h1} | ${p.metaDescription} | ${p.url}`) : null;
        const { data: row } = await admin.from("crawl_pages").upsert({
          project_id: projectId, last_run_id: runId, url: p.url, canonical_url: p.canonicalUrl || null, http_status: p.httpStatus, title: p.title || null, meta_description: p.metaDescription || null, h1: p.h1 || null, word_count: p.wordCount, click_depth: g?.clickDepth ?? 99, inbound_links_count: g?.inboundCount ?? 0, outbound_links_count: g?.outboundCount ?? p.outboundInternal.length, internal_link_rank: g?.linkRank ?? 0, content_hash: p.contentHash, page_intent: p.pageIntent, issues: allIssues, cwv_metrics: p.normalizedPath === "/" ? discovery.cwv : null, serp_fingerprint: p.serpFingerprint, ...(vec ? { content_embedding: vec } : {}), last_crawled_at: new Date().toISOString(),
        }, { onConflict: "project_id,url" }).select("id").single();
        if (row) upsertedIds.push({ id: row.id, url: p.url, linkRank: g?.linkRank ?? 0, title: p.title, h1: p.h1, intent: p.pageIntent });
      }
      const topPillars = upsertedIds.filter((x) => x.intent === "support_pillar").sort((a, b) => b.linkRank - a.linkRank).slice(0, Math.max(1, Math.ceil(upsertedIds.length * 0.3)));
      for (const pil of topPillars) {
        try {
          const htmlRes = await fetch(pil.url, { signal: AbortSignal.timeout(4000) });
          if (!htmlRes.ok) continue;
          const $ = cheerio.load(await htmlRes.text());
          const paras: string[] = [];
          $("main p, article p, p").each((_, el) => { const t = $(el).text().replace(/\s+/g, " ").trim(); if (t.length >= 90 && t.length <= 600 && paras.length < 3) paras.push(t); });
          for (let idx = 0; idx < paras.length; idx++) {
            const pVec = await embedText768(paras[idx]);
            if (pVec) await admin.from("pillar_paragraph_chunks").upsert({ project_id: projectId, page_id: pil.id, source_url: pil.url, chunk_index: idx, paragraph_text: paras[idx], embedding: pVec }, { onConflict: "page_id,chunk_index" });
          }
        } catch {}
      }
      const totalIssues = pages.reduce((acc, p) => acc + p.issues.length, 0) + graph.orphanCount + graph.starvedMoneyCount;
      await markStep(runId, 1, "dept1_technical", "completed", `Crawled ${pages.length} pages • Embedded ${Math.min(upsertedIds.length, 15)} halfvec(768)`, { pageCount: pages.length, totalIssues }, Date.now() - discovery.startedMs);
      return { pageCount: pages.length, totalIssues, graph: { orphanCount: graph.orphanCount, deepPageCount: graph.deepPageCount, starvedMoneyCount: graph.starvedMoneyCount, anchorCollisions: graph.anchorCollisions, reverseSiloOpportunities: graph.reverseSiloOpportunities }, pagesSummary: pages.map((p) => ({ url: p.url, title: p.title, metaDescription: p.metaDescription, h1: p.h1, status: p.httpStatus, issues: p.issues, intent: p.pageIntent, fingerprint: p.serpFingerprint })) };
    });
    const dept2 = await step.run("dept-2-intelligence", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 2: Market, Suggest & Competitor Spy", 45);
      await markStep(runId, 2, "dept2_intelligence", "running", "Mining Google Suggest & competitor structures...");
      const niche = discovery.project.niche;
      const [suggestMap, compSnaps] = await Promise.all([
        fetchSuggestBatch([niche, `best ${niche}`, `${niche} calculator`, `${niche} vs`, `how to ${niche}`], 4),
        spyCompetitors((discovery.project.competitors as string[]) || []),
      ]);
      const prompt = `You are Dept 2 SEO Market Strategist. Brand: ${discovery.project.brand_name}. Niche: ${niche}. Locations: ${JSON.stringify(discovery.project.target_locations)}. Suggest keywords: ${JSON.stringify(suggestMap)}. Competitor snapshots: ${JSON.stringify(compSnaps)}. Return strict JSON: {"keywordOpportunities":[{"keyword":"...","intent":"commercial|informational|comparison","priority":"high|medium"}],"competitorGapSummary":"1 short sentence"}`;
      const aiOut = await generateStructuredJson<{ keywordOpportunities: Array<{ keyword: string; intent: string; priority: string }>; competitorGapSummary: string }>({ runId, stepKey: "dept2_intelligence", tier: "fast", prompt });
      const kwCount = aiOut.data.keywordOpportunities?.length ?? 0;
      await markStep(runId, 2, "dept2_intelligence", "completed", `Found ${kwCount} keyword opportunities (${aiOut.modelUsed})`, { suggestMap, compSnaps, ai: aiOut.data }, Date.now() - t0);
      return aiOut.data;
    });
    await step.run("dept-3-onpage-linking", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 3: On-Page, Link Graph & Schema", 68);
      const metaIssues = crawlState.pagesSummary.filter((p) => p.issues.includes("missing_meta_description") || p.issues.includes("missing_title")).length;
      await markStep(runId, 3, "dept3_onpage_linking", "completed", `Orphans: ${crawlState.graph.orphanCount} • Reverse-Silo paths: ${crawlState.graph.reverseSiloOpportunities.length} • Meta fixes: ${metaIssues}`, crawlState.graph, Date.now() - t0);
    });
    await step.run("dept-4-content-geo", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 4: E-E-A-T & GEO Strategist", 85);
      await markStep(runId, 4, "dept4_content_geo", "completed", `Gap insight: ${dept2.competitorGapSummary?.slice(0, 75) || "GEO ready"}`, { cwvs: discovery.cwv }, Date.now() - t0);
    });
    await step.run("dept-5-executive-qa", async () => {
      const t0 = Date.now();
      await markRunProgress(runId, "Dept 5: Executive SEO Director QA", 95);
      const penalty = Math.min(50, crawlState.totalIssues * 4 + (discovery.robots.blockedAiSearchBots.length * 10) + (crawlState.graph.anchorCollisions.length * 3));
      const score = Math.max(20, 100 - penalty);
      const summary = { score, crawledPages: crawlState.pageCount, totalIssues: crawlState.totalIssues, keywordOpportunities: dept2.keywordOpportunities, graph: crawlState.graph, cwv: discovery.cwv };
      await markStep(runId, 5, "dept5_executive_qa", "completed", `Verified Health Score: ${score}/100 • ${dept2.keywordOpportunities?.length ?? 0} KWs`, summary, Date.now() - t0);
      await markRunCompleted(runId, projectId, score, summary);
    });
    return { ok: true, runId };
  }
);
