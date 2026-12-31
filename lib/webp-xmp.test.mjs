import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { buildXmp } from "./artwork-xmp.ts";
import { webpWithXmp } from "./webp-xmp.ts";

const image = (channels, width = 301, height = 200) =>
  sharp({ create: { width, height, channels, background: { r: 200, g: 80, b: 40, alpha: 0.5 } } });

const xmp = buildXmp("Žofie & Řehoř", 2026);

const cases = {
  "ztrátový": () => image(3).webp({ quality: 82 }),
  "ztrátový s průhledností": () => image(4).webp({ quality: 82 }),
  "bezztrátový": () => image(4).webp({ lossless: true }),
  "s původním XMP": () => image(3).withXmp("<x:xmpmeta xmlns:x='adobe:ns:meta/'>staré</x:xmpmeta>").webp(),
};

for (const [name, make] of Object.entries(cases)) {
  test(`XMP do WebP: ${name}`, async () => {
    const source = await make().toBuffer();
    const out = webpWithXmp(source, xmp);
    const meta = await sharp(out.data).metadata();
    assert.deepEqual([out.width, out.height], [301, 200]);
    assert.deepEqual([meta.format, meta.width, meta.height], ["webp", 301, 200]);
    assert.equal(meta.xmp.toString("utf8"), xmp);
    // Obrazová data se nesmí změnit.
    assert.deepEqual(await sharp(out.data).raw().toBuffer(), await sharp(source).raw().toBuffer());
  });
}

test("XMP do WebP: jiný formát se odmítne", async () => {
  assert.throws(() => webpWithXmp(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), xmp));
});
