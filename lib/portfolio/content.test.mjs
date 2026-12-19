// Testy schématu obsahu portfolia: `npm test` (node --test, Node 26 načte .ts přímo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePortfolioContent, spotifyTrackId, paragraphs, DESIGN_FIELDS, isDesignKey } from "./content.ts";

const img = (path, alt = "Popis") => ({ path, alt, width: 1067, height: 1600 });

function anelly() {
  return {
    v: 1,
    name: "Anelly",
    tagline: "pop, indie pop, christian pop",
    intro: "Zpěvačka a autorka písní z Prahy.",
    heroImage: img("anelly/img_5636.webp", "Anelly na louce"),
    aboutHeading: "Odmalička hraju na klavír.",
    aboutText: "První odstavec.\n\nDruhý odstavec.",
    aboutHighlight: "Píšu songy, hraju a zpívám.",
    inspirations: "Gracie Abrams, Zoe Levert a Grace Runkle",
    aboutImage: img("anelly/img_5631.webp", "Portrét Anelly"),
    gallery: [],
    release: {
      title: "Mercy",
      label: "nový singl",
      spotifyUrl: "https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4",
      previous: { title: "Fading (videoklip na YouTube)", url: "https://youtu.be/nn9ocu0MKTk" },
    },
    links: [
      { platform: "spotify", url: "https://open.spotify.com/artist/1hRtVtzCpa0JZgCVt1Z3x0" },
      { platform: "applemusic", url: "https://music.apple.com/cz/artist/anelly/6768825855" },
      { platform: "youtube", url: "https://youtube.com/@anelly_musiic" },
      { platform: "instagram", url: "https://www.instagram.com/_anelly_music" },
      { platform: "tiktok", url: "https://www.tiktok.com/@_anelly_music" },
    ],
    bandImage: img("anelly/img_5609.webp", "Anelly v pohybu"),
    experiencesHeading: "Zkušenosti",
    experiences: [
      { title: "Hlas Česka", text: "Postoupila jsem až do semifinále." },
      { title: "Trhy & akce", text: "Pravidelná živá vystoupení." },
      { title: "Busking v Praze", text: "Hraju na ulici." },
    ],
    contactHeading: "Chystám další singl.",
    contactText: "Ráda bych navázala spolupráci.",
    contactInstagram: "https://www.instagram.com/_anelly_music",
  };
}

const strict = (c, nick = "anelly") => parsePortfolioContent(c, nick, "strict");
const lenient = (c, nick = "anelly") => parsePortfolioContent(c, nick, "lenient");

test("strict přijme obsah Anelly", () => {
  const r = strict(anelly());
  assert.equal(r.ok, true);
  assert.equal(r.content.experiences.length, 3);
  assert.equal(r.content.release.title, "Mercy");
});

test("strict odmítne prázdné jméno", () => {
  const r = strict({ ...anelly(), name: "   " });
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "name");
});

test("strict odmítne obrázek cizího umělce, s .. i s jinou příponou", () => {
  for (const path of ["art3mis/x.webp", "anelly/../x.webp", "anelly/x.png", "anelly/sub/x.webp"]) {
    const r = strict({ ...anelly(), heroImage: img(path) });
    assert.equal(r.ok, false, path);
    assert.equal(r.error.field, "heroImage", path);
  }
});

test("strict odmítne obrázek bez popisu", () => {
  const r = strict({ ...anelly(), gallery: [img("anelly/a.webp", "  ")] });
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "gallery.0.alt");
});

test("strict odmítne odkaz jiné domény, javascript: i http", () => {
  for (const url of ["https://evil.com/x", "javascript:alert(1)", "http://instagram.com/x", "https://instagram.com.evil.com/x"]) {
    const r = strict({ ...anelly(), links: [{ platform: "instagram", url }] });
    assert.equal(r.ok, false, url);
    assert.equal(r.error.field, "links.0.url", url);
  }
});

test("strict přijme subdoménu pinterestu", () => {
  const r = strict({ ...anelly(), links: [{ platform: "pinterest", url: "https://cz.pinterest.com/art3mis_dragon" }] });
  assert.equal(r.ok, true);
});

test("strict odmítne neznámou platformu", () => {
  const r = strict({ ...anelly(), links: [{ platform: "myspace", url: "https://myspace.com/x" }] });
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "links.0.platform");
});

