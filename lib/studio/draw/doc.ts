// lib/studio/draw/doc.ts: dokument kresby (typy, nový dokument, kontrola načtených dat). Bez DOM.
//
// Všechno je neměnné: úprava vytvoří nový objekt jen pro to, co se změnilo. Krok zpět je proto
// jen odkaz na předchozí stav a vykreslovač pozná nezměněné tahy podle identity.

import { isHex } from "../color.ts";
import { mul, pointsBox, scaleOf, transformBox, transformPoints, type Box, type GuideKind, type Mat, type Pt, type Symmetry } from "./geometry.ts";

export const BRUSHES = ["pen", "pencil", "ink", "marker", "water", "air", "fill", "eraser"] as const;
export type BrushId = (typeof BRUSHES)[number];

export type Stroke = {
  k: "s"; id: string; l: string; b: BrushId; c: string;
  /** Průměr v jednotkách plátna. */ s: number;
  /** Krytí 0–1. */ o: number;
  /** x, y, tlak, náklon za sebou (geometry.ts). */ p: readonly number[];
  /** Čas vzniku (ms), určuje pořadí v časosběru. */ t: number;
};
export type Picture = { k: "i"; id: string; l: string; src: string; w: number; h: number; m: Mat; o: number; t: number };
export type Item = Stroke | Picture;

export const BLENDS = [
  ["source-over", "Normální"], ["multiply", "Násobit"], ["screen", "Závoj"], ["overlay", "Překrýt"],
  ["soft-light", "Měkké světlo"], ["color-dodge", "Zesvětlit barvy"], ["luminosity", "Světlost"], ["color", "Barva"],
] as const;
export type Blend = (typeof BLENDS)[number][0];
export type Layer = { id: string; name: string; visible: boolean; locked: boolean; opacity: number; blend: Blend };

export type Guide = { kind: GuideKind; snap: boolean; vps: Pt[]; step: number };
export type Doc = {
  v: 1; id: string; title: string; bg: string;
  layers: Layer[]; items: Item[]; guide: Guide; symmetry: Symmetry; palette: string[];
  created: number; updated: number;
};

export const MAX_LAYERS = 12;
export const DOC_MAX_BYTES = 25 * 1024 * 1024;

export const newId = () => crypto.randomUUID();
export const newLayer = (name: string): Layer => ({ id: newId(), name, visible: true, locked: false, opacity: 1, blend: "source-over" });

export function newDoc(title = "Nová kresba"): Doc {
  const now = Date.now();
  return {
    v: 1, id: newId(), title, bg: "#ffffff",
    layers: [newLayer("Skica"), newLayer("Linky")], items: [],
    guide: { kind: "none", snap: true, vps: [], step: 64 },
    symmetry: { kind: "none", n: 6, x: 0, y: 0 },
    palette: [], created: now, updated: now,
  };
}

/** Kolikrát může být tah širší než jeho velikost (náklon tužky, měkký okraj). */
const SPREAD: Partial<Record<BrushId, number>> = { pencil: 3.2, air: 1.1, fill: 0 };

const boxes = new WeakMap<Item, Box>();
export function itemBox(it: Item): Box {
  let b = boxes.get(it);
  if (!b) {
    b = it.k === "s"
      ? pointsBox(it.p, (it.s / 2) * (SPREAD[it.b] ?? 1) + 0.5)
      : transformBox({ x0: 0, y0: 0, x1: it.w, y1: it.h }, it.m);
    boxes.set(it, b);
  }
  return b;
}

export function transformItem(it: Item, m: Mat): Item {
  return it.k === "s" ? { ...it, p: transformPoints(it.p, m), s: it.s * scaleOf(m) } : { ...it, m: mul(m, it.m) };
}

// ---------- Načtení ----------
const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
const str = (v: unknown, max: number, dflt: string) => (typeof v === "string" && v ? v.slice(0, max) : dflt);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);
const finite = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x));

