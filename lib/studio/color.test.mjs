// Testy barev: převody, harmonie a stínové řady.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HARMONIES, contrast, extractPalette, harmony, hexToOklch, hexToRgb, maxChroma, normalizeHex, oklchToHex, shadeRamp, temperature } from "./color.ts";

test("převod do OKLCH a zpět barvu nezmění", () => {
  for (const hex of ["#000000", "#ffffff", "#1f6b4a", "#ff0000", "#3b82f6", "#808080"]) {
    const a = hexToRgb(hex), b = hexToRgb(oklchToHex(hexToOklch(hex)));
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 1, `${hex} -> ${b}`));
  }
});

test("zápis barvy od uživatele", () => {
  assert.equal(normalizeHex("1F6B4A"), "#1f6b4a");
  assert.equal(normalizeHex("#abc"), "#aabbcc");
  assert.equal(normalizeHex("zelená"), null);
});

test("harmonie obsahují zvolenou barvu a drží správné úhly", () => {
  for (const { id } of HARMONIES) if (id !== "mono") assert.ok(harmony("#3f7d6b", id).includes("#3f7d6b"), id);
  const [a, b] = harmony("#3f7d6b", "complement").map((h) => hexToOklch(h).h);
  assert.ok(Math.abs(((b - a + 360) % 360) - 180) < 6);
});

test("řada odstínů jde od tmavé ke světlé", () => {
  const l = shadeRamp("#b5573a").map((h) => hexToOklch(h).l);
  l.slice(1).forEach((v, i) => assert.ok(v > l[i]));
});

test("kontrast, teplota a hranice sytosti", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(temperature("#e2703a"), "teplá");
  assert.equal(temperature("#3a70e2"), "studená");
  assert.equal(temperature("#888888"), "neutrální");
  assert.ok(maxChroma(0.5, 30) > 0.1 && maxChroma(0.99, 30) < 0.05);
});

test("paleta z obrázku najde hlavní barvy a přeskočí průhledné body", () => {
  const px = [...Array(200).fill([200, 30, 30, 255]), ...Array(200).fill([30, 30, 200, 255]), ...Array(200).fill([0, 255, 0, 0])].flat();
  const p = extractPalette(px, 4).map(hexToRgb);
  assert.ok(p.some(([r, , b]) => r > 150 && b < 80));
  assert.ok(p.some(([r, , b]) => b > 150 && r < 80));
  assert.ok(!p.some(([, g]) => g > 200));
});
