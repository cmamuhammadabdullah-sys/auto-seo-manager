import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSystemSettings } from "@/lib/system-settings";
const PUBLIC_STATIC = new Set(["/manifest.json", "/manifest.webmanifest", "/sw.js", "/autoseo-worker.js", "/icon-192.png", "/icon-512.png"]);
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (PUBLIC_STATIC.has(path)) return NextResponse.next({ request });
  let supabaseResponse = NextResponse.next({ request });
  const cleanUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  const supabase = createServerClient(cleanUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const isPublicReport = path.startsWith("/report/");
  const isPublicApi = path === "/api/health" || path === "/api/auth/bootstrap-owner" || path === "/api/inngest" || path.startsWith("/api/public/");
  const isAuthPage = path === "/login" || path === "/signup";
  if (isPublicReport || isPublicApi) return supabaseResponse;
  const settings = await getSystemSettings();
  if ((path === "/signup" || path === "/pricing") && settings.owner_user_id && !settings.public_signup_enabled) {
    const url = request.nextUrl.clone(); url.pathname = "/login"; return NextResponse.redirect(url);
  }
  if (!user && !isAuthPage) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const url = request.nextUrl.clone(); url.pathname = "/login"; return NextResponse.redirect(url);
  }
  if (user && isAuthPage) {
    const url = request.nextUrl.clone(); url.pathname = "/"; return NextResponse.redirect(url);
  }
  return supabaseResponse;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest\\.json|manifest\\.webmanifest|sw\\.js|autoseo-worker\\.js|icon-192\\.png|icon-512\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
