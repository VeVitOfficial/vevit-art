// lib/studio/draw/geometry.ts: geometrie tahů. Čisté funkce bez importů a bez DOM (prohlížeč i `npm test`).
//
// Bod tahu = 4 čísla za sebou v plochém poli: x, y, tlak (0–1), náklon (0 = kolmo, 1 = naležato).

export type Pt = { x: number; y: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** [a, b, c, d, e, f] jako u canvasu: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Mat = readonly [number, number, number, number, number, number];
export const STRIDE = 4;

// ---------- Matice ----------
export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export function invert(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [
    m[3] / det, -m[1] / det, -m[2] / det, m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}
export const apply = (m: Mat, x: number, y: number): Pt => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
/** Otočení a zvětšení kolem bodu. */
export function around(p: Pt, scale: number, angle: number): Mat {
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
  return [c, s, -s, c, p.x - c * p.x + s * p.y, p.y - s * p.x - c * p.y];
}

// ---------- Obdélníky ----------
export const EMPTY_BOX: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
export const unite = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
});
export const overlaps = (a: Box, b: Box) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
export function pointsBox(p: readonly number[], pad = 0): Box {
  let { x0, y0, x1, y1 } = EMPTY_BOX;
  for (let i = 0; i < p.length; i += STRIDE) {
    if (p[i] < x0) x0 = p[i];
    if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1];
    if (p[i + 1] > y1) y1 = p[i + 1];
  }
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}
export function transformBox(b: Box, m: Mat): Box {
  const c = [apply(m, b.x0, b.y0), apply(m, b.x1, b.y0), apply(m, b.x0, b.y1), apply(m, b.x1, b.y1)];
  return {
    x0: Math.min(...c.map((p) => p.x)), y0: Math.min(...c.map((p) => p.y)),
    x1: Math.max(...c.map((p) => p.x)), y1: Math.max(...c.map((p) => p.y)),
  };
}

// ---------- Vstup ----------
/** Tlaková křivka: curve < 0 = stačí lehký dotek, curve > 0 = plná síla až při silném přitlačení. */
export const pressureCurve = (p: number, curve: number) => Math.min(1, Math.max(0, p)) ** 2 ** (curve * 1.5);

/** Tlak odhadnutý z rychlosti (px za ms) pro prst, myš a stylusy bez tlaku: rychlý tah je tenčí. */
export const velocityPressure = (speed: number) => 0.28 + 0.5 / (1 + speed * 0.9);

/**
 * Náklon 0–1 z události. Safari posílá altitudeAngle (π/2 = kolmo), starší prohlížeče tiltX/tiltY ve stupních.
 * Běžné držení pera (do 35° od kolmice) je nula, aby se čára nerozšiřovala sama.
 */
export function tiltAmount(e: { altitudeAngle?: number; tiltX?: number; tiltY?: number }): number {
  let fromVertical: number;
  if (e.tiltX || e.tiltY) {
    const tx = Math.tan(((e.tiltX ?? 0) * Math.PI) / 180), ty = Math.tan(((e.tiltY ?? 0) * Math.PI) / 180);
    fromVertical = Math.atan(Math.hypot(tx, ty));
  } else {
    fromVertical = Math.PI / 2 - (e.altitudeAngle ?? Math.PI / 2);
  }
  const deg = (fromVertical * 180) / Math.PI;
  return Math.min(1, Math.max(0, (deg - 35) / 35));
}

/** Vyhlazení ruky: bod dohání pero. amount 0–1; dohnání konce tahu řeší volající. */
export function stabilize(prev: Pt, next: Pt, amount: number): Pt {
  const k = 1 - Math.min(0.96, Math.max(0, amount) * 0.96);
  return { x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k };
}

/** Vyhodí body, které čáru nemění (Ramer–Douglas–Peucker, hlídá i tlak). Zmenší soubor několikrát. */
export function simplify(p: readonly number[], eps: number): number[] {
  const n = p.length / STRIDE;
  if (n < 3) return p.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = p[a * 4], ay = p[a * 4 + 1], bx = p[b * 4], by = p[b * 4 + 1];
    const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const x = p[i * 4], y = p[i * 4 + 1];
      const t = len2 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2)) : 0;
      const off = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
      const dp = Math.abs(p[i * 4 + 2] - (p[a * 4 + 2] + t * (p[b * 4 + 2] - p[a * 4 + 2])));
      const score = Math.max(off / eps, dp / 0.06);
      if (score > worst) { worst = score; at = i; }
    }
    if (worst > 1) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3]);
  return out;
}

