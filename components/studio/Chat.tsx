"use client";

import { useCallback, useEffect, useState } from "react";
import { ChatSettings } from "./ChatSettings";
import { Conversation, KIND_ICON } from "./ChatRoom";
import { Icon } from "./icons";
import { messagesLabel, type ChannelGroup, type ChannelView, type ThreadView } from "@/lib/studio/discord-format";
import { api } from "@/lib/studio/draw/storage";

export type Community = { server: { id: string; name: string; icon: string | null; emojis: { key: string; name: string; url: string }[] }; groups: ChannelGroup[] };
const LIST_MS = 30_000;
const READ = "vv-studio-read", LAST = "vv-studio-channel", CLOSED = "vv-studio-closed";

const stored = <T,>(key: string, fallback: T): T => { try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback; } catch { return fallback; } };
const store = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* soukromý režim */ } };
const newer = (a: string, b: string) => BigInt(a) > BigInt(b);
const urlOf = (id: string | null) => (id ? `/atelier/komunita?kanal=${id}` : "/atelier/komunita");

/** Komunita v rozložení, které umělci znají z Discordu: vlevo kanály po kategoriích, vpravo zprávy. */
export default function Chat({ initial, kanal, ready, admin, name, invite }: {
  initial: Community | null; kanal: string | null; ready: boolean; admin: boolean; name: string; invite: string;
}) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  // Na telefonu je vidět vždy jen seznam, nebo kanál. Na větší obrazovce obojí.
  const [opened, setOpened] = useState<string | null>(kanal);
  const [fallback, setFallback] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [read, setRead] = useState<Record<string, string> | null>(null);
  const [closed, setClosed] = useState<string[]>([]);

  const channels = data?.groups.flatMap((g) => g.channels) ?? [];
  const active = opened ?? fallback;
  const forum = channels.find((c) => c.id === active && c.kind === "forum");

  useEffect(() => {
    setClosed(stored<string[]>(CLOSED, []));
    const all = initial?.groups.flatMap((g) => g.channels) ?? [], last = stored<string | null>(LAST, null);
    const first = (all.find((c) => c.id === last) ?? all.find((c) => c.kind === "text" && c.canWrite) ?? all[0])?.id ?? null;
    // Na telefonu se bez výběru nic neotevírá: skrytý kanál by se načítal a označoval jako přečtený.
    const wide = matchMedia("(min-width: 700px)"), fit = () => setFallback(wide.matches ? first : null);
    fit();
    wide.addEventListener("change", fit);
    const back = () => { setSettings(false); setOpened(new URLSearchParams(location.search).get("kanal")); };
    window.addEventListener("popstate", back);
    return () => { wide.removeEventListener("change", fit); window.removeEventListener("popstate", back); };
  }, [initial]);

  const refresh = useCallback(async () => {
    try { setData(await api<Community>("/api/studio/discord/channels")); setError(null); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (!initial) void refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, LIST_MS);
    return () => clearInterval(t);
  }, [ready, initial, refresh]);

  // Co tu dosud nebylo, bere se jako přečtené: při první návštěvě tak nesvítí celý server.
  useEffect(() => {
    if (!data) return;
    setRead((old) => {
      const next = { ...(old ?? stored<Record<string, string>>(READ, {})) };
      for (const c of data.groups.flatMap((g) => g.channels)) for (const x of [c, ...c.threads]) if (x.last) next[x.id] ??= x.last;
      store(READ, next);
      return next;
    });
  }, [data]);
  const seen = useCallback((id: string, last: string) => setRead((old) => {
    if (!old || (old[id] && !newer(last, old[id]))) return old;
    const next = { ...old, [id]: last };
    store(READ, next);
    return next;
  }), []);
  const unread = (x: ChannelView | ThreadView) => x.id !== active && Boolean(x.last && read?.[x.id] && newer(x.last, read[x.id]));

  const open = useCallback((id: string) => {
    setSettings(false);
    setOpened(id);
    store(LAST, id);
    if (new URLSearchParams(location.search).get("kanal") !== id) history.pushState(null, "", urlOf(id));
  }, []);
  const back = () => { setOpened(null); setSettings(false); history.replaceState(null, "", urlOf(null)); };
  const toggle = (id: string) => setClosed((c) => { const n = c.includes(id) ? c.filter((x) => x !== id) : [...c, id]; store(CLOSED, n); return n; });

  if (!ready || !data) {
    return (
      <div className="ch-empty">
        <header className="sh-head"><h1 className="title">Komunita</h1><a className="st-chip" href={invite} target="_blank" rel="noopener noreferrer">Otevřít Discord</a></header>
        {!ready ? <Unconfigured admin={admin} /> : <p className="lede">{error ?? "Načítám server…"}</p>}
      </div>
    );
  }

  const link = (x: ChannelView | ThreadView, icon: keyof typeof KIND_ICON, locked = false) => (
    <a
      href={urlOf(x.id)} aria-current={!settings && x.id === active ? "page" : undefined} data-unread={unread(x) || undefined}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(x.id); }}
    >
      <Icon name={KIND_ICON[icon]} size={icon === "thread" ? 16 : 20} /><span>{x.name}</span>
      {locked && <><Icon name="lock" size={14} /><span className="sr-only">vidí jen správa</span></>}
      {unread(x) && <span className="sr-only">nové zprávy</span>}
    </a>
  );

  return (
    <div className="ch" data-view={opened || settings ? "room" : "list"}>
      <div className="ch-side">
        <header className="ch-server">
          {data.server.icon ? <img src={data.server.icon} alt="" /> : <span aria-hidden="true">{Array.from(data.server.name)[0]}</span>}
          <h1>{data.server.name}</h1>
          {admin && <button type="button" className="st-icon" aria-label="Nastavení kanálů" aria-pressed={settings} onClick={() => setSettings(!settings)}><Icon name="settings" size={20} /></button>}
        </header>
        <nav className="ch-channels" aria-label="Kanály">
          {data.groups.map((g) => {
            const shut = closed.includes(g.id);
            return (
              <section key={g.id}>
                {g.name && <button type="button" className="ch-cat" aria-expanded={!shut} onClick={() => toggle(g.id)}><Icon name="down" size={12} />{g.name}</button>}
                <ul>
                  {g.channels.map((c) => {
                    const threads = shut ? c.threads.filter((t) => t.id === active || unread(t)) : c.threads;
                    if (shut && !threads.length && c.id !== active && !unread(c)) return null;
                    return <li key={c.id}>{link(c, c.kind, !c.open)}{threads.length > 0 && <ul className="ch-threads">{threads.map((t) => <li key={t.id}>{link(t, "thread")}</li>)}</ul>}</li>;
                  })}
                </ul>
              </section>
            );
          })}
          {channels.length === 0 && <p className="st-note">Žádný kanál tu teď není vidět.</p>}
        </nav>
        <footer className="ch-me">
          <span className="ch-avatar" aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>
          <p><strong>{name}</strong><small>Jméno na Discordu</small></p>
          <a className="st-chip" href={invite} target="_blank" rel="noopener noreferrer">Discord</a>
        </footer>
      </div>
      {settings ? <ChatSettings groups={data.groups} onChange={setData} onBack={() => setSettings(false)} />
        : forum ? <Posts key={forum.id} forum={forum} onOpen={open} onBack={back} onSeen={seen} />
        : active ? <Conversation key={active} id={active} serverId={data.server.id} emojis={data.server.emojis} onOpen={open} onBack={back} onSeen={seen} />
        : <section className="ch-room" />}
    </div>
  );
}

