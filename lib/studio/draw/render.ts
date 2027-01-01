// lib/studio/draw/render.ts: vykreslení kresby na canvas a do SVG (jen prohlížeč).

import { hexToRgb } from "../color.ts";
import { itemBox, type Doc, type Item, type Layer, type Stroke } from "./doc.ts";
import {
  EMPTY_BOX, IDENTITY, STRIDE, invert, mul, outline, overlaps, resample, simplify, svgSink, transformBox, unite,
  type Box, type Mat, type Sink,
} from "./geometry.ts";

type Ctx = CanvasRenderingContext2D;

// ---------- Štětce ----------
/** Poloměr v daném bodě podle tlaku a náklonu. */
function radiusOf(s: Stroke): (pressure: number, tilt: number) => number {
  const r = s.s / 2;
  switch (s.b) {
    case "pencil": return (p, t) => r * (0.55 + 0.45 * p) * (1 + 2.2 * t);
    case "ink": return (p) => r * Math.max(0.03, p ** 1.35);
    case "marker": case "eraser": return () => r;
    case "water": return (p) => r * (0.7 + 0.3 * p);
    default: return (p) => r * (0.35 + 0.65 * p);
  }
}

function pathSink(): Sink & { path: Path2D } {
  const path = new Path2D();
  return {
    path,
    moveTo: (x, y) => path.moveTo(x, y),
    lineTo: (x, y) => path.lineTo(x, y),
    circle: (x, y, r) => { path.moveTo(x + r, y); path.arc(x, y, r, 0, Math.PI * 2); path.closePath(); },
    close: () => path.closePath(),
  };
}

/** Hladká křivka jen s tolika body, kolik je vidět. */
const smooth = (s: Stroke) => simplify(resample(s.p, Math.max(s.s * 0.3, 1e-3)), Math.max(s.s * 0.02, 1e-4));

function polygonInto(p: readonly number[], sink: Sink) {
  for (let i = 0; i < p.length; i += STRIDE) (i ? sink.lineTo : sink.moveTo)(p[i], p[i + 1]);
  sink.close();
}

type Prepared = { path: Path2D } | { runs: { path: Path2D; alpha: number }[] } | { stamps: number[] };
const prepared = new WeakMap<Item, Prepared>();

/** Úseky tužky se stejným tlakem (6 stupňů): přítlak mění i sytost, ne jen šířku. */
function pencilRuns(s: Stroke): { points: number[]; alpha: number }[] {
  const p = resample(s.p, Math.max(s.s * 0.5, 1e-3));
  const level = (i: number) => Math.round((p[i + 2] * (1 - 0.45 * p[i + 3])) * 5);
  const runs: { points: number[]; alpha: number }[] = [];
  let start = 0;
  for (let i = STRIDE; i <= p.length; i += STRIDE) {
    if (i < p.length && level(i) === level(start)) continue;
    runs.push({ points: p.slice(start, Math.min(p.length, i + STRIDE)), alpha: 0.28 + 0.72 * (level(start) / 5) });
    start = i;
  }
  return runs;
}

function prepare(s: Stroke): Prepared {
  let r = prepared.get(s);
  if (r) return r;
  if (s.b === "air") {
    r = { stamps: resample(s.p, Math.max(s.s * 0.12, 1e-3)) };
  } else if (s.b === "pencil") {
    r = {
      runs: pencilRuns(s).map((run) => {
        const sink = pathSink();
        outline(run.points, radiusOf(s), sink);
        return { path: sink.path, alpha: run.alpha };
      }),
    };
  } else {
    const sink = pathSink();
    if (s.b === "fill") polygonInto(s.p, sink);
    else outline(smooth(s), radiusOf(s), sink);
    r = { path: sink.path };
  }
  prepared.set(s, r);
  return r;
}

