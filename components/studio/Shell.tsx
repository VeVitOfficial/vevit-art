"use client";

import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const NAV: { href: string; label: string; icon: IconName; rail?: boolean }[] = [
  { href: "/studio", label: "Přehled", icon: "home" },
  { href: "/studio/kresby", label: "Kresby", icon: "draw" },
  { href: "/studio/portfolio", label: "Portfolio", icon: "portfolio" },
  { href: "/studio/komunita", label: "Komunita", icon: "chat" },
  { href: "/studio/zakulisi", label: "Zákulisí", icon: "book" },
  { href: "/studio/barvy", label: "Barvy", icon: "palette", rail: true },
];

/** Rám aplikace: na telefonu lišta dole u palce, na tabletu a počítači vlevo. */
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const current = (href: string) => (href === "/studio" ? path === href : path === href || path.startsWith(`${href}/`));
  return (
    <div className="sh">
      <a href="#main" className="skip-link">Přeskočit na obsah</a>
      <nav className="sh-nav" aria-label="VeVit Studio">
        <a href="/studio" className="wordmark sh-mark">VeVit <span>Studio</span></a>
        {NAV.map((n) => (
          <a key={n.href} href={n.href} className={n.rail ? "sh-rail" : undefined} aria-current={current(n.href) ? "page" : undefined}><Icon name={n.icon} /><span>{n.label}</span></a>
        ))}
      </nav>
      <main id="main" className="sh-main">{children}</main>
    </div>
  );
}
