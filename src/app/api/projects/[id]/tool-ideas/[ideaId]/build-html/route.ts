import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
export const maxDuration = 60;
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; ideaId: string }> }) {
  await connection();
  const { id, ideaId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: idea } = await admin.from("daily_tool_ideas").select("*").eq("id", ideaId).eq("project_id", id).maybeSingle();
  if (!idea) return NextResponse.json({ error: "Idea missing" }, { status: 404 });
  try {
    const prompt = `Build a compact, standalone, mobile-responsive interactive HTML + CSS + vanilla JS micro-tool page for ${project.brand_name} (${project.root_url}). Title: ${idea.proposed_title}. Keyword: ${idea.target_keyword}. Hook: ${idea.unique_value_hook}. Math Spec: ${JSON.stringify(idea.math_formula_spec)}. Include: working inputs & live JS calculation + CSV download button, a 45-word AEO answer block under first <h2>, a short comparison <table>, and FAQPage JSON-LD. Keep code clean and concise. Return strict JSON: {"html":"<!doctype html>...</html>"}`;
    const aiOut = await generateStructuredJson<{ html: string }>({ stepKey: "tool_html_builder", tier: "fast", prompt });
    const nextSpec = { ...(idea.math_formula_spec as Record<string, unknown>), builtHtml: aiOut.data.html, builtModel: aiOut.modelUsed };
    await admin.from("daily_tool_ideas").update({ math_formula_spec: nextSpec }).eq("id", ideaId);
    return NextResponse.json({ ok: true, builtHtml: aiOut.data.html });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Tool build failed" }, { status: 500 }); }
}
