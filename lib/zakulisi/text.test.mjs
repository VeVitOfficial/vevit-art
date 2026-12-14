// Testy čistých funkcí Zákulisí: `npm test` (node --test, Node 26 načte .ts přímo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, readingMinutes, headingsOf, parseAccess, RESERVED_SLUGS } from "./text.ts";

test("slugify odstraní diakritiku a znaky", () => {
  assert.equal(slugify("Jak chránit tvorbu před AI!"), "jak-chranit-tvorbu-pred-ai");
  assert.equal(slugify("  --Ahoj   světe--"), "ahoj-svete");
  assert.equal(slugify("Žluťoučký kůň úpěl ďábelské ódy"), "zlutoucky-kun-upel-dabelske-ody");
  assert.equal(slugify("x".repeat(120)).length, 80);
  assert.ok(!slugify("a-".repeat(60)).endsWith("-"));
});

test("readingMinutes počítá 200 slov za minutu, minimum 1", () => {
  assert.equal(readingMinutes(""), 1);
  assert.equal(readingMinutes("slovo ".repeat(200)), 1);
  assert.equal(readingMinutes("slovo ".repeat(401)), 3);
});

test("headingsOf bere jen nadpisy druhé úrovně", () => {
  assert.deepEqual(headingsOf("## Vodoznak přes dílo\ntext\n### x\n#  y\n##   Glaze  "), [
    { id: "vodoznak-pres-dilo", text: "Vodoznak přes dílo" },
    { id: "glaze", text: "Glaze" },
  ]);
});

test("parseAccess přijme jen dvě booleovské hodnoty", () => {
  assert.deepEqual(parseAccess({ artist: true, admin: false }), { artist: true, admin: false });
  assert.equal(parseAccess({ artist: "yes", admin: false }), null);
  assert.equal(parseAccess({ artist: true }), null);
  assert.equal(parseAccess(null), null);
});

test("rezervované slugy kolidují se stránkami Zákulisí", () => {
  assert.ok(RESERVED_SLUGS.includes("pridat-tip"));
  assert.ok(RESERVED_SLUGS.includes("sprava"));
});
