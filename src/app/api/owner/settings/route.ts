import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
export async function PATCH(req: Request) {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const current = await getSystemSettings();
  if (!user || current.owner_user_id !== user.id) return NextResponse.json({ error: "Forbidden: Owner only" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const updates = {
    public_signup_enabled: Boolean(body.public_signup_enabled),
    enforce_tier_limits: Boolean(body.enforce_tier_limits),
    require_byok_for_free: Boolean(body.require_byok_for_free),
    billing_gate_active: Boolean(body.billing_gate_active),
    max_headless_pages: Math.max(1, Math.min(200, Number(body.max_headless_pages) || 20)),
    agency_brand_name: typeof body.agency_brand_name === "string" && body.agency_brand_name.trim().length > 0 ? body.agency_brand_name.trim().slice(0, 60) : current.agency_brand_name,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await getSupabaseAdmin().from("system_settings").update(updates).eq("id", 1).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, settings: data });
}
