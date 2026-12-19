// Test zpracování obrázku s rozměry výsledku (portfolia potřebují width/height pro <img>).
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { processArtworkWithSize } from "./process-artwork.ts";

const jpeg = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: "#c33" } }).jpeg().toBuffer();

test("velký obrázek se zmenší na 1600 px a vrátí skutečné rozměry webp", async () => {
  const out = await processArtworkWithSize(await jpeg(3000, 2000), { artist: "Test", watermark: false });
  assert.equal(out.width, 1600);
  assert.equal(out.height, 1067);
  const meta = await sharp(out.data).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 1600);
});

test("malý obrázek se nezvětší, vodoznak nespadne", async () => {
  const out = await processArtworkWithSize(await jpeg(300, 500), { artist: "Test" });
  assert.deepEqual([out.width, out.height], [300, 500]);
});

test("poškozený soubor vyhodí chybu", async () => {
  await assert.rejects(processArtworkWithSize(Buffer.from("není obrázek"), { artist: "Test" }));
});
