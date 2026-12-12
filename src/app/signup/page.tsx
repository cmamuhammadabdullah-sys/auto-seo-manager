import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSystemSettings } from "@/lib/system-settings";
async function SignupGate() {
  await connection();
  const settings = await getSystemSettings();
  if (settings.owner_user_id && !settings.public_signup_enabled) redirect("/login");
  return <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6"><div className="max-w-md text-center"><h1 className="text-xl font-bold">Public Signup Enabled</h1><p className="text-sm text-slate-400 mt-2">Public SaaS registration is unlocked.</p></div></div>;
}
export default function SignupPage() { return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-400 p-6">Checking access...</div>}><SignupGate /></Suspense>; }
