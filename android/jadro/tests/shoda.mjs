// Vzorové výsledky webu pro test shody jádra v Rustu s webem.
// Spuštění z kořene repa po změně `lib/studio`: node android/jadro/tests/shoda.mjs
import { writeFileSync } from "node:fs";
import * as g from "../../../lib/studio/draw/geometry.ts";
import * as c from "../../../lib/studio/color.ts";
import { newDoc, parseDoc, serializeDoc } from "../../../lib/studio/draw/doc.ts";

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const path = (f, n) => Array.from({ length: n + 1 }, (_, i) => [...f(i / n), 0.3 + 0.5 * rnd(), rnd() < 0.3 ? rnd() : 0]).flat();
const lines = {
  vlna: path((t) => [t * 300, Math.sin(t * 9) * 40 + rnd()], 40),
  rovna: path((t) => [t * 200, t * 30 + rnd()], 30),
  kruh: path((t) => [50 * Math.cos(t * 6.2) + rnd(), 46 * Math.sin(t * 6.2) + rnd()], 50),
  elipsa: path((t) => [90 * Math.cos(t * 6.28 + 1), 40 * Math.sin(t * 6.28 + 1)], 50),
  ctverec: path((t) => { const s = t * 3.999, k = s % 1; return [[k * 100, 2], [100, k * 90], [100 - k * 100, 90], [0, 90 - k * 90]][Math.floor(s)]; }, 60),
  trojuhelnik: path((t) => { const s = t * 2.999, k = s % 1; return [[k * 100, k * 10], [100 - k * 50, 10 + k * 80], [50 - k * 50, 90 - k * 90]][Math.floor(s)]; }, 60),
  cmarani: path((t) => [t * 200, Math.sin(t * 20) * 60], 60),
  bod: [5, 6, 0.5, 0],
};
const colors = ["#000000", "#ffffff", "#1f6b4a", "#ff0000", "#3b82f6", "#808080", "#b5573a", "#ffee33", "#200040", "#f9c1d9"];
const vps = [{ x: 100, y: 100 }, { x: -50, y: 20 }, { x: 10, y: 300 }];
const symmetry = (kind, n) => ({ kind, n, x: 12, y: -7 });

const geometry = Object.entries(lines).map(([name, p]) => ({
  name, p, simplify: g.simplify(p, 0.8), resample: g.resample(p, 7), slice: g.slice(p, p[40] ?? 5, p[41] ?? 6, 12),
  nudge: g.nudge(p, p[20] ?? 5, p[21] ?? 6, 30, 4, -3), shape: g.recognizeShape(p), box: g.pointsBox?.(p, 2) ?? null,
  hits: [[0, 0], [50, 20], [100, 45]].map(([x, y]) => g.hitsStroke(p, x, y, 6)),
}));
const doc = { ...newDoc("Shoda"), id: "11111111-1111-4111-8111-111111111111", created: 1, updated: 2, palette: ["#112233"] };
doc.items = ["pen", "ink", "air"].map((b, i) => ({ k: "s", id: `t${i}`, l: doc.layers[i % 2].id, b, c: colors[i + 2], s: [4, 0.03, 120.5][i], o: 0.7, t: 1000 + i, p: lines.vlna.slice(0, 40).map((v) => v / (i + 1)) }));
doc.items.push({ k: "i", id: "o", l: doc.layers[0].id, src: "data:image/png;base64,AAAA", w: 20, h: 10, o: 1, t: 5, m: [1, 0.5, -0.5, 1, 3.25, 4] });
const broken = { ...JSON.parse(serializeDoc(doc)), title: "x".repeat(300), bg: "red", guide: { kind: "nic", step: 1 }, symmetry: { kind: "radial", n: 99 }, palette: ["#fff", "#aabbcc", 5] };
broken.items.push(null, { k: "s", p: "x" }, { ...broken.items[0], l: "cizi" }, { ...broken.items[0], p: [1, 2, 3] }, { ...broken.items[3], src: "https://cizi.web/x.png" }, { ...broken.items[0], s: -5, o: 7 });

writeFileSync(new URL("./shoda.json", import.meta.url), JSON.stringify({
  geometry,
  angles: ["none", "grid", "iso", "persp1", "persp2", "persp3"].map((kind) => { const a = g.guideAngles(kind, vps, { x: 3, y: 4 }); return { kind, a, pick: [0.1, 1, 2, -2.5].map((d) => g.pickAngle(a, d)) }; }),
  copies: [symmetry("none", 6), symmetry("vertical", 6), symmetry("horizontal", 6), symmetry("radial", 5)].map((s) => ({ s, m: g.symmetryCopies(s) })),
  input: [0, 0.2, 0.5, 0.9, 1].map((p) => [p, g.pressureCurve(p, -0.6), g.pressureCurve(p, 0.8), g.velocityPressure(p * 4)]),
  colors: colors.map((hex) => ({
    hex, lch: c.hexToOklch(hex), harmony: Object.fromEntries(c.HARMONIES.map((h) => [h.id, c.harmony(hex, h.id)])), warm: c.shadeRamp(hex, "warm"), cool: c.shadeRamp(hex, "cool"),
    mix: c.mix(hex, "#3b82f6", 0.33), contrast: c.contrast(hex, "#ffffff"), temperature: c.temperature(hex), name: c.describeColor(hex),
  })),
  chroma: [[0.5, 30], [0.99, 30], [0.2, 260]].map(([l, h]) => [l, h, c.maxChroma(l, h)]),
  palette: c.extractPalette(colors.slice(0, 6).flatMap((h) => Array(50).fill([...c.hexToRgb(h), 255])).flat(), 4),
  doc: serializeDoc(doc), broken: JSON.stringify(broken), fixed: serializeDoc(parseDoc(broken)),
}));
