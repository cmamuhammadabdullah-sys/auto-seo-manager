import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/lib/supabase/server";
export type AiTier = "fast" | "reasoning" | "executive";
const TIER_MODELS: Record<AiTier, string[]> = {
  fast: ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash"],
  reasoning: ["gemini-4-neon", "gemini-4-hydrogen", "gemini-3.8-flash"],
  executive: ["gemini-4-carbon", "gemini-4-neon", "gemini-4-hydrogen"],
};
function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}
export async function generateStructuredJson<T>(params: { runId?: string; stepKey: string; tier: AiTier; prompt: string; apiKeyOverride?: string }): Promise<{ data: T; modelUsed: string }> {
  const apiKey = params.apiKeyOverride || process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");
  const ai = new GoogleGenAI({ apiKey });
  const candidates = TIER_MODELS[params.tier];
  let lastErr: unknown = null;
  for (const model of candidates) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: params.prompt,
        config: { responseMimeType: "application/json", temperature: 0.25 },
      });
      const clean = extractJsonString(res.text || "{}");
      const parsed = JSON.parse(clean) as T;
      if (params.runId) {
        const u = res.usageMetadata;
        const inTok = u?.promptTokenCount ?? 0;
        const outTok = u?.candidatesTokenCount ?? 0;
        const thinkTok = u?.thoughtsTokenCount ?? 0;
        const estCost = Number(((inTok * 0.0000005) + ((outTok + thinkTok) * 0.000002)).toFixed(6));
        const admin = getSupabaseAdmin();
        await admin.from("token_usage_ledger").insert({ run_id: params.runId, step_key: params.stepKey, model_id: model, input_tokens: inTok, thinking_tokens: thinkTok, output_tokens: outTok, estimated_cost_usd: estCost });
        await admin.rpc("increment_run_spend", { p_run_id: params.runId, p_cost: estCost });
      }
      return { data: parsed, modelUsed: model };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1100));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("All Gemini models failed");
}
export async function embedText768(text: string, apiKeyOverride?: string): Promise<string | null> {
  const apiKey = apiKeyOverride || process.env.GEMINI_API_KEY;
  if (!apiKey || !text.trim()) return null;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: text.replace(/\s+/g, " ").trim().slice(0, 10000),
      config: { outputDimensionality: 768 },
    });
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length !== 768) return null;
    return JSON.stringify(values);
  } catch { return null; }
}
