import { createClient } from "@supabase/supabase-js";
export function getCleanSupabaseUrl() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL");
  return new URL(raw).origin;
}
export function getSupabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  return createClient(getCleanSupabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function getSupabasePublic() {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return createClient(getCleanSupabaseUrl(), key);
}
