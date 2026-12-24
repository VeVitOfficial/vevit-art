import test from "node:test";
import assert from "node:assert/strict";
import { latestPortfolios } from "./latest.ts";

const joined = { art3mis: "10.08.2026", anelly: "05.08.2026" };
const nicks = (rows) => latestPortfolios(rows, joined, 2).map((r) => r.nick);

test("úprava starého portfolia z něj nedělá nové", () => {
  const rows = [
    { nick: "anelly", updated_at: "2026-12-23T10:00:00Z" },
    { nick: "art3mis", updated_at: "2026-12-01T10:00:00Z" },
  ];
  assert.deepEqual(nicks(rows), ["art3mis", "anelly"]);
});

test("nově přidané portfolio jde na první místo", () => {
  const rows = [
    { nick: "art3mis", updated_at: "2026-12-01T10:00:00Z" },
    { nick: "anelly", updated_at: "2026-12-01T10:00:00Z" },
    { nick: "novy", updated_at: "2026-12-24T10:00:00Z" },
  ];
  assert.deepEqual(nicks(rows), ["novy", "art3mis"]);
});

test("created_at má přednost před vším", () => {
  const rows = [
    { nick: "a", created_at: "2026-09-01T00:00:00Z", updated_at: "2026-12-24T00:00:00Z" },
    { nick: "b", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z" },
  ];
  assert.deepEqual(nicks(rows), ["b", "a"]);
});