/** Hladká křivka přes uložené body (Catmull–Rom) s krokem nejvýš `step`. */
export function resample(p: readonly number[], step: number): number[] {
  const n = p.length / STRIDE;
  if (n < 2) return p.slice();
  const out: number[] = [p[0], p[1], p[2], p[3]];
  for (let i = 0; i < n - 1; i++) {
    const a = Math.max(0, i - 1) * 4, b = i * 4, c = (i + 1) * 4, d = Math.min(n - 1, i + 2) * 4;
    const chord = Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1]);
    const k = Math.min(64, Math.max(1, Math.ceil(chord / step)));
    // Ostrý roh se nezaobluje: tečna se zkrátí podle sousedních úseků.
    const before = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]), after = Math.hypot(p[d] - p[c], p[d + 1] - p[c + 1]);
    const tb = before + chord > 0 ? chord / (before + chord) : 0, tc = after + chord > 0 ? chord / (after + chord) : 0;
    for (let s = 1; s <= k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2;
      out.push(
        h1 * p[b] + h2 * (p[c] - p[a]) * tb + h3 * p[c] + h4 * (p[d] - p[b]) * tc,
        h1 * p[b + 1] + h2 * (p[c + 1] - p[a + 1]) * tb + h3 * p[c + 1] + h4 * (p[d + 1] - p[b + 1]) * tc,
        p[b + 2] + (p[c + 2] - p[b + 2]) * t,
        p[b + 3] + (p[c + 3] - p[b + 3]) * t,
      );
    }
  }
  return out;
}

// ---------- Obrys ----------
export type Sink = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  circle(x: number, y: number, r: number): void;
  close(): void;
};

/**
 * Obrys tahu jako sjednocení kruhů a čtyřúhelníků mezi nimi. Všechny části mají stejný směr
 * obcházení, takže při výplni nonzero nevzniknou díry ani tmavší místa v poloprůhledném tahu.
 */
export function outline(p: readonly number[], radius: (pressure: number, tilt: number, i: number) => number, sink: Sink): void {
  const n = p.length / STRIDE;
  let px = 0, py = 0, pr = 0;
  for (let i = 0; i < n; i++) {
    const x = p[i * 4], y = p[i * 4 + 1], r = Math.max(0.01, radius(p[i * 4 + 2], p[i * 4 + 3], i));
    sink.circle(x, y, r);
    if (i > 0) {
      const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        const nx = -dy / d, ny = dx / d;
        // Kruh jde po směru kladné orientace canvasu; tohle pořadí má stejnou.
        sink.moveTo(px - nx * pr, py - ny * pr);
        sink.lineTo(x - nx * r, y - ny * r);
        sink.lineTo(x + nx * r, y + ny * r);
        sink.lineTo(px + nx * pr, py + ny * pr);
        sink.close();
      }
    }
    px = x; py = y; pr = r;
  }
}

export function svgSink(): Sink & { d(): string } {
  const out: string[] = [];
  const f = (v: number) => String(Math.round(v * 100) / 100);
  return {
    moveTo: (x, y) => { out.push(`M${f(x)} ${f(y)}`); },
    lineTo: (x, y) => { out.push(`L${f(x)} ${f(y)}`); },
    circle: (x, y, r) => { out.push(`M${f(x + r)} ${f(y)}a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0z`); },
    close: () => { out.push("z"); },
    d: () => out.join(""),
  };
}

// ---------- Výběr ----------
export function distToSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = len2 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2)) : 0;
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
}

export function hitsStroke(p: readonly number[], x: number, y: number, r: number): boolean {
  if (p.length === STRIDE) return Math.hypot(p[0] - x, p[1] - y) <= r;
  for (let i = STRIDE; i < p.length; i += STRIDE) {
    if (distToSegment(x, y, p[i - 4], p[i - 3], p[i], p[i + 1]) <= r) return true;
  }
  return false;
}

