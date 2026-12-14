import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/lib/supabase/server";
export type AiTier = "fast" | "reasoning" | "executive";
const GROQ_MODELS: Record<AiTier, string[]> = {
  fast: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"],
  reasoning: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
  executive: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"],
};
const OPENROUTER_MODELS = ["openai/gpt-oss-20b:free", "google/gemma-3-27b-it:free"];
const GEMINI_MODELS: Record<AiTier, string[]> = {
  fast: ["gemini-4-hydrogen", "gemini-3.8-flash"],
  reasoning: ["gemini-4-neon", "gemini-4-hydrogen"],
  executive: ["gemini-4-carbon", "gemini-4-hydrogen"],
};
function extractBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json|html)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}
async function logUsage(runId: string | undefined, stepKey: string, modelId: string, inTok: number, outTok: number) {
  if (!runId) return;
  const estCost = Number(((inTok * 0.0000002) + (outTok * 0.0000006)).toFixed(6));
  const admin = getSupabaseAdmin();
  await admin.from("token_usage_ledger").insert({ run_id: runId, step_key: stepKey, model_id: modelId, input_tokens: inTok, thinking_tokens: 0, output_tokens: outTok, estimated_cost_usd: estCost });
  await admin.rpc("increment_run_spend", { p_run_id: runId, p_cost: estCost });
}
export async function generateRawText(params: { runId?: string; stepKey: string; tier: AiTier; system: string; prompt: string; apiKeyOverride?: string }): Promise<{ text: string; modelUsed: string }> {
  const groqKey = process.env.GROQ_API_KEY;
  const orKey = process.env.OPENROUTER_API_KEY;
  const safePrompt = params.prompt.slice(0, 14000);
  const errs: string[] = [];
  if (groqKey && !params.apiKeyOverride) {
    for (const model of GROQ_MODELS[params.tier]) {
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: [{ role: "system", content: params.system }, { role: "user", content: safePrompt }], temperature: 0.25 }),
          signal: AbortSignal.timeout(35000),
        });
        if (!res.ok) throw new Error(`Groq ${model} HTTP ${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
        const text = extractBlock(json.choices?.[0]?.message?.content || "");
        if (!text) throw new Error(`Groq ${model} empty`);
        await logUsage(params.runId, params.stepKey, `groq:${model}`, json.usage?.prompt_tokens ?? 0, json.usage?.completion_tokens ?? 0);
        return { text, modelUsed: model };
      } catch (err) { errs.push(err instanceof Error ? err.message : String(err)); await new Promise((r) => setTimeout(r, 700)); }
    }
  }
  if (orKey) {
    for (const model of OPENROUTER_MODELS) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${orKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: [{ role: "system", content: params.system }, { role: "user", content: safePrompt }], temperature: 0.25 }),
          signal: AbortSignal.timeout(35000),
        });
        if (!res.ok) throw new Error(`OpenRouter ${model} HTTP ${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = extractBlock(json.choices?.[0]?.message?.content || "");
        if (text) return { text, modelUsed: model };
      } catch (err) { errs.push(err instanceof Error ? err.message : String(err)); }
    }
  }
  throw new Error(errs.join(" | ") || "GROQ_API_KEY missing or failed");
}
export async function generateStructuredJson<T>(params: { runId?: string; stepKey: string; tier: AiTier; prompt: string; apiKeyOverride?: string }): Promise<{ data: T; modelUsed: string }> {
  const groqKey = process.env.GROQ_API_KEY;
  const orKey = process.env.OPENROUTER_API_KEY;
  const geminiKey = params.apiKeyOverride || process.env.GEMINI_API_KEY;
  const safePrompt = params.prompt.slice(0, 14000);
  const errs: string[] = [];
  if (groqKey && !params.apiKeyOverride) {
    for (const model of GROQ_MODELS[params.tier]) {
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: [{ role: "system", content: "You are an expert technical SEO engine. Always respond with valid JSON only." }, { role: "user", content: safePrompt }], response_format: { type: "json_object" }, temperature: 0.25 }),
          signal: AbortSignal.timeout(28000),
        });
        if (!res.ok) throw new Error(`Groq ${model} HTTP ${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
        const parsed = JSON.parse(extractBlock(json.choices?.[0]?.message?.content || "{}")) as T;
        await logUsage(params.runId, params.stepKey, `groq:${model}`, json.usage?.prompt_tokens ?? 0, json.usage?.completion_tokens ?? 0);
        return { data: parsed, modelUsed: model };
      } catch (err) { errs.push(err instanceof Error ? err.message : String(err)); await new Promise((r) => setTimeout(r, 700)); }
    }
  }
  if (orKey) {
    for (const model of OPENROUTER_MODELS) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${orKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: [{ role: "system", content: "Respond with strict valid JSON only." }, { role: "user", content: safePrompt }], temperature: 0.2 }),
          signal: AbortSignal.timeout(30000),
        });
        if (!res.ok) throw new Error(`OR ${model} HTTP ${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = JSON.parse(extractBlock(json.choices?.[0]?.message?.content || "{}")) as T;
        return { data: parsed, modelUsed: model };
      } catch (err) { errs.push(err instanceof Error ? err.message : String(err)); }
    }
  }
  if (geminiKey && params.apiKeyOverride) {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    for (const model of GEMINI_MODELS[params.tier]) {
      try {
        const res = await ai.models.generateContent({ model, contents: safePrompt, config: { responseMimeType: "application/json", temperature: 0.25 } });
        const parsed = JSON.parse(extractBlock(res.text || "{}")) as T;
        await logUsage(params.runId, params.stepKey, model, res.usageMetadata?.promptTokenCount ?? 0, res.usageMetadata?.candidatesTokenCount ?? 0);
        return { data: parsed, modelUsed: model };
      } catch (err) { errs.push(err instanceof Error ? err.message : String(err)); }
    }
  }
  throw new Error(errs.join(" | ") || "No working AI provider key configured");
}
function deterministicVector768(text: string): string {
  const vec = new Float64Array(768);
  const clean = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter((w) => w.length > 1);
  const tokens: string[] = [...words];
  for (let i = 0; i < words.length - 1; i++) tokens.push(`${words[i]}_${words[i + 1]}`);
  for (const w of words) { for (let j = 0; j <= w.length - 3; j++) tokens.push(w.slice(j, j + 3)); }
  for (const tok of tokens) {
    const h = crypto.createHash("sha256").update(tok).digest();
    const idx = ((h[0] << 8) | h[1]) % 768;
    const sign = (h[2] & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }
  let norm = 0;
  for (let i = 0; i < 768; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  const out = Array.from(vec, (v) => Number((v / norm).toFixed(5)));
  return JSON.stringify(out);
}
export async function embedText768(text: string, apiKeyOverride?: string): Promise<string | null> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 10000);
  if (!clean) return null;
  if (apiKeyOverride) {
    try {
      const ai = new GoogleGenAI({ apiKey: apiKeyOverride });
      const res = await ai.models.embedContent({ model: "gemini-embedding-2", contents: clean, config: { outputDimensionality: 768 } });
      const values = res.embeddings?.[0]?.values;
      if (values && values.length === 768) return JSON.stringify(values);
    } catch {}
  }
  return deterministicVector768(clean);
}
