import { getSupabaseAdmin } from "./supabase/server";
export interface SystemSettings { id: number; owner_user_id: string | null; public_signup_enabled: boolean; enforce_tier_limits: boolean; require_byok_for_free: boolean; billing_gate_active: boolean; max_headless_pages: number; agency_brand_name: string; }
const DEFAULT_SETTINGS: SystemSettings = { id: 1, owner_user_id: null, public_signup_enabled: false, enforce_tier_limits: false, require_byok_for_free: false, billing_gate_active: false, max_headless_pages: 20, agency_brand_name: "My SEO Agency" };
export async function getSystemSettings(): Promise<SystemSettings> {
  try {
    const { data, error } = await getSupabaseAdmin().from("system_settings").select("*").eq("id", 1).maybeSingle();
    if (error || !data) return DEFAULT_SETTINGS;
    return data as SystemSettings;
  } catch { return DEFAULT_SETTINGS; }
}
