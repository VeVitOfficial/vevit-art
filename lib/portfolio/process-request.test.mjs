// Testy podepsaného požadavku vevit.cz → vevit.art na zpracování nahraného obrázku portfolia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { signProcessRequest, verifyProcessRequest } from "./process-request.ts";

const SECRET = "x".repeat(32);
const NOW = 1_800_000_000_000;
const UUID = "0f8fad5b-d9cb-469f-a165-70867728950e";

function req(over = {}) {
  const body = JSON.stringify({ nick: "anelly", tmpPath: `portfolio-tmp/anelly/${UUID}.jpg`, exp: NOW + 60_000, ...over });
  return { body, sig: signProcessRequest(body, SECRET) };
}

test("platný podpis projde", () => {
  const { body, sig } = req();
  assert.deepEqual(verifyProcessRequest(body, sig, SECRET, NOW), {
    ok: true,
    nick: "anelly",
    tmpPath: `portfolio-tmp/anelly/${UUID}.jpg`,
  });
});

test("pevný testovací vektor (stejný ve vevit-web-app)", () => {
  const body = '{"nick":"anelly","tmpPath":"portfolio-tmp/anelly/00000000-0000-0000-0000-000000000000.jpg","exp":1}';
  assert.equal(signProcessRequest(body, SECRET), "jWC0v5cm6WFUpZ_mgWRNKIp7kTx-UIpug1Hy3sgtxkQ");
});

test("jiný secret, chybějící nebo pozměněný podpis → 401", () => {
  const { body, sig } = req();
  assert.equal(verifyProcessRequest(body, signProcessRequest(body, "y".repeat(32)), SECRET, NOW).status, 401);
  assert.equal(verifyProcessRequest(body, null, SECRET, NOW).status, 401);
  assert.equal(verifyProcessRequest(body.replace("anelly", "art3mis"), sig, SECRET, NOW).status, 401);
});

test("prošlá platnost nebo platnost příliš daleko → 401", () => {
  const past = req({ exp: NOW - 1 });
  assert.equal(verifyProcessRequest(past.body, past.sig, SECRET, NOW).status, 401);
  const far = req({ exp: NOW + 120_001 });
  assert.equal(verifyProcessRequest(far.body, far.sig, SECRET, NOW).status, 401);
});

test("cesta jiného umělce, s .. nebo se špatnou příponou → 400", () => {
  for (const tmpPath of [
    `portfolio-tmp/art3mis/${UUID}.jpg`,
    `portfolio-tmp/anelly/../${UUID}.jpg`,
    `portfolio-tmp/anelly/${UUID}.gif`,
    `applications/anelly/${UUID}.jpg`,
  ]) {
    const r = req({ tmpPath });
    assert.equal(verifyProcessRequest(r.body, r.sig, SECRET, NOW).status, 400, tmpPath);
  }
});

test("neplatný nick nebo nesmyslné tělo → 400", () => {
  const bad = req({ nick: "Ane lly" });
  assert.equal(verifyProcessRequest(bad.body, bad.sig, SECRET, NOW).status, 400);
  const raw = "nesmysl";
  assert.equal(verifyProcessRequest(raw, signProcessRequest(raw, SECRET), SECRET, NOW).status, 400);
});

test("tělo delší než 512 znaků → 400", () => {
  const raw = JSON.stringify({ nick: "anelly", pad: "a".repeat(600) });
  assert.equal(verifyProcessRequest(raw, signProcessRequest(raw, SECRET), SECRET, NOW).status, 400);
});

test("krátký secret se odmítne (chybí konfigurace) → 401", () => {
  const { body } = req();
  assert.equal(verifyProcessRequest(body, signProcessRequest(body, ""), "", NOW).status, 401);
});
