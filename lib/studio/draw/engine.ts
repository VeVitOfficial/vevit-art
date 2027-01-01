// lib/studio/draw/engine.ts: stav kreslení, vstup z pera/prstu/myši a gesta (jen prohlížeč, bez Reactu).
//
// Vstup jde přes Pointer Events, které stejně posílá Apple Pencil, S Pen, Surface Pen, Wacom i USI pera:
//   - tlak a náklon pera; když je zařízení nemá, tlak se odhadne z rychlosti,
//   - getCoalescedEvents() = všechny body mezi snímky (pero jich posílá až 240 za sekundu),
//   - jakmile se ozve pero, prsty jen posouvají plátno a dlaň se během tahu ignoruje.

import { contrast } from "../color.ts";
import {
  MAX_LAYERS, itemBox, newId, newLayer, transformItem,
  type BrushId, type Doc, type Guide, type Item, type Layer, type Stroke,
} from "./doc.ts";
import {
  EMPTY_BOX, IDENTITY, STRIDE, apply, around, guideAngles, hitsStroke, inPolygon, invert, mul, nudge, pickAngle, pressureCurve,
  projectOn, recognizeShape, scaleOf, simplify, slice, stabilize, symmetryCopies, tiltAmount, transformBox, unite, velocityPressure,
  type Box, type GuideKind, type Mat, type Pt, type Symmetry,
} from "./geometry.ts";
import { NO_LIVE, Renderer, contentBox, imageLoaded, type Live } from "./render.ts";

export type ToolId = BrushId | "select" | "nudge";
export type EraserMode = "soft" | "slice" | "stroke";
export type ToolSetting = { size: number; opacity: number; smooth: number };
export type PenButton = "eraser" | "pick" | "select";

export type Settings = {
  tools: Record<ToolId, ToolSetting>;
  eraser: EraserMode;
  /** Tlaková křivka −1 (lehká ruka) až 1 (těžká ruka). */ curve: number;
  fingerDraws: boolean | null;
  penButton: PenButton;
  holdShapes: boolean;
  /** Stejná tloušťka na obrazovce při každém přiblížení. */ screenSize: boolean;
  leftHanded: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  tools: {
    pen: { size: 4, opacity: 1, smooth: 0.3 }, pencil: { size: 7, opacity: 0.85, smooth: 0.15 },
    ink: { size: 16, opacity: 1, smooth: 0.45 }, marker: { size: 28, opacity: 0.55, smooth: 0.3 },
    water: { size: 60, opacity: 0.8, smooth: 0.3 }, air: { size: 90, opacity: 0.6, smooth: 0.2 },
    fill: { size: 1, opacity: 1, smooth: 0.2 }, eraser: { size: 30, opacity: 1, smooth: 0.1 },
    select: { size: 1, opacity: 1, smooth: 0 }, nudge: { size: 120, opacity: 1, smooth: 0 },
  },
  eraser: "soft", curve: 0, fingerDraws: null, penButton: "eraser", holdShapes: true, screenSize: false, leftHanded: false,
};

export type View = { x: number; y: number; zoom: number; angle: number; flip: boolean };
type Snapshot = Pick<Doc, "items" | "layers" | "bg" | "guide">;
type Listener = () => void;

const MIN_ZOOM = 0.02, MAX_ZOOM = 64, HISTORY = 200;
const HANDLE = 24; // dosah úchytu výběru v px, pohodlné i pro prst
const isBrush = (t: ToolId): t is BrushId => t !== "select" && t !== "nudge";

type Drag =
  | { kind: "stroke"; brush: BrushId; raw: number[]; last: Pt; lastAt: number; lastScreen: Pt; pressure: number; real: boolean; origin: Pt; angle: number | null; snap: boolean; shaped: boolean; base: Omit<Stroke, "p"> }
  | { kind: "edit"; mode: "slice" | "stroke" | "nudge"; last: Pt; saved: boolean }
  | { kind: "lasso"; poly: Pt[] }
  | { kind: "move"; from: Pt }
  | { kind: "scale"; center: Pt; from: Pt }
  | { kind: "rotate"; center: Pt; from: Pt }
  | { kind: "vp"; index: number }
  | { kind: "axis" }
  | { kind: "pick" }
  | { kind: "pan"; last: Pt };