/** Leží bod v mnohoúhelníku? poly = pole bodů. */
export function inPolygon(x: number, y: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Řez: z tahu vyřízne část v kruhu a vrátí zbylé kusy. Nedotčený tah vrátí null. */
export function slice(p: readonly number[], x: number, y: number, r: number): number[][] | null {
  if (!hitsStroke(p, x, y, r)) return null;
  const dense = resample(p, Math.max(r / 3, 0.25));
  const parts: number[][] = [];
  let run: number[] = [];
  for (let i = 0; i < dense.length; i += STRIDE) {
    if (Math.hypot(dense[i] - x, dense[i + 1] - y) > r) run.push(dense[i], dense[i + 1], dense[i + 2], dense[i + 3]);
    else if (run.length) { parts.push(run); run = []; }
  }
  if (run.length) parts.push(run);
  return parts.filter((q) => q.length >= STRIDE * 2).map((q) => simplify(q, r / 40));
}

/** Postrčení: body v dosahu se posunou, na kraji dosahu jen málo. Vrací stejné pole, když se nic nezměnilo. */
export function nudge(p: readonly number[], x: number, y: number, r: number, dx: number, dy: number): readonly number[] {
  let out: number[] | null = null;
  for (let i = 0; i < p.length; i += STRIDE) {
    const d = Math.hypot(p[i] - x, p[i + 1] - y);
    if (d >= r) continue;
    out ??= p.slice();
    const k = (1 - (d / r) ** 2) ** 2;
    out[i] += dx * k;
    out[i + 1] += dy * k;
  }
  return out ?? p;
}

// ---------- Vodítka ----------
export type GuideKind = "none" | "grid" | "iso" | "persp1" | "persp2" | "persp3";

/** Směry (úhly), kterými vodítko v daném bodě vede. */
export function guideAngles(kind: GuideKind, vps: readonly Pt[], at: Pt): number[] {
  const to = (v: Pt) => Math.atan2(v.y - at.y, v.x - at.x);
  switch (kind) {
    case "grid": return [0, Math.PI / 2];
    case "iso": return [Math.PI / 2, Math.PI / 6, -Math.PI / 6];
    case "persp1": return [0, Math.PI / 2, ...vps.slice(0, 1).map(to)];
    case "persp2": return [Math.PI / 2, ...vps.slice(0, 2).map(to)];
    case "persp3": return vps.slice(0, 3).map(to);
    default: return [];
  }
}

/** Vodítko nejbližší směru tahu; směr „tam“ i „zpět“ je totéž. */
export function pickAngle(angles: readonly number[], dir: number): number | null {
  let best: number | null = null, bestOff = Infinity;
  for (const a of angles) {
    const d = Math.abs(((((dir - a) % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2);
    if (d < bestOff) { bestOff = d; best = a; }
  }
  return best;
}

export function projectOn(origin: Pt, angle: number, p: Pt): Pt {
  const c = Math.cos(angle), s = Math.sin(angle);
  const t = (p.x - origin.x) * c + (p.y - origin.y) * s;
  return { x: origin.x + c * t, y: origin.y + s * t };
}

export type Symmetry = { kind: "none" | "vertical" | "horizontal" | "radial"; n: number; x: number; y: number };

/** Matice kopií tahu při symetrii (bez původního tahu). */
export function symmetryCopies(s: Symmetry): Mat[] {
  if (s.kind === "vertical") return [[-1, 0, 0, 1, 2 * s.x, 0]];
  if (s.kind === "horizontal") return [[1, 0, 0, -1, 0, 2 * s.y]];
  if (s.kind === "radial") return Array.from({ length: s.n - 1 }, (_, i) => around(s, 1, ((i + 1) * 2 * Math.PI) / s.n));
  return [];
}

export function transformPoints(p: readonly number[], m: Mat): number[] {
  const out = p.slice();
  for (let i = 0; i < p.length; i += STRIDE) {
    out[i] = m[0] * p[i] + m[2] * p[i + 1] + m[4];
    out[i + 1] = m[1] * p[i] + m[3] * p[i + 1] + m[5];
  }
  return out;
}

// ---------- Rozpoznání tvaru (podržení pera na konci tahu) ----------
export type Shape = { kind: "line" | "ellipse" | "polygon"; points: number[] };

export function recognizeShape(p: readonly number[]): Shape | null {
  const n = p.length / STRIDE;
  if (n < 2) return null;
  const at = (i: number): Pt => ({ x: p[i * 4], y: p[i * 4 + 1] });
  let length = 0, pressure = 0;
  for (let i = 0; i < n; i++) {
    pressure += p[i * 4 + 2] / n;
    if (i) length += Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3]);
  }
  const a = at(0), b = at(n - 1);
  const gap = Math.hypot(b.x - a.x, b.y - a.y);
  const flat = (pts: Pt[]) => pts.flatMap((q) => [q.x, q.y, pressure, 0]);
  if (length < 1e-6) return null;
  if (gap / length > 0.92) return { kind: "line", points: flat([a, b]) };
  if (gap / length > 0.25) return null;

  // Elipsa: střed a osy z kovariance bodů rozložených rovnoměrně po délce.
  const even = resample(p, length / 96);
  const m = even.length / STRIDE;
  let cx = 0, cy = 0;
  for (let i = 0; i < m; i++) { cx += even[i * 4] / m; cy += even[i * 4 + 1] / m; }
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < m; i++) {
    const dx = even[i * 4] - cx, dy = even[i * 4 + 1] - cy;
    sxx += (dx * dx) / m; syy += (dy * dy) / m; sxy += (dx * dy) / m;
  }
  const tr = (sxx + syy) / 2, det = Math.hypot((sxx - syy) / 2, sxy);
  let rx = Math.sqrt(2 * (tr + det)), ry = Math.sqrt(Math.max(0, 2 * (tr - det)));
  const angle = Math.atan2(2 * sxy, sxx - syy) / 2;
  if (ry < 1e-6) return null;
  let err = 0;
  for (let i = 0; i < m; i++) {
    const dx = even[i * 4] - cx, dy = even[i * 4 + 1] - cy;
    const u = (dx * Math.cos(angle) + dy * Math.sin(angle)) / rx, v = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / ry;
    err += Math.abs(Math.hypot(u, v) - 1) / m;
  }

  // Mnohoúhelník: 3 nebo 4 rohy po zjednodušení uzavřené čáry.
  const box = pointsBox(p);
  const size = Math.hypot(box.x1 - box.x0, box.y1 - box.y0);
  let corners = cornersOf(even, size * 0.09);
  if (corners.length > 1 && Math.hypot(corners[0].x - corners.at(-1)!.x, corners[0].y - corners.at(-1)!.y) < size * 0.2) corners = corners.slice(0, -1);
  corners = mergeStraight(corners);
  if ((corners.length === 3 || corners.length === 4) && err > 0.045) {
    if (corners.length === 4) corners = squareUp(corners);
    return { kind: "polygon", points: flat([...corners, corners[0]]) };
  }
  if (err < 0.14) {
    if (Math.min(rx, ry) / Math.max(rx, ry) > 0.88) rx = ry = (rx + ry) / 2;
    const pts = Array.from({ length: 65 }, (_, i) => {
      const t = (i / 64) * 2 * Math.PI, u = Math.cos(t) * rx, v = Math.sin(t) * ry;
      return { x: cx + u * Math.cos(angle) - v * Math.sin(angle), y: cy + u * Math.sin(angle) + v * Math.cos(angle) };
    });
    return { kind: "ellipse", points: flat(pts) };
  }
  return null;
}

function cornersOf(p: readonly number[], eps: number): Pt[] {
  // Uzavřená čára: první řez vede nejvzdálenějším bodem, jinak by RDP neměl základnu.
  const n = p.length / STRIDE;
  let far = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(p[i * 4] - p[0], p[i * 4 + 1] - p[1]);
    if (d > best) { best = d; far = i; }
  }
  const flatP = p.map((v, i) => (i % 4 < 2 ? v : 0));
  const q = [...simplify(flatP.slice(0, (far + 1) * 4), eps), ...simplify(flatP.slice(far * 4), eps).slice(4)];
  const out: Pt[] = [];
  for (let i = 0; i < q.length; i += 4) out.push({ x: q[i], y: q[i + 1] });
  return out;
}

