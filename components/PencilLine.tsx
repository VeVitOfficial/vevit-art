"use client";

import { useEffect, useRef } from "react";
import PencilShape from "./PencilShape";

/** Volný pruh u hranic sekcí, kde čára přechází na druhou stranu (menší než odsazení sekcí). */
const PAD = 48;

/**
 * Tužka, která při scrollování kreslí jednu čáru přes celou hlavní stránku:
 * podtrhne nadpis, jde po okrajích, mezi sekcemi udělá smyčku a skončí hvězdičkou.
 * Trasa se počítá z pozic přímých <section> potomků rodiče, takže nevede přes text.
 */
export default function PencilLine() {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const root = svg?.parentElement;
    if (!svg || !root) return;

    const lines = svg.querySelectorAll<SVGPathElement>(".pencil-stroke");
    const line = lines[0];
    const pencil = svg.querySelector<SVGGElement>(".pencil-tool")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    let width = 0;
    let margin = 0;
    let length = 0;
    let step = 0;
    let depths: number[] = []; // nejhlubší bod čáry po každém kroku délky
    let introY = 0; // kam až se čára nakreslí hned po načtení (podtržení nadpisu)
    let drawn = 0;
    let target = 0;
    let frame = 0;
    let intro = true; // první tah jede rovnoměrně, ať je vidět, jak vzniká podtržení

    // Čára začne, až jsou nakreslené ikony na listu (nebo je list už odrolovaný nahoru).
    function released() {
      const sheet = root!.querySelector<HTMLElement>(".hero-sheet");
      return !sheet || sheet.dataset.drawn !== undefined || sheet.getBoundingClientRect().bottom < 0;
    }

    function route(): string {
      const box = root!.getBoundingClientRect();
      const sections = [...root!.querySelectorAll<HTMLElement>(":scope > section")];
      const headline = sections[0]?.querySelector("h1")?.lastChild;
      const wrap = sections[0]?.querySelector(".wrap");
      if (!headline || !wrap) return "";

      width = box.width;
      margin = wrap.getBoundingClientRect().left - box.left;
      const edge = margin / 2;
      const amp = Math.min(margin * 0.3, 18);

      // Dvojité podtržení posledního řádku nadpisu.
      const range = document.createRange();
      range.selectNodeContents(headline);
      const rects = range.getClientRects();
      const last = rects[rects.length - 1];
      if (!last) return "";
      const l = last.left - box.left;
      const r = last.right - box.left;
      const w = r - l;
      const u = last.bottom - box.top - 4;
      introY = u + 40;

      let d = `M ${l} ${u} C ${l + w * 0.35} ${u - 6}, ${l + w * 0.7} ${u + 6}, ${r} ${u - 4}`;
      d += ` C ${r - w * 0.25} ${u + 4}, ${l + w * 0.35} ${u + 3}, ${l + 8} ${u + 11}`;
      d += ` C ${l - 20} ${u + 16}, ${edge} ${u + 30}, ${edge} ${u + 90}`;

      let x = edge;
      let y = u + 90;

      sections.forEach((section, i) => {
        const bottom = section.getBoundingClientRect().bottom - box.top;
        const end = Math.max(bottom - PAD, y + 1);
        const steps = Math.max(1, Math.round((end - y) / 260));
        const h = (end - y) / steps;
        for (let k = 0; k < steps; k++) {
          const a = k % 2 ? -amp : amp;
          d += ` C ${x + a} ${y + h / 3}, ${x + a} ${y + (2 * h) / 3}, ${x} ${y + h}`;
          y += h;
        }

        if (i === sections.length - 1) {
          // Konec: zpátky doprostřed a jedním tahem hvězdička.
          const cx = width / 2;
          const cy = bottom - PAD / 2;
          d += ` C ${x} ${cy}, ${cx + 140} ${cy}, ${cx} ${cy}`;
          for (const deg of [0, 144, 288, 72, 216, 0]) {
            const rad = (deg * Math.PI) / 180;
            d += ` L ${cx + 21 * Math.sin(rad)} ${cy - 21 * Math.cos(rad)}`;
          }
          return;
        }

        // Přechod na druhý okraj se smyčkou.
        const x2 = x < width / 2 ? width - edge : edge;
        const dir = Math.sign(x2 - x);
        const mid = width * (i % 2 ? 0.38 : 0.62);
        const p = (dx: number, dy = 0) => `${mid + dir * dx} ${bottom + dy}`;
        d += ` C ${x} ${bottom}, ${x + dir * 90} ${bottom}, ${p(-60)}`;
        d += ` C ${p(0)}, ${p(34, -6)}, ${p(22, -24)}`;
        d += ` C ${p(10, -42)}, ${p(-24, -34)}, ${p(-16, -12)}`;
        d += ` C ${p(-6, 14)}, ${p(30, 10)}, ${p(70)}`;
        d += ` C ${p(110, -10)}, ${x2} ${bottom}, ${x2} ${bottom + PAD}`;
        x = x2;
        y = bottom + PAD;
      });

      return d;
    }

    function paint() {
      lines.forEach((p) => {
        p.style.strokeDasharray = `${length}`;
        p.style.strokeDashoffset = `${length - drawn}`;
      });
      const hidden = drawn > 0 ? "" : "hidden"; // ať před začátkem nesvítí tečka ani tužka
      lines.forEach((p) => (p.style.visibility = hidden));
      pencil.style.visibility = hidden;
      const tip = line.getPointAtLength(drawn);
      // Na širokém okraji tužka míří ven, na úzkém (a uprostřed) doprava nahoru nebo dovnitř.
      const leftSide = tip.x < margin;
      const rightSide = tip.x > width - margin;
      const outward = margin >= 100;
      const angle = (leftSide && outward) || (rightSide && !outward) ? -118 : -62;
      const scale = width < 700 ? 0.65 : 1;
      pencil.setAttribute("transform", `translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${scale})`);
    }

    function tick() {
      const next = (target - drawn) * 0.12;
      drawn += intro ? Math.min(next, 22) : next;
      if (Math.abs(target - drawn) < 0.5) {
        drawn = target;
        intro = false;
      }
      paint();
      frame = drawn === target ? 0 : requestAnimationFrame(tick);
    }

    function aim() {
      if (!length || !released()) return;
      const tipY = Math.max(introY, window.innerHeight * 0.72 - root!.getBoundingClientRect().top);
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const i = atBottom ? -1 : depths.findIndex((depth) => depth > tipY);
      target = i === -1 ? length : i * step;
      if (!frame) frame = requestAnimationFrame(tick);
    }

    function build() {
      const d = route();
      if (!d) return;
      lines.forEach((p) => p.setAttribute("d", d));
      length = line.getTotalLength();

      const samples = Math.ceil(length / 12);
      step = length / samples;
      depths = [];
      let deepest = 0;
      for (let i = 0; i <= samples; i++) {
        deepest = Math.max(deepest, line.getPointAtLength(i * step).y);
        depths.push(deepest);
      }

      pencil.style.display = reduced.matches ? "none" : "";
      if (reduced.matches) {
        drawn = target = length;
        paint();
      } else {
        drawn = Math.min(drawn, length);
        paint();
        aim();
      }
    }

    const onScroll = () => !reduced.matches && aim();
    // ResizeObserver zavolá build i hned po navěšení a po doskočení písem a obrázků.
    const observer = new ResizeObserver(build);
    observer.observe(root);
    document.fonts.ready.then(build);
    window.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("sketches-drawn", onScroll);
    reduced.addEventListener("change", build);

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      root.removeEventListener("sketches-drawn", onScroll);
      reduced.removeEventListener("change", build);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <svg ref={svgRef} className="pencil" aria-hidden="true" focusable="false">
      <path className="pencil-stroke" />
      <path className="pencil-stroke pencil-stroke--grain" />
      <g className="pencil-tool" style={{ display: "none" }}>
        <PencilShape />
      </g>
    </svg>
  );
}
