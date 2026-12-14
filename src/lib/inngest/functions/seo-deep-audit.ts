import * as cheerio from "cheerio";
import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { assertSafePublicUrl } from "@/lib/security/ssrf-guard";
import { auditRobotsAndDiscover, crawlSinglePage, InternalEdge } from "@/lib/seo/crawler";
import { fetchPageSpeedMobile } from "@/lib/seo/pagespeed";
import { fetchOpenPageRank } from "@/lib/seo/open-pagerank";
import { analyzeInternalLinkGraph } from "@/lib/seo/link-graph";
import { embedText768, generateRawText, generateStructuredJson } from "@/lib/ai/gemini-client";
import { fetchSuggestBatch } from "@/lib/seo/suggest-queue";
import { spyCompetitors } from "@/lib/seo/competitor-spy";
import { discoverGroundedCompetitors } from "@/lib/seo/competitor-discovery";
import { encryptSecrets } from "@/lib/security/encryption";
import { createConnector, ConnectionRow } from "@/lib/connectors/registry";
import { pingIndexNow } from "@/lib/seo/indexnow";
import { assertRunBudget, markRunCompleted, markRunProgress, markStep } from "@/lib/orchestrator/run-logger";
export const seoDeepAudit = inngest.createFunction(
  {
    id: "seo-deep-audit",
    triggers: [{ event: "seo/run.requested" }],
    concurrency: [{ limit: 1 }],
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
      await markRunProgress(runId, "Dept 1: Discovering Subpaths, Bots & CWV", 8);
      await markStep(runId, 1, "dept1_technical", "running", "Auditing robots.txt, AI/AdSense bots & sitemap...");
      const admin = getSupabaseAdmin();
      const { data: project } = await admin.from("projects").select("id, brand_name, root_url, niche, target_locations, primary_languages, competitors, brand_context, automation_mode, is_agency_hub, max_crawl_pages, site_status").eq("id", projectId).single();
      if (!project || project.site_status !== "active") throw new Error("Project missing or inactive");
      const settings = await getSystemSettings();
      const baseCap = project.is_agency_hub ? 120 : 60;
      const limit = settings.enforce_tier_limits ? Math.min(project.max_crawl_pages || 50, 50) : Math.min(project.max_crawl_pages || baseCap, baseCap);
      const [disc, cwv, opr] = await Promise.all([
        auditRobotsAndDiscover(project.root_url, limit),
        fetchPageSpeedMobile(project.root_url),
        fetchOpenPageRank([project.root_url, ...((project.competitors as string[]) || [])]),
      ]);
      const rootHost = new URL(project.root_url).hostname;
      if (typeof opr[rootHost] === "number") await admin.from("projects").update({ open_pagerank_score: opr[rootHost] }).eq("id", projectId);
      return { project, baseUrl: disc.baseUrl, origin: disc.origin, basePath: disc.basePath, robots: disc.robots, seedUrls: disc.seedUrls, cwv, opr, limit, startedMs: t0 };
    });
    let queue = [...discovery.seedUrls];
    const visited = new Set<string>();
    const maxBatches = Math.min(6, Math.ceil(discovery.limit / 20));
    for (let b = 0; b < maxBatches; b++) {
      if (queue.length === 0 || visited.size >= discovery.limit) break;
      const batchResult = await step.run(`dept-1-crawl-batch-${b}`, async () => {
        const admin = getSupabaseAdmin();
        const { data: existingRows } = await admin.from("crawl_pages").select("url, content_hash").eq("project_id", projectId);
        const hashMap = new Map((existingRows ?? []).map((r) => [r.url, r.content_hash]));
        const nextQueue: string[] = [];
        let crawledNow = 0;
        while (queue.length > 0 && crawledNow < 20 && visited.size < discovery.limit) {
          const chunk = queue.splice(0, 5).filter((u) => !visited.has(u));
          if (chunk.length === 0) break;
          chunk.forEach((u) => visited.add(u));
          const results = await Promise.all(chunk.map((u) => crawlSinglePage(u, discovery.origin, discovery.basePath).catch(() => null)));
          for (const p of results) {
            if (!p) continue;
            crawledNow++;
            const unchanged = hashMap.get(p.url) === p.contentHash;
            const vec = unchanged ? null : await embedText768(`${p.title} | ${p.h1} | ${p.metaDescription} | ${p.url}`);
            await admin.from("crawl_pages").upsert({
              project_id: projectId, last_run_id: runId, url: p.url, canonical_url: p.canonicalUrl || null, http_status: p.httpStatus, title: p.title || null, meta_description: p.metaDescription || null, h1: p.h1 || null, word_count: p.wordCount, outbound_links_count: p.outboundInternal.length, outbound_urls: p.outboundInternal, content_hash: p.contentHash, page_intent: p.pageIntent, issues: p.issues, cwv_metrics: p.url.replace(/\/+$/, "") === discovery.baseUrl ? discovery.cwv : null, serp_fingerprint: p.serpFingerprint, ...(vec ? { content_embedding: vec } : {}), last_crawled_at: new Date().toISOString(),
            }, { onConflict: "project_id,url" });
            for (const e of p.outboundInternal) { if (!visited.has(e.toUrl)) nextQueue.push(e.toUrl); }
          }
        }
        return { crawledNow, visitedList: Array.from(visited), nextQueue: Array.from(new Set(nextQueue)).slice(0, 120) };
      });
      batchResult.visitedList.forEach((u) => visited.add(u));
      queue = Array.from(new Set([...queue, ...batchResult.nextQueue])).filter((u) => !visited.has(u));
    }
    const graphSummary = await step.run("dept-1-link-graph", async () => {
      const admin = getSupabaseAdmin();
      const { data: dbPages } = await admin.from("crawl_pages").select("id, url, title, meta_description, h1, http_status, page_intent, issues, outbound_urls, serp_fingerprint").eq("project_id", projectId).eq("last_run_id", runId);
      const allPages = dbPages ?? [];
      const graph = analyzeInternalLinkGraph(allPages.map((p) => ({ url: p.url, pageIntent: p.page_intent, outboundInternal: (p.outbound_urls as InternalEdge[]) || [] })), discovery.baseUrl);
      let totalIssues = 0;
      for (const p of allPages) {
        const g = graph.nodes[p.url];
        const baseIssues = Array.isArray(p.issues) ? (p.issues as string[]).filter((x) => !["orphan_page", "deep_click_depth_4plus", "starved_money_page"].includes(x)) : [];
        if (g?.isOrphan) baseIssues.push("orphan_page");
        if (g && g.clickDepth >= 4 && g.clickDepth < 99) baseIssues.push("deep_click_depth_4plus");
        if (g?.isStarvedMoneyPage) baseIssues.push("starved_money_page");
        totalIssues += baseIssues.length;
        await admin.from("crawl_pages").update({ click_depth: g?.clickDepth ?? 99, inbound_links_count: g?.inboundCount ?? 0, internal_link_rank: g?.linkRank ?? 0, issues: baseIssues }).eq("id", p.id);
      }
      const pillarPct = discovery.project.is_agency_hub ? 0.5 : 0.3;
      const topPillars = allPages.filter((x) => x.page_intent === "support_pillar").sort((a, b) => (graph.nodes[b.url]?.linkRank ?? 0) - (graph.nodes[a.url]?.linkRank ?? 0)).slice(0, Math.max(1, Math.ceil(allPages.length * pillarPct)));
      for (const pil of topPillars.slice(0, 6)) {
        try {
          const safePil = await assertSafePublicUrl(pil.url);
          const htmlRes = await fetch(safePil.href, { signal: AbortSignal.timeout(4000) });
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
      await markStep(runId, 1, "dept1_technical", "completed", `Crawled ${allPages.length} pages • ${totalIssues} issues • AdSense bot: ${discovery.robots.blockedAdsenseBot ? "Blocked!" : "OK"}`, { pageCount: allPages.length, totalIssues }, Date.now() - discovery.startedMs);
      return { pageCount: allPages.length, totalIssues, graph: { orphanCount: graph.orphanCount, deepPageCount: graph.deepPageCount, starvedMoneyCount: graph.starvedMoneyCount, anchorCollisions: graph.anchorCollisions, reverseSiloOpportunities: graph.reverseSiloOpportunities }, pagesSummary: allPages.slice(0, 12).map((p) => ({ url: p.url, title: p.title, metaDescription: p.meta_description, h1: p.h1, status: p.http_status, issues: p.issues, intent: p.page_intent, fingerprint: p.serp_fingerprint })) };
    });
    const dept2 = await step.run("dept-2-intelligence", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 2: Grounded Competitors & Suggest", 38);
      await markStep(runId, 2, "dept2_intelligence", "running", "Auto-discovering competitors & keywords...");
      const admin = getSupabaseAdmin();
      const niche = discovery.project.niche;
      let comps = Array.isArray(discovery.project.competitors) ? (discovery.project.competitors as string[]) : [];
      if (comps.length === 0) {
        comps = await discoverGroundedCompetitors(niche, new URL(discovery.baseUrl).hostname, runId);
        if (comps.length > 0) await admin.from("projects").update({ competitors: comps }).eq("id", projectId);
      }
      const [suggestMap, compSnaps] = await Promise.all([
        fetchSuggestBatch([niche, `best ${niche}`, `${niche} calculator`, `${niche} vs`], 4),
        spyCompetitors(comps),
      ]);
      const prompt = `Dept 2 SEO Strategist. Brand: ${discovery.project.brand_name}. Niche: ${niche}. Suggest: ${JSON.stringify(suggestMap)}. Competitors: ${JSON.stringify(compSnaps.map((c) => ({ domain: c.domain, title: c.title, h1: c.h1 })))}. Return strict JSON: {"keywordOpportunities":[{"keyword":"...","intent":"commercial|informational|comparison","priority":"high|medium"}],"competitorGapSummary":"1 short sentence"}`;
      const aiOut = await generateStructuredJson<{ keywordOpportunities: Array<{ keyword: string; intent: string; priority: string }>; competitorGapSummary: string }>({ runId, stepKey: "dept2_intelligence", tier: "fast", prompt });
      await markStep(runId, 2, "dept2_intelligence", "completed", `Found ${aiOut.data.keywordOpportunities?.length ?? 0} KWs • ${comps.length} verified competitors (${aiOut.modelUsed})`, { comps, ai: aiOut.data }, Date.now() - t0);
      return { ...aiOut.data, comps };
    });
    await step.sleep("pace-d3", "4s");
    const dept3 = await step.run("dept-3-onpage-linking", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 3: Playbook-Tuned On-Page & Schema", 58);
      await markStep(runId, 3, "dept3_onpage_linking", "running", "Applying self-learning playbooks & schema...");
      const { data: playbooks } = await getSupabaseAdmin().from("seo_playbooks").select("tactic_key, rule_instruction").eq("is_active", true).limit(5);
      const prompt = `Dept 3 On-Page & Schema Architect. Brand: ${discovery.project.brand_name} (${discovery.baseUrl}). Niche: ${discovery.project.niche}. Playbooks: ${JSON.stringify(playbooks ?? [])}. Pages: ${JSON.stringify(graphSummary.pagesSummary.slice(0, 8))}. Reverse-silo links: ${JSON.stringify(graphSummary.graph.reverseSiloOpportunities)}. Return strict JSON: {"metaPatches":[{"targetUrl":"...","proposedTitle":"50-60 chars","proposedMetaDescription":"140-155 chars","rationale":"..."}],"graphSchema":{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"${discovery.baseUrl}/#org","name":"${discovery.project.brand_name}","url":"${discovery.baseUrl}"},{"@type":"WebSite","@id":"${discovery.baseUrl}/#website","url":"${discovery.baseUrl}","publisher":{"@id":"${discovery.baseUrl}/#org"}}]},"contextualLinks":[{"fromUrl":"...","toUrl":"...","anchorText":"natural anchor"}]}`;
      const aiOut = await generateStructuredJson<{ metaPatches: Array<{ targetUrl: string; proposedTitle: string; proposedMetaDescription: string; rationale: string }>; graphSchema: Record<string, unknown>; contextualLinks: Array<{ fromUrl: string; toUrl: string; anchorText: string }> }>({ runId, stepKey: "dept3_onpage_linking", tier: "reasoning", prompt });
      await markStep(runId, 3, "dept3_onpage_linking", "completed", `${aiOut.data.metaPatches?.length ?? 0} meta patches + @graph JSON-LD ready`, aiOut.data as unknown as Record<string, unknown>, Date.now() - t0);
      return aiOut.data;
    });
    await step.sleep("pace-d4", "4s");
    const dept4 = await step.run("dept-4-content-geo", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 4: 10-Page Silo & #1 Auto-Draft", 78);
      await markStep(runId, 4, "dept4_content_geo", "running", "Mapping 10-page topical silo & building #1 winner...");
      const admin = getSupabaseAdmin();
      const topKws = (dept2.keywordOpportunities ?? []).slice(0, 4);
      const shieldResults: Array<{ keyword: string; action: "create_new" | "expand_existing"; matchedUrl?: string }> = [];
      for (const k of topKws) {
        const vec = await embedText768(k.keyword);
        let matchedUrl: string | undefined;
        if (vec) {
          const { data: matches } = await admin.rpc("match_crawl_pages", { p_project_id: projectId, p_query_embedding: vec, p_match_threshold: 0.75, p_match_count: 1 });
          if (Array.isArray(matches) && matches.length > 0) matchedUrl = matches[0].url;
        }
        shieldResults.push({ keyword: k.keyword, action: matchedUrl ? "expand_existing" : "create_new", matchedUrl });
      }
      const brandStory = String((discovery.project.brand_context as Record<string, unknown>)?.story || "");
      const prompt = `Dept 4 E-E-A-T & AEO/GEO Strategist. Brand: ${discovery.project.brand_name} (${discovery.baseUrl}). Niche: ${discovery.project.niche}. Proof: ${brandStory}. Shield: ${JSON.stringify(shieldResults)}. Gap: ${dept2.competitorGapSummary}. Design a cohesive 10-page topical plan (scored 1-100) and pick the top 3 briefs with #1 best overall. Return strict JSON: {"tenPageRoadmap":[{"title":"...","slug":"...","intent":"pillar|tool|comparison|money","score":92}],"contentBriefs":[{"targetKeyword":"...","action":"create_new|expand_existing","targetUrlOrSlug":"...","title":"...","geoAnswerBlock":"45-word answer","h2Outline":["...","...","..."]}],"offPageCitations":["source 1","source 2"],"llmsTxtSnippet":"# ${discovery.project.brand_name}"}`;
      const aiOut = await generateStructuredJson<{ tenPageRoadmap: Array<{ title: string; slug: string; intent: string; score: number }>; contentBriefs: Array<{ targetKeyword: string; action: string; targetUrlOrSlug: string; title: string; geoAnswerBlock: string; h2Outline: string[]; fullHtmlDraft?: string }>; offPageCitations: string[]; llmsTxtSnippet: string }>({ runId, stepKey: "dept4_content_geo", tier: "reasoning", prompt });
      if (aiOut.data.contentBriefs?.[0]) {
        const top = aiOut.data.contentBriefs[0];
        try {
          const draftOut = await generateRawText({ runId, stepKey: "dept4_auto_draft_1", tier: "fast", system: "Output clean standalone HTML article body (<article>...</article>) with >=800 words, a 45-word bold AEO answer block, 1 comparison <table>, and FAQPage JSON-LD. Zero fluff.", prompt: `Write complete E-E-A-T article for ${discovery.project.brand_name} (${discovery.baseUrl}). Title: ${top.title}. Keyword: ${top.targetKeyword}. AEO Block: ${top.geoAnswerBlock}. Outline: ${JSON.stringify(top.h2Outline)}` });
          top.fullHtmlDraft = draftOut.text;
        } catch {}
      }
      await markStep(runId, 4, "dept4_content_geo", "completed", `10-Page Silo Mapped • #1 Draft Pre-Built (${aiOut.data.contentBriefs?.length ?? 0} briefs)`, { shieldResults, ...aiOut.data } as Record<string, unknown>, Date.now() - t0);
      return { shieldResults, ...aiOut.data };
    });
    await step.run("dept-5-executive-qa", async () => {
      const t0 = Date.now();
      await assertRunBudget(runId);
      await markRunProgress(runId, "Dept 5: Schema-Safe QA & Dispatch", 94);
      const admin = getSupabaseAdmin();
      let { data: conn } = await admin.from("site_connections").select("*").eq("project_id", projectId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (!conn) {
        const { data: createdConn } = await admin.from("site_connections").insert({ project_id: projectId, platform: "js_fallback", connector_config: { rootUrl: discovery.baseUrl }, encrypted_secrets: encryptSecrets({}), is_verified: false, health_status: "auto_created" }).select("*").single();
        conn = createdConn;
      }
      const cutoffIso = new Date(Date.now() - 21 * 86400000).toISOString();
      const { data: recentApplied } = await admin.from("change_logs").select("target_url").eq("project_id", projectId).eq("status", "applied").gte("applied_at", cutoffIso);
      const recentUrls = new Set((recentApplied ?? []).map((r) => r.target_url));
      const connector = conn ? createConnector(conn as unknown as ConnectionRow) : null;
      const appliedUrls: string[] = []; let autoApplied = 0; let queuedApproval = 0;
      for (const patch of (dept3.metaPatches ?? []).slice(0, 10)) {
        const { data: rec } = await admin.from("seo_recommendations").insert({ run_id: runId, project_id: projectId, target_url: patch.targetUrl, change_type: "meta_tags", risk_level: "low_technical", impact_score: 8, effort_score: 2, qa_verdict: "approved", rationale: patch.rationale, proposed_payload: patch }).select("id").single();
        if (!conn) continue;
        const canAuto = discovery.project.automation_mode === "safe_autopilot" && connector && !recentUrls.has(patch.targetUrl);
        if (canAuto && connector) {
          const res = await connector.applyMutation({ type: "meta_tags", targetUrl: patch.targetUrl, title: patch.proposedTitle, metaDescription: patch.proposedMetaDescription }).catch(() => null);
          if (res?.success) {
            await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: patch.targetUrl, change_type: "meta_tags", status: "applied", previous_state: res.previousState, new_state: res.newState, external_reference: res.externalReference, applied_by: "system:safe_autopilot", applied_at: new Date().toISOString() });
            appliedUrls.push(patch.targetUrl); autoApplied++; continue;
          }
        }
        await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: patch.targetUrl, change_type: "meta_tags", status: "pending_approval", previous_state: { targetUrl: patch.targetUrl }, new_state: patch, applied_by: "system:copilot_queue" });
        queuedApproval++;
      }
      const homeSummary = graphSummary.pagesSummary.find((p) => p.url.replace(/\/+$/, "") === discovery.baseUrl);
      const existingTypes = ((homeSummary?.fingerprint as { jsonLdTypes?: string[] } | undefined)?.jsonLdTypes) ?? [];
      const hasExistingOrg = existingTypes.some((t) => /organization|website/i.test(t));
      if (dept3.graphSchema && conn) {
        const { data: rec } = await admin.from("seo_recommendations").insert({ run_id: runId, project_id: projectId, target_url: discovery.baseUrl, change_type: "json_ld", risk_level: "low_technical", impact_score: 9, effort_score: 2, qa_verdict: hasExistingOrg ? "review_schema_collision" : "approved", rationale: hasExistingOrg ? "Existing Organization/WebSite JSON-LD detected: review in Co-Pilot to avoid duplicates." : "Unified @graph JSON-LD boosts Google & AI Search entity understanding.", proposed_payload: dept3.graphSchema }).select("id").single();
        if (discovery.project.automation_mode === "safe_autopilot" && !hasExistingOrg && connector && !recentUrls.has(discovery.baseUrl)) {
          const res = await connector.applyMutation({ type: "json_ld", targetUrl: discovery.baseUrl, schemaPayload: dept3.graphSchema }).catch(() => null);
          if (res?.success) {
            await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: discovery.baseUrl, change_type: "json_ld", status: "applied", previous_state: res.previousState, new_state: res.newState, external_reference: res.externalReference, applied_by: "system:safe_autopilot", applied_at: new Date().toISOString() });
            autoApplied++;
          }
        } else {
          await admin.from("change_logs").insert({ project_id: projectId, recommendation_id: rec?.id ?? null, connection_id: conn.id, target_url: discovery.baseUrl, change_type: "json_ld", status: "pending_approval", previous_state: { targetUrl: discovery.baseUrl }, new_state: dept3.graphSchema, applied_by: "system:copilot_queue" });
          queuedApproval++;
        }
      }
      for (const brief of (dept4.contentBriefs ?? []).slice(0, 3)) {
        await admin.from("seo_recommendations").insert({ run_id: runId, project_id: projectId, target_url: brief.targetUrlOrSlug, change_type: brief.action === "expand_existing" ? "page_rewrite" : "new_article", risk_level: "high_structural", impact_score: 9, effort_score: 6, qa_verdict: brief.fullHtmlDraft ? "pre_drafted_ready" : "approved_for_copilot", rationale: `Target KW: ${brief.targetKeyword} • GEO Answer Ready`, proposed_payload: brief });
      }
      if (appliedUrls.length > 0 && process.env.INDEXNOW_KEY) {
        await pingIndexNow({ host: discovery.origin.replace(/^https?:\/\//, ""), key: process.env.INDEXNOW_KEY, keyLocation: `${discovery.origin}/${process.env.INDEXNOW_KEY}.txt`, urlList: appliedUrls }).catch(() => null);
      }
      const penalty = Math.min(50, graphSummary.totalIssues * 3 + (discovery.robots.blockedAiSearchBots.length * 10) + (discovery.robots.blockedAdsenseBot ? 10 : 0) + (graphSummary.graph.anchorCollisions.length * 3));
      const score = Math.max(20, 100 - penalty);
      const summary = { score, crawledPages: graphSummary.pageCount, totalIssues: graphSummary.totalIssues, keywordOpportunities: dept2.keywordOpportunities, tenPageRoadmap: dept4.tenPageRoadmap, offPageCitations: dept4.offPageCitations, llmsTxtSnippet: dept4.llmsTxtSnippet, contextualLinks: dept3.contextualLinks, autoApplied, queuedApproval };
      await markStep(runId, 5, "dept5_executive_qa", "completed", `QA Done: ${score}/100 • Auto-applied ${autoApplied} • Queued ${queuedApproval}`, summary, Date.now() - t0);
      await markRunCompleted(runId, projectId, score, summary);
    });
    return { ok: true, runId };
  }
);
