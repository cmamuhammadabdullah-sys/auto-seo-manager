import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { getGscAuthUrl } from "@/lib/seo/gsc-client";
export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const projectId = url.searchParams.get("projectId") || "";
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin));
  const project = await verifyProjectAccess(projectId, user.id);
  if (!project) return NextResponse.redirect(new URL("/", url.origin));
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(new URL(`/projects/${projectId}?gsc_error=missing_oauth_env`, url.origin));
  }
  return NextResponse.redirect(getGscAuthUrl(projectId, user.id, url.origin));
}
