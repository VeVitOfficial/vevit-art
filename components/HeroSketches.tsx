"use client";

import { useEffect, useRef } from "react";
import PencilShape from "./PencilShape";

/** List ze skicáku v hero: obory, které po načtení nakreslí tužka (styly v styles/home.css). */

const sketches = [
  {
    label: "ilustrace",
    x: 82,
    y: 172,
    paths: [
      "M70 40C35 42 14 68 18 96C22 126 55 140 86 132C100 128 94 112 106 106C118 100 140 108 146 84C152 56 116 38 70 40Z",
      "M48 68c-10 1-9 16 1 15s8-16-1-15M78 57c-10 1-9 16 1 15s8-16-1-15M110 65c-10 1-9 16 1 15s8-16-1-15M45 101c-10 1-9 16 1 15s8-16-1-15",
      "M104 142L160 82M160 82C164 68 178 58 190 56C190 68 182 82 168 90Z",
    ],
  },
  {
    label: "fotografie",
    x: 302,
    y: 172,
    paths: [
      "M242 60H266L276 44H322L332 60H362Q372 60 372 70V134Q372 144 362 144H242Q232 144 232 134V70Q232 60 242 60Z",
      "M300 74C337 74 337 130 300 130C263 130 263 74 300 74ZM300 89C320 89 320 116 300 116C280 116 280 89 300 89Z",
      "M344 76h14",
    ],
  },
  {
    label: "cosplay",
    x: 196,
    y: 284,
    paths: [
      "M112 206C130 186 168 188 196 204C224 188 262 186 280 206C282 240 258 262 232 258C214 255 208 236 196 236C184 236 178 255 160 258C134 262 110 240 112 206Z",
      "M139 219C150 207 168 208 177 222C163 232 148 230 139 219ZM253 219C242 207 224 208 215 222C229 232 244 230 253 219Z",
      "M280 208C306 196 300 232 326 226S344 198 366 210",
    ],
  },
  {
    label: "hudba",
    x: 80,
    y: 428,
    paths: [
      "M50 318a22 22 0 0 1 44 0v24a22 22 0 0 1-44 0ZM52 320h40M52 334h40",
      "M36 340C36 386 108 386 108 340M72 374v22M50 397h44",
      "M128 346v-40l28-7v40M128 346c-2-9-19-6-17 3s18 6 17-3M156 339c-2-9-19-6-17 3s18 6 17-3",
    ],
  },
  {
    label: "psaní",
    x: 298,
    y: 428,
    paths: [
      "M232 320C256 306 280 308 298 324C316 308 340 306 364 320V388C340 378 316 380 298 396C280 380 256 378 232 388ZM298 324V396",
      "M246 334C258 330 272 332 284 340M246 350C258 346 272 348 284 356M246 366C258 362 272 364 284 372M312 340C324 332 338 330 350 334M312 356C324 348 338 346 350 350",
    ],
  },
];

/** Sekundy čistého kreslení všech tahů a přesun tužky mezi nimi. */
const DRAW_TIME = 3;
const MOVE_TIME = 0.05;

export default function HeroSketches() {
  const figureRef = useRef<HTMLElement>(null);

  // Tužka kreslí tah po tahu, jakmile je list vidět. Bez JS a s vypnutými animacemi
  // jsou kresby rovnou celé (styly v styles/home.css).
  useEffect(() => {
    const figure = figureRef.current;
    if (!figure || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const pencil = figure.querySelector<SVGGElement>(".sketch-pencil")!;
    const parts = [...figure.querySelectorAll<SVGPathElement | SVGTextElement>(".sketch")];
    let frame = 0;

    const moveTo = (x: number, y: number) => pencil.setAttribute("transform", `translate(${x} ${y}) rotate(-52)`);

    function play() {
      const strokes = parts.map((el) => (el instanceof SVGPathElement ? el.getTotalLength() : 0));
      const total = strokes.reduce((sum, len) => sum + len, 0);
      let clock = 0;
      const steps = parts.map((el, i) => {
        const len = strokes[i];
        const box = el.getBBox();
        // Popisek tužka "napíše" zleva doprava, tah jede po své křivce.
        const at = (p: number) =>
          el instanceof SVGPathElement
            ? el.getPointAtLength(p * len)
            : { x: box.x + p * box.width, y: box.y + box.height * 0.65 + Math.sin(p * 38) * 4 };
        const duration = len ? Math.max(0.07, (len / total) * DRAW_TIME) : 0.22;
        const start = clock + MOVE_TIME;
        clock = start + duration;
        return { el, len, at, start, duration };
      });

      const begin = performance.now();
      figure!.dataset.sketching = ""; // po dobu kreslení schová tužku scrollovací čáry
      pencil.style.display = "";

      function tick(now: number) {
        const time = (now - begin) / 1000;
        let from = steps[0].at(0);
        let tip = from;
        for (const { el, len, at, start, duration } of steps) {
          const p = Math.min(1, Math.max(0, (time - start) / duration));
          if (p > 0) {
            el.style.visibility = "visible";
            if (len) {
              el.style.strokeDasharray = p < 1 ? `${len}` : "none";
              el.style.strokeDashoffset = `${len * (1 - p)}`;
            } else {
              el.style.clipPath = p < 1 ? `inset(-20% ${(1 - p) * 100}% -20% 0)` : "none";
            }
            tip = from = at(p);
          } else {
            // Přesun nad papírem k začátku dalšího tahu.
            const to = at(0);
            const move = Math.min(1, Math.max(0, (time - (start - MOVE_TIME)) / MOVE_TIME));
            tip = { x: from.x + (to.x - from.x) * move, y: from.y + (to.y - from.y) * move };
            break;
          }
          if (p < 1) break;
        }
        moveTo(tip.x, tip.y);

        if (time < clock + 0.2) frame = requestAnimationFrame(tick);
        else {
          pencil.style.display = "none";
          delete figure!.dataset.sketching;
          // Teď může začít čára pod nadpisem (components/PencilLine.tsx).
          figure!.dataset.drawn = "";
          figure!.dispatchEvent(new Event("sketches-drawn", { bubbles: true }));
        }
      }
      frame = requestAnimationFrame(tick);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        play();
      },
      { threshold: 0.1 },
    );
    observer.observe(figure);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      parts.forEach((el) => el.removeAttribute("style"));
      pencil.style.display = "none";
      delete figure.dataset.sketching;
      delete figure.dataset.drawn;
    };
  }, []);

  return (
    <figure className="hero-sheet" ref={figureRef}>
      <svg viewBox="0 0 390 444" role="img" aria-label={`Kresby oborů: ${sketches.map((s) => s.label).join(", ")}`}>
        {sketches.map((s) => (
          <g key={s.label}>
            {s.paths.map((d, i) =>
              // Každý tah zvlášť (dělí se na "M"), aby ho tužka mohla nakreslit sama.
              d.split(/(?=M)/).map((stroke) => (
                <path key={stroke} className={i === 0 ? "sketch sketch--main" : "sketch"} d={stroke} />
              )),
            )}
            <text className="sketch" x={s.x} y={s.y} textAnchor="middle">
              {s.label}
            </text>
          </g>
        ))}
        <g className="sketch-pencil" style={{ display: "none" }} aria-hidden="true">
          <PencilShape />
        </g>
      </svg>
      <figcaption>Ať tvoříte cokoli, najde se tu pro vás místo.</figcaption>
    </figure>
  );
}
