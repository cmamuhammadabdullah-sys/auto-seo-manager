import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
export async function verifyProjectAccess(projectId: string, userId: string) {
  const admin = getSupabaseAdmin();
  const { data: project } = await admin.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (!project) return null;
  const settings = await getSystemSettings();
  if (settings.owner_user_id === userId) return project;
  const { data: mem } = await admin.from("workspace_members").select("role").eq("workspace_id", project.workspace_id).eq("user_id", userId).maybeSingle();
  return mem ? project : null;
}
