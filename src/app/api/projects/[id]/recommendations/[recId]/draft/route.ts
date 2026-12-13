import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { generateStructuredJson } from "@/lib/ai/gemini-client";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; recId: string }> }) {
  await connection();
  const { id, recId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: rec } = await admin.from("seo_recommendations").select("*").eq("id", recId).eq("project_id", id).maybeSingle();
  if (!rec) return NextResponse.json({ error: "Recommendation missing" }, { status: 404 });
  const payload = (rec.proposed_payload || {}) as Record<string, unknown>;
  const { data: existingPages } = await admin.from("crawl_pages").select("url, title").eq("project_id", id).limit(6);
  const brandStory = String(((project.brand_context as Record<string, unknown>)?.story) || "");
  const prompt = `Write a complete, publish-ready HTML article section for ${project.brand_name} (${project.root_url}, niche: ${project.niche}). Brand proof: ${brandStory}. Target keyword: ${String(payload.targetKeyword || rec.target_url)}. Title: ${String(payload.title || "")}. GEO Answer Block: ${String(payload.geoAnswerBlock || "")}. Outline: ${JSON.stringify(payload.h2Outline || [])}. Internal links to weave naturally: ${JSON.stringify(existingPages || [])}. Include: <h1>, a highlighted 45-word AEO direct answer paragraph under the first <h2>, one clean HTML <table> comparison, helpful human-grade insights (no fluff), and a FAQ section. Return strict JSON: {"html":"<article>...</article>","metaTitle":"55 chars","metaDescription":"150 chars"}`;
  const aiOut = await generateStructuredJson<{ html: string; metaTitle: string; metaDescription: string }>({ stepKey: "draft_generator", tier: "reasoning", prompt });
  const nextPayload = { ...payload, fullHtmlDraft: aiOut.data.html, draftMetaTitle: aiOut.data.metaTitle, draftMetaDescription: aiOut.data.metaDescription, draftModel: aiOut.modelUsed };
  await admin.from("seo_recommendations").update({ proposed_payload: nextPayload }).eq("id", recId);
  return NextResponse.json({ ok: true, draft: nextPayload });
}
