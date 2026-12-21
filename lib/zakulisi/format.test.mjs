// Testy lišty v editoru návodů: tlačítko upraví text (Markdown) a vrátí nový výběr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFormat } from "./format.ts";

// Výběr v testech: [ a ] v textu označují začátek a konec výběru.
const sel = (marked) => {
  const start = marked.indexOf("[");
  const end = marked.indexOf("]") - 1;
  return { value: marked.replace("[", "").replace("]", ""), start, end };
};
const show = ({ value, start, end }) => value.slice(0, start) + "[" + value.slice(start, end) + "]" + value.slice(end);
const run = (marked, kind) => show(applyFormat(sel(marked), kind));

test("tučně obalí výběr a nechá ho vybraný", () => {
  assert.equal(run("Ahoj [světe] dnes", "bold"), "Ahoj **[světe]** dnes");
});

test("tučně podruhé značky zase odebere", () => {
  assert.equal(run("Ahoj **[světe]** dnes", "bold"), "Ahoj [světe] dnes");
});

test("tučně bez výběru vloží ukázkový text a vybere ho k přepsání", () => {
  assert.equal(run("Ahoj []", "bold"), "Ahoj **[tučný text]**");
});

test("nadpis přidá ## na začátek řádku, i když je kurzor uprostřed", () => {
  assert.equal(run("Úvod\nKde po[]rtfolio upravíte\nDalší", "heading"), "Úvod\n[## Kde portfolio upravíte]\nDalší");
});

test("nadpis podruhé ## odebere", () => {
  assert.equal(run("[## Kde upravíte]", "heading"), "[Kde upravíte]");
});

test("odrážky přidají - ke každému vybranému neprázdnému řádku", () => {
  assert.equal(run("[první\n\ndruhý]", "bullet"), "[- první\n\n- druhý]");
});

test("odrážky podruhé - odeberou", () => {
  assert.equal(run("[- první\n- druhý]", "bullet"), "[první\ndruhý]");
});

test("číslovaný seznam čísluje řádky od jedničky", () => {
  assert.equal(run("[první\ndruhý\ntřetí]", "numbered"), "[1. první\n2. druhý\n3. třetí]");
});

test("citace přidá > na začátek řádku", () => {
  assert.equal(run("Tip: [zálohujte]", "quote"), "[> Tip: zálohujte]");
});

test("výběr končící na začátku dalšího řádku ten řádek nezmění (jen ho oddělí prázdným řádkem)", () => {
  assert.equal(run("[první\n]druhý", "bullet"), "[- první]\n\ndruhý");
});

test("tučně odebere značky i když jsou ve výběru", () => {
  assert.equal(run("Ahoj [**světe**] dnes", "bold"), "Ahoj [světe] dnes");
});

// U odkazu se značky výběru pletou s hranatými závorkami Markdownu, proto výběr zvlášť.
test("odkaz udělá z výběru text odkazu a vybere adresu k vyplnění", () => {
  const r = applyFormat({ value: "Viz VeVit účet tady", start: 4, end: 14 }, "link");
  assert.equal(r.value, "Viz [VeVit účet](https://) tady");
  assert.equal(r.value.slice(r.start, r.end), "https://");
});

test("odkaz bez výběru vloží text odkazu a vybere ho k přepsání", () => {
  const r = applyFormat({ value: "Viz ", start: 4, end: 4 }, "link");
  assert.equal(r.value, "Viz [text odkazu](https://)");
  assert.equal(r.value.slice(r.start, r.end), "text odkazu");
});

test("seznam se od textu nad ním i pod ním oddělí prázdným řádkem, jinak by se k němu přilepil", () => {
  assert.equal(run("Úvod\n[první\ndruhý]\nDalší text", "bullet"), "Úvod\n\n[- první\n- druhý]\n\nDalší text");
});

test("tip (citace) se od okolního textu také oddělí", () => {
  assert.equal(run("Úvod\n[Zálohujte]\nDalší", "quote"), "Úvod\n\n[> Zálohujte]\n\nDalší");
});

test("prázdný řádek se nepřidává, když už tam je nebo je soused stejného druhu", () => {
  assert.equal(run("Úvod\n\n- první\n[druhý]", "bullet"), "Úvod\n\n- první\n[- druhý]");
});

test("nadpis prázdné řádky nepřidává", () => {
  assert.equal(run("Text\n[Nadpis]\nDalší", "heading"), "Text\n[## Nadpis]\nDalší");
});
