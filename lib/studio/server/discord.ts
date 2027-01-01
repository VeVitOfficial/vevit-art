import "server-only";
import {
  PUBLIC_THREADS, SNOWFLAKE, channelGroups, quoteLine, threadView, toMessage, webhookName,
  type ChannelGroup, type ChannelKind, type ChannelOverride, type ChannelView, type ChatMessage, type ThreadView,
} from "@/lib/studio/discord-format";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Most mezi aplikací a Discord serverem VeVit Art. Běží jen na požadavek, žádný stále zapnutý proces:
 *   - čte bot přes REST (GET /channels/…/messages), výsledek si server pár vteřin pamatuje,
 *     takže deset otevřených aplikací znamená jeden dotaz na Discord, ne deset,
 *   - píše webhook kanálu pod uměleckým jménem autora,
 *   - reakce dává bot; kdo je dal doopravdy, je v studio_discord_reactions.
 *
 * Bot potřebuje v Developer Portalu zapnutý „Message Content Intent“, jinak Discord vrací prázdné texty.
 */

const API = "https://discord.com/api/v10";
const FRESH_MS = 3_000;
const LIST_MS = 15_000;
const NAMES_MS = 5 * 60_000;
const HOOK_NAME = "VeVit Ateliér";

const env = (n: "DISCORD_BOT_TOKEN" | "DISCORD_GUILD_ID") => process.env[n]?.trim() ?? "";
export const isDiscordConfigured = () => env("DISCORD_BOT_TOKEN").length > 20 && SNOWFLAKE.test(env("DISCORD_GUILD_ID"));

export class DiscordError extends Error {
  constructor(readonly status: number, readonly retryAfter: number | null = null) { super(`Discord ${status}`); }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; form?: FormData; bot?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { "User-Agent": "DiscordBot (https://vevit.art, 1.0)" };
  if (init.bot !== false) headers.Authorization = `Bot ${env("DISCORD_BOT_TOKEN")}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(API + path, {
    method: init.method ?? "GET", headers, cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
  });
  if (!res.ok) throw new DiscordError(res.status, Number(res.headers.get("retry-after")) || null);
  return (res.status === 204 ? null : await res.json()) as T;
}

// ---------- Kanály ----------
type ChannelRow = ChannelOverride & { webhook_id: string | null; webhook_token: string | null };
const CHANNELS = "studio_discord_channels";

async function channelRows(): Promise<ChannelRow[]> {
  const { data, error } = await supabaseAdmin().from(CHANNELS).select("channel_id, visible, can_write, webhook_id, webhook_token");
  if (error) throw error;
  return data ?? [];
}

// V mezipaměti jsou jen hotová data, nikdy rozdělaný požadavek: Cloudflare nedovolí čekat na cizí.
const cache = new Map<string, { at: number; data: unknown }>();
async function cached<T>(key: string, freshMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < freshMs) return hit.data as T;
  try {
    const data = await load();
    if (cache.size > 200) cache.clear();
    cache.set(key, { at: Date.now(), data });
    return data;
  } catch (e) {
    // Discord brzdí (429) nebo vypadl: raději chvíli stará data než chyba.
    if (hit && !(e instanceof DiscordError && e.status < 500 && e.status !== 429)) { hit.at = Date.now(); return hit.data as T; }
    cache.delete(key);
    throw e;
  }
}

type GuildInfo = { name: string; icon: string | null; roles: { id: string; name: string; permissions: string }[]; emojis?: { id: string; name: string; available?: boolean; roles?: string[] }[] };
type RawChannel = { id: string; name: string; type: number; position: number; parent_id?: string | null; guild_id?: string; available_tags?: { id: string; name: string }[] };
type RawThread = RawChannel & { applied_tags?: string[]; message_count?: number; last_message_id?: string | null };

const guildInfo = () => cached("guild", NAMES_MS, () => call<GuildInfo>(`/guilds/${env("DISCORD_GUILD_ID")}`));
const rawChannels = () => cached("channels", LIST_MS, async () => {
  const id = env("DISCORD_GUILD_ID");
  const [channels, active] = await Promise.all([
    call<RawChannel[]>(`/guilds/${id}/channels`),
    call<{ threads: RawThread[] }>(`/guilds/${id}/threads/active`),
  ]);
  return { channels, threads: active.threads };
});

async function loadGroups(admin: boolean) {
  const [info, raw, rows] = await Promise.all([guildInfo(), rawChannels(), channelRows()]);
  const guildId = env("DISCORD_GUILD_ID");
  const groups = channelGroups(raw, { guildId, everyone: info.roles.find((r) => r.id === guildId)?.permissions, overrides: rows, admin });
  return { info, raw, rows, groups };
}

export type Community = { server: { id: string; name: string; icon: string | null; emojis: { key: string; name: string; url: string }[] }; groups: ChannelGroup[] };

/** Server tak, jak ho smí vidět umělec (nebo správa: i s neveřejnými kanály). */
export async function community(admin: boolean): Promise<Community> {
  const { info, groups } = await loadGroups(admin);
  const id = env("DISCORD_GUILD_ID");
  return {
    server: {
      id, name: info.name, icon: info.icon ? `https://cdn.discordapp.com/icons/${id}/${info.icon}.webp?size=96` : null,
      emojis: (info.emojis ?? []).filter((e) => e.available !== false && !e.roles?.length).slice(0, 60)
        .map((e) => ({ key: `${e.name}:${e.id}`, name: e.name, url: `https://cdn.discordapp.com/emojis/${e.id}.webp?size=48` })),
    },
    groups,
  };
}

