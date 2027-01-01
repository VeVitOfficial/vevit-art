import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import "@/styles/zakulisi.css";
import "@/styles/studio.css";
import InstallWorker from "@/components/studio/InstallWorker";

// VeVit Studio: aplikace pro umělce VeVit Art. Jde nainstalovat na plochu telefonu a tabletu
// (public/studio.webmanifest, public/studio-sw.js). Vzhled vychází ze stylů webu, rám má vlastní.

export const metadata: Metadata = {
  title: { default: "VeVit Studio", template: "%s | VeVit Studio" },
  description: "Aplikace pro umělce VeVit Art: kreslení, portfolio, Zákulisí a Discord na jednom místě.",
  manifest: "/studio.webmanifest",
  appleWebApp: { capable: true, title: "VeVit Studio", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<InstallWorker /></>;
}
