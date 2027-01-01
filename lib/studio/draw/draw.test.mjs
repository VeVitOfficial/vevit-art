// Testy jádra kreslení: geometrie tahů, rozpoznání tvarů, soubor kresby a PNG s údaji o autorovi.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { STRIDE, apply, around, guideAngles, hitsStroke, invert, mul, nudge, pickAngle, pressureCurve, recognizeShape, simplify, slice, symmetryCopies, tiltAmount } from "./geometry.ts";
import { itemBox, newDoc, newId, parseDoc, serializeDoc, transformItem } from "./doc.ts";
import { crc32, pngWithXmp } from "./png.ts";

const path = (f, n = 60) => Array.from({ length: n + 1 }, (_, i) => [...f(i / n), 0.5, 0]).flat();
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test("matice: inverze a otočení kolem bodu", () => {
  const m = around({ x: 10, y: 20 }, 2, 0.7), p = apply(mul(invert(m), m), 3, 4);
  near(p.x, 3); near(p.y, 4);
  const c = apply(m, 10, 20);
  near(c.x, 10); near(c.y, 20);
});

test("zjednodušení nechá konce a rovnou čáru zkrátí", () => {
  const s = simplify(path((t) => [t * 100, 0]), 0.1);
  assert.ok(s.length < 10 * STRIDE);
  assert.deepEqual([s[0], s.at(-STRIDE)], [0, 100]);
});

test("řezací guma čáru rozdělí, minutí ji nechá být", () => {
  const line = path((t) => [t * 100, 0]), parts = slice(line, 50, 0, 10);
  assert.equal(parts.length, 2);
  assert.ok(parts[0].at(-STRIDE) <= 41 && parts[1][0] >= 59);
  assert.equal(slice(line, 50, 80, 10), null);
});

test("postrčení pohne jen blízkými body", () => {
  const line = path((t) => [t * 100, 0]), n = nudge(line, 50, 0, 20, 0, 10);
  assert.equal(n[1], 0);
  assert.ok(Math.max(...n.filter((_, i) => i % STRIDE === 1)) > 5);
  assert.equal(nudge(line, 50, 200, 20, 0, 10), line);
});

test("podržení pozná čáru, elipsu i obdélník a klikyhák nechá", () => {
  assert.equal(recognizeShape(path((t) => [t * 200, Math.sin(t * 9) * 2])).kind, "line");
  assert.equal(recognizeShape(path((t) => [50 * Math.cos(t * 6.28), 30 * Math.sin(t * 6.28)])).kind, "ellipse");
  const sq = path((t) => { const s = t * 4; return s < 1 ? [s * 100, 0] : s < 2 ? [100, (s - 1) * 100] : s < 3 ? [(3 - s) * 100, 100] : [0, (4 - s) * 100]; });
  assert.equal(recognizeShape(sq).kind, "polygon");
  assert.equal(recognizeShape(path((t) => [t * 200, Math.sin(t * 20) * 60])), null);
});

test("perspektiva přichytí tah k úběžníku", () => {
  const a = pickAngle(guideAngles("persp1", [{ x: 100, y: 100 }], { x: 0, y: 0 }), Math.PI / 4 + 0.05);
  near(Math.tan(a), 1, 1e-6);
});

test("symetrie: paprsky dají n-1 kopií", () => {
  assert.equal(symmetryCopies({ kind: "radial", n: 6, x: 0, y: 0 }).length, 5);
  const p = apply(symmetryCopies({ kind: "vertical", n: 2, x: 10, y: 0 })[0], 4, 7);
  assert.deepEqual([p.x, p.y], [16, 7]);
});

test("pero: tlak a náklon z různých zařízení", () => {
  near(pressureCurve(0.5, 0), 0.5);
  assert.ok(pressureCurve(0.5, -1) > 0.5 && pressureCurve(0.5, 1) < 0.5);
  assert.equal(tiltAmount({ altitudeAngle: Math.PI / 2 }), 0);
  assert.ok(tiltAmount({ altitudeAngle: 0.3 }) > 0.5);
  assert.ok(tiltAmount({ tiltX: 60, tiltY: 0 }) > 0.3);
  assert.equal(tiltAmount({}), 0);
});

const stroke = (doc, p) => ({ k: "s", id: newId(), l: doc.layers[0].id, b: "pen", c: "#112233", s: 4, o: 1, t: 1, p });

test("kresba se uloží a načte beze ztráty, poškozená nespadne", () => {
  const d = newDoc("Test"), doc = { ...d, items: [stroke(d, [0, 0, 0.5, 0, 10.126, 5, 1, 0])] };
  const back = parseDoc(JSON.parse(serializeDoc(doc)));
  assert.equal(back.title, "Test");
  assert.equal(back.items.length, 1);
  near(back.items[0].p[4], 10.126, 0.05);
  assert.equal(parseDoc({}), null);
  assert.equal(parseDoc(null), null);
  const broken = JSON.parse(serializeDoc(doc));
  broken.items.push({ k: "s", p: "x" }, null);
  assert.equal(parseDoc(broken).items.length, 1);
});

test("posun tahu posune i jeho ohraničení", () => {
  const d = newDoc(), s = stroke(d, [0, 0, 0.5, 0, 10, 5, 1, 0]), a = itemBox(s), b = itemBox(transformItem(s, [1, 0, 0, 1, 100, 0]));
  near(b.x0 - a.x0, 100, 0.01);
  assert.ok(hitsStroke(s.p, 5, 2.5, 1));
});

test("PNG nese autora a zůstane platné", () => {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(1); head.writeUInt32BE(1, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.from([0, 1, 2, 3]))), chunk("IEND", Buffer.alloc(0))]);
  const out = Buffer.from(pngWithXmp(png, "<x>Žofie</x>"));
  assert.ok(out.includes("XML:com.adobe.xmp") && out.includes(Buffer.from("Žofie")));
  let at = 8; const types = [];
  while (at < out.length) { const n = out.readUInt32BE(at); types.push(out.toString("latin1", at + 4, at + 8)); assert.equal(out.readUInt32BE(at + 8 + n), crc32(out.subarray(at + 4, at + 8 + n))); at += n + 12; }
  assert.deepEqual([types[0], types.at(-1), types.includes("iTXt")], ["IHDR", "IEND", true]);
});
