import { NextResponse, connection } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
export async function POST(req: Request) {
  await connection();
  const settings = await getSystemSettings();
  if (settings.owner_user_id) return NextResponse.json({ error: "Owner already claimed. Signups locked." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || password.length < 8) return NextResponse.json({ error: "Valid email and min 8-char password required." }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Agency Owner" } });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "Failed to create owner" }, { status: 400 });
  return NextResponse.json({ ok: true, userId: data.user.id });
}
