const STOP_WORDS = new Set(["the", "a", "an", "for", "of", "and", "or", "to", "in", "on", "with", "by", "best", "top", "free", "instant", "online", "smart", "ultimate", "guide", "complete", "2024", "2025", "2026", "2027", "us", "uk"]);
const SYNONYMS: Record<string, string> = { calculator: "tool", estimator: "tool", checker: "tool", generator: "tool", analyzer: "tool", converter: "tool", planner: "tool", tracker: "tool", builder: "tool", pricing: "cost", price: "cost", fees: "cost", fee: "cost", freelance: "freelancer", self: "freelancer", employed: "freelancer" };
export function extractIntentStems(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const stems = new Set<string>();
  for (const w of words) {
    if (STOP_WORDS.has(w) || w.length < 2) continue;
    stems.add(SYNONYMS[w] || w);
  }
  return stems;
}
export function jaccardStemOverlap(a: string, b: string): number {
  const sa = extractIntentStems(a);
  const sb = extractIntentStems(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) { if (sb.has(x)) inter++; }
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}
export function findNearDuplicate(candidate: string, existingList: string[], threshold = 0.55): { duplicate: boolean; matched?: string; score: number } {
  let best = 0; let matched: string | undefined;
  for (const item of existingList) {
    if (!item) continue;
    const score = jaccardStemOverlap(candidate, item);
    if (score > best) { best = score; matched = item; }
  }
  return { duplicate: best >= threshold, matched, score: Number(best.toFixed(2)) };
}