function parseItem(raw: unknown, layers: Set<string>): Item | null {
  const o = rec(raw);
  if (!o || typeof o.id !== "string" || typeof o.l !== "string" || !layers.has(o.l)) return null;
  const common = { id: o.id, l: o.l, o: num(o.o, 0, 1, 1), t: num(o.t, 0, 1e15, 0) };
  if (o.k === "s") {
    if (!finite(o.p) || o.p.length < 4 || o.p.length % 4 || !isHex(o.c) || !(BRUSHES as readonly unknown[]).includes(o.b)) return null;
    return { k: "s", ...common, b: o.b as BrushId, c: o.c, s: num(o.s, 0.001, 1e5, 4), p: o.p };
  }
  // Obrázek jen jako vložená data: cizí adresa by prozradila, kdo a kdy kresbu otevřel.
  if (o.k === "i" && typeof o.src === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(o.src) && finite(o.m) && o.m.length === 6) {
    return { k: "i", ...common, src: o.src, w: num(o.w, 1, 1e5, 1), h: num(o.h, 1, 1e5, 1), m: o.m as unknown as Mat };
  }
  return null;
}

/** Zkontroluje načtený dokument. Vadné části vynechá; když nejde zachránit nic, vrátí null. */
export function parseDoc(raw: unknown): Doc | null {
  const o = rec(raw);
  if (!o || o.v !== 1 || typeof o.id !== "string" || !Array.isArray(o.layers) || !Array.isArray(o.items)) return null;
  const base = newDoc();
  const layers: Layer[] = o.layers.flatMap((x) => {
    const l = rec(x);
    if (!l || typeof l.id !== "string") return [];
    return [{
      id: l.id, name: str(l.name, 60, "Vrstva"), visible: l.visible !== false, locked: l.locked === true, opacity: num(l.opacity, 0, 1, 1),
      blend: BLENDS.some(([b]) => b === l.blend) ? (l.blend as Blend) : "source-over",
    }];
  });
  if (layers.length === 0) return null;
  const ids = new Set(layers.map((l) => l.id));
  const g = rec(o.guide), s = rec(o.symmetry);
  const KINDS: GuideKind[] = ["none", "grid", "iso", "persp1", "persp2", "persp3"];
  const SYMS: Symmetry["kind"][] = ["none", "vertical", "horizontal", "radial"];
  return {
    v: 1, id: o.id, title: str(o.title, 120, "Bez názvu"), bg: isHex(o.bg) ? o.bg : "#ffffff", layers,
    items: o.items.flatMap((x) => parseItem(x, ids) ?? []),
    guide: {
      kind: KINDS.find((k) => k === g?.kind) ?? "none", snap: g?.snap !== false, step: num(g?.step, 8, 1000, 64),
      vps: (Array.isArray(g?.vps) ? g.vps : []).slice(0, 3).map((p) => ({ x: num(rec(p)?.x, -1e7, 1e7, 0), y: num(rec(p)?.y, -1e7, 1e7, 0) })),
    },
    symmetry: {
      kind: SYMS.find((k) => k === s?.kind) ?? "none", n: Math.round(num(s?.n, 2, 24, 6)),
      x: num(s?.x, -1e7, 1e7, 0), y: num(s?.y, -1e7, 1e7, 0),
    },
    palette: (Array.isArray(o.palette) ? o.palette : []).filter(isHex).slice(0, 48),
    created: num(o.created, 0, 1e15, base.created), updated: num(o.updated, 0, 1e15, base.updated),
  };
}

/** Zápis: souřadnice na setiny, tlak na tisíciny. Detail malých tahů (kreslených ve velkém přiblížení) zůstane. */
export function serializeDoc(doc: Doc): string {
  const items = doc.items.map((it) => {
    if (it.k !== "s") return it;
    const f = 10 ** Math.max(2, Math.ceil(-Math.log10(it.s)) + 3);
    return { ...it, p: it.p.map((v, i) => (i % 4 < 2 ? Math.round(v * f) / f : Math.round(v * 1000) / 1000)) };
  });
  return JSON.stringify({ ...doc, items });
}