type Place = { channel: ChannelView; row: ChannelRow | undefined; thread: ThreadView | null; canWrite: boolean };

/** Kanál nebo veřejné vlákno, do kterého tenhle člověk smí. Každá cesta k Discordu začíná tady. */
async function findPlace(id: string, admin: boolean): Promise<Place | null> {
  if (!SNOWFLAKE.test(id)) return null;
  const { raw, rows, groups } = await loadGroups(admin);
  const channels = groups.flatMap((g) => g.channels);
  const at = (channel: ChannelView, thread: ThreadView | null): Place =>
    ({ channel, thread, row: rows.find((r) => r.channel_id === channel.id), canWrite: thread ? thread.canWrite : channel.canWrite && channel.kind !== "forum" });
  const direct = channels.find((c) => c.id === id);
  if (direct) return at(direct, null);
  if (raw.channels.some((c) => c.id === id)) return null;
  // Uspané vlákno v seznamu aktivních není, Discord ho zná jen podle ID.
  const t = raw.threads.find((x) => x.id === id) ?? await cached(`thread:${id}`, LIST_MS, () => call<RawThread>(`/channels/${id}`))
    .catch((e) => { if (e instanceof DiscordError && (e.status === 404 || e.status === 403)) return null; throw e; });
  if (!t || !PUBLIC_THREADS.includes(t.type) || (t.guild_id && t.guild_id !== env("DISCORD_GUILD_ID"))) return null;
  const parent = channels.find((c) => c.id === t.parent_id);
  return parent ? at(parent, threadView(t, parent)) : null;
}

export type Post = ThreadView & { count: number; tags: string[] };

/** Příspěvky fóra od naposledy živého, i ty uspané. */
export async function listPosts(channelId: string, admin: boolean): Promise<Post[] | null> {
  const place = await findPlace(channelId, admin);
  if (!place || place.channel.kind !== "forum") return null;
  const [{ channels, threads }, old] = await Promise.all([
    rawChannels(),
    cached(`posts:${channelId}`, LIST_MS, () => call<{ threads: RawThread[] }>(`/channels/${channelId}/threads/archived/public?limit=50`)),
  ]);
  const tags = new Map(channels.find((c) => c.id === channelId)?.available_tags?.map((t) => [t.id, t.name]));
  const all = new Map([...old.threads, ...threads].filter((t) => t.parent_id === channelId && PUBLIC_THREADS.includes(t.type)).map((t) => [t.id, t]));
  return [...all.values()]
    .map((t) => ({ ...threadView(t, place.channel), count: t.message_count ?? 0, tags: (t.applied_tags ?? []).flatMap((x) => tags.get(x) ?? []) }))
    .sort((a, b) => (BigInt(a.last ?? a.id) > BigInt(b.last ?? b.id) ? -1 : 1));
}

/** Správa: co umělci v aplikaci uvidí a kam smějí psát. Shodné s Discordem se neukládá, aby se měnilo s ním. */
export async function setChannels(ids: string[], want: { visible?: boolean; canWrite?: boolean }): Promise<"ok" | "missing"> {
  const { groups, rows, raw, info } = await loadGroups(true);
  const guildId = env("DISCORD_GUILD_ID");
  const plain = channelGroups(raw, { guildId, everyone: info.roles.find((r) => r.id === guildId)?.permissions, overrides: [], admin: true }).flatMap((g) => g.channels);
  const known = groups.flatMap((g) => g.channels);
  if (!ids.every((id) => known.some((c) => c.id === id))) return "missing";
  const { error } = await supabaseAdmin().from(CHANNELS).upsert(ids.map((id) => {
    const row = rows.find((r) => r.channel_id === id), discord = plain.find((c) => c.id === id)!;
    const rule = (next: boolean | undefined, now: boolean | null | undefined, base: boolean) => (next === undefined ? now ?? null : next === base ? null : next);
    return {
      channel_id: id, name: discord.name,
      visible: rule(want.visible, row?.visible, discord.isPublic), can_write: rule(want.canWrite, row?.can_write, discord.canWrite),
    };
  }), { onConflict: "channel_id" });
  if (error) throw error;
  return "ok";
}