type Post = ThreadView & { count: number; tags: string[] };
const when = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
/** Čas je v ID zprávy na Discordu. */
const timeOf = (id: string) => new Date(Number((BigInt(id) >> BigInt(22)) + BigInt(1420070400000)));

function Posts({ forum, onOpen, onBack, onSeen }: { forum: ChannelView; onOpen: (id: string) => void; onBack: () => void; onSeen: (id: string, last: string) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ posts: Post[] }>(`/api/studio/discord/posts?channel=${forum.id}`).then((r) => setPosts(r.posts), (e: Error) => setError(e.message)); }, [forum.id]);
  useEffect(() => { if (forum.last) onSeen(forum.id, forum.last); }, [forum.id, forum.last, onSeen]);
  return (
    <section className="ch-room" aria-label={forum.name}>
      <header className="ch-top">
        <button type="button" className="st-icon ch-back" aria-label="Zpět na kanály" onClick={onBack}><Icon name="back" /></button>
        <Icon name="forum" size={20} />
        <div><h2>{forum.name}</h2>{forum.topic && <p title={forum.topic}>{forum.topic}</p>}</div>
      </header>
      <div className="ch-scroll">
        {error ? <p className="field-error" role="alert">{error}</p> : !posts ? <p className="muted ch-quiet">Načítám příspěvky…</p> : posts.length === 0 && <p className="muted ch-quiet">Zatím tu žádný příspěvek není.</p>}
        <ul className="ch-posts">
          {posts?.map((p) => (
            <li key={p.id}>
              <a href={urlOf(p.id)} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(p.id); }}>
                {p.tags.length > 0 && <span className="ch-tags">{p.tags.map((t) => <span key={t}>{t}</span>)}</span>}
                <strong>{p.name}</strong>
                <small>{messagesLabel(p.count)}, naposledy {when.format(timeOf(p.last ?? p.id))}{!p.canWrite && ", jen ke čtení"}</small>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Unconfigured({ admin }: { admin: boolean }) {
  if (!admin) return <p className="lede">Propojení s Discordem se právě připravuje. Zatím se s ostatními potkáš přímo na serveru.</p>;
  return (
    <div className="ch-setup">
      <p className="lede">Zbývá připojit bota. Zabere to asi deset minut.</p>
      <ol>
        <li>Na <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer">discord.com/developers</a> vytvoř aplikaci a v části Bot zkopíruj token.</li>
        <li>Tamtéž zapni Message Content Intent. Bez něj chodí zprávy prázdné.</li>
        <li>Pozvi bota na server s oprávněními Zobrazit kanály, Číst historii zpráv, Přidávat reakce a Spravovat webhooky.</li>
        <li>Na hostingu přidej proměnné DISCORD_BOT_TOKEN a DISCORD_GUILD_ID (ID serveru).</li>
        <li>Vrať se sem. Kanály se ukážou samy.</li>
      </ol>
    </div>
  );
}
