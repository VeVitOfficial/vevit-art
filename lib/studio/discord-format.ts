// lib/studio/discord-format.ts: zprávy z Discordu → data pro aplikaci. Čisté funkce bez importů (testované).

export type ChatReaction = { key: string; name: string; image: string | null; count: number; mine: boolean };
export type ChatMessage = {
  id: string; at: string; edited: boolean; mine: boolean;
  author: { name: string; avatar: string | null; fromStudio: boolean; bot: boolean };
  text: string; reply: { author: string; text: string } | null;
  images: { url: string; name: string; w: number | null; h: number | null }[];
  files: { url: string; name: string }[];
  embeds: { title: string | null; text: string | null; url: string | null; image: string | null }[];
  reactions: ChatReaction[];
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
const https = (v: unknown): string | null => (/^https:\/\//.test(str(v)) ? str(v) : null);
const CDN = "https://cdn.discordapp.com";
export const SNOWFLAKE = /^[0-9]{15,22}$/;

/** Přípona jména u zpráv z aplikace: nikdo se tak nemůže vydávat za moderátora serveru. */
export const STUDIO_SUFFIX = " · VeVit Ateliér";

/** Jméno pro webhook. Discord odmítá jména se slovy „discord“ a „clyde“ a delší než 80 znaků. */
export function webhookName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f@#:`]/g, "").replace(/discord|clyde/gi, "").replace(/\s+/g, " ").trim();
  return (Array.from(clean || "Umělec").slice(0, 60).join("")) + STUDIO_SUFFIX;
}

const displayName = (u: Obj, member?: Obj) => str(member?.nick) || str(u.global_name) || str(u.username) || "Neznámý";

function avatarUrl(u: Obj): string | null {
  const id = str(u.id), hash = str(u.avatar);
  return SNOWFLAKE.test(id) && /^(a_)?[0-9a-f]{32}$/.test(hash) ? `${CDN}/avatars/${id}/${hash}.webp?size=64` : null;
}

/** `<@123>`, `<#123>`, `<@&123>` a časy `<t:…>` → čitelný text. Vlastní emoji zůstanou, kreslí je tokenize(). */
export function readable(content: string, mentions: Record<string, string>, channels: Record<string, string>, roles: Record<string, string>): string {
  return content
    .replace(/<@!?(\d{15,22})>/g, (_, id: string) => `@${mentions[id] ?? "někdo"}`)
    .replace(/<@&(\d{15,22})>/g, (_, id: string) => `@${roles[id] ?? "role"}`)
    .replace(/<#(\d{15,22})>/g, (_, id: string) => `#${channels[id] ?? "kanál"}`)
    .replace(/<t:(-?\d{1,12})(?::[tTdDfFR])?>/g, (_, s: string) =>
      new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" }).format(new Date(Number(s) * 1000)));
}

// Odpověď z aplikace: webhook neumí opravdovou odpověď, první řádek proto cituje s odkazem na původní zprávu.
const QUOTE = /^-# ↪ \[([^\]\n]{1,80})\]\(https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+\): ([^\n]{0,120})\n/;
export function quoteLine(author: string, text: string, link: string): string {
  const plain = (s: string, max: number) => Array.from(s.replace(/<a?:(\w+):\d+>/g, ":$1:").replace(/[[\]()*_~`|<>\\\n\r]+/g, " ").replace(/https?:\S+/g, "odkaz").replace(/\s+/g, " ").trim()).slice(0, max).join("");
  return `-# ↪ [${plain(author.replace(STUDIO_SUFFIX, ""), 60) || "zpráva"}](${link}): ${plain(text, 90) || "příloha"}\n`;
}

export function toMessage(
  raw: unknown,
  ctx: { channels: Record<string, string>; roles: Record<string, string>; webhookId: string | null; mine: ReadonlySet<string>; reactions: readonly { message_id: string; emoji: string; uid: string }[]; uid: string },
): ChatMessage | null {
  const m = obj(raw);
  const id = str(m.id);
  if (!SNOWFLAKE.test(id)) return null;
  const type = num(m.type) ?? 0;
  if (type !== 0 && type !== 19 && type !== 20) return null; // jen zprávy a odpovědi, ne „připojil se“ apod.
  const author = obj(m.author);
  const mentions = Object.fromEntries(arr(m.mentions).map((u) => [str(u.id), displayName(u, obj(u.member))]));
  const clean = (s: string) => readable(s, mentions, ctx.channels, ctx.roles);
  // Jen náš webhook: příponu v jméně si může dát kdokoli.
  const fromStudio = ctx.webhookId !== null && str(m.webhook_id) === ctx.webhookId;

  let content = str(m.content), reply: ChatMessage["reply"] = null;
  const ref = obj(m.referenced_message);
  if (str(ref.id)) {
    reply = { author: displayName(obj(ref.author)).replace(STUDIO_SUFFIX, ""), text: clean(str(ref.content)).slice(0, 120) || "příloha" };
  } else if (fromStudio) {
    const q = QUOTE.exec(content);
    if (q) { reply = { author: q[1], text: q[2] }; content = content.slice(q[0].length); }
  }

  const attachments = arr(m.attachments).flatMap((a) => {
    const url = https(a.url);
    return url ? [{ url, name: str(a.filename) || "soubor", image: str(a.content_type).startsWith("image/"), w: num(a.width), h: num(a.height) }] : [];
  });
  const name = displayName(author, obj(m.member));
  return {
    id, at: str(m.timestamp), edited: Boolean(m.edited_timestamp), mine: ctx.mine.has(id),
    author: { name: fromStudio ? name.replace(STUDIO_SUFFIX, "") : name, avatar: fromStudio ? null : avatarUrl(author), fromStudio, bot: !fromStudio && author.bot === true },
    text: clean(content), reply,
    images: attachments.filter((a) => a.image).map(({ url, name: n, w, h }) => ({ url, name: n, w, h })),
    files: attachments.filter((a) => !a.image).map(({ url, name: n }) => ({ url, name: n })),
    embeds: arr(m.embeds).slice(0, 4).map((e) => ({
      title: str(e.title) || null, text: clean(str(e.description)).slice(0, 400) || null, url: https(e.url),
      image: https(obj(e.image).proxy_url) ?? https(obj(e.thumbnail).proxy_url),
    })).filter((e) => e.title || e.text || e.image),
    reactions: arr(m.reactions).flatMap((r) => {
      const e = obj(r.emoji), eid = str(e.id), ename = str(e.name);
      if (!ename) return [];
      const key = eid ? `${ename}:${eid}` : ename;
      const ours = ctx.reactions.filter((x) => x.message_id === id && x.emoji === key);
      // Za všechny umělce z aplikace je na Discordu jedna reakce bota; tady se započítá každý.
      const count = (num(r.count) ?? 0) - (r.me === true ? 1 : 0) + ours.length;
      return count > 0 ? [{ key, name: ename, image: eid ? `${CDN}/emojis/${eid}.webp?size=32` : null, count, mine: ours.some((x) => x.uid === ctx.uid) }] : [];
    }),
  };
}

/** Emoji do reakce: znak, nebo vlastní emoji serveru `jmeno:id`. */
export const isReaction = (v: string): boolean =>
  /^\w{2,32}:\d{15,22}$/.test(v) || (v.length <= 32 && /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u{E0020}-\u{E007F}]*$/u.test(v));

// ---------- Formátování textu ----------
export type Token =
  | { t: "text"; v: string }
  | { t: "b" | "i" | "u" | "s" | "spoiler" | "quote" | "head" | "small"; c: Token[] }
  | { t: "code" | "pre"; v: string }
  | { t: "link"; v: string; href: string }
  | { t: "emoji"; name: string; url: string };

const INLINE: [RegExp, (m: RegExpExecArray, depth: number) => Token][] = [
  [/^```(?:[\w+-]*\n)?([\s\S]+?)```/, (m) => ({ t: "pre", v: m[1].replace(/\n$/, "") })],
  [/^`([^`\n]+)`/, (m) => ({ t: "code", v: m[1] })],
  [/^\*\*([\s\S]+?)\*\*(?!\*)/, (m, d) => ({ t: "b", c: inline(m[1], d + 1) })],
  [/^__([\s\S]+?)__/, (m, d) => ({ t: "u", c: inline(m[1], d + 1) })],
  [/^~~([\s\S]+?)~~/, (m, d) => ({ t: "s", c: inline(m[1], d + 1) })],
  [/^\|\|([\s\S]+?)\|\|/, (m, d) => ({ t: "spoiler", c: inline(m[1], d + 1) })],
  [/^\*([^*\s](?:[^*]*[^*\s])?)\*/, (m, d) => ({ t: "i", c: inline(m[1], d + 1) })],
  [/^_([^_\s](?:[^_]*[^_\s])?)_(?![\p{L}\p{N}])/u, (m, d) => ({ t: "i", c: inline(m[1], d + 1) })],
  [/^\[([^\]\n]{1,200})\]\(<?(https?:\/\/[^\s)>]+)>?\)/, (m) => ({ t: "link", v: m[1], href: m[2] })],
  [/^<(https?:\/\/[^\s>]+)>/, (m) => ({ t: "link", v: m[1], href: m[1] })],
  [/^https?:\/\/[^\s<>]*[^\s<>.,;:!?"')\]]/, (m) => ({ t: "link", v: m[0], href: m[0] })],
  [/^<(a?):(\w{2,32}):(\d{15,22})>/, (m) => ({ t: "emoji", name: m[2], url: `${CDN}/emojis/${m[3]}.webp?size=48` })],
  [/^\\([*_~`|\\>#-])/, (m) => ({ t: "text", v: m[1] })],
];

function inline(s: string, depth = 0): Token[] {
  if (depth > 6) return [{ t: "text", v: s }];
  const out: Token[] = [];
  let text = "";
  const flush = () => { if (text) { out.push({ t: "text", v: text }); text = ""; } };
  for (let i = 0; i < s.length;) {
    // Podtržítko uvnitř slova (nazev_souboru) není kurzíva.
    const inWord = s[i] === "_" && i > 0 && /[\p{L}\p{N}]/u.test(s[i - 1]);
    const special = !inWord && "`*_~|[<h\\".includes(s[i]);
    let hit: Token | null = null;
    if (special) {
      const rest = s.slice(i);
      for (const [re, make] of INLINE) {
        const m = re.exec(rest);
        if (m) { hit = make(m, depth); i += m[0].length; break; }
      }
    }
    if (hit) { flush(); out.push(hit); }
    else text += s[i++];
  }
  flush();
  return out;
}

/** Text zprávy na tokeny; nikdy nevzniká HTML, vykreslí je React. */
export function tokenize(content: string): Token[] {
  const out: Token[] = [];
  let plain: string[] = [];
  const flush = () => { if (plain.length) { out.push(...inline(plain.join("\n"))); plain = []; } };
  let fence = false;
  for (const line of content.split("\n")) {
    if (!fence) {
      const m = /^(>|#{1,3}|-#) (.+)$/.exec(line);
      if (m) {
        flush();
        out.push({ t: m[1] === ">" ? "quote" : m[1] === "-#" ? "small" : "head", c: inline(m[2]) });
        continue;
      }
    }
    if ((line.match(/```/g) ?? []).length % 2) fence = !fence;
    plain.push(line);
  }
  flush();
  return out;
}

// ---------- Oprávnění kanálu ----------
const VIEW_CHANNEL = BigInt(1024);
const bits = (v: unknown) => { try { return BigInt(str(v) || "0"); } catch { return BigInt(0); } };

/** Vidí kanál každý člen serveru? Soukromé kanály správa nesmí do aplikace pustit omylem. */
export function isPublicChannel(channel: unknown, guildId: string, everyonePermissions: unknown): boolean {
  let p = bits(everyonePermissions);
  const o = arr(obj(channel).permission_overwrites).find((x) => str(x.id) === guildId);
  if (o) p = (p & ~bits(o.deny)) | bits(o.allow);
  return (p & VIEW_CHANNEL) !== BigInt(0);
}
