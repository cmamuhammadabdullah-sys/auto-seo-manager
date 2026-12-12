import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
export async function POST(req: Request) {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const current = await getSystemSettings();
  if (!user || current.owner_user_id !== user.id) return NextResponse.json({ error: "Forbidden: Owner only" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const fullName = typeof body?.fullName === "string" && body.fullName.trim() ? body.fullName.trim() : "SEO Client";
  if (!email || password.length < 8) return NextResponse.json({ error: "Email and min 8-char password required." }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "Invite failed" }, { status: 400 });
  return NextResponse.json({ ok: true, clientId: data.user.id, email: data.user.email });
}
