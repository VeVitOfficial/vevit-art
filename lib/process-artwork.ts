// lib/process-artwork.ts — úprava každého obrázku při nahrání (sharp >= 0.34.3).
//
// Co se děje:
//   1) Originál v plné kvalitě se uloží zvlášť do soukromého bucketu
//      "art-originals" a NIKDY se neposílá ven.
//   2) Veřejná verze: max. 1600 px, otočení podle EXIF, odstranění všech
//      metadat z fotoaparátu (vč. GPS polohy autora).
//   3) Jemný dlaždicový vodoznak "© autor · vevit.art" přes celé dílo
//      (jde vypnout přes watermark: false, např. pro portrétní fotky hudebníků).
//   4) Metadata XMP: autor, copyright a zákaz vytěžování pro AI
//      (IPTC/PLUS plus:DataMining = DMI-PROHIBITED).
//
// Použití: scripts/publish-art.mjs (zpracuje soubory a nahraje je do bucketů "art"
// a "art-originals") a app/api/portfolio/process (obrázky, které umělci nahrají v účtu). Bez `import "server-only"`, aby šel modul spustit i v Node
// mimo Next.js; do klienta se stejně nedostane, sharp v prohlížeči nefunguje.

import sharp from "sharp";

const MAX_EDGE = 1600;
const WATERMARK_OPACITY = 0.14; // 0.10–0.20; vyšší = viditelnější a odolnější

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function watermarkTile(artist: string): Buffer {
  const text = escapeXml(`© ${artist} · vevit.art`);
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="300">
  <g transform="rotate(-20 280 150)" font-family="Arial, Helvetica, sans-serif"
     font-size="22" font-weight="700" text-anchor="middle">
    <text x="282" y="152" fill="black" fill-opacity="${WATERMARK_OPACITY}">${text}</text>
    <text x="280" y="150" fill="white" fill-opacity="${WATERMARK_OPACITY}">${text}</text>
  </g>
</svg>`;
  return Buffer.from(svg);
}

function buildXmp(artist: string, year: number): string {
  const a = escapeXml(artist);
  const rights = `© ${year} ${a}. Všechna práva vyhrazena. Použití pro trénování AI a vytěžování dat je zakázáno.`;
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
        xmlns:dc="http://purl.org/dc/elements/1.1/"
        xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
        xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/">
      <dc:creator><rdf:Seq><rdf:li>${a}</rdf:li></rdf:Seq></dc:creator>
      <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${rights}</rdf:li></rdf:Alt></dc:rights>
      <xmpRights:Marked>True</xmpRights:Marked>
      <xmpRights:WebStatement>https://vevit.art/ai-policy</xmpRights:WebStatement>
      <xmpRights:UsageTerms><rdf:Alt><rdf:li xml:lang="x-default">${rights}</rdf:li></rdf:Alt></xmpRights:UsageTerms>
      <plus:DataMining>http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED</plus:DataMining>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

export async function processArtwork(
  input: Buffer,
  opts: { artist: string; maxEdge?: number; quality?: number; watermark?: boolean },
): Promise<Buffer> {
  const maxEdge = opts.maxEdge ?? MAX_EDGE;

  // Krok 1: zmenšení. sharp ve výchozím stavu metadata zahazuje (EXIF, GPS…).
  const resized = await sharp(input, { failOn: "error", limitInputPixels: 100_000_000 })
    .rotate()
    .resize(maxEdge, maxEdge, { fit: "inside", withoutEnlargement: true })
    .toBuffer();

  if (opts.watermark === false) {
    return sharp(resized)
      .withXmp(buildXmp(opts.artist, new Date().getFullYear()))
      .webp({ quality: opts.quality ?? 82 })
      .toBuffer();
  }

  // Krok 2: dlaždice vodoznaku nesmí být větší než obrázek (malá díla).
  const { width = maxEdge, height = maxEdge } = await sharp(resized).metadata();
  const tile = await sharp(watermarkTile(opts.artist))
    .resize(Math.min(560, width), Math.min(300, height), { fit: "inside" })
    .png()
    .toBuffer();

  // Krok 3: vodoznak přes celé dílo + vlastní XMP metadata.
  return sharp(resized)
    .composite([{ input: tile, tile: true, blend: "over" }])
    .withXmp(buildXmp(opts.artist, new Date().getFullYear()))
    .webp({ quality: opts.quality ?? 82 })
    .toBuffer();
}

/** Jako processArtwork, navíc vrátí rozměry výsledku (stránka je potřebuje pro <img>). */
export async function processArtworkWithSize(
  input: Buffer,
  opts: { artist: string; watermark?: boolean },
): Promise<{ data: Buffer; width: number; height: number }> {
  const data = await processArtwork(input, opts);
  const { width, height } = await sharp(data).metadata();
  if (!width || !height) throw new Error("Obrázek nemá rozměry.");
  return { data, width, height };
}