// ---------- Textury ----------
const GRAIN = 160;
let grainAlpha: Uint8ClampedArray | null = null;
const tinted = new Map<string, HTMLCanvasElement>();

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Zrno papíru: šum ve dvou velikostech, na okrajích navazuje. Vždy stejné, aby tah po načtení vypadal stejně. */
function grain(): Uint8ClampedArray {
  if (grainAlpha) return grainAlpha;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fine = Float32Array.from({ length: GRAIN * GRAIN }, rnd);
  const at = (x: number, y: number) => fine[((y + GRAIN) % GRAIN) * GRAIN + ((x + GRAIN) % GRAIN)];
  grainAlpha = new Uint8ClampedArray(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) {
    for (let x = 0; x < GRAIN; x++) {
      const soft = (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) + at(x, y)) / 5;
      grainAlpha[y * GRAIN + x] = Math.min(255, Math.max(0, (soft * 1.5 + at(x, y) * 0.5 - 0.58) * 430));
    }
  }
  return grainAlpha;
}

function cached(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = tinted.get(key);
  if (!c) {
    if (tinted.size > 60) tinted.delete(tinted.keys().next().value!);
    tinted.set(key, (c = make()));
  }
  return c;
}

const grainTile = (hex: string) => cached(`g${hex}`, () => {
  const c = makeCanvas(GRAIN, GRAIN), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(GRAIN, GRAIN), a = grain(), [r, g, b] = hexToRgb(hex);
  for (let i = 0; i < a.length; i++) img.data.set([r, g, b, a[i]], i * 4);
  ctx.putImageData(img, 0, 0);
  return c;
});

