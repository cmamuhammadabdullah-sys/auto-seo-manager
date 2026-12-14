"use client";
import { useEffect, useState } from "react";
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }>; }
export function PwaRegister() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js").catch(() => {}); }
    const handler = (e: Event) => { e.preventDefault(); setDeferredPrompt(e as BeforeInstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);
  if (!deferredPrompt) return null;
  return (
    <div className="max-w-3xl mx-auto mb-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-center justify-between gap-3">
      <span className="text-xs font-semibold text-emerald-300">Install AutoSEO as a standalone Android App on your phone!</span>
      <button type="button" onClick={async () => { await deferredPrompt.prompt(); await deferredPrompt.userChoice; setDeferredPrompt(null); }} className="shrink-0 rounded-xl bg-emerald-500 text-slate-950 font-bold px-3 py-1.5 text-xs">Install App</button>
    </div>
  );
}