test("strict odmítne příliš dlouhý text (počítá znaky, ne bajty)", () => {
  const c = anelly();
  c.experiences[0].text = "ž".repeat(601);
  const r = strict(c);
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "experiences.0.text");
  c.experiences[0].text = "ž".repeat(600);
  assert.equal(strict(c).ok, true);
});

test("strict odmítne 21 zkušeností", () => {
  const c = anelly();
  c.experiences = Array.from({ length: 21 }, (_, i) => ({ title: `Z${i}`, text: "t" }));
  const r = strict(c);
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "experiences");
});

test("strict odmítne neplatnou adresu skladby", () => {
  const c = anelly();
  c.release.spotifyUrl = "https://open.spotify.com/album/0pExs8qAnAcmwP2Vl29ps4";
  const r = strict(c);
  assert.equal(r.ok, false);
  assert.equal(r.error.field, "release.spotifyUrl");
});

test("lenient vynechá neplatné položky a nespadne", () => {
  const c = anelly();
  c.links = [{ platform: "instagram", url: "https://evil.com" }, { platform: "tiktok", url: "https://www.tiktok.com/@x" }];
  c.heroImage = img("art3mis/x.webp");
  c.experiences = "nesmysl";
  const r = lenient(c);
  assert.equal(r.ok, true);
  assert.equal(r.content.links.length, 1);
  assert.equal(r.content.heroImage, undefined);
  assert.deepEqual(r.content.experiences, []);
});

test("lenient bez jména dá prázdný řetězec, z nesmyslu prázdný obsah", () => {
  assert.equal(lenient({ ...anelly(), name: undefined }).content.name, "");
  const r = lenient(null);
  assert.equal(r.ok, true);
  assert.deepEqual(r.content, { v: 1, name: "", gallery: [], links: [], experiences: [] });
});

test("texty se trimují, \\r\\n se sjednotí a řídicí znaky zmizí", () => {
  const r = strict({ ...anelly(), intro: "  a\u0000b\r\nc  ", aboutText: "x\u0007y" });
  assert.equal(r.content.intro, "ab\nc");
  assert.equal(r.content.aboutText, "xy");
});

test("prázdný nepovinný text je undefined", () => {
  const r = strict({ ...anelly(), aboutHighlight: "   " });
  assert.equal(r.ok, true);
  assert.equal(r.content.aboutHighlight, undefined);
});

test("neznámá pole se zahodí", () => {
  const r = strict({ ...anelly(), evil: "<script>" });
  assert.equal(r.ok, true);
  assert.equal("evil" in r.content, false);
});

test("spotifyTrackId vytáhne ID jen z adresy skladby na open.spotify.com", () => {
  assert.equal(spotifyTrackId("https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4?si=abc"), "0pExs8qAnAcmwP2Vl29ps4");
  assert.equal(spotifyTrackId("https://open.spotify.com/intl-cs/track/0pExs8qAnAcmwP2Vl29ps4"), "0pExs8qAnAcmwP2Vl29ps4");
  assert.equal(spotifyTrackId("https://evil.com/track/0pExs8qAnAcmwP2Vl29ps4"), null);
  assert.equal(spotifyTrackId("https://open.spotify.com/album/0pExs8qAnAcmwP2Vl29ps4"), null);
  assert.equal(spotifyTrackId("https://open.spotify.com/track/short"), null);
});

test("paragraphs dělí podle prázdných řádků", () => {
  assert.deepEqual(paragraphs("a\n\n\nb\r\n\r\nc"), ["a", "b", "c"]);
  assert.deepEqual(paragraphs("a\nb"), ["a\nb"]);
  assert.deepEqual(paragraphs(undefined), []);
});

test("DESIGN_FIELDS a isDesignKey", () => {
  assert.ok(DESIGN_FIELDS.art3mis.includes("gallery"));
  assert.ok(!DESIGN_FIELDS.art3mis.includes("release"));
  assert.ok(DESIGN_FIELDS.anelly.includes("release"));
  assert.ok(!DESIGN_FIELDS.anelly.includes("gallery"));
  assert.equal(isDesignKey("anelly"), true);
  assert.equal(isDesignKey("x"), false);
});
