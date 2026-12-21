// Testy krátkého odkazu vevit.art/<nick>, který mají umělci jako odkaz na svém uměleckém profilu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { portfolioShortUrl, shortLinkTarget } from "./short-link.ts";

test("umělec s kartou na hlavní stránce se otevře v okně na hlavní stránce", () => {
  assert.equal(shortLinkTarget("art3mis", { onHomepage: true, hasPortfolio: true }), "/?open=art3mis");
});

test("portfolio bez karty na hlavní stránce vede rovnou na stránku portfolia", () => {
  assert.equal(shortLinkTarget("novak", { onHomepage: false, hasPortfolio: true }), "/portfolios/novak");
});

test("bez karty i bez portfolia odkaz nikam nevede", () => {
  assert.equal(shortLinkTarget("neexistuje", { onHomepage: false, hasPortfolio: false }), null);
});

test("veřejná adresa portfolia je vevit.art/<nick>", () => {
  assert.equal(portfolioShortUrl("art3mis"), "https://vevit.art/art3mis");
});
