// lib/webp-xmp.ts: zápis metadat XMP do hotového souboru WebP.
//
// Cloudflare Images při převodu do WebP metadata zahazuje, zákaz AI (plus:DataMining) proto
// doplňujeme sami. WebP je kontejner RIFF: metadata potřebují blok VP8X s příznakem XMP
// a samotný blok "XMP " na konci. https://developers.google.com/speed/webp/docs/riff_container

const FLAG_XMP = 0x04;
const FLAG_ALPHA = 0x10;

type Chunk = { id: string; data: Buffer };

function readChunks(file: Buffer): Chunk[] {
  if (file.length < 12 || file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WEBP") {
    throw new Error("Soubor není WebP.");
  }
  const chunks: Chunk[] = [];
  for (let at = 12; at + 8 <= file.length; ) {
    const size = file.readUInt32LE(at + 4);
    const end = at + 8 + size;
    if (end > file.length) throw new Error("WebP je poškozený.");
    chunks.push({ id: file.toString("latin1", at, at + 4), data: file.subarray(at + 8, end) });
    at = end + (size % 2);
  }
  return chunks;
}

/** Rozměry a průhlednost z prvního bloku (VP8X, VP8 = ztrátový, VP8L = bezztrátový). */
function readInfo(chunks: Chunk[]): { width: number; height: number; alpha: boolean } {
  const extended = chunks.find((c) => c.id === "VP8X");
  if (extended) {
    const d = extended.data;
    return { width: d.readUIntLE(4, 3) + 1, height: d.readUIntLE(7, 3) + 1, alpha: (d[0] & FLAG_ALPHA) !== 0 };
  }
  const lossy = chunks.find((c) => c.id === "VP8 ");
  if (lossy) {
    return { width: lossy.data.readUInt16LE(6) & 0x3fff, height: lossy.data.readUInt16LE(8) & 0x3fff, alpha: false };
  }
  const lossless = chunks.find((c) => c.id === "VP8L");
  if (lossless) {
    const bits = lossless.data.readUInt32LE(1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: ((bits >>> 28) & 1) === 1 };
  }
  throw new Error("WebP nemá obrazová data.");
}

function writeChunk({ id, data }: Chunk): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

/** Vloží XMP (případné původní nahradí) a vrátí i rozměry obrázku. */
export function webpWithXmp(file: Buffer, xmp: string): { data: Buffer; width: number; height: number } {
  const chunks = readChunks(file);
  const { width, height, alpha } = readInfo(chunks);

  const header = Buffer.alloc(10);
  const original = chunks.find((c) => c.id === "VP8X");
  if (original) original.data.copy(header);
  else {
    header[0] = alpha ? FLAG_ALPHA : 0;
    header.writeUIntLE(width - 1, 4, 3);
    header.writeUIntLE(height - 1, 7, 3);
  }
  header[0] |= FLAG_XMP;

  const body = Buffer.concat([
    Buffer.from("WEBP", "latin1"),
    ...[
      { id: "VP8X", data: header },
      ...chunks.filter((c) => c.id !== "VP8X" && c.id !== "XMP "),
      { id: "XMP ", data: Buffer.from(xmp, "utf8") },
    ].map(writeChunk),
  ]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "latin1");
  riff.writeUInt32LE(body.length, 4);
  return { data: Buffer.concat([riff, body]), width, height };
}
