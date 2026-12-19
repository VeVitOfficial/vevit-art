// components/ArtGuard.tsx: globální odrazování od kopírování a snímků obrazovky.
// Vložené jednou v app/layout.tsx.
//
// UPOZORNĚNÍ: Snímku obrazovky webová stránka zabránit NEUMÍ. Systémové
// zkratky (Win+Shift+S, Cmd+Shift+4, tlačítka na telefonu) obsluhuje operační
// systém dřív, než se o nich prohlížeč dozví. Tohle jen ztěžuje a odrazuje:
//   - rozmaže díla, když okno ztratí fokus nebo se přepne karta
//     (spouští se u části nástrojů na snímky a nahrávání obrazovky),
//   - při klávese PrintScreen díla na chvíli rozmaže a zkusí vyprázdnit schránku,
//   - na telefonu a tabletu rozmaže díla při gestu snímku třemi prsty (Xiaomi, OnePlus, Oppo,
//     Vivo, Huawei a další Androidy), při stažení lišty/Ovládacího centra (dlaždice „Snímek
//     obrazovky“) a při přepnutí do přehledu aplikací (náhled v přepínači je rozmazaný).
//     Snímek přes hardwarová tlačítka (iPhone, iPad, většina Androidů) prohlížeč nezjistí.
//   - na stránkách s díly blokuje Ctrl/Cmd+S (uložit stránku) a Ctrl/Cmd+P (tisk),
//   - blokuje pravé tlačítko a přetahování nad díly.
//
// Portfolia v popupu (iframe, stejný původ) mají vlastní ochranu components/portfolio/PortfolioGuard.tsx.
// Ten přes window.__vvArtGuard sdílí s touhle komponentou stav rozmazání a hlášky,
// takže se portfolio rozmaže i ostře zobrazí současně s hlavní stránkou.

"use client";

import { useEffect, useState } from "react";

const BLUR_ON_WINDOW_BLUR = true; // vypni, pokud to bude uživatele otravovat

type ArtGuardApi = {
  /** Přepočítá stav rozmazání (po změně fokusu, viditelnosti). */
  sync: () => void;
  /** Krátké rozmazání kvůli pokusu o snímek obrazovky. */
  shot: () => void;
  /** Hláška dole na stránce. */
  notify: (msg: string) => void;
};

declare global {
  interface Window {
    __vvArtGuard?: ArtGuardApi;
  }
}

export default function ArtGuard() {
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    let toastTimer: ReturnType<typeof setTimeout> | undefined;
    let shotTimer: ReturnType<typeof setTimeout> | undefined;
    let shotActive = false;

    const notify = (msg: string) => {
      setToast(msg);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setToast(null), 2600);
    };

    const hasArt = () => document.querySelector("[data-vv-art]") !== null;

    // Kořeny dokumentů v iframe (portfolio v popupu). Cizí původ by vyhodil výjimku, ten přeskočíme.
    const frameRoots = () =>
      Array.from(document.querySelectorAll("iframe")).flatMap((frame) => {
        try {
          const el = frame.contentDocument?.documentElement;
          return el ? [el] : [];
        } catch {
          return [];
        }
      });

    const apply = (hidden: boolean) => {
      for (const el of [root, ...frameRoots()]) el.classList.toggle("vv-guard-hidden", hidden);
    };

    // document.hasFocus() platí i tehdy, když je fokus uvnitř iframe s portfoliem,
    // takže klik do portfolia díla nerozmaže, ale Alt+Tab ano.
    const sync = () =>
      apply(shotActive || document.hidden || (BLUR_ON_WINDOW_BLUR && !document.hasFocus()));
    // Fokus se přesune až po události blur, proto přepočet o tik později.
    const syncSoon = () => setTimeout(sync, 0);

    const shot = (ms = 1500) => {
      shotActive = true;
      sync();
      clearTimeout(shotTimer);
      shotTimer = setTimeout(() => {
        shotActive = false;
        sync();
      }, ms);
    };

    // Gesto snímku třemi prsty: systém ho vyfotí až po dokončení tahu, proto rozmazat
    // hned při dotyku třetího prstu a nechat déle. Systém dotyky často zruší (touchcancel).
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length >= 3) shot(2500);
    };
    const onTouchCancel = (e: TouchEvent) => {
      if (e.changedTouches.length >= 2) shot(2500);
    };
    // Mobilní prohlížeče při přechodu do přepínače aplikací někdy pošlou jen pagehide.
    const onPageHide = () => apply(true);

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "s" || key === "p") && hasArt()) {
        e.preventDefault();
        notify("Díla na vevit.art nelze ukládat ani tisknout.");
      }
      // Cmd+Shift+3/4/5 na macOS: zachytí se jen někdy, ale zkusit to nic nestojí.
      if (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(e.key)) shot();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        shot();
        navigator.clipboard?.writeText("© vevit.art: snímání děl není povoleno").catch(() => {});
        if (hasArt()) notify("Snímky děl z vevit.art nejsou povoleny.");
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-vv-art]")) {
        e.preventDefault();
        notify("Díla jsou chráněna autorským právem.");
      }
    };

    const onDragStart = (e: DragEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-vv-art]")) e.preventDefault();
    };

    const onBeforePrint = () => {
      if (hasArt()) notify("Tisk děl není povolen.");
    };

    window.__vvArtGuard = { sync: syncSoon, shot: () => shot(), notify };
    const touchOpts: AddEventListenerOptions = { capture: true, passive: true };

    document.addEventListener("visibilitychange", sync);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("dragstart", onDragStart, true);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("blur", syncSoon);
    window.addEventListener("focus", sync);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", sync);
    document.addEventListener("touchstart", onTouch, touchOpts);
    document.addEventListener("touchmove", onTouch, touchOpts);
    document.addEventListener("touchcancel", onTouchCancel, touchOpts);

    return () => {
      delete window.__vvArtGuard;
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("dragstart", onDragStart, true);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("blur", syncSoon);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("touchstart", onTouch, touchOpts);
      document.removeEventListener("touchmove", onTouch, touchOpts);
      document.removeEventListener("touchcancel", onTouchCancel, touchOpts);
      clearTimeout(toastTimer);
      clearTimeout(shotTimer);
    };
  }, []);

  return toast ? (
    <div className="vv-guard-toast" role="status" aria-live="polite">
      {toast}
    </div>
  ) : null;
}
