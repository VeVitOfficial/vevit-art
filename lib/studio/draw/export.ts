// lib/studio/draw/export.ts: soubory z kresby (PNG, SVG, PSD s vrstvami, video postupu). Jen prohlížeč.

import { buildXmp } from "../../artwork-xmp.ts";
import { itemBox, type Doc } from "./doc.ts";
import { overlaps, type Box } from "./geometry.ts";
import { pngWithXmp } from "./png.ts";
import { Renderer, contentBox, exportSize, preloadImages, renderImage, renderLayer, renderSvg, NO_LIVE } from "./render.ts";

const PAD = 24;
export function exportBox(doc: Doc): Box | null {
  const b = contentBox(doc);
  return b && { x0: b.x0 - PAD, y0: b.y0 - PAD, x1: b.x1 + PAD, y1: b.y1 + PAD };
}

export const fileName = (title: string, ext: string) => `${title.normalize("NFC").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "kresba"}.${ext}`;

const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Obrázek se nepodařilo vytvořit."))), type, quality));

export async function exportPng(doc: Doc, box: Box, o: { scale: number; transparent: boolean; artist: string; watermark: boolean }): Promise<Blob> {
  const c = await renderImage(doc, box, o.scale, { transparent: o.transparent, watermark: o.watermark ? `© ${o.artist} · vevit.art` : undefined });
  const png = new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer());
  c.width = c.height = 0;
  return new Blob([pngWithXmp(png, buildXmp(o.artist, new Date().getFullYear()))], { type: "image/png" });
}

/** JPEG do daného počtu bajtů (sdílení na Discord, nahrání do portfolia). Zmenšuje, dokud se nevejde. */
export async function exportJpeg(doc: Doc, box: Box, o: { edge: number; maxBytes: number; watermark?: string }): Promise<Blob> {
  let edge = o.edge;
  for (;;) {
    const c = await renderImage(doc, box, edge / Math.max(box.x1 - box.x0, box.y1 - box.y0), { watermark: o.watermark });
    const b = await toBlob(c, "image/jpeg", 0.9);
    c.width = c.height = 0;
    if (b.size <= o.maxBytes || edge < 400) return b;
    edge *= 0.75;
  }
}

export const exportSvg = (doc: Doc, box: Box, transparent: boolean) => new Blob([renderSvg(doc, box, transparent)], { type: "image/svg+xml" });

const PSD_BLEND = {
  "source-over": "normal", multiply: "multiply", screen: "screen", overlay: "overlay", "soft-light": "soft light",
  "color-dodge": "color dodge", luminosity: "luminosity", color: "color",
} as const;

/** PSD s vrstvami pro Photoshop, Procreate, Clip Studio i Kritu. Knihovna se stáhne až tady. */
export async function exportPsd(doc: Doc, box: Box, wanted: number): Promise<Blob> {
  const [{ writePsd }] = await Promise.all([import("ag-psd"), preloadImages(doc.items)]);
  const { w, h, scale } = exportSize(box, wanted);
  const paper = document.createElement("canvas");
  paper.width = w;
  paper.height = h;
  const ctx = paper.getContext("2d")!;
  ctx.fillStyle = doc.bg;
  ctx.fillRect(0, 0, w, h);
  const layers = doc.layers.map((l) => ({
    name: l.name, opacity: l.opacity, hidden: !l.visible, blendMode: PSD_BLEND[l.blend], canvas: renderLayer(doc, l.id, box, scale, w, h),
  }));
  const buffer = writePsd({ width: w, height: h, canvas: await renderImage(doc, box, scale), children: [{ name: "Papír", canvas: paper }, ...layers] });
  return new Blob([buffer], { type: "image/vnd.adobe.photoshop" });
}

/** Malý náhled do seznamu kreseb (data URL). */
export async function thumbnail(doc: Doc, edge = 360): Promise<string | null> {
  const box = exportBox(doc);
  if (!box) return null;
  const c = await renderImage(doc, box, Math.min(4, edge / Math.max(box.x1 - box.x0, box.y1 - box.y0)));
  const url = c.toDataURL("image/jpeg", 0.72);
  c.width = c.height = 0;
  return url;
}

export const canRecord = () =>
  typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";

/**
 * Video postupu: tahy se kreslí znovu v pořadí, jak vznikly. Jde o tahy, které v kresbě zůstaly;
 * smazané a vrácené kroky v něm nejsou.
 */
export async function recordTimelapse(doc: Doc, o: { seconds: number; signal: AbortSignal; progress: (part: number) => void }): Promise<{ blob: Blob; ext: string }> {
  const box = exportBox(doc);
  if (!box) throw new Error("Plátno je prázdné.");
  await preloadImages(doc.items);
  const edge = 1280, k = edge / Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2); // kodeky chtějí sudé rozměry
  const w = even((box.x1 - box.x0) * k), h = even((box.y1 - box.y0) * k);
  const canvas = document.createElement("canvas");
  const r = new Renderer(canvas);
  r.resize(w, h, 1);
  const view = [k, 0, 0, k, -box.x0 * k, -box.y0 * k] as const;
  const order = doc.items.map((it, i) => ({ it, i })).sort((a, b) => a.it.t - b.it.t || a.i - b.i).filter(({ it }) => overlaps(itemBox(it), box));
  const total = order.reduce((n, { it }) => n + (it.k === "s" ? it.p.length : 40), 0);
  const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("Prohlížeč neumí nahrát video.");
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const stopped = new Promise<void>((ok, bad) => { rec.onstop = () => ok(); rec.onerror = () => bad(new Error("Nahrávání videa selhalo.")); });
  r.paint({ ...doc, items: [] }, view, NO_LIVE, true);
  rec.start(500);

  const began = performance.now();
  const position = new Map(doc.items.map((it, i) => [it.id, i]));
  let done = 0, count = 0;
  const shown: typeof doc.items = [];
  await new Promise<void>((ok) => {
    const tick = () => {
      if (o.signal.aborted) return ok();
      const part = Math.min(1, (performance.now() - began) / (o.seconds * 1000));
      while (count < order.length && done < part * total) {
        const { it } = order[count++];
        done += it.k === "s" ? it.p.length : 40;
        shown.push(it);
      }
      if (part === 1) for (; count < order.length; count++) shown.push(order[count].it);
      // Pořadí v dokumentu rozhoduje, co je nahoře; čas jen o tom, kdy se tah objeví.
      r.paint({ ...doc, items: shown.slice().sort((a, b) => position.get(a.id)! - position.get(b.id)!) }, view, NO_LIVE, true);
      o.progress(part);
      if (part === 1) setTimeout(ok, 900);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await stopped;
  r.dropCaches();
  if (o.signal.aborted) throw new DOMException("Zrušeno", "AbortError");
  return { blob: new Blob(parts, { type }), ext: type.startsWith("video/mp4") ? "mp4" : "webm" };
}

/** Na mobilu a tabletu otevře systémové sdílení (Fotky, Soubory…), jinde soubor stáhne. */
export async function deliver(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Obrázek ze souboru jako data URL, zmenšený na `edge`, aby se kresba dala rychle uložit. */
export async function readPicture(file: Blob, edge = 1600): Promise<{ src: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("Tenhle obrázek se nepodařilo otevřít."); });
  const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const alpha = file.type !== "image/jpeg";
  let src = c.toDataURL("image/webp", 0.88);
  // Starší Safari webp neumí a tiše vrátí velké PNG.
  if (!src.startsWith("data:image/webp") && !alpha) src = c.toDataURL("image/jpeg", 0.88);
  return { src, w: c.width, h: c.height };
}
