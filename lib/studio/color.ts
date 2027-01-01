// lib/studio/color.ts: barvy pro kreslení a teorii barev. Bez importů (prohlížeč i `npm test`).
//
// Počítá se v OKLCH: stejná změna čísla je v něm pro oko přibližně stejná změna barvy,
// takže harmonie a stíny nevycházejí „špinavé“ jako při otáčení odstínu v HSL.

export type Oklch = { l: number; c: number; h: number };
type Lab = { L: number; a: number; b: number };
export type Rgb = [number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const mod360 = (h: number) => ((h % 360) + 360) % 360;
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);

/** „#ABC“, „abc123“ i „#AABBCC“ → „#aabbcc“; jinak null. */
export function normalizeHex(input: string): string | null {
  const s = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((x) => x + x).join("")}`;
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbToLab([r8, g8, b8]: Rgb): Lab {
  const r = toLinear(r8 / 255), g = toLinear(g8 / 255), b = toLinear(b8 / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function labToLinear({ L, a, b }: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const lchToLab = ({ l, c, h }: Oklch): Lab => ({
  L: l,
  a: c * Math.cos((h * Math.PI) / 180),
  b: c * Math.sin((h * Math.PI) / 180),
});

export function hexToOklch(hex: string): Oklch {
  const { L, a, b } = rgbToLab(hexToRgb(hex));
  const c = Math.hypot(a, b);
  return { l: L, c, h: c < 1e-4 ? 0 : mod360((Math.atan2(b, a) * 180) / Math.PI) };
}

const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

/** Barva, kterou displej umí: mimo rozsah sRGB se ubírá sytost, světlost a odstín zůstanou. */
export function oklchToHex(color: Oklch): string {
  const base = { l: clamp01(color.l), c: Math.max(0, color.c), h: mod360(color.h) };
  let lin = labToLinear(lchToLab(base));
  if (!inGamut(lin)) {
    let lo = 0, hi = base.c;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(labToLinear(lchToLab({ ...base, c: mid })))) lo = mid;
      else hi = mid;
    }
    lin = labToLinear(lchToLab({ ...base, c: lo }));
  }
  return rgbToHex(lin.map((v) => toGamma(clamp01(v)) * 255) as Rgb);
}

/** Nejvyšší sytost, kterou sRGB pro danou světlost a odstín unese. */
export function maxChroma(l: number, h: number): number {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(labToLinear(lchToLab({ l, c: mid, h })))) lo = mid;
    else hi = mid;
  }
  return lo;
}

// ---------- Harmonie ----------
export const HARMONIES = [
  { id: "analog", label: "Sousední", steps: [-30, 0, 30], note: "Klidná, soudržná nálada. Jednu barvu nech vést, ostatní ji jen doprovázejí." },
  { id: "complement", label: "Doplňková", steps: [0, 180], note: "Nejsilnější kontrast. Funguje, když je jedné barvy hodně a druhé málo." },
  { id: "split", label: "Rozdělená doplňková", steps: [0, 150, 210], note: "Kontrast jako u doplňkové, ale méně křičí. Dobrá volba na začátek." },
  { id: "triad", label: "Trojice", steps: [0, 120, 240], note: "Hravá a pestrá. Dvě barvy ztlum, třetí nech sytou." },
  { id: "tetrad", label: "Čtveřice", steps: [0, 90, 180, 270], note: "Bohatá scéna se spoustou prvků. Hlídej poměr teplých a studených barev." },
  { id: "mono", label: "Jednobarevná", steps: [0], note: "Jeden odstín, různé světlosti. Skvělé cvičení na světlo a stín." },
] as const;
export type HarmonyId = (typeof HARMONIES)[number]["id"];

export function harmony(hex: string, id: HarmonyId): string[] {
  const base = hexToOklch(hex);
  if (id === "mono") return [0.3, 0.45, 0.6, 0.75, 0.9].map((l) => oklchToHex({ ...base, l }));
  const h = HARMONIES.find((x) => x.id === id)!;
  return h.steps.map((s) => (s === 0 ? hex : oklchToHex({ ...base, h: base.h + s })));
}

/** Posun odstínu o daný počet stupňů směrem k cíli, nejkratší cestou a nikdy za cíl. */
function towards(h: number, target: number, deg: number): number {
  const diff = ((target - h + 540) % 360) - 180;
  return mod360(h + Math.sign(diff) * Math.min(Math.abs(diff), deg));
}

const WARM = 90; // žlutá v OKLCH
const COOL = 275; // modrofialová v OKLCH

/**
 * Stupnice od stínu ke světlu s posunem odstínu, jak ji malíři míchají ručně:
 * teplé světlo dělá studené stíny a naopak. Prostřední barva je zadaná.
 */
export function shadeRamp(hex: string, light: "warm" | "cool" = "warm", steps = 7): string[] {
  const base = hexToOklch(hex);
  const mid = (steps - 1) / 2;
  const [lightHue, darkHue] = light === "warm" ? [WARM, COOL] : [COOL, WARM];
  return Array.from({ length: steps }, (_, i) => {
    if (i === mid) return hex;
    const t = (i - mid) / mid;
    const l = t > 0 ? base.l + (0.97 - base.l) * t * 0.8 : base.l + (base.l - 0.12) * t * 0.8;
    const h = base.c < 0.02 ? base.h : towards(base.h, t > 0 ? lightHue : darkHue, Math.abs(t) * 32);
    return oklchToHex({ l, c: base.c * (1 - Math.abs(t) * (t > 0 ? 0.5 : 0.25)), h });
  });
}

/** Míchání v OKLab: modrá a žlutá nedají šeď, přechod zůstane čistý. */
export function mix(a: string, b: string, t: number): string {
  const x = rgbToLab(hexToRgb(a)), y = rgbToLab(hexToRgb(b));
  const lab = { L: x.L + (y.L - x.L) * t, a: x.a + (y.a - x.a) * t, b: x.b + (y.b - x.b) * t };
  return oklchToHex({ l: lab.L, c: Math.hypot(lab.a, lab.b), h: (Math.atan2(lab.b, lab.a) * 180) / Math.PI });
}

// ---------- Kontrast a popis ----------
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => toLinear(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Poměr kontrastu podle WCAG (1 až 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Světlost pro oko v procentech (stejné číslo = stejná hodnota v černobílém náhledu). */
export const valueOf = (hex: string) => Math.round(hexToOklch(hex).l * 100);

export function temperature(hex: string): "teplá" | "studená" | "neutrální" {
  const { c, h } = hexToOklch(hex);
  if (c < 0.03) return "neutrální";
  return h < 125 || h >= 335 ? "teplá" : "studená";
}

const HUE_NAMES: [number, string][] = [
  [12, "růžová"], [36, "červená"], [75, "oranžová"], [115, "žlutá"], [160, "zelená"], [200, "tyrkysová"],
  [235, "azurová"], [280, "modrá"], [320, "fialová"], [350, "purpurová"], [361, "růžová"],
];

export function describeColor(hex: string): string {
  const { l, c, h } = hexToOklch(hex);
  if (l < 0.12) return "černá";
  if (l > 0.97 && c < 0.02) return "bílá";
  const tone = l < 0.42 ? "tmavě " : l > 0.82 ? "světle " : "";
  if (c < 0.025) return `${tone}šedá`;
  return tone + HUE_NAMES.find(([max]) => h < max)![1];
}

// ---------- Paleta z obrázku ----------
/** Hlavní barvy z dat canvasu (RGBA): k-means v OKLab, seřazené od nejtmavší. */
export function extractPalette(data: ArrayLike<number>, count = 6): string[] {
  const px: Lab[] = [];
  const step = Math.max(1, Math.floor(data.length / 4 / 4000)) * 4;
  for (let i = 0; i + 3 < data.length; i += step) {
    if (data[i + 3] >= 128) px.push(rgbToLab([data[i], data[i + 1], data[i + 2]]));
  }
  if (px.length === 0) return [];
  const d = (p: Lab, q: Lab) => (p.L - q.L) ** 2 + (p.a - q.a) ** 2 + (p.b - q.b) ** 2;
  // Začátek: vždy nejvzdálenější bod od už vybraných, takže výsledek je pro stejný obrázek stejný.
  const centers: Lab[] = [px[0]];
  while (centers.length < count) {
    let best = px[0], bestD = 0;
    for (const p of px) {
      const near = Math.min(...centers.map((c) => d(p, c)));
      if (near > bestD) { bestD = near; best = p; }
    }
    if (bestD < 0.0004) break;
    centers.push(best);
  }
  for (let round = 0; round < 8; round++) {
    const sum = centers.map(() => ({ L: 0, a: 0, b: 0, n: 0 }));
    for (const p of px) {
      let k = 0;
      for (let j = 1; j < centers.length; j++) if (d(p, centers[j]) < d(p, centers[k])) k = j;
      const s = sum[k];
      s.L += p.L; s.a += p.a; s.b += p.b; s.n++;
    }
    sum.forEach((s, j) => { if (s.n) centers[j] = { L: s.L / s.n, a: s.a / s.n, b: s.b / s.n }; });
  }
  return centers
    .sort((p, q) => p.L - q.L)
    .map((p) => oklchToHex({ l: p.L, c: Math.hypot(p.a, p.b), h: (Math.atan2(p.b, p.a) * 180) / Math.PI }));
}

/** Matice pro náhled barvosleposti (Machado 2009, plná síla), použité v SVG filtru feColorMatrix. */
export const CVD = {
  protan: { label: "Protanopie (červená)", m: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998] },
  deutan: { label: "Deuteranopie (zelená)", m: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881] },
  tritan: { label: "Tritanopie (modrá)", m: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039] },
} as const;
export type CvdId = keyof typeof CVD;
