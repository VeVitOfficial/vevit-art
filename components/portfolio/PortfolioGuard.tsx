"use client";

import { useEffect, useState } from "react";

// Ochrana děl v portfoliu (jen protected = true), převzatá ze skriptu dřívější routy
// statických portfolií (.dc.html). V popupu (iframe na vevit.art) předává rozmazání
// a hlášky hlavní stránce přes window.parent.__vvArtGuard (components/ArtGuard.tsx), takže se
// portfolio rozmaže současně s webem. Otevřené samostatně si vše řeší samo.
// Pravé tlačítko a přetažení se blokují, kdykoli je pod kurzorem obrázek, i pod průhledným
// překryvem. Na telefonu a tabletu rozmaže díla při gestu snímku třemi prsty a při přechodu
// do přepínače aplikací (pagehide), stejně jako components/ArtGuard.tsx. Styly (blur, tisk) jsou v app/(portfolio)/portfolios/[nick]/portfolio.css.

type ParentGuard = { sync: () => void; shot: () => void; notify: (msg: string) => void };

export default function PortfolioGuard() {
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const d = document;
    const root = d.documentElement;
    let shotOn = false;
    let shotT: ReturnType<typeof setTimeout> | undefined;
    let toastT: ReturnType<typeof setTimeout> | undefined;

    const parentGuard = (): ParentGuard | null => {
      try {
        return window.parent !== window ? ((window.parent as Window & { __vvArtGuard?: ParentGuard }).__vvArtGuard ?? null) : null;
      } catch {
        return null;
      }
    };
    const sync = () => {
      const P = parentGuard();
      if (P) return P.sync();
      root.classList.toggle("vv-guard-hidden", shotOn || d.hidden || !d.hasFocus());
    };
    const shot = (ms = 1500) => {
      const P = parentGuard();
      if (P) return P.shot();
      shotOn = true;
      sync();
      clearTimeout(shotT);
      shotT = setTimeout(() => {
        shotOn = false;
        sync();
      }, ms);
    };
    const say = (m: string) => {
      const P = parentGuard();
      if (P) return P.notify(m);
      setToast(m);
      clearTimeout(toastT);
      toastT = setTimeout(() => setToast(null), 2600);
    };
    const onArt = (e: MouseEvent | DragEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.("img")) return true;
      return d.elementsFromPoint(e.clientX || 0, e.clientY || 0).some((el) => el.tagName === "IMG");
    };

    const onContext = (e: MouseEvent) => {
      if (onArt(e)) {
        e.preventDefault();
        say("Díla jsou chráněna autorským právem.");
      }
    };
    const onDrag = (e: DragEvent) => {
      if (onArt(e)) e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === "s" || k === "p")) {
        e.preventDefault();
        say("Díla na vevit.art nelze ukládat ani tisknout.");
      }
      if (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(e.key)) shot();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        shot();
        say("Snímky děl z vevit.art nejsou povoleny.");
      }
    };
    const onBlur = () => setTimeout(sync, 0);
    const onPrint = () => say("Tisk děl není povolen.");
    // Gesto snímku třemi prsty: systém fotí až po dokončení tahu, proto rozmazat hned a déle.
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length >= 3) shot(2500);
    };
    const onTouchCancel = (e: TouchEvent) => {
      if (e.changedTouches.length >= 2) shot(2500);
    };
    const onPageHide = () => {
      const P = parentGuard();
      if (P) return P.sync();
      root.classList.add("vv-guard-hidden");
    };
    const touchOpts: AddEventListenerOptions = { capture: true, passive: true };

    d.addEventListener("contextmenu", onContext, true);
    d.addEventListener("dragstart", onDrag, true);
    d.addEventListener("keydown", onKeyDown, true);
    d.addEventListener("keyup", onKeyUp, true);
    d.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", sync);
    window.addEventListener("beforeprint", onPrint);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", sync);
    d.addEventListener("touchstart", onTouch, touchOpts);
    d.addEventListener("touchmove", onTouch, touchOpts);
    d.addEventListener("touchcancel", onTouchCancel, touchOpts);
    return () => {
      d.removeEventListener("contextmenu", onContext, true);
      d.removeEventListener("dragstart", onDrag, true);
      d.removeEventListener("keydown", onKeyDown, true);
      d.removeEventListener("keyup", onKeyUp, true);
      d.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", sync);
      window.removeEventListener("beforeprint", onPrint);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", sync);
      d.removeEventListener("touchstart", onTouch, touchOpts);
      d.removeEventListener("touchmove", onTouch, touchOpts);
      d.removeEventListener("touchcancel", onTouchCancel, touchOpts);
      clearTimeout(shotT);
      clearTimeout(toastT);
      root.classList.remove("vv-guard-hidden");
    };
  }, []);

  if (!toast) return null;
  return (
    <div
      role="status"
      style={{
        position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)", zIndex: 10000,
        background: "#161616", color: "#fff", padding: "10px 18px", borderRadius: 999,
        font: "14px/1.4 system-ui, sans-serif", boxShadow: "0 6px 24px rgba(0,0,0,.25)",
      }}
    >
      {toast}
    </div>
  );
}
