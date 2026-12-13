import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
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
  const prompt = `Build a complete, standalone, mobile-responsive interactive HTML + CSS + vanilla JS micro-tool page for ${project.brand_name} (${project.root_url}). Tool Title: ${idea.proposed_title}. Target Keyword: ${idea.target_keyword}. Unique Value Hook: ${idea.unique_value_hook}. Math Spec: ${JSON.stringify(idea.math_formula_spec)}. Include: (1) working interactive inputs & live calculation button in clean <script>, (2) a 45-word AEO direct answer block under the first <h2>, (3) a clean comparison <table>, (4) a copyable Embed/Cite widget box, and (5) FAQPage JSON-LD script. Return strict JSON: {"html":"<!doctype html>...</html>"}`;
  const aiOut = await generateStructuredJson<{ html: string }>({ stepKey: "tool_html_builder", tier: "reasoning", prompt });
  const nextSpec = { ...(idea.math_formula_spec as Record<string, unknown>), builtHtml: aiOut.data.html, builtModel: aiOut.modelUsed };
  await admin.from("daily_tool_ideas").update({ math_formula_spec: nextSpec }).eq("id", ideaId);
  return NextResponse.json({ ok: true, builtHtml: aiOut.data.html });
}
