import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { dripPublishNextPage } from "@/lib/deploy/drip-publisher";
export const maxDuration = 60;
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try { const out = await dripPublishNextPage(id); return NextResponse.json(out); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Drip publish failed" }, { status: 500 }); }
}