/** Webhook kanálu. Vznikne až s první zprávou, kanálů tak může být v aplikaci libovolně. */
async function webhookFor({ channel, row }: Place): Promise<{ id: string; token: string }> {
  if (row?.webhook_id && row.webhook_token) return { id: row.webhook_id, token: row.webhook_token };
  type Hook = { id: string; token?: string; name: string | null };
  const ours = (await call<Hook[]>(`/channels/${channel.id}/webhooks`)).find((w) => w.token && w.name === HOOK_NAME);
  const hook = ours ?? await call<Hook>(`/channels/${channel.id}/webhooks`, { method: "POST", body: { name: HOOK_NAME } });
  const { error } = await supabaseAdmin().from(CHANNELS)
    .upsert({ channel_id: channel.id, name: channel.name, webhook_id: hook.id, webhook_token: hook.token }, { onConflict: "channel_id" });
  if (error) throw error;
  return { id: hook.id, token: hook.token! };
}

// ---------- Čtení ----------
const PAGE = 50;
const rawMessages = (channel: string, before: string | null) =>
  cached(`messages:${channel}:${before ?? ""}`, FRESH_MS, () => call<unknown[]>(`/channels/${channel}/messages?limit=${PAGE}${before ? `&before=${before}` : ""}`));

export type Room = { id: string; name: string; kind: ChannelKind | "thread"; topic: string | null; canWrite: boolean; open: boolean; parent: { id: string; name: string } | null };

export async function readMessages(
  who: { uid: string; admin: boolean }, id: string, before: string | null,
): Promise<{ room: Room; messages: ChatMessage[]; more: boolean } | null> {
  const place = await findPlace(id, who.admin);
  if (!place || (place.channel.kind === "forum" && !place.thread)) return null;
  const [raw, info, { groups }] = await Promise.all([rawMessages(id, before), guildInfo(), loadGroups(false)]);
  const ids = raw.map((m) => String((m as { id?: unknown }).id));
  const db = supabaseAdmin();
  const [mine, reactions] = await Promise.all([
    db.from("studio_discord_posts").select("message_id").eq("author_uid", who.uid).in("message_id", ids),
    db.from("studio_discord_reactions").select("message_id, emoji, uid").in("message_id", ids),
  ]);
  if (mine.error) throw mine.error;
  if (reactions.error) throw reactions.error;
  // Názvy jen kanálů, které umělci vidí: zmínka tajného kanálu se ukáže jako „#kanál“.
  const channels = Object.fromEntries(groups.flatMap((g) => g.channels).flatMap((c) => [[c.id, c.name], ...c.threads.map((t) => [t.id, t.name])]));
  const ctx = {
    channels, roles: Object.fromEntries(info.roles.map((r) => [r.id, r.name])), webhookId: place.row?.webhook_id ?? null,
    mine: new Set(mine.data.map((r) => r.message_id as string)), reactions: reactions.data, uid: who.uid,
  };
  const { channel: c, thread: t } = place;
  return {
    room: { id, name: t?.name ?? c.name, kind: t ? "thread" : c.kind, topic: t ? null : c.topic, canWrite: place.canWrite, open: c.open, parent: t ? { id: c.id, name: c.name } : null },
    messages: raw.flatMap((m) => toMessage(m, ctx) ?? []).reverse(), more: raw.length === PAGE,
  };
}

const forget = (channel: string) => { for (const k of cache.keys()) if (k.startsWith(`messages:${channel}:`)) cache.delete(k); };

// ---------- Psaní ----------
const BURST = 8;
const BURST_MS = 30_000;
type Sent = { ok: true; id: string } | { ok: false; status: number; error: string };

