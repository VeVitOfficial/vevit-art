// lib/studio/draw/png.ts: metadata XMP do PNG (autor a zákaz vytěžování pro AI). Bez importů, testované.

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Vloží XMP jako blok iTXt hned za hlavičku IHDR, kde ho čtou Photoshop i exiftool. */
export function pngWithXmp(png: Uint8Array, xmp: string): Uint8Array<ArrayBuffer> {
  const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || SIGNATURE.some((b, i) => png[i] !== b)) throw new Error("Není to PNG.");
  const enc = new TextEncoder();
  // klíč \0, bez komprese (0, 0), prázdný jazyk \0, prázdný překlad \0, text
  const body = new Uint8Array([...enc.encode("iTXtXML:com.adobe.xmp"), 0, 0, 0, 0, 0, ...enc.encode(xmp)]);
  const chunk = new Uint8Array(body.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.length - 4);
  chunk.set(body, 4);
  view.setUint32(body.length + 4, crc32(body));
  const at = 33; // podpis 8 + IHDR 25
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at));
  out.set(chunk, at);
  out.set(png.subarray(at), at + chunk.length);
  return out;
}
