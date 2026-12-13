import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; changeId: string }> }) {
  await connection();
  const { id, changeId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await getSupabaseAdmin().from("change_logs").update({ status: "rejected" }).eq("id", changeId).eq("project_id", id);
  return NextResponse.json({ ok: true });
}
