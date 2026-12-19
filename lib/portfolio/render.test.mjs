// Testy view-modelu portfolií: tlačítka v úvodu a položky menu podle dat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heroActions, navItems } from "./view.ts";

const base = { v: 1, name: "X", gallery: [], links: [], experiences: [] };
const img = { path: "x/a.webp", alt: "a", width: 10, height: 10 };
const mercy = { title: "Mercy", label: "nový singl", spotifyUrl: "https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4" };

test("art3mis s instagramem a galerií: Instagram a Prohlédnout galerii", () => {
  const c = { ...base, gallery: [img], links: [{ platform: "instagram", url: "https://www.instagram.com/rakansmiella" }] };
  assert.deepEqual(heroActions(c, "art3mis"), [
    { label: "Instagram", href: "https://www.instagram.com/rakansmiella", kind: "instagram", external: true },
    { label: "Prohlédnout galerii", href: "#galerie", kind: "secondary", external: false },
  ]);
});

test("art3mis bez galerie a bez odkazů: žádná tlačítka", () => {
  assert.deepEqual(heroActions(base, "art3mis"), []);
});

test("art3mis jen s pinterestem: jen galerie", () => {
  const c = { ...base, gallery: [img], links: [{ platform: "pinterest", url: "https://pinterest.com/x" }] };
  assert.deepEqual(heroActions(c, "art3mis").map((a) => a.label), ["Prohlédnout galerii"]);
});

test("anelly s písničkou: Poslechnout a odkaz na Tvorbu", () => {
  assert.deepEqual(heroActions({ ...base, release: mercy }, "anelly"), [
    { label: "Poslechnout Mercy", href: "https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4", kind: "spotify", external: true },
    { label: "Mercy, nový singl", href: "#tvorba", kind: "secondary", external: false },
  ]);
});

test("anelly s písničkou bez štítku: jen název", () => {
  const { label, ...noLabel } = mercy;
  assert.equal(heroActions({ ...base, release: noLabel }, "anelly")[1].label, "Mercy");
});

test("anelly bez písničky: žádná tlačítka", () => {
  assert.deepEqual(heroActions(base, "anelly"), []);
});

test("menu art3mis obsahuje jen sekce, které mají obsah", () => {
  assert.deepEqual(navItems(base, "art3mis").map((n) => n.href), ["#kontakt"]);
  const full = { ...base, gallery: [img], aboutText: "a", experiences: [{ title: "t" }] };
  assert.deepEqual(navItems(full, "art3mis"), [
    { label: "Galerie", href: "#galerie" },
    { label: "O mně", href: "#o-mne" },
    { label: "Zkušenosti", href: "#zkusenosti" },
    { label: "Kontakt", href: "#kontakt" },
  ]);
});

test("menu anelly: Tvorba jen s písničkou nebo odkazy", () => {
  assert.deepEqual(navItems(base, "anelly").map((n) => n.href), ["#kontakt"]);
  const full = { ...base, aboutHeading: "h", links: [{ platform: "tiktok", url: "https://www.tiktok.com/@x" }], experiences: [{ title: "t" }] };
  assert.deepEqual(navItems(full, "anelly"), [
    { label: "O mně", href: "#o-mne" },
    { label: "Tvorba", href: "#tvorba" },
    { label: "Zkušenosti", href: "#live" },
    { label: "Kontakt", href: "#kontakt" },
  ]);
});
