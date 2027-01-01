"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { tokenize, type ChatMessage, type Token } from "@/lib/studio/discord-format";
import { api } from "@/lib/studio/draw/storage";

type Channel = { channel_id: string; name: string; can_write: boolean };
const POLL_MS = 5_000;
const IDLE_MS = 20_000;
const QUICK = ["❤️", "🔥", "👏", "😍", "😂", "🎨", "👀", "✨"];

function Text({ tokens }: { tokens: Token[] }) {
  return tokens.map((k, i) => {
    switch (k.t) {
      case "text": return <span key={i}>{k.v}</span>;
      case "b": return <strong key={i}><Text tokens={k.c} /></strong>;
      case "i": return <em key={i}><Text tokens={k.c} /></em>;
      case "u": return <u key={i}><Text tokens={k.c} /></u>;
      case "s": return <s key={i}><Text tokens={k.c} /></s>;
      case "spoiler": return <details key={i} className="ch-spoiler"><summary>skryté</summary><Text tokens={k.c} /></details>;
      case "quote": return <blockquote key={i}><Text tokens={k.c} /></blockquote>;
      case "head": return <strong key={i} className="ch-head"><Text tokens={k.c} /></strong>;
      case "small": return <small key={i}><Text tokens={k.c} /></small>;
      case "code": return <code key={i}>{k.v}</code>;
      case "pre": return <pre key={i}>{k.v}</pre>;
      case "link": return <a key={i} href={k.href} target="_blank" rel="noopener noreferrer">{k.v}</a>;
      case "emoji": return <img key={i} className="ch-emoji" src={k.url} alt={`:${k.name}:`} title={`:${k.name}:`} />;
    }
  });
}