/** Zahodí „rohy“, ve kterých se čára skoro neohýbá (třeba začátek tahu uprostřed strany). */
function mergeStraight(pts: Pt[]): Pt[] {
  return pts.filter((b, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], c = pts[(i + 1) % pts.length];
    const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.42;
  });
}

/** Čtyřúhelník s rohy blízko 90° srovná na obdélník. */
function squareUp(c: Pt[]): Pt[] {
  const right = c.every((b, i) => {
    const a = c[(i + 3) % 4], d = c[(i + 1) % 4];
    const u = Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(d.y - b.y, d.x - b.x);
    return Math.abs(Math.cos(u)) < 0.34;
  });
  if (!right) return c;
  const mid = { x: (c[0].x + c[1].x + c[2].x + c[3].x) / 4, y: (c[0].y + c[1].y + c[2].y + c[3].y) / 4 };
  let angle = Math.atan2(c[1].y - c[0].y + c[2].y - c[3].y, c[1].x - c[0].x + c[2].x - c[3].x);
  const snapped = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(angle - snapped) < 0.14) angle = snapped;
  const w = (Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y) + Math.hypot(c[2].x - c[3].x, c[2].y - c[3].y)) / 4;
  const h = (Math.hypot(c[2].x - c[1].x, c[2].y - c[1].y) + Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y)) / 4;
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const side = Math.sign((c[1].x - c[0].x) * (c[2].y - c[1].y) - (c[1].y - c[0].y) * (c[2].x - c[1].x)) || 1;
  const P = (u: number, v: number): Pt => ({ x: mid.x + u * ux - v * uy * side, y: mid.y + u * uy + v * ux * side });
  return [P(-w, -h), P(w, -h), P(w, h), P(-w, h)];
}
