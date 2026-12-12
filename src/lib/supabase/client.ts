import { createBrowserClient } from "@supabase/ssr";
export function createSupabaseBrowserClient() {
  const cleanUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  return createBrowserClient(cleanUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
