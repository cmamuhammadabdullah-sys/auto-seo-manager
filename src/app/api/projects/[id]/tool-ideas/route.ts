import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { generateToolIdeaForProject } from "@/lib/seo/tool-scout";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data } = await getSupabaseAdmin().from("daily_tool_ideas").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(12);
  return NextResponse.json({ ideas: data ?? [] });
}
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const out = await generateToolIdeaForProject(id);
    return NextResponse.json({ ok: true, ...out });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Scout failed" }, { status: 500 }); }
}