export async function sendMessage(
  author: { uid: string; name: string; admin: boolean },
  input: { channel: string; text: string; replyTo: string | null; image: Blob | null },
): Promise<Sent> {
  const place = await findPlace(input.channel, author.admin);
  if (!place) return { ok: false, status: 404, error: "Kanál v aplikaci není." };
  if (!place.canWrite) return { ok: false, status: 403, error: "Tenhle kanál je jen ke čtení." };

  const posts = supabaseAdmin().from("studio_discord_posts");
  const { count, error } = await posts.select("message_id", { count: "exact", head: true })
    .eq("author_uid", author.uid).gte("created_at", new Date(Date.now() - BURST_MS).toISOString());
  if (error) throw error;
  if ((count ?? 0) >= BURST) return { ok: false, status: 429, error: "Píšeš moc rychle. Chvilku počkej." };

  let quote = "";
  if (input.replyTo) {
    const to = await call<{ content: string; author: { username: string; global_name?: string } }>(`/channels/${input.channel}/messages/${input.replyTo}`)
      .catch((e) => { if (e instanceof DiscordError && e.status === 404) return null; throw e; });
    if (!to) return { ok: false, status: 404, error: "Zpráva, na kterou odpovídáš, už neexistuje." };
    quote = quoteLine(to.author.global_name || to.author.username, to.content, `https://discord.com/channels/${env("DISCORD_GUILD_ID")}/${input.channel}/${input.replyTo}`);
  }
  // Nikoho hromadně neupozorní: @everyone, role ani cizí zmínky z aplikace nefungují.
  const payload = { content: quote + input.text, username: webhookName(author.name), avatar_url: "https://vevit.art/logo.png", allowed_mentions: { parse: [] } };
  const hook = await webhookFor(place);
  const path = `/webhooks/${hook.id}/${hook.token}?wait=true${place.thread ? `&thread_id=${input.channel}` : ""}`;
  let message: { id: string };
  if (input.image) {
    const form = new FormData();
    form.set("payload_json", JSON.stringify(payload));
    form.set("files[0]", input.image, input.image.type === "image/png" ? "kresba.png" : input.image.type === "image/webp" ? "kresba.webp" : "kresba.jpg");
    message = await call(path, { method: "POST", form, bot: false });
  } else {
    message = await call(path, { method: "POST", body: payload, bot: false });
  }
  forget(input.channel);
  const saved = await posts.insert({ message_id: message.id, channel_id: input.channel, author_uid: author.uid, author_name: author.name });
  if (saved.error) console.error("[studio/discord] záznam zprávy", saved.error.message);
  return { ok: true, id: message.id };
}

/** Smaže vlastní zprávu; správa smí smazat kteroukoli zprávu poslanou z aplikace. */
export async function deleteMessage(uid: string, admin: boolean, channel: string, id: string): Promise<"ok" | "missing"> {
  const place = await findPlace(channel, admin), row = place?.row;
  if (!row?.webhook_token || !SNOWFLAKE.test(id)) return "missing";
  let q = supabaseAdmin().from("studio_discord_posts").select("message_id").eq("message_id", id).eq("channel_id", channel);
  if (!admin) q = q.eq("author_uid", uid);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return "missing";
  await call(`/webhooks/${row.webhook_id}/${row.webhook_token}/messages/${id}${place?.thread ? `?thread_id=${channel}` : ""}`, { method: "DELETE", bot: false })
    .catch((e) => { if (!(e instanceof DiscordError && e.status === 404)) throw e; });
  forget(channel);
  return "ok";
}

export async function react({ uid, admin }: { uid: string; admin: boolean }, input: { channel: string; message: string; emoji: string; on: boolean }): Promise<"ok" | "missing"> {
  if (!(await findPlace(input.channel, admin))) return "missing";
  const db = supabaseAdmin().from("studio_discord_reactions");
  const key = { message_id: input.message, emoji: input.emoji };
  const path = `/channels/${input.channel}/messages/${input.message}/reactions/${encodeURIComponent(input.emoji)}/@me`;
  if (input.on) {
    // Nejdřív Discord: neznámá zpráva nebo emoji skončí chybou a do databáze se nic nezapíše.
    await call(path, { method: "PUT" });
    const { error } = await db.upsert({ ...key, uid }, { onConflict: "message_id,emoji,uid" });
    if (error) throw error;
  } else {
    const { error } = await db.delete().match({ ...key, uid });
    if (error) throw error;
    const { count, error: countError } = await db.select("uid", { count: "exact", head: true }).match(key);
    if (countError) throw countError;
    if (!count) await call(path, { method: "DELETE" }).catch((e) => { if (!(e instanceof DiscordError && e.status === 404)) throw e; });
  }
  forget(input.channel);
  return "ok";
}
