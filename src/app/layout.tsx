import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "AutoSEO CEO Manager", description: "Autonomous AI SEO, AEO, GEO & AdSense Platform", manifest: "/manifest.json", icons: { icon: "/icon-192.png", apple: "/icon-192.png" } };
export const viewport: Viewport = { themeColor: "#020617" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (<html lang="en"><body className="antialiased bg-slate-950 text-slate-100">{children}</body></html>);
}
