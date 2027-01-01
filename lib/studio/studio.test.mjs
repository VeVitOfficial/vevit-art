// Testy textových částí Ateliéru: zprávy z Discordu, denní výzva, obrázky portfolia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { channelGroups, isPublicChannel, isReaction, quoteLine, toMessage, tokenize, webhookName } from "./discord-format.ts";
import { promptFor, todayInPrague } from "./prompts.ts";
import { removedImages } from "./portfolio-images.ts";

const ID = "900000000000000001", HOOK = "400000000000000001", GUILD = "100000000000000001";
const ctx = { channels: { "200000000000000001": "obecné" }, roles: {}, webhookId: HOOK, mine: new Set([ID]), reactions: [{ message_id: ID, emoji: "🔥", uid: "a" }], uid: "a" };
const raw = (o) => ({ id: ID, type: 0, content: "ahoj", timestamp: "2027-01-01T10:00:00Z", author: { id: "3", username: "mirek" }, attachments: [], embeds: [], mentions: [], reactions: [], ...o });

test("zpráva z aplikace se pozná jen podle našeho webhooku, ne podle jména", () => {
  const ours = toMessage(raw({ webhook_id: HOOK, author: { id: HOOK, username: "Anelly · VeVit Ateliér", bot: true } }), ctx);
  assert.equal(ours.author.name, "Anelly");
  assert.equal(ours.author.fromStudio, true);
  assert.equal(toMessage(raw({ author: { id: "3", username: "Anelly · VeVit Ateliér" } }), ctx).author.fromStudio, false);
});

test("tajný kanál se ve zmínce neprozradí, systémové zprávy se přeskočí", () => {
  const t = toMessage(raw({ content: "<#200000000000000001> <#200000000000000009>" }), ctx).text;
  assert.ok(t.includes("#obecné") && !t.includes("200000000000000009"));
  assert.equal(toMessage(raw({ type: 7 }), ctx), null);
  assert.equal(toMessage({ nesmysl: 1 }, ctx), null);
});

test("odkazem je jen http(s), ostatní zůstane textem", () => {
  const flat = (ts) => ts.flatMap((t) => [t, ...(t.c ? flat(t.c) : [])]);
  const links = (s) => flat(tokenize(s)).filter((t) => t.t === "link").map((t) => t.href);
  assert.deepEqual(links("viz https://vevit.art a [tady](https://vevit.cz)"), ["https://vevit.art", "https://vevit.cz"]);
  assert.ok(links("[x](javascript:alert(1)) javascript:alert(1)").every((h) => h.startsWith("http")));
  assert.ok(flat(tokenize("**tučně** a `kód`")).some((t) => t.t === "b"));
});

test("jméno pro webhook se vejde do limitu a neobsahuje zakázaná slova", () => {
  const n = webhookName("Discord " + "x".repeat(200));
  assert.ok(n.length <= 80 && !/discord|clyde/i.test(n));
  assert.ok(webhookName("").length > 0);
});

test("citace nerozbije formátování ani víc řádků", () => {
  const q = quoteLine("Mirek", "první\ndruhý ```", "https://discord.com/channels/1/2/3");
  assert.equal(q.split("\n").length, 2);
  assert.ok(q.endsWith("\n"));
});

test("reakce přijme emoji a odmítne text i cestu", () => {
  assert.ok(isReaction("❤️") && isReaction("🎨") && isReaction("vevit:123456789012345678"));
  for (const bad of ["", "ahoj", "../x", "🎨/../@me"]) assert.ok(!isReaction(bad), bad);
});

test("veřejný je jen kanál, který vidí všichni", () => {
  const c = (o) => ({ id: "1", permission_overwrites: o });
  assert.equal(isPublicChannel(c([]), GUILD, "1024"), true);
  assert.equal(isPublicChannel(c([{ id: GUILD, allow: "0", deny: "1024" }]), GUILD, "1024"), false);
  assert.equal(isPublicChannel(c([]), GUILD, "0"), false);
});

test("umělec vidí jen veřejné kanály a to, co pustila správa; vlákna jen veřejná", () => {
  const deny = (d) => [{ id: GUILD, allow: "0", deny: d }], both = String(1024 + 2048);
  const c = (id, type, o = {}) => ({ id, name: `k${id}`, type, position: Number(id), parent_id: null, permission_overwrites: [], ...o });
  const channels = [
    c("9", 4), c("1", 2, { parent_id: "9" }), c("2", 0, { parent_id: "9", last_message_id: "50" }), c("3", 0, { permission_overwrites: deny("2048"), topic: "viz <#4>" }),
    c("4", 0, { permission_overwrites: deny("1024") }), c("5", 0, { nsfw: true }), c("6", 15), c("7", 14),
  ];
  const threads = [{ id: "20", name: "v", type: 11, parent_id: "2" }, { id: "21", name: "tajné", type: 12, parent_id: "2" }, { id: "22", name: "v4", type: 11, parent_id: "4" }, { id: "23", name: "z", type: 11, parent_id: "2", thread_metadata: { locked: true } }];
  const run = (admin, overrides = []) => channelGroups({ channels, threads }, { guildId: GUILD, everyone: both, overrides, admin });
  const ids = (g) => g.flatMap((x) => x.channels.map((y) => y.id));
  const artist = run(false);
  assert.deepEqual(ids(artist), ["3", "6", "2", "1"]); // bez kategorie, pak kategorie: text nad hlasem
  assert.ok(!JSON.stringify(artist).match(/k4|k5|tajné|v4/));
  assert.equal(artist[0].channels[0].canWrite, false);
  assert.deepEqual(artist[1].channels[0].threads.map((t) => [t.id, t.canWrite]), [["20", true], ["23", false]]);
  assert.deepEqual(ids(run(true)), ["3", "4", "5", "6", "2", "1"]);
  assert.deepEqual(ids(run(false, [{ channel_id: "4", visible: true, can_write: null }, { channel_id: "2", visible: false, can_write: null }])), ["3", "4", "6", "1"]);
  assert.equal(run(false, [{ channel_id: "3", visible: null, can_write: true }])[0].channels[0].canWrite, true);
});

test("denní výzva je celý den stejná a podle pražského času", () => {
  assert.deepEqual(promptFor("2027-01-01"), promptFor("2027-01-01"));
  assert.equal(todayInPrague(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});

test("smažou se jen obrázky, které v portfoliu opravdu nezůstaly", () => {
  const img = (path) => ({ path, width: 1, height: 1, alt: "x" });
  const base = { name: "A", gallery: [img("a/1.webp"), img("a/2.webp")], experiences: [], links: [] };
  assert.deepEqual(removedImages(base, { ...base, gallery: [img("a/2.webp")] }), ["a/1.webp"]);
  assert.deepEqual(removedImages(base, { ...base, gallery: [img("a/2.webp")], heroImage: img("a/1.webp") }), []);
});
