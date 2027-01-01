"use client";

import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const NAV: { href: string; label: string; icon: IconName; rail?: boolean }[] = [
  { href: "/atelier", label: "Přehled", icon: "home" },
  { href: "/atelier/kresby", label: "Kresby", icon: "draw" },
  { href: "/atelier/portfolio", label: "Portfolio", icon: "portfolio" },
  { href: "/atelier/komunita", label: "Komunita", icon: "chat" },
  { href: "/atelier/zakulisi", label: "Zákulisí", icon: "book" },
  { href: "/atelier/barvy", label: "Barvy", icon: "palette", rail: true },
];

/** Rám aplikace: na telefonu lišta dole u palce, na tabletu a počítači vlevo. */
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const current = (href: string) => (href === "/atelier" ? path === href : path === href || path.startsWith(`${href}/`));
  return (
    <div className="sh">
      <a href="#main" className="skip-link">Přeskočit na obsah</a>
      <nav className="sh-nav" aria-label="VeVit Ateliér">
        <a href="/atelier" className="wordmark sh-mark">VeVit <span>Ateliér</span></a>
        {NAV.map((n) => (
          <a key={n.href} href={n.href} className={n.rail ? "sh-rail" : undefined} aria-current={current(n.href) ? "page" : undefined}><Icon name={n.icon} /><span>{n.label}</span></a>
        ))}
      </nav>
      <main id="main" className="sh-main">{children}</main>
    </div>
  );
}
