import crypto from "node:crypto";
import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { getSystemSettings } from "@/lib/system-settings";
import { encryptSecrets } from "@/lib/security/encryption";
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const admin = getSupabaseAdmin();
  if (body.action === "detach_sold") {
    await admin.from("site_connections").update({ encrypted_secrets: encryptSecrets({}), gsc_encrypted_tokens: null, gsc_property_uri: null, is_verified: false, health_status: "detached_sold" }).eq("project_id", id);
    await admin.from("seo_runs").update({ status: "cancelled" }).eq("project_id", id).in("status", ["queued", "running"]);
    await admin.from("projects").update({ site_status: "sold_detached", report_share_token: crypto.randomUUID(), updated_at: new Date().toISOString() }).eq("id", id);
    return NextResponse.json({ ok: true, siteStatus: "sold_detached" });
  }
  if (body.action === "transfer_buyer") {
    const settings = await getSystemSettings();
    if (settings.owner_user_id !== user.id) return NextResponse.json({ error: "Owner only" }, { status: 403 });
    const buyerEmail = String(body.buyerEmail || "").trim().toLowerCase();
    const { data: usersList } = await admin.auth.admin.listUsers();
    const buyer = usersList?.users.find((u) => u.email?.toLowerCase() === buyerEmail);
    if (!buyer) return NextResponse.json({ error: "Buyer email not found. Create their login in /owner first." }, { status: 404 });
    const { data: mem } = await admin.from("workspace_members").select("workspace_id").eq("user_id", buyer.id).limit(1).maybeSingle();
    if (!mem) return NextResponse.json({ error: "Buyer workspace missing" }, { status: 400 });
    await admin.from("projects").update({ workspace_id: mem.workspace_id, is_agency_hub: false, updated_at: new Date().toISOString() }).eq("id", id);
    return NextResponse.json({ ok: true, transferredTo: buyerEmail });
  }
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.brandName === "string" && body.brandName.trim()) updates.brand_name = body.brandName.trim();
  if (typeof body.niche === "string" && body.niche.trim()) updates.niche = body.niche.trim();
  if (Array.isArray(body.competitors)) updates.competitors = body.competitors.slice(0, 3);
  if (body.automationMode === "safe_autopilot" || body.automationMode === "copilot") updates.automation_mode = body.automationMode;
  if (typeof body.isAgencyHub === "boolean") updates.is_agency_hub = body.isAgencyHub;
  if (body.siteStatus === "active" || body.siteStatus === "archived") updates.site_status = body.siteStatus;
  const { data: updated } = await admin.from("projects").update(updates).eq("id", id).select("*").single();
  return NextResponse.json({ ok: true, project: updated });
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await getSupabaseAdmin().from("projects").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
