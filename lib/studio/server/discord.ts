import "server-only";
import { SNOWFLAKE, isPublicChannel, quoteLine, toMessage, webhookName, type ChatMessage } from "@/lib/studio/discord-format";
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
const NAMES_MS = 5 * 60_000;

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
export type Channel = { channel_id: string; name: string; can_write: boolean };
type ChannelRow = Channel & { webhook_id: string | null; webhook_token: string | null };
const CHANNELS = "studio_discord_channels";

async function channelRows(): Promise<ChannelRow[]> {
  const { data, error } = await supabaseAdmin().from(CHANNELS).select("channel_id, name, can_write, webhook_id, webhook_token").order("position");
  if (error) throw error;
  return data ?? [];
}
export const listChannels = async (): Promise<Channel[]> => (await channelRows()).map(({ channel_id, name, can_write }) => ({ channel_id, name, can_write }));

async function channelRow(id: string): Promise<ChannelRow | null> {
  if (!SNOWFLAKE.test(id)) return null;
  const { data, error } = await supabaseAdmin().from(CHANNELS).select("channel_id, name, can_write, webhook_id, webhook_token").eq("channel_id", id).maybeSingle();
  if (error) throw error;
  return data;
}

type GuildChannel = { id: string; name: string; type: number; position: number };
type Guild = { channels: GuildChannel[]; isPublic: Record<string, boolean>; roles: Record<string, string> };
let guildCache: { at: number; guild: Guild } | null = null;

async function loadGuild(fresh = false): Promise<Guild> {
  if (!fresh && guildCache && Date.now() - guildCache.at < NAMES_MS) return guildCache.guild;
  const id = env("DISCORD_GUILD_ID");
  const [info, channels] = await Promise.all([
    call<{ roles: { id: string; name: string; permissions: string }[] }>(`/guilds/${id}`),
    call<GuildChannel[]>(`/guilds/${id}/channels`),
  ]);
  const everyone = info.roles.find((r) => r.id === id)?.permissions;
  const guild: Guild = {
    channels,
    isPublic: Object.fromEntries(channels.map((c) => [c.id, isPublicChannel(c, id, everyone)])),
    roles: Object.fromEntries(info.roles.map((r) => [r.id, r.name])),
  };
  guildCache = { at: Date.now(), guild };
  return guild;
}

/** Textové kanály serveru pro správu, s údajem, jestli už jsou v aplikaci a jestli jsou veřejné. */
export async function adminChannels() {
  const [{ channels, isPublic }, rows] = await Promise.all([loadGuild(true), channelRows()]);
  const active = new Map(rows.map((r) => [r.channel_id, r]));
  return channels
    .filter((c) => c.type === 0 || c.type === 5)
    .sort((a, b) => a.position - b.position)
    .map((c) => ({ id: c.id, name: c.name, public: isPublic[c.id], enabled: active.has(c.id), canWrite: active.get(c.id)?.can_write ?? c.type === 0 }));
}

export async function setChannel(id: string, want: { enabled: boolean; canWrite: boolean }): Promise<"ok" | "missing"> {
  const db = supabaseAdmin().from(CHANNELS);
  const row = await channelRow(id);
  if (!want.enabled) {
    if (!row) return "ok";
    // Nejdřív zrušit webhook: bez řádku v databázi by už na něj nikdo nepřišel.
    if (row.webhook_id) await call(`/webhooks/${row.webhook_id}`, { method: "DELETE" }).catch((e) => { if (!(e instanceof DiscordError && e.status === 404)) throw e; });
    const { error } = await db.delete().eq("channel_id", id);
    if (error) throw error;
    return "ok";
  }
  const channel = (await loadGuild(true)).channels.find((c) => c.id === id && (c.type === 0 || c.type === 5));
  if (!channel) return "missing";
  let hook = { webhook_id: row?.webhook_id ?? null, webhook_token: row?.webhook_token ?? null };
  if (want.canWrite && !hook.webhook_token) {
    const w = await call<{ id: string; token: string }>(`/channels/${id}/webhooks`, { method: "POST", body: { name: "VeVit Ateliér" } });
    hook = { webhook_id: w.id, webhook_token: w.token };
  }
  const { error } = await db.upsert({ channel_id: id, name: channel.name, position: channel.position, can_write: want.canWrite, ...hook }, { onConflict: "channel_id" });
  if (error) throw error;
  return "ok";
}