const time = new Intl.DateTimeFormat("cs-CZ", { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("cs-CZ", { weekday: "long", day: "numeric", month: "long" });

function Message({ m, grouped, canWrite, onReply, onReact, onDelete }: {
  m: ChatMessage; grouped: boolean; canWrite: boolean; onReply: () => void; onReact: (key: string, on: boolean) => void; onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  return (
    <li className="ch-msg" data-grouped={grouped || undefined}>
      {!grouped && (m.author.avatar ? <img className="ch-avatar" src={m.author.avatar} alt="" /> : <span className="ch-avatar" aria-hidden="true">{Array.from(m.author.name)[0]?.toUpperCase()}</span>)}
      <div className="ch-body">
        {m.reply && <p className="ch-reply"><Icon name="reply" size={14} /> <strong>{m.reply.author}</strong> {m.reply.text}</p>}
        {!grouped && <p className="ch-by"><strong>{m.author.name}</strong>{m.author.fromStudio && <span>z Ateliéru</span>}{m.author.bot && <span>bot</span>}<time dateTime={m.at}>{time.format(new Date(m.at))}</time></p>}
        {m.text && <div className="ch-text"><Text tokens={tokenize(m.text)} />{m.edited && <small> (upraveno)</small>}</div>}
        {m.images.length > 0 && <div className="ch-images">{m.images.map((i) => <a key={i.url} href={i.url} target="_blank" rel="noopener noreferrer"><img src={i.url} alt={i.name} width={i.w ?? undefined} height={i.h ?? undefined} loading="lazy" /></a>)}</div>}
        {m.files.map((f) => <a key={f.url} className="st-chip" href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a>)}
        {m.embeds.map((e, i) => <div className="ch-embed" key={i}>{e.title && (e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : <strong>{e.title}</strong>)}{e.text && <p>{e.text}</p>}{e.image && <img src={e.image} alt="" loading="lazy" />}</div>)}
        {m.reactions.length > 0 && <div className="ch-reactions">{m.reactions.map((r) => <button key={r.key} type="button" aria-pressed={r.mine} aria-label={`${r.name}, ${r.count}`} onClick={() => onReact(r.key, !r.mine)}>{r.image ? <img src={r.image} alt="" /> : r.name} {r.count}</button>)}</div>}
        {menu && (
          <div className="ch-menu">
            {QUICK.map((q) => <button key={q} type="button" aria-label={`Reagovat ${q}`} onClick={() => { setMenu(false); onReact(q, true); }}>{q}</button>)}
            {m.mine && (sure ? <button type="button" className="st-link" onClick={onDelete}>Opravdu smazat</button> : <button type="button" className="st-link" onClick={() => setSure(true)}>Smazat</button>)}
          </div>
        )}
      </div>
      <div className="ch-actions">
        {canWrite && <button type="button" className="st-icon" aria-label={`Odpovědět: ${m.author.name}`} onClick={onReply}><Icon name="reply" size={18} /></button>}
        <button type="button" className="st-icon" aria-label="Reakce a další" aria-expanded={menu} onClick={() => { setMenu(!menu); setSure(false); }}><Icon name="smile" size={18} /></button>
      </div>
    </li>
  );
}

/** Dlouhou fotku zmenší, aby se vešla do limitu a odeslala se i na mobilních datech. */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= 1_500_000 && ["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
  const bmp = await createImageBitmap(file);
  for (let edge = 2048; ; edge *= 0.75) {
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
    if (b && (b.size < 3_900_000 || edge < 500)) return b;
  }
}

export default function Chat({ channels, ready, admin, invite }: { channels: Channel[] | null; ready: boolean; admin: boolean; invite: string }) {
  const [list, setList] = useState(channels ?? []);
  const [active, setActive] = useState(channels?.[0]?.channel_id ?? null);
  const [settings, setSettings] = useState(false);
  const channel = list.find((c) => c.channel_id === active);
  const refresh = useCallback(async () => {
    const { channels: next } = await api<{ channels: Channel[] }>("/api/studio/discord/channels");
    setList(next);
    setActive((a) => (next.some((c) => c.channel_id === a) ? a : next[0]?.channel_id ?? null));
  }, []);

  return (
    <div className="ch" data-empty={!channel || settings || undefined}>
      <header className="sh-head">
        <h1 className="title">Komunita</h1>
        <div className="st-row">
          {admin && ready && <button type="button" className="st-chip" aria-pressed={settings} onClick={() => setSettings(!settings)}><Icon name="settings" size={18} /> Kanály</button>}
          <a className="st-chip" href={invite} target="_blank" rel="noopener noreferrer">Otevřít Discord</a>
        </div>
      </header>
      {!ready ? <Unconfigured admin={admin} />
        : settings ? <ChannelSettings onChange={refresh} />
        : !channel ? <p className="lede">{channels === null ? "Kanály se teď nepodařilo načíst. Zkus to za chvíli." : admin ? "Zatím tu není žádný kanál. Vyber je tlačítkem Kanály." : "Zatím tu není žádný kanál. Ostatní najdeš na Discordu."}</p>
        : (
          <>
            <nav className="st-pills ch-channels" aria-label="Kanály">{list.map((c) => <button key={c.channel_id} type="button" aria-pressed={c.channel_id === active} onClick={() => setActive(c.channel_id)}># {c.name}</button>)}</nav>
            <Conversation key={channel.channel_id} channel={channel} />
          </>
        )}
    </div>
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
        <li>Vrať se sem a tlačítkem Kanály vyber, co má být v aplikaci.</li>
      </ol>
    </div>
  );
}

type AdminChannel = { id: string; name: string; public: boolean; enabled: boolean; canWrite: boolean };

function ChannelSettings({ onChange }: { onChange: () => Promise<void> }) {
  const [list, setList] = useState<AdminChannel[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ channels: AdminChannel[] }>("/api/studio/discord/admin").then((r) => setList(r.channels), (e: Error) => setError(e.message)); }, []);
  async function put(c: AdminChannel, p: Partial<AdminChannel>) {
    setBusy(c.id);
    setError(null);
    try {
      const n = { ...c, ...p };
      setList((await api<{ channels: AdminChannel[] }>("/api/studio/discord/admin", { method: "PUT", body: { channel: c.id, enabled: n.enabled, canWrite: n.canWrite } })).channels);
      await onChange();
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  return (
    <section className="sh-section">
      <p className="muted">Zapnutý kanál uvidí všichni umělci s přístupem do Ateliéru, i když na Discordu nejsou.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Načítám kanály serveru…</p>}
      <ul className="st-list ch-admin">
        {list?.map((c) => (
          <li key={c.id}>
            <span># {c.name}{!c.public && <small>Na Discordu je soukromý. Zapnutím ho zpřístupníš všem umělcům.</small>}</span>
            <label><input type="checkbox" checked={c.enabled} disabled={busy !== null} onChange={(e) => void put(c, { enabled: e.target.checked })} /> v aplikaci</label>
            <label><input type="checkbox" checked={c.canWrite} disabled={busy !== null || !c.enabled} onChange={(e) => void put(c, { canWrite: e.target.checked })} /> psaní</label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Conversation({ channel }: { channel: Channel }) {
  const id = channel.channel_id;
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const keep = useRef<number | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ messages: ChatMessage[]; more: boolean }>(`/api/studio/discord/messages?channel=${id}`);
    setMessages((old) => {
      if (!old) { setMore(r.more); return r.messages; }
      // Starší načtené zprávy zůstanou; posledních 50 se nahradí, takže zmizí i smazané a přibudou úpravy.
      const first = r.messages[0];
      return first ? [...old.filter((m) => BigInt(m.id) < BigInt(first.id)), ...r.messages] : [];
    });
    setError(null);
  }, [id]);

  useEffect(() => {
    let timer = 0, stop = false, lastTouch = Date.now();
    const touch = () => { lastTouch = Date.now(); };
    const tick = async () => {
      if (document.visibilityState === "visible") await load().catch((e: Error) => { if (!stop) setError(e.message); });
      if (!stop) timer = window.setTimeout(() => void tick(), Date.now() - lastTouch > 120_000 ? IDLE_MS : POLL_MS);
    };
    const wake = () => { if (document.visibilityState === "visible") { touch(); clearTimeout(timer); void tick(); } };
    void tick();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("pointerdown", touch); window.removeEventListener("keydown", touch); };
  }, [load]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null; }
    else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function older() {
    const first = messages?.[0];
    if (!first) return;
    try {
      const r = await api<{ messages: ChatMessage[]; more: boolean }>(`/api/studio/discord/messages?channel=${id}&before=${first.id}`);
      keep.current = scroller.current!.scrollHeight - scroller.current!.scrollTop;
      setMore(r.more);
      setMessages((old) => [...r.messages, ...(old ?? [])]);
    } catch (e) { setError((e as Error).message); }
  }

  async function act(run: () => Promise<unknown>) {
    try { await run(); await load(); } catch (e) { setError((e as Error).message); }
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || (!text.trim() && !image)) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("channel", id);
      form.set("text", text);
      if (reply) form.set("replyTo", reply.id);
      if (image) form.set("image", await shrink(image.file), "obrazek");
      await api("/api/studio/discord/messages", { method: "POST", body: form });
      setText("");
      setReply(null);
      if (image) { URL.revokeObjectURL(image.url); setImage(null); }
      atBottom.current = true;
      await load().catch(() => undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  const attach = (f: File | undefined) => { if (f?.type.startsWith("image/")) { if (image) URL.revokeObjectURL(image.url); setImage({ file: f, url: URL.createObjectURL(f) }); } };
  const key = (d: string) => new Date(d).toDateString();
  return (
    <>
      <div className="ch-scroll" ref={scroller} onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {!messages && !error && <p className="muted">Načítám zprávy…</p>}
        {more && <button type="button" className="st-chip ch-older" onClick={() => void older()}>Starší zprávy</button>}
        {messages?.length === 0 && <p className="muted">Zatím je tu ticho. Napiš první zprávu.</p>}
        <ol aria-label={`Zprávy v kanálu ${channel.name}`}>
          {messages?.map((m, i) => {
            const p = messages[i - 1];
            const newDay = !p || key(p.at) !== key(m.at);
            const grouped = !newDay && !m.reply && p.author.name === m.author.name && p.author.fromStudio === m.author.fromStudio && p.author.avatar === m.author.avatar && Date.parse(m.at) - Date.parse(p.at) < 420_000;
            return [
              newDay && <li key={`d${m.id}`} className="ch-day">{day.format(new Date(m.at))}</li>,
              <Message key={m.id} m={m} grouped={grouped} canWrite={channel.can_write}
                onReply={() => { setReply(m); input.current?.focus(); }}
                onReact={(emoji, on) => void act(() => api("/api/studio/discord/reactions", { method: "PUT", body: { channel: id, message: m.id, emoji, on } }))}
                onDelete={() => void act(() => api(`/api/studio/discord/messages?channel=${id}&id=${m.id}`, { method: "DELETE" }))} />,
            ];
          })}
        </ol>
      </div>
      {error && <p className="field-error ch-error" role="alert">{error}</p>}
      {channel.can_write ? (
        <form className="ch-form" onSubmit={submit}>
          {reply && <p className="ch-replying">Odpověď pro <strong>{reply.author.name}</strong><button type="button" className="st-icon" aria-label="Zrušit odpověď" onClick={() => setReply(null)}><Icon name="close" size={16} /></button></p>}
          {image && <p className="ch-replying"><img src={image.url} alt="Přiložený obrázek" /><button type="button" className="st-icon" aria-label="Odebrat obrázek" onClick={() => { URL.revokeObjectURL(image.url); setImage(null); }}><Icon name="close" size={16} /></button></p>}
          <label className="st-icon st-file" aria-label="Přiložit obrázek"><Icon name="image" /><input type="file" accept="image/*" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <textarea
            ref={input} aria-label={`Zpráva do kanálu ${channel.name}`} rows={1} value={text} maxLength={1700} placeholder={`Napsat do #${channel.name}`}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); attach(f); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void submit(); } }}
          />
          <button type="submit" className="st-icon ch-send" aria-label="Odeslat" disabled={busy || (!text.trim() && !image)}><Icon name="send" /></button>
        </form>
      ) : <p className="st-note">Tenhle kanál je jen ke čtení.</p>}
    </>
  );
}
