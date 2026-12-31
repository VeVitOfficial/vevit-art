// lib/process-artwork.cloudflare.ts: náhrada za lib/process-artwork.ts ve Workeru (alias ve vite.config.mts).
//
// Stejný výsledek jako se sharp: max. 1600 px, bez EXIF a GPS, vodoznak "© autor · vevit.art", XMP se
// zákazem AI. Jediný rozdíl: Cloudflare Images neumí text natočit, vodoznak je proto vodorovný.
// Místní simulátor neumí .draw(), vodoznak jde ověřit jen na skutečném Cloudflare.

import { env } from "cloudflare:workers";
import { buildXmp } from "./artwork-xmp";
import { webpWithXmp } from "./webp-xmp";

const MAX_EDGE = 1600;
const WATERMARK_OPACITY = 0.14; // stejně jako v lib/process-artwork.ts
const UPLOAD_FORMATS = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Průhledná dlaždice 560 × 150 px, na kterou se vykreslí text vodoznaku. */
const EMPTY_TILE = "iVBORw0KGgoAAAANSUhEUgAAAjAAAACWCAMAAAD39UKHAAAAA1BMVEVMaXFNx9g6AAAAAXRSTlMAQObYZgAAAAlwSFlzAAAD6AAAA+gBtXtSawAAAGhJREFUeNrtwYEAAAAAw6D5U1/hAFUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAa0jFAAEV/n/BAAAAAElFTkSuQmCC";

function stream(bytes: Buffer): ReadableStream<Uint8Array> {
  return new Blob([new Uint8Array(bytes)]).stream();
}

/** Bílý text s černým stínem, čitelný na světlém i tmavém díle. */
function watermarkTile(images: ImagesBinding, artist: string, origin: string): ImageHandle {
  const text = `© ${artist} · vevit.art`;
  const font = { url: new URL("/watermark/PublicSans-Bold.ttf", origin).toString() };
  return images
    .input(stream(Buffer.from(EMPTY_TILE, "base64")))
    .draw(images.text(text, { font, size: 22, color: "#000000" }), { left: 42, top: 62 })
    .draw(images.text(text, { font, size: 22, color: "#ffffff" }), { left: 40, top: 60 });
}

export async function processUpload(
  input: Buffer,
  opts: { artist: string; watermark?: boolean; origin: string },
): Promise<{ data: Buffer; width: number; height: number }> {
  const images = env.IMAGES;
  // Formát podle obsahu, ne podle přípony (např. SVG přejmenované na .jpg se odmítne).
  const { format } = await images.info(stream(input));
  if (!UPLOAD_FORMATS.has(format)) throw new Error(`format ${format}`);

  let image = images.input(stream(input)).transform({ width: MAX_EDGE, height: MAX_EDGE, fit: "scale-down" });
  if (opts.watermark !== false) {
    image = image.draw(watermarkTile(images, opts.artist, opts.origin), { repeat: true, opacity: WATERMARK_OPACITY });
  }
  const output = await image.output({ format: "image/webp", quality: 82, anim: false });
  const webp = Buffer.from(await output.response().arrayBuffer());
  return webpWithXmp(webp, buildXmp(opts.artist, new Date().getFullYear()));
}