// ---------- Čtení ----------
const recent = new Map<string, { at: number; data: Promise<unknown[]> }>();
const PAGE = 50;

async function rawMessages(channel: string, before: string | null): Promise<unknown[]> {
  const key = `${channel}:${before ?? ""}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.data;
  const data = call<unknown[]>(`/channels/${channel}/messages?limit=${PAGE}${before ? `&before=${before}` : ""}`);
  if (recent.size > 100) recent.clear();
  recent.set(key, { at: Date.now(), data });
  try {
    return await data;
  } catch (e) {
    // Discord brzdí (429) nebo vypadl: raději pár vteřin stará konverzace než chyba.
    if (hit && e instanceof DiscordError && (e.status === 429 || e.status >= 500)) { recent.set(key, { at: Date.now(), data: hit.data }); return hit.data; }
    recent.delete(key);
    throw e;
  }
}

export async function readMessages(uid: string, channelId: string, before: string | null): Promise<{ messages: ChatMessage[]; more: boolean } | null> {
  const row = await channelRow(channelId);
  if (!row) return null;
  const [raw, guild] = await Promise.all([rawMessages(channelId, before), loadGuild()]);
  const ids = raw.map((m) => String((m as { id?: unknown }).id));
  const db = supabaseAdmin();
  const [mine, reactions] = await Promise.all([
    db.from("studio_discord_posts").select("message_id").eq("author_uid", uid).in("message_id", ids),
    db.from("studio_discord_reactions").select("message_id, emoji, uid").in("message_id", ids),
  ]);
  if (mine.error) throw mine.error;
  if (reactions.error) throw reactions.error;
  // Názvy jen veřejných kanálů: zmínka tajného kanálu se ukáže jako „#kanál“.
  const channels = Object.fromEntries(guild.channels.filter((c) => guild.isPublic[c.id]).map((c) => [c.id, c.name]));
  const ctx = { channels, roles: guild.roles, webhookId: row.webhook_id, mine: new Set(mine.data.map((r) => r.message_id as string)), reactions: reactions.data, uid };
  return { messages: raw.flatMap((m) => toMessage(m, ctx) ?? []).reverse(), more: raw.length === PAGE };
}

const forget = (channel: string) => { for (const k of recent.keys()) if (k.startsWith(`${channel}:`)) recent.delete(k); };

// ---------- Psaní ----------
const BURST = 8;
const BURST_MS = 30_000;
type Sent = { ok: true; id: string } | { ok: false; status: number; error: string };

export async function sendMessage(
  author: { uid: string; name: string },
  input: { channel: string; text: string; replyTo: string | null; image: Blob | null },
): Promise<Sent> {
  const row = await channelRow(input.channel);
  if (!row) return { ok: false, status: 404, error: "Kanál v aplikaci není." };
  if (!row.can_write || !row.webhook_id || !row.webhook_token) return { ok: false, status: 403, error: "Tenhle kanál je jen ke čtení." };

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
  const path = `/webhooks/${row.webhook_id}/${row.webhook_token}?wait=true`;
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
  const row = await channelRow(channel);
  if (!row?.webhook_token || !SNOWFLAKE.test(id)) return "missing";
  let q = supabaseAdmin().from("studio_discord_posts").select("message_id").eq("message_id", id).eq("channel_id", channel);
  if (!admin) q = q.eq("author_uid", uid);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return "missing";
  await call(`/webhooks/${row.webhook_id}/${row.webhook_token}/messages/${id}`, { method: "DELETE", bot: false })
    .catch((e) => { if (!(e instanceof DiscordError && e.status === 404)) throw e; });
  forget(channel);
  return "ok";
}

export async function react(uid: string, input: { channel: string; message: string; emoji: string; on: boolean }): Promise<"ok" | "missing"> {
  if (!(await channelRow(input.channel))) return "missing";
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