const softTile = (hex: string) => cached(`s${hex}`, () => {
  const c = makeCanvas(128, 128), ctx = c.getContext("2d")!, [r, g, b] = hexToRgb(hex);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, `rgba(${r},${g},${b},${Math.cos((i / 8) * (Math.PI / 2)) ** 2})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return c;
});

// ---------- Obrázky ----------
const images = new Map<string, HTMLImageElement>();
/** Zavolá se, když se dekóduje vložený obrázek a plátno se má překreslit. */
export const imageLoaded = new Set<() => void>();

function imageFor(src: string): HTMLImageElement | null {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.onload = () => imageLoaded.forEach((f) => f());
    img.src = src;
    images.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export async function preloadImages(items: readonly Item[]): Promise<void> {
  await Promise.all(items.map(async (it) => {
    if (it.k !== "i" || imageFor(it.src)) return;
    await images.get(it.src)!.decode().catch(() => undefined);
  }));
}

// ---------- Jeden prvek ----------
export function drawItem(ctx: Ctx, it: Item, m: Mat): void {
  ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  if (it.k === "i") {
    const img = imageFor(it.src);
    if (!img) return;
    ctx.globalAlpha = it.o;
    ctx.transform(...(it.m as [number, number, number, number, number, number]));
    ctx.drawImage(img, 0, 0, it.w, it.h);
    ctx.globalAlpha = 1;
    return;
  }
  const r = prepare(it);
  ctx.globalAlpha = it.o;
  ctx.fillStyle = it.c;
  if (it.b === "eraser") ctx.globalCompositeOperation = "destination-out";
  else if (it.b === "marker") ctx.globalCompositeOperation = "multiply";

  if ("stamps" in r) {
    const tile = softTile(it.c), p = r.stamps;
    for (let i = 0; i < p.length; i += STRIDE) {
      const rad = (it.s / 2) * (0.6 + 0.4 * p[i + 2]);
      ctx.globalAlpha = it.o * 0.16 * (0.25 + 0.75 * p[i + 2]);
      ctx.drawImage(tile, p[i] - rad, p[i + 1] - rad, rad * 2, rad * 2);
    }
  } else if ("runs" in r) {
    const pattern = ctx.createPattern(grainTile(it.c), "repeat")!;
    const k = Math.max(it.s / 22, 1e-3);
    pattern.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.fillStyle = pattern;
    for (const run of r.runs) { ctx.globalAlpha = it.o * run.alpha; ctx.fill(run.path); }
  } else if (it.b === "water") {
    // Průsvitná plocha se zrnem a o něco tmavším okrajem, kam pigment při schnutí steče.
    ctx.globalAlpha = it.o * 0.34;
    ctx.fill(r.path);
    const pattern = ctx.createPattern(grainTile(it.c), "repeat")!;
    const k = Math.max(it.s / 60, 1e-3);
    pattern.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.fillStyle = pattern;
    ctx.globalAlpha = it.o * 0.14;
    ctx.fill(r.path);
  } else {
    ctx.fill(r.path);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

// ---------- Plátno na obrazovce ----------
export type Live = {
  /** Právě kreslené tahy (i kopie ze symetrie), ještě nejsou v dokumentu. */ strokes: readonly Stroke[];
  /** Vybrané prvky během přesouvání: z vrstvy zmizí a kreslí se zvlášť s maticí. */ lifted: ReadonlySet<string>;
  liftMat: Mat;
};
export const NO_LIVE: Live = { strokes: [], lifted: new Set(), liftMat: IDENTITY };

type Cache = { canvas: HTMLCanvasElement; ctx: Ctx; mat: Mat; items: readonly Item[] };

/** iPad Pro má přes 5 mil. bodů na obrazovku; tolik plných vrstev by Safari zahodilo kvůli paměti. */
const MAX_PIXELS = 4_200_000;

export class Renderer {
  readonly ctx: Ctx;
  private caches = new Map<string, Cache>();
  private scratch = makeCanvas(1, 1);
  ratio = 1;
  /** Jak dlouho trvalo poslední plné překreslení (ms). */ cost = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  resize(w: number, h: number, dpr: number): void {
    this.ratio = Math.min(dpr, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
    const W = Math.max(1, Math.round(w * this.ratio)), H = Math.max(1, Math.round(h * this.ratio));
    if (this.canvas.width === W && this.canvas.height === H) return;
    for (const c of [this.canvas, this.scratch]) { c.width = W; c.height = H; }
    this.dropCaches();
  }

  dropCaches(): void {
    for (const c of this.caches.values()) c.canvas.width = c.canvas.height = 0; // Safari jinak paměť drží
    this.caches.clear();
  }

  private matrix(view: Mat): Mat {
    return mul([this.ratio, 0, 0, this.ratio, 0, 0], view);
  }

  /** Překreslí jen vrstvy, kde se něco změnilo. Přidaný tah se jen dokreslí navrch. */
  private refresh(doc: Doc, view: Mat, live: Live): void {
    const m = this.matrix(view);
    const { width, height } = this.canvas;
    const visible = transformBox({ x0: 0, y0: 0, x1: width, y1: height }, invert(m));
    const byLayer = new Map<string, Item[]>(doc.layers.map((l) => [l.id, []]));
    for (const it of doc.items) if (!live.lifted.has(it.id)) byLayer.get(it.l)?.push(it);
    for (const [id, c] of this.caches) {
      if (!byLayer.get(id)?.length) { c.canvas.width = c.canvas.height = 0; this.caches.delete(id); }
    }
    const started = performance.now();
    let full = false;
    for (const layer of doc.layers) {
      const items = byLayer.get(layer.id)!;
      if (!items.length || !layer.visible) continue;
      let c = this.caches.get(layer.id);
      if (!c) {
        const canvas = makeCanvas(width, height);
        c = { canvas, ctx: canvas.getContext("2d")!, mat: m, items: [] };
        this.caches.set(layer.id, c);
      }
      const sameView = c.mat.every((v, i) => Math.abs(v - m[i]) < 1e-9);
      let from = 0;
      if (sameView && c.items.length <= items.length && c.items.every((it, i) => it === items[i])) {
        from = c.items.length;
        if (from === items.length) continue;
      } else {
        full = true;
        c.ctx.setTransform(1, 0, 0, 1, 0, 0);
        c.ctx.clearRect(0, 0, width, height);
      }
      for (let i = from; i < items.length; i++) if (overlaps(itemBox(items[i]), visible)) drawItem(c.ctx, items[i], m);
      c.mat = m;
      c.items = items;
    }
    if (full) this.cost = performance.now() - started;
  }

  /** settle = false při posunu: použijí se hotové vrstvy, jen posunuté a zvětšené. */
  paint(doc: Doc, view: Mat, live: Live, settle: boolean): void {
    if (settle) this.refresh(doc, view, live);
    const { ctx, canvas } = this;
    const m = this.matrix(view);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = doc.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const lifted = live.lifted.size ? doc.items.filter((it) => live.lifted.has(it.id)) : [];
    for (const layer of doc.layers) {
      if (!layer.visible) continue;
      const strokes = live.strokes.filter((s) => s.l === layer.id);
      const moved = lifted.filter((it) => it.l === layer.id);
      const cache = this.caches.get(layer.id);
      if (!cache && !strokes.length && !moved.length) continue;
      const extra = (target: Ctx) => {
        const lm = mul(m, live.liftMat);
        for (const it of moved) drawItem(target, it, lm);
        for (const s of strokes) drawItem(target, s, m);
      };
      const simple = layer.opacity === 1 && layer.blend === "source-over" && ![...strokes, ...moved].some((s) => s.k === "s" && (s.b === "eraser" || s.b === "marker"));
      if (simple || (!strokes.length && !moved.length)) {
        if (cache) this.blit(ctx, cache, m, layer);
        if (strokes.length || moved.length) extra(ctx);
      } else {
        const s = this.scratch.getContext("2d")!;
        s.setTransform(1, 0, 0, 1, 0, 0);
        s.clearRect(0, 0, canvas.width, canvas.height);
        if (cache) this.blit(s, cache, m, null);
        extra(s);
        this.composite(ctx, layer, () => ctx.drawImage(this.scratch, 0, 0));
      }
    }
  }

  private blit(target: Ctx, c: Cache, m: Mat, layer: Layer | null): void {
    const d = mul(m, invert(c.mat));
    const draw = () => target.drawImage(c.canvas, 0, 0);
    target.setTransform(d[0], d[1], d[2], d[3], d[4], d[5]);
    if (layer) this.composite(target, layer, draw, true);
    else draw();
    target.setTransform(1, 0, 0, 1, 0, 0);
  }

  private composite(ctx: Ctx, layer: Layer, draw: () => void, keep = false): void {
    if (!keep) ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = layer.blend;
    draw();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /** Barva pod bodem obrazovky (kapátko). */
  pick(x: number, y: number): string {
    const [r, g, b] = this.ctx.getImageData(
      Math.min(this.canvas.width - 1, Math.max(0, Math.round(x * this.ratio))),
      Math.min(this.canvas.height - 1, Math.max(0, Math.round(y * this.ratio))), 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
}

// ---------- Výstupy ----------
export function contentBox(doc: Doc): Box | null {
  const shown = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));
  let b = EMPTY_BOX;
  for (const it of doc.items) if (shown.has(it.l) && !(it.k === "s" && it.b === "eraser")) b = unite(b, itemBox(it));
  return b.x0 === Infinity ? null : b;
}

/** Největší strana exportu: větší canvas mobilní prohlížeče nevytvoří. */
const EXPORT_EDGE = 8192;
const EXPORT_PIXELS = 16_000_000;

export function exportSize(box: Box, scale: number): { w: number; h: number; scale: number } {
  const bw = Math.max(box.x1 - box.x0, 1e-6), bh = Math.max(box.y1 - box.y0, 1e-6);
  const s = Math.min(scale, EXPORT_EDGE / bw, EXPORT_EDGE / bh, Math.sqrt(EXPORT_PIXELS / (bw * bh)));
  return { w: Math.max(1, Math.round(bw * s)), h: Math.max(1, Math.round(bh * s)), scale: s };
}

export function renderLayer(doc: Doc, layerId: string, box: Box, scale: number, w: number, h: number): HTMLCanvasElement {
  const c = makeCanvas(w, h), ctx = c.getContext("2d")!;
  const m: Mat = [scale, 0, 0, scale, -box.x0 * scale, -box.y0 * scale];
  for (const it of doc.items) if (it.l === layerId && overlaps(itemBox(it), box)) drawItem(ctx, it, m);
  return c;
}

export async function renderImage(
  doc: Doc, box: Box, wanted: number, opts: { transparent?: boolean; watermark?: string } = {},
): Promise<HTMLCanvasElement> {
  await preloadImages(doc.items);
  const { w, h, scale } = exportSize(box, wanted);
  const out = makeCanvas(w, h), ctx = out.getContext("2d")!;
  if (!opts.transparent) { ctx.fillStyle = doc.bg; ctx.fillRect(0, 0, w, h); }
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    const c = renderLayer(doc, layer.id, box, scale, w, h);
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = layer.blend;
    ctx.drawImage(c, 0, 0);
    c.width = c.height = 0;
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (opts.watermark) watermark(ctx, w, h, opts.watermark);
  return out;
}

function watermark(ctx: Ctx, w: number, h: number, text: string): void {
  const size = Math.max(12, Math.round(Math.min(w, h) / 32));
  ctx.save();
  ctx.font = `700 ${size}px "Public Sans", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.rotate((-20 * Math.PI) / 180);
  const stepX = ctx.measureText(text).width + size * 4, stepY = size * 7, reach = w + h;
  for (let y = -reach, row = 0; y < reach; y += stepY, row++) {
    for (let x = -reach + (row % 2) * (stepX / 2); x < reach; x += stepX) {
      ctx.fillStyle = "rgba(0,0,0,0.14)";
      ctx.fillText(text, x + 1, y + 1);
      ctx.fillStyle = "rgba(255,255,255,0.2)";
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** SVG: každá vrstva skupina, guma jako maska. Zrno tužky a měkký okraj airbrushe vektor neumí, zůstane tvar. */
export function renderSvg(doc: Doc, box: Box, transparent: boolean): string {
  const f = (v: number) => String(Math.round(v * 100) / 100);
  const size = { w: f(box.x1 - box.x0), h: f(box.y1 - box.y0) };
  const rect = (fill: string) => `<rect x="${f(box.x0)}" y="${f(box.y0)}" width="${size.w}" height="${size.h}" fill="${fill}"/>`;
  const defs: string[] = [], body: string[] = [];
  const d = (s: Stroke) => {
    const sink = svgSink();
    if (s.b === "fill") polygonInto(s.p, sink);
    else outline(smooth(s), radiusOf(s), sink);
    return sink.d();
  };
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    let group = "";
    let n = 0;
    for (const it of doc.items) {
      if (it.l !== layer.id) continue;
      if (it.k === "i") {
        group += `<image href="${esc(it.src)}" width="${f(it.w)}" height="${f(it.h)}" opacity="${f(it.o)}" transform="matrix(${it.m.join(" ")})"/>`;
      } else if (it.b === "eraser") {
        const id = `m${defs.length}-${n++}`;
        defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${f(box.x0)}" y="${f(box.y0)}" width="${size.w}" height="${size.h}">${rect("#fff")}<path d="${d(it)}" fill="#000" fill-opacity="${f(it.o)}"/></mask>`);
        group = `<g mask="url(#${id})">${group}</g>`;
      } else {
        const o = it.b === "water" ? it.o * 0.45 : it.b === "pencil" || it.b === "air" ? it.o * 0.7 : it.o;
        group += `<path d="${d(it)}" fill="${it.c}" fill-opacity="${f(o)}"${it.b === "marker" ? ' style="mix-blend-mode:multiply"' : ""}/>`;
      }
    }
    const blend = layer.blend === "source-over" ? "" : `mix-blend-mode:${layer.blend};`;
    body.push(`<g opacity="${f(layer.opacity)}" style="${blend}isolation:isolate"><title>${esc(layer.name)}</title>${group}</g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(box.x0)} ${f(box.y0)} ${size.w} ${size.h}" width="${size.w}" height="${size.h}"><title>${esc(doc.title)}</title><defs>${defs.join("")}</defs>${transparent ? "" : rect(doc.bg)}${body.join("")}</svg>`;
}

