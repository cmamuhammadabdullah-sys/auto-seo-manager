import { InternalEdge } from "./crawler";
export interface GraphInputNode { url: string; pageIntent: string; outboundInternal: InternalEdge[]; }
export interface GraphNodeMetrics { url: string; clickDepth: number; inboundCount: number; outboundCount: number; linkRank: number; isOrphan: boolean; isStarvedMoneyPage: boolean; }
export interface AnchorCollision { anchorText: string; targetUrls: string[]; }
export interface ReverseSiloOpportunity { fromUrl: string; toUrl: string; reason: string; }
export interface LinkGraphAnalysis { nodes: Record<string, GraphNodeMetrics>; orphanCount: number; deepPageCount: number; starvedMoneyCount: number; anchorCollisions: AnchorCollision[]; reverseSiloOpportunities: ReverseSiloOpportunity[]; }
export function analyzeInternalLinkGraph(pages: GraphInputNode[], rootBaseUrl: string): LinkGraphAnalysis {
  const urls = pages.map((p) => p.url);
  const urlSet = new Set(urls);
  const adj = new Map<string, string[]>();
  const inbound = new Map<string, InternalEdge[]>();
  for (const u of urls) { adj.set(u, []); inbound.set(u, []); }
  const anchorTargets = new Map<string, Set<string>>();
  for (const p of pages) {
    const validOut = p.outboundInternal.filter((e) => urlSet.has(e.toUrl) && e.toUrl !== p.url);
    adj.set(p.url, validOut.map((e) => e.toUrl));
    for (const e of validOut) {
      inbound.get(e.toUrl)?.push(e);
      const cleanAnchor = (e.anchorText || "").trim().toLowerCase();
      if (cleanAnchor.length >= 4 && !/^(read more|learn more|click here|home|view|here)$/.test(cleanAnchor)) {
        const set = anchorTargets.get(cleanAnchor) ?? new Set<string>();
        set.add(e.toUrl);
        anchorTargets.set(cleanAnchor, set);
      }
    }
  }
  const cleanRoot = rootBaseUrl.replace(/\/+$/, "");
  const rootUrl = urls.find((u) => u.replace(/\/+$/, "") === cleanRoot) || urls[0];
  const depth = new Map<string, number>();
  if (rootUrl) {
    depth.set(rootUrl, 0);
    const queue = [rootUrl];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const d = depth.get(curr)!;
      for (const nxt of adj.get(curr) ?? []) {
        if (!depth.has(nxt)) { depth.set(nxt, d + 1); queue.push(nxt); }
      }
    }
  }
  const n = Math.max(urls.length, 1);
  const damping = 0.85;
  let ranks = new Map<string, number>();
  for (const u of urls) ranks.set(u, 1 / n);
  for (let iter = 0; iter < 20; iter++) {
    const nextRanks = new Map<string, number>();
    let danglingSum = 0;
    for (const u of urls) { if ((adj.get(u)?.length ?? 0) === 0) danglingSum += ranks.get(u) ?? 0; }
    for (const u of urls) {
      let sum = 0;
      for (const edge of inbound.get(u) ?? []) {
        const outLen = adj.get(edge.fromUrl)?.length ?? 1;
        sum += (ranks.get(edge.fromUrl) ?? 0) / Math.max(outLen, 1);
      }
      nextRanks.set(u, (1 - damping) / n + damping * (sum + danglingSum / n));
    }
    ranks = nextRanks;
  }
  const avgRank = 1 / n;
  const nodes: Record<string, GraphNodeMetrics> = {};
  let orphanCount = 0; let deepPageCount = 0; let starvedMoneyCount = 0;
  for (const p of pages) {
    const inCount = inbound.get(p.url)?.length ?? 0;
    const outCount = adj.get(p.url)?.length ?? 0;
    const d = depth.get(p.url) ?? 99;
    const lr = Number((ranks.get(p.url) ?? 0).toFixed(6));
    const isOrphan = p.url !== rootUrl && inCount === 0;
    const isStarved = (p.pageIntent === "money_page" || p.pageIntent === "bridge_page") && lr < avgRank * 0.85 && p.url !== rootUrl;
    if (isOrphan) orphanCount++;
    if (d >= 4 && d < 99) deepPageCount++;
    if (isStarved) starvedMoneyCount++;
    nodes[p.url] = { url: p.url, clickDepth: d, inboundCount: inCount, outboundCount: outCount, linkRank: lr, isOrphan, isStarvedMoneyPage: isStarved };
  }
  const anchorCollisions: AnchorCollision[] = [];
  for (const [anchorText, targets] of anchorTargets.entries()) { if (targets.size > 1) anchorCollisions.push({ anchorText, targetUrls: Array.from(targets) }); }
  const reverseSiloOpportunities: ReverseSiloOpportunity[] = [];
  const pillars = pages.filter((p) => p.pageIntent === "support_pillar").sort((a, b) => (nodes[b.url]?.linkRank ?? 0) - (nodes[a.url]?.linkRank ?? 0));
  const moneyTargets = pages.filter((p) => p.pageIntent === "money_page" || p.pageIntent === "bridge_page");
  for (const m of moneyTargets) {
    if (m.url === rootUrl) continue;
    const senders = inbound.get(m.url)?.map((e) => e.fromUrl) ?? [];
    const candidate = pillars.find((pil) => pil.url !== m.url && !senders.includes(pil.url));
    if (candidate) reverseSiloOpportunities.push({ fromUrl: candidate.url, toUrl: m.url, reason: "Funnel authority from top Support Pillar to Money Page" });
  }
  return { nodes, orphanCount, deepPageCount, starvedMoneyCount, anchorCollisions: anchorCollisions.slice(0, 10), reverseSiloOpportunities: reverseSiloOpportunities.slice(0, 10) };
}
