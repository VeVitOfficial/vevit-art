"use client";

import { useEffect, useRef, useState } from "react";
import type { NavItem } from "@/lib/portfolio/view";

// Mobilní menu portfolia: hamburger otevře seznam odkazů, zavře ho klik na odkaz, klik mimo
// a Escape. Na desktopu je seznam vidět vždy (řeší CSS designu přes třídy burger/nav/open).
export default function PortfolioMenu({
  items,
  classes,
}: {
  items: NavItem[];
  classes: { burger: string; nav: string; open: string; link: string };
}) {
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!navRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={classes.burger}
        aria-label={open ? "Zavřít menu" : "Otevřít menu"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span />
        <span />
        <span />
      </button>
      <nav ref={navRef} className={`${classes.nav}${open ? ` ${classes.open}` : ""}`}>
        {items.map((item) => (
          <a key={item.href} href={item.href} className={classes.link} onClick={() => setOpen(false)}>
            {item.label}
          </a>
        ))}
      </nav>
    </>
  );
}
