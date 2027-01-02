// Testy předání přihlášení z prohlížeče do aplikace pro Android.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { APP_CODE_TTL_MS, CHALLENGE_PATTERN, bearerToken, createAppCode, readAppCode } from "./app-login.ts";

const KEY = "k".repeat(40);
const user = { uid: "11111111-aaaa", nick: "Žofie", email: "z@example.com", name: "Žofie N." };
const verifier = "tajny-verifier-aplikace-0123456789-abcdefghij";
const challenge = createHash("sha256").update(verifier).digest("base64url");

test("kód se vymění jen se správným verifier", () => {
  assert.match(challenge, CHALLENGE_PATTERN);
  const code = createAppCode(user, challenge, KEY, 1000);
  const c = readAppCode(code, verifier, KEY, 2000);
  assert.deepEqual({ uid: c.uid, nick: c.nick, email: c.email, name: c.name }, user);
  assert.equal(readAppCode(code, "jiny-verifier", KEY, 2000), null);
});

test("prošlý, upravený a cizím klíčem podepsaný kód neprojde", () => {
  const code = createAppCode(user, challenge, KEY, 1000);
  assert.equal(readAppCode(code, verifier, KEY, 1000 + APP_CODE_TTL_MS + 1), null);
  assert.equal(readAppCode(code, verifier, KEY, 0), null, "kód z budoucnosti");
  assert.equal(readAppCode(code, verifier, "x".repeat(40), 2000), null);
  const [body, signature] = code.split(".");
  const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url")), uid: "jiny" })).toString("base64url");
  assert.equal(readAppCode(`${other}.${signature}`, verifier, KEY, 2000), null);
  for (const bad of ["", ".", "a.b", `${code}.x`]) assert.equal(readAppCode(bad, verifier, KEY, 2000), null);
});

test("každý kód má vlastní nonce", () => {
  const n = () => readAppCode(createAppCode(user, challenge, KEY, 1000), verifier, KEY, 1000).n;
  assert.notEqual(n(), n());
});

test("token se bere jen z hlavičky Bearer", () => {
  assert.equal(bearerToken("Bearer abc.def"), "abc.def");
  assert.equal(bearerToken("bearer "), "");
  assert.equal(bearerToken("Basic abc"), null);
  assert.equal(bearerToken(null), null);
});