export class Engine {
  doc: Doc;
  settings: Settings;
  tool: ToolId = "pen";
  color = "#161616";
  layerId: string;
  view: View = { x: 0, y: 0, zoom: 1, angle: 0, flip: false };
  selection: ReadonlySet<string> = new Set();
  penSeen = false;
  /** Barva pod kapátkem, dokud ho uživatel drží. */ picking: { x: number; y: number; color: string } | null = null;
  pickMode = false;
  version = 0;

  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private renderer: Renderer;
  private octx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private live: Live = NO_LIVE;
  private drag: Drag | null = null;
  private dragPointer = -1;
  private predicted: number[] = [];
  private touches = new Map<number, Pt>();
  private gesture: { count: number; at: number; moved: boolean; a: Pt; b: Pt } | null = null;
  private hover: { x: number; y: number; pen: boolean } | null = null;
  private holdTimer = 0;
  private settleTimer = 0;
  private settled = false;
  private frame = 0;
  private space = false;
  private listeners = new Set<Listener>();
  private changeListeners = new Set<Listener>();
  private cleanup: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement, doc: Doc, settings: Settings) {
    this.doc = doc;
    this.settings = settings;
    this.layerId = doc.layers.at(-1)!.id;
    this.renderer = new Renderer(canvas);
    this.octx = overlay.getContext("2d")!;
    this.listen();
    this.resize();
    this.fit(true);
  }

  // ---------- Odběr změn ----------
  subscribe = (f: Listener) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  /** Změna dokumentu (pro ukládání), ne posun nebo výběr nástroje. */
  onChange = (f: Listener) => { this.changeListeners.add(f); return () => { this.changeListeners.delete(f); }; };
  getVersion = () => this.version;
  private notify() { this.version++; this.listeners.forEach((f) => f()); }
  private changed() { this.doc = { ...this.doc, updated: Date.now() }; this.changeListeners.forEach((f) => f()); this.notify(); this.draw(); }

  destroy() {
    this.cleanup.forEach((f) => f());
    cancelAnimationFrame(this.frame);
    clearTimeout(this.holdTimer);
    clearTimeout(this.settleTimer);
    this.renderer.dropCaches();
  }

  // ---------- Pohled ----------
  matrix(): Mat {
    const { x, y, zoom, angle, flip } = this.view;
    const c = Math.cos(angle) * zoom, s = Math.sin(angle) * zoom;
    const m: Mat = [c, s, -s, c, x, y];
    return flip ? mul([-1, 0, 0, 1, this.w, 0], m) : m;
  }
  toWorld = (p: Pt): Pt => apply(invert(this.matrix()), p.x, p.y);
  private toScreen = (p: Pt): Pt => apply(this.matrix(), p.x, p.y);

  resize = () => {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    const dpr = window.devicePixelRatio || 1;
    this.renderer.resize(this.w, this.h, dpr);
    const o = Math.min(2, dpr);
    this.overlay.width = Math.round(this.w * o);
    this.overlay.height = Math.round(this.h * o);
    this.settled = true; // změna velikosti zahodí hotové vrstvy, musí se nakreslit hned
    this.draw();
  };

  /** Celá kresba na obrazovku; prázdné plátno začíná ve středu. */
  fit(initial = false) {
    const b = contentBox(this.doc);
    const flip = this.view.flip;
    if (!b) this.view = { x: this.w / 2, y: this.h / 2, zoom: 1, angle: 0, flip };
    else {
      const zoom = Math.min(initial ? 1 : 8, Math.min((this.w - 48) / Math.max(1, b.x1 - b.x0), (this.h - 160) / Math.max(1, b.y1 - b.y0)));
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
      this.view = { x: this.w / 2 - ((b.x0 + b.x1) / 2) * z, y: this.h / 2 - ((b.y0 + b.y1) / 2) * z, zoom: z, angle: 0, flip };
    }
    this.viewMoved();
  }

  visibleBox(): Box {
    return transformBox({ x0: 0, y0: 0, x1: this.w, y1: this.h }, invert(this.matrix()));
  }

  toggleFlip() { this.view = { ...this.view, flip: !this.view.flip }; this.viewMoved(); }
  resetAngle() { this.zoomBy({ x: this.w / 2, y: this.h / 2 }, 1, this.view.flip ? this.view.angle : -this.view.angle); }

  /** Přiblížení a otočení kolem bodu obrazovky. */
  zoomBy(at: Pt, k: number, turn: number, shift: Pt = { x: 0, y: 0 }) {
    // Uvnitř zrcadleného pohledu je osa x opačně.
    const f = this.view.flip;
    const p = f ? { x: this.w - at.x, y: at.y } : at;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.view.zoom * k));
    const t = f ? -turn : turn;
    const o = apply(around(p, zoom / this.view.zoom, t), this.view.x, this.view.y);
    this.view = { ...this.view, zoom, angle: this.view.angle + t, x: o.x + (f ? -shift.x : shift.x), y: o.y + shift.y };
    this.viewMoved();
  }

  private viewMoved() {
    this.settled = false;
    clearTimeout(this.settleTimer);
    // Malé kresby se překreslí při každém snímku, velké až když se plátno zastaví.
    if (this.renderer.cost > 10) this.settleTimer = window.setTimeout(() => { this.settled = true; this.draw(); }, 140);
    else this.settled = true;
    this.notify();
    this.draw();
  }

  // ---------- Kreslení snímku ----------
  draw = () => {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.renderNow(); });
  };

  private renderNow() {
    const live = this.drag?.kind === "stroke" ? { ...NO_LIVE, strokes: this.liveStrokes(this.drag) } : this.live;
    this.renderer.paint(this.doc, this.matrix(), live, this.settled || (this.drag !== null && this.drag.kind !== "pan"));
    this.drawOverlay();
  }

  private liveStrokes(d: Extract<Drag, { kind: "stroke" }>): Stroke[] {
    const p = d.shaped || !this.predicted.length ? d.raw : [...d.raw, ...this.predicted];
    const s: Stroke = { ...d.base, p };
    return [s, ...symmetryCopies(this.doc.symmetry).map((m) => transformItem(s, m) as Stroke)];
  }

  // ---------- Historie ----------
  private snapshot(): Snapshot { const { items, layers, bg, guide } = this.doc; return { items, layers, bg, guide }; }
  private remember() {
    this.past.push(this.snapshot());
    if (this.past.length > HISTORY) this.past.shift();
    this.future = [];
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }
  private travel(from: Snapshot[], to: Snapshot[]) {
    if (this.drag) this.cancelDrag();
    const s = from.pop();
    if (!s) return;
    to.push(this.snapshot());
    this.doc = { ...this.doc, ...s };
    this.fixRefs();
    this.changed();
  }
  private fixRefs() {
    if (!this.doc.layers.some((l) => l.id === this.layerId)) this.layerId = this.doc.layers.at(-1)!.id;
    const ids = new Set(this.doc.items.map((i) => i.id));
    this.selection = new Set([...this.selection].filter((id) => ids.has(id)));
  }

  /** Jedna vratná úprava dokumentu. */
  edit(patch: Partial<Snapshot>) {
    this.remember();
    this.doc = { ...this.doc, ...patch };
    this.fixRefs();
    this.changed();
  }
  /** Úprava mimo historii (název, paleta, symetrie, tažení úběžníku). */
  patch(p: Partial<Doc>) { this.doc = { ...this.doc, ...p }; this.changed(); }

  load(doc: Doc) {
    this.doc = doc;
    this.past = [];
    this.future = [];
    this.selection = new Set();
    this.layerId = doc.layers.at(-1)!.id;
    this.renderer.dropCaches();
    this.fit(true);
  }

  // ---------- Nástroje ----------
  setTool(t: ToolId) { this.tool = t; this.pickMode = false; if (t !== "select") this.selection = new Set(); this.notify(); this.draw(); }
  setColor(c: string) { this.color = c; this.notify(); }
  setPickMode(on: boolean) { this.pickMode = on; this.notify(); }
  setSettings(s: Partial<Settings>) { this.settings = { ...this.settings, ...s }; this.notify(); }
  setToolSetting(t: ToolId, s: Partial<ToolSetting>) {
    this.setSettings({ tools: { ...this.settings.tools, [t]: { ...this.settings.tools[t], ...s } } });
    this.draw();
  }
  /** Průměr nástroje v jednotkách plátna. */
  private worldSize(t: ToolId) { return this.settings.tools[t].size / (this.settings.screenSize || t === "nudge" ? this.view.zoom : 1); }

  // ---------- Vrstvy ----------
  get layer(): Layer { return this.doc.layers.find((l) => l.id === this.layerId)!; }
  setLayer(id: string) { this.layerId = id; this.notify(); }
  addLayer() {
    if (this.doc.layers.length >= MAX_LAYERS) return;
    const l = newLayer(`Vrstva ${this.doc.layers.length + 1}`);
    const at = this.doc.layers.findIndex((x) => x.id === this.layerId) + 1;
    this.edit({ layers: [...this.doc.layers.slice(0, at), l, ...this.doc.layers.slice(at)] });
    this.setLayer(l.id);
  }
  updateLayer(id: string, p: Partial<Layer>) { this.edit({ layers: this.doc.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) }); }
  moveLayer(id: string, by: 1 | -1) {
    const layers = [...this.doc.layers], i = layers.findIndex((l) => l.id === id), j = i + by;
    if (j < 0 || j >= layers.length) return;
    [layers[i], layers[j]] = [layers[j], layers[i]];
    this.edit({ layers });
  }
  removeLayer(id: string) {
    if (this.doc.layers.length < 2) return;
    this.edit({ layers: this.doc.layers.filter((l) => l.id !== id), items: this.doc.items.filter((i) => i.l !== id) });
  }
  duplicateLayer(id: string) {
    const src = this.doc.layers.find((l) => l.id === id);
    if (!src || this.doc.layers.length >= MAX_LAYERS) return;
    const copy = { ...src, id: newId(), name: `${src.name} (kopie)`.slice(0, 60) };
    const at = this.doc.layers.indexOf(src) + 1;
    this.edit({
      layers: [...this.doc.layers.slice(0, at), copy, ...this.doc.layers.slice(at)],
      items: [...this.doc.items, ...this.doc.items.filter((i) => i.l === id).map((i) => ({ ...i, id: newId(), l: copy.id }))],
    });
    this.setLayer(copy.id);
  }

  // ---------- Výběr ----------
  selected(): Item[] { return this.selection.size ? this.doc.items.filter((i) => this.selection.has(i.id)) : []; }
  select(ids: Iterable<string>) { this.selection = new Set(ids); this.notify(); this.draw(); }
  /** Všechny tahy se stejnou barvou jako vybrané (nebo jako aktuální barva). */
  selectSameColor() {
    const colors = new Set(this.selected().flatMap((i) => (i.k === "s" ? [i.c] : [])));
    if (!colors.size) colors.add(this.color);
    this.select(this.editable().filter((i) => i.k === "s" && i.b !== "eraser" && colors.has(i.c)).map((i) => i.id));
  }
  updateSelected(f: (i: Item) => Item) {
    if (this.selection.size) this.edit({ items: this.doc.items.map((i) => (this.selection.has(i.id) ? f(i) : i)) });
  }
  deleteSelected() { this.edit({ items: this.doc.items.filter((i) => !this.selection.has(i.id)) }); }
  duplicateSelected() {
    const d = 24 / this.view.zoom;
    const copies = this.selected().map((i) => ({ ...transformItem(i, [1, 0, 0, 1, d, d]), id: newId(), t: Date.now() }));
    this.edit({ items: [...this.doc.items, ...copies] });
    this.select(copies.map((c) => c.id));
  }
  addItems(items: Item[]) { this.edit({ items: [...this.doc.items, ...items] }); this.tool = "select"; this.select(items.map((i) => i.id)); }

  /** Prvky ve viditelných a odemčených vrstvách. */
  private editable(): Item[] {
    const ok = new Set(this.doc.layers.filter((l) => l.visible && !l.locked).map((l) => l.id));
    return this.doc.items.filter((i) => ok.has(i.l));
  }
  private hitTest(w: Pt, reach: number): Item | null {
    const items = this.editable();
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i], b = itemBox(it);
      if (w.x < b.x0 - reach || w.x > b.x1 + reach || w.y < b.y0 - reach || w.y > b.y1 + reach) continue;
      if (it.k === "i") {
        const q = apply(invert(it.m), w.x, w.y);
        if (q.x >= 0 && q.y >= 0 && q.x <= it.w && q.y <= it.h) return it;
      } else if (it.b === "fill") {
        const poly: Pt[] = [];
        for (let k = 0; k < it.p.length; k += STRIDE) poly.push({ x: it.p[k], y: it.p[k + 1] });
        if (inPolygon(w.x, w.y, poly)) return it;
      } else if (it.b !== "eraser" && hitsStroke(it.p, w.x, w.y, it.s / 2 + reach)) return it;
    }
    return null;
  }
  selectionBox(): Box | null {
    const items = this.selected();
    return items.length ? items.map(itemBox).reduce(unite, EMPTY_BOX) : null;
  }
  /** Rohy výběru na obrazovce (i během tažení) a úchyt otáčení. */
  private handles(): { corners: Pt[]; rotate: Pt } | null {
    const b = this.selectionBox();
    if (!b) return null;
    const m = mul(this.matrix(), this.live.liftMat);
    const corners = [apply(m, b.x0, b.y0), apply(m, b.x1, b.y0), apply(m, b.x1, b.y1), apply(m, b.x0, b.y1)];
    const mid = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
    const c = { x: (corners[0].x + corners[2].x) / 2, y: (corners[0].y + corners[2].y) / 2 };
    const d = Math.hypot(mid.x - c.x, mid.y - c.y) || 1;
    return { corners, rotate: { x: mid.x + ((mid.x - c.x) / d) * 36, y: mid.y + ((mid.y - c.y) / d) * 36 } };
  }

  // ---------- Vodítka ----------
  setGuide(kind: GuideKind) {
    const b = this.visibleBox();
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, w = b.x1 - b.x0, h = b.y1 - b.y0;
    const count = kind === "persp1" ? 1 : kind === "persp2" ? 2 : kind === "persp3" ? 3 : 0;
    const spots: Record<number, Pt[]> = {
      0: [], 1: [{ x: cx, y: cy }],
      2: [{ x: cx - w * 0.42, y: cy }, { x: cx + w * 0.42, y: cy }],
      3: [{ x: cx - w * 0.42, y: cy - h * 0.15 }, { x: cx + w * 0.42, y: cy - h * 0.15 }, { x: cx, y: cy + h * 0.38 }],
    };
    this.edit({ guide: { ...this.doc.guide, kind, vps: spots[count] } });
  }
  updateGuide(p: Partial<Guide>) { this.edit({ guide: { ...this.doc.guide, ...p } }); }
  setSymmetry(kind: Symmetry["kind"], n = this.doc.symmetry.n) {
    const b = this.visibleBox();
    const fresh = this.doc.symmetry.kind === "none";
    this.patch({ symmetry: { kind, n, x: fresh ? (b.x0 + b.x1) / 2 : this.doc.symmetry.x, y: fresh ? (b.y0 + b.y1) / 2 : this.doc.symmetry.y } });
  }

  // ---------- Vstup ----------
  private listen() {
    const el = this.overlay;
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K | string, f: (e: never) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, f as EventListener, opts);
      this.cleanup.push(() => t.removeEventListener(type, f as EventListener, opts));
    };
    on(el, "pointerdown", this.onDown);
    on(el, "pointermove", this.onMove);
    on(el, "pointerup", this.onUp);
    on(el, "pointercancel", this.onCancel);
    on(el, "pointerleave", () => { this.hover = null; this.draw(); });
    on(el, "wheel", this.onWheel, { passive: false });
    on(el, "contextmenu", (e: Event) => e.preventDefault());
    // iPadOS: bez tohohle dvojité ťuknutí perem otevře lupu nebo Scribble a tah se přeruší.
    on(el, "touchstart", (e: Event) => e.preventDefault(), { passive: false });
    on(window, "keydown", this.onKey);
    on(window, "keyup", (e: KeyboardEvent) => { if (e.code === "Space") this.space = false; });
    on(window, "blur", () => { this.space = false; });
    const ro = new ResizeObserver(this.resize);
    ro.observe(this.canvas.parentElement!);
    this.cleanup.push(() => ro.disconnect());
    const repaint = () => { this.renderer.dropCaches(); this.draw(); };
    imageLoaded.add(repaint);
    this.cleanup.push(() => imageLoaded.delete(repaint));
  }

  private local(e: PointerEvent | WheelEvent): Pt {
    const r = this.overlay.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent) => {
    const p = this.local(e);
    if (e.pointerType === "touch") { this.touchDown(e, p); return; }
    if (this.drag && this.dragPointer !== e.pointerId) this.cancelDrag();
    this.gesture = null;
    this.touches.clear();
    this.overlay.setPointerCapture(e.pointerId);
    this.dragPointer = e.pointerId;
    if (e.pointerType === "pen") {
      if (!this.penSeen) { this.penSeen = true; this.notify(); }
      const eraserEnd = e.button === 5 || (e.buttons & 32) !== 0;
      const barrel = e.button === 2 || (e.buttons & 2) !== 0;
      const b = eraserEnd ? "eraser" : barrel ? this.settings.penButton : null;
      this.begin(e, p, b === "pick" ? "pick" : b ?? this.tool);
      return;
    }
    if (e.button === 1 || this.space) { this.drag = { kind: "pan", last: p }; return; }
    this.begin(e, p, e.button === 2 || e.altKey ? "pick" : this.tool);
  };

  private touchDown(e: PointerEvent, p: Pt) {
    // Dlaň na displeji: dokud pero kreslí, dotyky nic nedělají.
    if (this.drag && this.dragPointer !== e.pointerId && !this.touches.has(this.dragPointer)) return;
    this.touches.set(e.pointerId, p);
    this.overlay.setPointerCapture(e.pointerId);
    if (this.touches.size === 1) {
      this.gesture = { count: 1, at: e.timeStamp, moved: false, a: p, b: p };
      this.dragPointer = e.pointerId;
      const draws = this.settings.fingerDraws ?? !this.penSeen;
      if (this.pickMode) this.begin(e, p, "pick");
      else if (draws) this.begin(e, p, this.tool);
      else {
        this.drag = { kind: "pan", last: p };
        this.holdTimer = window.setTimeout(() => { if (this.drag?.kind === "pan") { this.drag = { kind: "pick" }; this.pickAt(p); } }, 420);
      }
      return;
    }
    // Druhý prst mění kreslení na gesto; rozkreslený tah prstem se zahodí.
    if (this.touches.size === 2 && this.drag) this.cancelDrag();
    const [a, b] = [...this.touches.values()];
    this.gesture = { count: Math.max(this.touches.size, this.gesture?.count ?? 0), at: this.gesture?.at ?? e.timeStamp, moved: this.gesture?.moved ?? false, a, b };
  }

  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (e.pointerType === "touch") {
      if (!this.touches.has(e.pointerId)) return;
      const from = this.touches.get(e.pointerId)!;
      this.touches.set(e.pointerId, p);
      if (this.touches.size >= 2 && this.gesture) { this.pinch(); return; }
      if (this.gesture && Math.hypot(p.x - this.gesture.a.x, p.y - this.gesture.a.y) > 8) this.gesture.moved = true;
      if (this.drag?.kind === "pan" && !this.gesture?.moved && from) return;
    } else {
      this.hover = { x: p.x, y: p.y, pen: e.pointerType === "pen" };
    }
    if (!this.drag || e.pointerId !== this.dragPointer) { this.draw(); return; }
    this.move(e, p);
  };

  private pinch() {
    const g = this.gesture!;
    const [a, b] = [...this.touches.values()];
    const len = (u: Pt, v: Pt) => Math.hypot(u.x - v.x, u.y - v.y) || 1;
    const ang = (u: Pt, v: Pt) => Math.atan2(v.y - u.y, v.x - u.x);
    const mid = (u: Pt, v: Pt) => ({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 });
    const m0 = mid(g.a, g.b), m1 = mid(a, b);
    // Krátké ťuknutí dvěma prsty je krok zpět, proto se plátno hne až po 6 px.
    if (!g.moved && Math.max(len(g.a, a), len(g.b, b)) < 6) return;
    g.moved = true;
    let turn = ang(a, b) - ang(g.a, g.b);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.zoomBy(m0, len(a, b) / len(g.a, g.b), turn, { x: m1.x - m0.x, y: m1.y - m0.y });
    g.a = a;
    g.b = b;
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      if (!this.touches.delete(e.pointerId)) return;
      const g = this.gesture;
      if (g && g.count >= 2) {
        if (this.touches.size === 0) {
          if (!g.moved && e.timeStamp - g.at < 350) { if (g.count === 2) this.undo(); else if (g.count === 3) this.redo(); }
          // Malé natočení při zoomu se srovná na vodorovno.
          const a = Math.atan2(Math.sin(this.view.angle), Math.cos(this.view.angle));
          if (g.moved && a !== 0 && Math.abs(a) < 0.07) this.resetAngle();
          this.gesture = null;
        } else if (this.touches.size >= 2) { [g.a, g.b] = [...this.touches.values()]; }
        return;
      }
      this.gesture = null;
    }
    if (!this.drag || e.pointerId !== this.dragPointer) return;
    this.end(e, this.local(e));
  };

  private onCancel = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    if (this.touches.size === 0) this.gesture = null;
    if (e.pointerId === this.dragPointer) this.cancelDrag();
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    // Trackpad posouvá, sevření prstů (ctrlKey) a kolečko myši přibližuje.
    const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 100);
    if (e.ctrlKey || e.metaKey || mouseWheel) this.zoomBy(p, Math.exp(-e.deltaY * (e.ctrlKey && !mouseWheel ? 0.01 : 0.0016)), 0);
    else this.zoomBy(p, 1, 0, { x: -e.deltaX, y: -e.deltaY });
  };

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest?.("input, textarea, select, [contenteditable]")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const done = () => e.preventDefault();
    if (mod && k === "z") { done(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && k === "y") { done(); this.redo(); return; }
    if (mod && k === "d" && this.selection.size) { done(); this.duplicateSelected(); return; }
    if (mod && k === "a") { done(); this.setTool("select"); this.select(this.editable().filter((i) => i.l === this.layerId).map((i) => i.id)); return; }
    if (mod || e.altKey) return;
    if (e.code === "Space" && !t.closest?.("button, a")) { done(); this.space = true; return; }
    if ((k === "delete" || k === "backspace") && this.selection.size) { done(); this.deleteSelected(); return; }
    if (k === "escape") { this.cancelDrag(); this.select([]); return; }
    const keys: Record<string, ToolId> = { p: "pen", t: "pencil", b: "ink", f: "marker", w: "water", r: "air", v: "fill", e: "eraser", s: "select", n: "nudge" };
    if (keys[k]) { this.setTool(keys[k]); return; }
    if (k === "i") this.setPickMode(!this.pickMode);
    if (k === "h") this.toggleFlip();
    if (k === "0") this.fit();
    if (k === "[" || k === "]") {
      const s = this.settings.tools[this.tool].size;
      this.setToolSetting(this.tool, { size: Math.min(600, Math.max(0.5, s * (k === "]" ? 1.15 : 1 / 1.15))) });
    }
  };

  // ---------- Tažení ----------
  private begin(e: PointerEvent, p: Pt, tool: ToolId | "pick") {
    clearTimeout(this.holdTimer);
    const w = this.toWorld(p);
    if (tool === "pick" || this.pickMode) { this.drag = { kind: "pick" }; this.pickAt(p); return; }
    const vp = this.grabGuide(p);
    if (vp) { this.drag = vp; return; }
    if (tool === "select") { this.beginSelect(p, w); return; }
    if (tool === "nudge") { this.drag = { kind: "edit", mode: "nudge", last: w, saved: false }; return; }
    if (tool === "eraser" && this.settings.eraser !== "soft") {
      this.drag = { kind: "edit", mode: this.settings.eraser, last: w, saved: false };
      this.editAt(w, w);
      return;
    }
    const l = this.layer;
    if (l.locked || !l.visible) { this.drag = null; this.onBlocked?.(l.locked ? "Vrstva je zamčená." : "Vrstva je skrytá."); return; }
    const set = this.settings.tools[tool];
    // Myš posílá 0,5 a pera bez tlaku 0 nebo 0,5: pak se tlak bere z rychlosti tahu.
    const real = e.pointerType === "pen" && e.pressure > 0 && e.pressure !== 0.5;
    const pressure = real ? pressureCurve(e.pressure, this.settings.curve) : tool === "ink" ? 0.3 : 0.55;
    this.drag = {
      kind: "stroke", brush: tool, raw: [w.x, w.y, pressure, e.pointerType === "pen" ? tiltAmount(e) : 0],
      last: w, lastAt: e.timeStamp, lastScreen: p, pressure, real, origin: w, angle: null, shaped: false,
      snap: this.doc.guide.snap && this.doc.guide.kind !== "none" && tool !== "fill" && tool !== "eraser",
      base: { k: "s", id: newId(), l: l.id, b: tool, c: this.color, s: this.worldSize(tool), o: set.opacity, t: Date.now() },
    };
    this.predicted = [];
    this.draw();
  }

  /** Hláška pro uživatele, když na vrstvu nejde kreslit. */
  onBlocked: ((message: string) => void) | null = null;

  private grabGuide(p: Pt): Drag | null {
    const near = (w: Pt) => { const q = this.toScreen(w); return Math.hypot(q.x - p.x, q.y - p.y) < 20; };
    const i = this.doc.guide.vps.findIndex(near);
    if (i >= 0) { this.remember(); return { kind: "vp", index: i }; }
    return this.doc.symmetry.kind !== "none" && near(this.doc.symmetry) ? { kind: "axis" } : null;
  }

  private beginSelect(p: Pt, w: Pt) {
    const h = this.handles();
    if (h) {
      const near = (q: Pt) => Math.hypot(q.x - p.x, q.y - p.y) < HANDLE;
      const b = this.selectionBox()!;
      const center = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
      const ci = h.corners.findIndex(near);
      const inside = w.x >= b.x0 && w.x <= b.x1 && w.y >= b.y0 && w.y <= b.y1;
      if (near(h.rotate)) this.drag = { kind: "rotate", center, from: w };
      else if (ci >= 0) {
        const opposite = [{ x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }, { x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }][ci];
        this.drag = { kind: "scale", center: opposite, from: w };
      } else if (inside) this.drag = { kind: "move", from: w };
      if (inside || ci >= 0 || near(h.rotate)) { this.live = { strokes: [], lifted: this.selection, liftMat: IDENTITY }; return; }
    }
    this.drag = { kind: "lasso", poly: [w] };
  }

  private pickAt(p: Pt) { this.picking = { ...p, color: this.renderer.pick(p.x, p.y) }; this.notify(); this.draw(); }

  private move(e: PointerEvent, p: Pt) {
    const d = this.drag!;
    const w = this.toWorld(p);
    switch (d.kind) {
      case "pan": {
        clearTimeout(this.holdTimer);
        const shift = { x: p.x - d.last.x, y: p.y - d.last.y };
        d.last = p;
        this.zoomBy(p, 1, 0, shift);
        return;
      }
      case "pick": this.pickAt(p); return;
      case "stroke": {
        const all = e.getCoalescedEvents?.() ?? [];
        for (const c of all.length ? all : [e]) this.addPoint(d, c, this.local(c));
        // Předpověď prohlížeče zkrátí mezeru mezi hrotem a čárou; do tahu se neukládá.
        this.predicted = [];
        if (!d.shaped && d.angle === null && this.settings.tools[d.brush].smooth < 0.5) {
          for (const c of (e.getPredictedEvents?.() ?? []).slice(0, 3)) { const q = this.toWorld(this.local(c)); this.predicted.push(q.x, q.y, d.pressure, 0); }
        }
        this.draw();
        return;
      }
      case "edit": this.editAt(d.last, w); d.last = w; return;
      case "lasso": d.poly.push(w); break;
      case "move": this.live = { ...this.live, liftMat: [1, 0, 0, 1, w.x - d.from.x, w.y - d.from.y] }; break;
      case "scale": {
        const k = Math.hypot(w.x - d.center.x, w.y - d.center.y) / (Math.hypot(d.from.x - d.center.x, d.from.y - d.center.y) || 1);
        this.live = { ...this.live, liftMat: around(d.center, Math.max(0.02, k), 0) };
        break;
      }
      case "rotate": {
        let a = Math.atan2(w.y - d.center.y, w.x - d.center.x) - Math.atan2(d.from.y - d.center.y, d.from.x - d.center.x);
        const snap = Math.PI / 12, r = Math.round(a / snap) * snap;
        if (Math.abs(a - r) < 0.03) a = r;
        this.live = { ...this.live, liftMat: around(d.center, 1, a) };
        break;
      }
      case "vp": this.doc = { ...this.doc, guide: { ...this.doc.guide, vps: this.doc.guide.vps.map((v, i) => (i === d.index ? w : v)) } }; break;
      case "axis": this.doc = { ...this.doc, symmetry: { ...this.doc.symmetry, x: w.x, y: w.y } }; break;
    }
    this.draw();
  }

  private addPoint(d: Extract<Drag, { kind: "stroke" }>, e: PointerEvent, screen: Pt) {
    if (d.shaped) return;
    const dist = Math.hypot(screen.x - d.lastScreen.x, screen.y - d.lastScreen.y);
    if (dist < 0.4) return;
    let target = this.toWorld(screen);
    if (d.snap) {
      const from = this.toScreen(d.origin);
      if (d.angle === null && Math.hypot(screen.x - from.x, screen.y - from.y) > 10) {
        d.angle = pickAngle(guideAngles(this.doc.guide.kind, this.doc.guide.vps, d.origin), Math.atan2(target.y - d.origin.y, target.x - d.origin.x));
        d.raw = d.raw.slice(0, STRIDE);
        d.last = d.origin;
      }
      if (d.angle !== null) target = projectOn(d.origin, d.angle, target);
    }
    const dt = Math.max(1, e.timeStamp - d.lastAt);
    // Některá pera pošlou první bod bez tlaku, skutečný tlak přijde až s pohybem.
    if (!d.real && e.pointerType === "pen" && e.pressure > 0 && e.pressure !== 0.5) d.real = true;
    const wanted = d.real ? pressureCurve(e.pressure, this.settings.curve) : velocityPressure(dist / dt);
    d.pressure += (wanted - d.pressure) * (d.real ? 0.6 : 0.18);
    const q = stabilize(d.last, target, this.settings.tools[d.brush].smooth);
    d.raw.push(q.x, q.y, d.pressure, e.pointerType === "pen" ? tiltAmount(e) : 0);
    d.last = q;
    d.lastAt = e.timeStamp;
    d.lastScreen = screen;

    if (this.settings.holdShapes && d.brush !== "eraser" && d.brush !== "fill" && d.angle === null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = window.setTimeout(() => this.snapShape(), 550);
    }
  }

  /** Podržení pera na konci tahu: z kostrbaté čáry udělá rovnou čáru, elipsu, trojúhelník nebo obdélník. */
  private snapShape() {
    const d = this.drag;
    if (d?.kind !== "stroke" || d.shaped) return;
    const end = this.toWorld(d.lastScreen);
    const shape = recognizeShape([...d.raw, end.x, end.y, d.pressure, 0]);
    const size = d.raw.length > STRIDE ? Math.hypot(d.raw.at(-4)! - d.raw[0], d.raw.at(-3)! - d.raw[1]) * this.view.zoom : 0;
    if (!shape || (shape.kind === "line" && size < 24)) return;
    d.raw = shape.points;
    d.shaped = true;
    this.predicted = [];
    navigator.vibrate?.(12);
    this.draw();
  }

  /** Řez, mazání celých tahů a postrčení upravují dokument rovnou při pohybu, jako jeden krok historie. */
  private editAt(from: Pt, to: Pt) {
    const d = this.drag;
    if (d?.kind !== "edit") return;
    const r = this.worldSize(d.mode === "nudge" ? "nudge" : "eraser") / 2;
    const allowed = new Set(this.editable().filter((i) => d.mode === "stroke" || i.l === this.layerId).map((i) => i.id));
    let items = this.doc.items, touched = false;
    const steps = d.mode === "nudge" ? 1 : Math.min(32, Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(r, 1e-6))));
    for (let s = 1; s <= steps; s++) {
      const x = from.x + ((to.x - from.x) * s) / steps, y = from.y + ((to.y - from.y) * s) / steps;
      const next: Item[] = [];
      let hit = false;
      for (const it of items) {
        const b = itemBox(it);
        if (it.k !== "s" || !allowed.has(it.id) || x + r < b.x0 || x - r > b.x1 || y + r < b.y0 || y - r > b.y1) { next.push(it); continue; }
        if (d.mode === "nudge") {
          const p = nudge(it.p, from.x, from.y, r, to.x - from.x, to.y - from.y);
          if (p === it.p) next.push(it);
          else { next.push({ ...it, p }); hit = true; }
        } else if (d.mode === "stroke") {
          if (it.b !== "eraser" && hitsStroke(it.p, x, y, r + it.s / 2)) hit = true;
          else next.push(it);
        } else {
          const parts = it.b === "fill" || it.b === "eraser" ? null : slice(it.p, x, y, r);
          if (!parts) next.push(it);
          else { hit = true; for (const p of parts) { const id = newId(); allowed.add(id); next.push({ ...it, id, p }); } }
        }
      }
      if (hit) { items = next; touched = true; }
    }
    if (touched) {
      if (!d.saved) { this.remember(); d.saved = true; }
      this.doc = { ...this.doc, items };
    }
    this.draw();
  }

  private end(e: PointerEvent, p: Pt) {
    const d = this.drag!;
    clearTimeout(this.holdTimer);
    this.drag = null;
    this.dragPointer = -1;
    this.predicted = [];
    switch (d.kind) {
      case "stroke": this.commit(d, this.toWorld(p)); return;
      case "pick":
        if (this.picking) this.color = this.picking.color;
        this.picking = null;
        this.pickMode = false;
        break;
      case "edit": if (d.saved) { this.changed(); return; } break;
      case "lasso": this.finishLasso(d.poly); break;
      case "move": case "scale": case "rotate": {
        const m = this.live.liftMat;
        this.live = NO_LIVE;
        if (!m.every((v, i) => v === IDENTITY[i])) { this.updateSelected((i) => transformItem(i, m)); return; }
        break;
      }
      case "vp": case "axis": this.changed(); return;
      case "pan": break;
    }
    this.notify();
    this.draw();
  }

  private commit(d: Extract<Drag, { kind: "stroke" }>, end: Pt) {
    let p = d.raw;
    if (!d.shaped) {
      const last = d.angle === null ? end : projectOn(d.origin, d.angle, end);
      // Vyhlazení je pozadu za perem: konec tahu se dotáhne, kam pero opravdu došlo.
      if (p.length > STRIDE && Math.hypot(last.x - d.last.x, last.y - d.last.y) * this.view.zoom > 1) p = [...p, last.x, last.y, d.pressure, 0];
      // Štětec bez tlaku: konec tahu se zúží do špičky.
      if (d.brush === "ink" && !d.real) {
        const n = p.length / STRIDE, tail = Math.min(10, Math.floor(n / 3));
        p = p.map((v, i) => (i % 4 === 2 && Math.floor(i / 4) >= n - tail ? v * ((n - 1 - Math.floor(i / 4)) / tail) : v));
      }
      p = simplify(p, 0.12 / this.view.zoom);
    }
    if (d.brush === "fill" && p.length < STRIDE * 3) { this.draw(); return; }
    const s: Stroke = { ...d.base, p };
    const copies = symmetryCopies(this.doc.symmetry).map((m) => ({ ...(transformItem(s, m) as Stroke), id: newId() }));
    this.edit({ items: [...this.doc.items, s, ...copies] });
  }

  private finishLasso(poly: Pt[]) {
    let length = 0;
    for (let i = 1; i < poly.length; i++) length += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
    if (length * this.view.zoom < 12) {
      const it = this.hitTest(poly[0], 10 / this.view.zoom);
      this.selection = new Set(it ? [it.id] : []);
      return;
    }
    this.selection = new Set(this.editable().filter((it) => {
      if (it.k === "s" && it.b === "eraser") return false;
      let pts: Pt[] = [];
      if (it.k === "s") for (let i = 0; i < it.p.length; i += STRIDE) pts.push({ x: it.p[i], y: it.p[i + 1] });
      else pts = [[0, 0], [it.w, 0], [it.w, it.h], [0, it.h], [it.w / 2, it.h / 2]].map(([x, y]) => apply(it.m, x, y));
      return pts.filter((q) => inPolygon(q.x, q.y, poly)).length >= pts.length * 0.6;
    }).map((i) => i.id));
  }

  private cancelDrag() {
    clearTimeout(this.holdTimer);
    const d = this.drag;
    this.drag = null;
    this.dragPointer = -1;
    this.predicted = [];
    this.live = NO_LIVE;
    this.picking = null;
    if (d?.kind === "edit" && d.saved) this.changed();
    this.draw();
  }

  // ---------- Vrstva nad kresbou: vodítka, výběr, kurzor ----------
  private drawOverlay() {
    const c = this.octx, k = this.overlay.width / this.w;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    const dark = contrast(this.doc.bg, "#ffffff") > 4.5;
    const line = dark ? "rgba(255,255,255," : "rgba(0,0,0,";
    this.drawGuide(c, line);
    const accent = dark ? "#6cc99c" : "#1f6b4a";

    const sym = this.doc.symmetry;
    if (sym.kind !== "none") {
      const o = this.toScreen(sym), far = this.w + this.h;
      const axes = sym.kind === "radial" ? Array.from({ length: sym.n }, (_, i) => (i * 2 * Math.PI) / sym.n - Math.PI / 2) : sym.kind === "vertical" ? [Math.PI / 2, -Math.PI / 2] : [0, Math.PI];
      c.strokeStyle = accent;
      c.globalAlpha = 0.55;
      c.lineWidth = 1;
      c.beginPath();
      for (const a of axes) {
        const q = this.toScreen({ x: sym.x + Math.cos(a), y: sym.y + Math.sin(a) });
        const u = Math.atan2(q.y - o.y, q.x - o.x);
        c.moveTo(o.x, o.y);
        c.lineTo(o.x + Math.cos(u) * far, o.y + Math.sin(u) * far);
      }
      c.stroke();
      c.globalAlpha = 1;
      this.knob(c, o, accent);
    }
    this.doc.guide.vps.forEach((v) => this.knob(c, this.toScreen(v), accent));

    if (this.drag?.kind === "lasso") {
      c.setLineDash([5, 4]);
      c.strokeStyle = accent;
      c.lineWidth = 1.5;
      c.beginPath();
      this.drag.poly.forEach((w) => { const q = this.toScreen(w); c.lineTo(q.x, q.y); });
      c.stroke();
      c.setLineDash([]);
    }
    const h = this.tool === "select" ? this.handles() : null;
    if (h) {
      c.strokeStyle = accent;
      c.lineWidth = 1.5;
      c.beginPath();
      h.corners.forEach((q) => c.lineTo(q.x, q.y));
      c.closePath();
      c.stroke();
      for (const q of [...h.corners, h.rotate]) this.knob(c, q, accent);
    }

    const hv = this.hover;
    if (this.picking) {
      const { x, y, color } = this.picking;
      c.lineWidth = 12;
      c.strokeStyle = color;
      c.beginPath(); c.arc(x, y - 46, 26, 0, 7); c.stroke();
      c.lineWidth = 1.5;
      c.strokeStyle = "#fff";
      c.beginPath(); c.arc(x, y - 46, 33, 0, 7); c.stroke();
      c.strokeStyle = "#000";
      c.beginPath(); c.arc(x, y - 46, 19, 0, 7); c.stroke();
    } else if (hv && !this.pickMode && this.tool !== "select" && !(hv.pen && this.drag)) {
      const r = Math.max(1.5, (this.worldSize(this.tool) / 2) * scaleOf(this.matrix()));
      if (this.tool !== "fill") {
        c.lineWidth = 1;
        c.strokeStyle = "rgba(255,255,255,0.9)";
        c.beginPath(); c.arc(hv.x, hv.y, r + 1, 0, 7); c.stroke();
        c.strokeStyle = "rgba(0,0,0,0.7)";
        c.beginPath(); c.arc(hv.x, hv.y, r, 0, 7); c.stroke();
      }
    }
  }

  private knob(c: CanvasRenderingContext2D, p: Pt, color: string) {
    c.beginPath();
    c.arc(p.x, p.y, 7, 0, 7);
    c.fillStyle = "#fff";
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = color;
    c.stroke();
  }

  private drawGuide(c: CanvasRenderingContext2D, line: string) {
    const g = this.doc.guide;
    if (g.kind === "none") return;
    c.lineWidth = 1;
    c.strokeStyle = `${line}0.13)`;
    c.beginPath();
    const far = (this.w + this.h) * 1.5;
    if (g.kind === "grid" || g.kind === "iso") {
      let step = g.step;
      while (step * this.view.zoom < 14) step *= 4;
      const b = this.visibleBox();
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2;
      for (const a of guideAngles(g.kind, [], { x: 0, y: 0 })) {
        // Rovnoběžky směru a, vzdálené o `step` od sebe a přichycené k počátku plátna.
        const nx = -Math.sin(a), ny = Math.cos(a), mid = cx * nx + cy * ny;
        for (let i = Math.floor((mid - R) / step); i <= Math.ceil((mid + R) / step); i++) {
          const off = i * step - mid;
          const px = cx + nx * off, py = cy + ny * off;
          const u = this.toScreen({ x: px - Math.cos(a) * R, y: py - Math.sin(a) * R }), v = this.toScreen({ x: px + Math.cos(a) * R, y: py + Math.sin(a) * R });
          c.moveTo(u.x, u.y);
          c.lineTo(v.x, v.y);
        }
      }
    } else {
      for (const v of g.vps) {
        const q = this.toScreen(v);
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2 + this.view.angle;
          c.moveTo(q.x + Math.cos(a) * 14, q.y + Math.sin(a) * 14);
          c.lineTo(q.x + Math.cos(a) * far, q.y + Math.sin(a) * far);
        }
      }
    }
    c.stroke();
    if (g.kind === "persp1" || g.kind === "persp2" || g.kind === "persp3") {
      // Horizont
      const a = this.toScreen(g.vps[0]), b = this.toScreen(g.kind === "persp1" ? { x: g.vps[0].x + 1, y: g.vps[0].y } : g.vps[1]);
      const u = Math.atan2(b.y - a.y, b.x - a.x);
      c.strokeStyle = `${line}0.45)`;
      c.beginPath();
      c.moveTo(a.x - Math.cos(u) * far, a.y - Math.sin(u) * far);
      c.lineTo(a.x + Math.cos(u) * far, a.y + Math.sin(u) * far);
      c.stroke();
    }
  }
}
