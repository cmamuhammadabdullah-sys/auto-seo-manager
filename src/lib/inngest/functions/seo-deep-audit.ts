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
import { encryptSecrets } from "@/lib/security/encryption";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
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
      const { data: project } = await admin.from("projects").select("id, brand_name, root_url, niche, target_locations, primary_languages, competitors, brand_context, automation_mode, max_crawl_pages").eq("id", projectId).single();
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
      await markRunProgress(runId, "Dept 2: Market, Suggest & Competitor Spy", 35);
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
      return { ...aiOut.data, compSnaps };
    });
    const dept3 = await step.run("dept-3-onpage-linking", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 3: On-Page, Link Graph & Schema Architect", 58);
      await markStep(runId, 3, "dept3_onpage_linking", "running", "Generating meta upgrades & @graph JSON-LD...");
      const priorityPages = crawlState.pagesSummary.slice(0, 8);
      const prompt = `You are Dept 3 On-Page & Schema Architect. Brand: ${discovery.project.brand_name} (${discovery.origin}). Niche: ${discovery.project.niche}. Pages: ${JSON.stringify(priorityPages.map((p) => ({ url: p.url, title: p.title, metaDescription: p.metaDescription, h1: p.h1, intent: p.intent, issues: p.issues })))}. Reverse-silo link opportunities: ${JSON.stringify(crawlState.graph.reverseSiloOpportunities)}. Return strict JSON: {"metaPatches":[{"targetUrl":"...","proposedTitle":"50-60 chars","proposedMetaDescription":"140-155 chars","proposedH1":"...","rationale":"..."}],"graphSchema":{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"${discovery.origin}/#org","name":"${discovery.project.brand_name}","url":"${discovery.origin}"},{"@type":"WebSite","@id":"${discovery.origin}/#website","url":"${discovery.origin}","publisher":{"@id":"${discovery.origin}/#org"}}]},"contextualLinks":[{"fromUrl":"...","toUrl":"...","anchorText":"natural anchor"}]}`;
      const aiOut = await generateStructuredJson<{ metaPatches: Array<{ targetUrl: string; proposedTitle: string; proposedMetaDescription: string; proposedH1?: string; rationale: string }>; graphSchema: Record<string, unknown>; contextualLinks: Array<{ fromUrl: string; toUrl: string; anchorText: string }> }>({ runId, stepKey: "dept3_onpage_linking", tier: "reasoning", prompt });
      const patchCount = aiOut.data.metaPatches?.length ?? 0;
      await markStep(runId, 3, "dept3_onpage_linking", "completed", `${patchCount} meta/H1 patches + @graph JSON-LD ready`, aiOut.data as unknown as Record<string, unknown>, Date.now() - t0);
      return aiOut.data;
    });
    const dept4 = await step.run("dept-4-content-geo", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 4: E-E-A-T, GEO & Off-Page Strategist", 78);
      await markStep(runId, 4, "dept4_content_geo", "running", "Running Cannibalization Shield & E-E-A-T briefs...");
      const admin = getSupabaseAdmin();
      const topKws = (dept2.keywordOpportunities ?? []).slice(0, 4);
      const shieldResults: Array<{ keyword: string; action: "create_new" | "expand_existing"; matchedUrl?: string; similarity?: number }> = [];
      for (const k of topKws) {
        const vec = await embedText768(k.keyword);
        let matchedUrl: string | undefined;
        let maxSim = 0;
        if (vec) {
          const { data: matches } = await admin.rpc("match_crawl_pages", { p_project_id: projectId, p_query_embedding: vec, p_match_threshold: 0.75, p_match_count: 1 });
          if (Array.isArray(matches) && matches.length > 0) { matchedUrl = matches[0].url; maxSim = matches[0].similarity; }
        }
        shieldResults.push({ keyword: k.keyword, action: matchedUrl ? "expand_existing" : "create_new", matchedUrl, similarity: maxSim });
      }
      const brandStory = String((discovery.project.brand_context as Record<string, unknown>)?.story || "");
      const prompt = `You are Dept 4 E-E-A-T Content, GEO & Off-Page Strategist. Brand: ${discovery.project.brand_name} (${discovery.origin}). Niche: ${discovery.project.niche}. Brand Proof: ${brandStory}. Locations: ${JSON.stringify(discovery.project.target_locations)}. Cannibalization check results: ${JSON.stringify(shieldResults)}. Competitor gap: ${dept2.competitorGapSummary}. Return strict JSON: {"contentBriefs":[{"targetKeyword":"...","action":"create_new|expand_existing","targetUrlOrSlug":"...","title":"...","geoAnswerBlock":"45-word direct answer","h2Outline":["...","...","..."]}],"offPageCitations":["directory or PR platform 1","directory or PR platform 2","directory or PR platform 3"],"llmsTxtSnippet":"# ${discovery.project.brand_name}\\n> Concise description"}`;
      const aiOut = await generateStructuredJson<{ contentBriefs: Array<{ targetKeyword: string; action: string; targetUrlOrSlug: string; title: string; geoAnswerBlock: string; h2Outline: string[] }>; offPageCitations: string[]; llmsTxtSnippet: string }>({ runId, stepKey: "dept4_content_geo", tier: "reasoning", prompt });
      await markStep(runId, 4, "dept4_content_geo", "completed", `${aiOut.data.contentBriefs?.length ?? 0} E-E-A-T briefs + ${aiOut.data.offPageCitations?.length ?? 0} Off-Page targets`, { shieldResults, ...aiOut.data } as Record<string, unknown>, Date.now() - t0);
      return { shieldResults, ...aiOut.data };
    });
    await step.run("dept-5-executive-qa", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 5: Executive SEO Director QA & Dispatch", 94);
      await markStep(runId, 5, "dept5_executive_qa", "running", "Scoring Impact vs Effort & dispatching Safe Auto-Pilot...");
      const admin = getSupabaseAdmin();
      let { data: conn } = await admin.from("site_connections").select("*").eq("project_id", projectId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (!conn) {
        const { data: createdConn } = await admin.from("site_connections").insert({ project_id: projectId, platform: "js_fallback", connector_config: { rootUrl: discovery.origin }, encrypted_secrets: encryptSecrets({}), is_verified: false, health_status: "auto_created" }).select("*").single();
        conn = createdConn;
      }
      const cutoffIso = new Date(Date.now() - 21 * 86400000).toISOString();
      const { data: recentApplied } = await admin.from("change_logs").select("target_url").eq("project_id", projectId).eq("status", "applied").gte("applied_at", cutoffIso);
      const recentUrls = new Set((recentApplied ?? []).map((r) => r.target_url));
      const connector = conn ? createConnector(conn as unknown as ConnectionRow) : null;
      let autoApplied = 0; let queuedApproval = 0;
      for (const patch of (dept3.metaPatches ?? []).slice(0, 6)) {
        const { data: rec } = await admin.from("seo_recommendations").insert({
          run_id: runId, project_id: projectId, target_url: patch.targetUrl, change_type: "meta_tags", risk_level: "low_technical", impact_score: 8, effort_score: 2, qa_verdict: "approved", rationale: patch.rationale, proposed_payload: patch,
        }).select("id").single();
        if (!conn) continue;
        const canAuto = discovery.project.automation_mode === "safe_autopilot" && connector && !recentUrls.has(patch.targetUrl) && autoApplied < 2;
        if (canAuto && connector) {
          const res = await connector.applyMutation({ type: "meta_tags", targetUrl: patch.targetUrl, title: patch.proposedTitle, metaDescription: patch.proposedMetaDescription }).catch(() => null);
          if (res?.success) {
            await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: patch.targetUrl, change_type: "meta_tags", status: "applied", previous_state: res.previousState, new_state: res.newState, external_reference: res.externalReference, applied_by: "system:safe_autopilot", applied_at: new Date().toISOString() });
            autoApplied++; continue;
          }
        }
        await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: patch.targetUrl, change_type: "meta_tags", status: "pending_approval", previous_state: { targetUrl: patch.targetUrl }, new_state: patch, applied_by: "system:copilot_queue" });
        queuedApproval++;
      }
      if (dept3.graphSchema && conn) {
        const { data: rec } = await admin.from("seo_recommendations").insert({
          run_id: runId, project_id: projectId, target_url: `${discovery.origin}/`, change_type: "json_ld", risk_level: "low_technical", impact_score: 9, effort_score: 2, qa_verdict: "approved", rationale: "Unified @graph JSON-LD boosts Google & AI Search entity understanding.", proposed_payload: dept3.graphSchema,
        }).select("id").single();
        await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: `${discovery.origin}/`, change_type: "json_ld", status: "pending_approval", previous_state: { targetUrl: `${discovery.origin}/` }, new_state: dept3.graphSchema, applied_by: "system:copilot_queue" });
        queuedApproval++;
      }
      for (const brief of (dept4.contentBriefs ?? []).slice(0, 3)) {
        await admin.from("seo_recommendations").insert({
          run_id: runId, project_id: projectId, target_url: brief.targetUrlOrSlug, change_type: brief.action === "expand_existing" ? "page_rewrite" : "new_article", risk_level: "high_structural", impact_score: 9, effort_score: 6, qa_verdict: "approved_for_copilot", rationale: `Target KW: ${brief.targetKeyword} • GEO Answer Ready`, proposed_payload: brief,
        });
      }
      const penalty = Math.min(50, crawlState.totalIssues * 4 + (discovery.robots.blockedAiSearchBots.length * 10) + (crawlState.graph.anchorCollisions.length * 3));
      const score = Math.max(20, 100 - penalty);
      const summary = { score, crawledPages: crawlState.pageCount, totalIssues: crawlState.totalIssues, keywordOpportunities: dept2.keywordOpportunities, offPageCitations: dept4.offPageCitations, llmsTxtSnippet: dept4.llmsTxtSnippet, contextualLinks: dept3.contextualLinks, autoApplied, queuedApproval };
      await markStep(runId, 5, "dept5_executive_qa", "completed", `QA Done: ${score}/100 • Auto-applied ${autoApplied} • Queued ${queuedApproval}`, summary, Date.now() - t0);
      await markRunCompleted(runId, projectId, score, summary);
    });
    return { ok: true, runId };
  }
);
