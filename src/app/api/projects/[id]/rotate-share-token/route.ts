import crypto from "node:crypto";
import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const nextToken = crypto.randomUUID();
  const { error } = await getSupabaseAdmin().from("projects").update({ report_share_token: nextToken }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, reportShareToken: nextToken });
}
