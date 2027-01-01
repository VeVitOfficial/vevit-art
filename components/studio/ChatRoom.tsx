"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";
import { messagesLabel, tokenize, type ChannelKind, type ChatMessage, type Token } from "@/lib/studio/discord-format";
import { api } from "@/lib/studio/draw/storage";

export type ServerEmoji = { key: string; name: string; url: string };
type Room = { id: string; name: string; kind: ChannelKind | "thread"; topic: string | null; canWrite: boolean; open: boolean; parent: { id: string; name: string } | null };
const POLL_MS = 5_000;
const IDLE_MS = 20_000;
const QUICK = ["❤️", "🔥", "👏", "😍", "😂", "🎨", "👀", "✨", "👍", "🙏", "🎉", "😭", "🤔", "💡", "💚", "✅"];
export const KIND_ICON: Record<ChannelKind | "thread", IconName> = { text: "hash", news: "megaphone", voice: "speaker", stage: "speaker", forum: "forum", thread: "thread" };

/** Nabídka emoji: běžné a vlastní emoji serveru. */
function Emojis({ server, label, onPick }: { server: ServerEmoji[]; label: string; onPick: (key: string) => void }) {
  return (
    <div className="ch-emojis" role="group" aria-label={label}>
      {QUICK.map((q) => <button key={q} type="button" aria-label={q} onClick={() => onPick(q)}>{q}</button>)}
      {server.map((e) => <button key={e.key} type="button" aria-label={e.name} title={`:${e.name}:`} onClick={() => onPick(e.key)}><img src={e.url} alt="" loading="lazy" /></button>)}
    </div>
  );
}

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

function Message({ m, grouped, canWrite, emojis, onReply, onReact, onDelete, onThread }: {
  m: ChatMessage; grouped: boolean; canWrite: boolean; emojis: ServerEmoji[]; onThread: (id: string) => void; onReply: () => void; onReact: (key: string, on: boolean) => void; onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  return (
    <li className="ch-msg" data-grouped={grouped || undefined}>
      {grouped ? <time className="ch-hover-time" dateTime={m.at}>{time.format(new Date(m.at))}</time> : (m.author.avatar ? <img className="ch-avatar" src={m.author.avatar} alt="" /> : <span className="ch-avatar" aria-hidden="true">{Array.from(m.author.name)[0]?.toUpperCase()}</span>)}
      <div className="ch-body">
        {m.reply && <p className="ch-reply"><Icon name="reply" size={14} /> <strong>{m.reply.author}</strong> {m.reply.text}</p>}
        {!grouped && <p className="ch-by"><strong>{m.author.name}</strong>{m.author.fromStudio && <span>z Ateliéru</span>}{m.author.bot && <span>BOT</span>}<time dateTime={m.at}>{time.format(new Date(m.at))}</time></p>}
        {m.text && <div className="ch-text"><Text tokens={tokenize(m.text)} />{m.edited && <small> (upraveno)</small>}</div>}
        {m.images.length > 0 && <div className="ch-images">{m.images.map((i) => <a key={i.url} href={i.url} target="_blank" rel="noopener noreferrer"><img src={i.url} alt={i.name} width={i.w ?? undefined} height={i.h ?? undefined} loading="lazy" /></a>)}</div>}
        {m.files.map((f) => <a key={f.url} className="st-chip" href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a>)}
        {m.embeds.map((e, i) => <div className="ch-embed" key={i}>{e.title && (e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : <strong>{e.title}</strong>)}{e.text && <p>{e.text}</p>}{e.image && <img src={e.image} alt="" loading="lazy" />}</div>)}
        {m.reactions.length > 0 && <div className="ch-reactions">{m.reactions.map((r) => <button key={r.key} type="button" aria-pressed={r.mine} aria-label={`${r.name}, ${r.count}`} onClick={() => onReact(r.key, !r.mine)}>{r.image ? <img src={r.image} alt="" /> : r.name} {r.count}</button>)}</div>}
        {m.thread && <button type="button" className="ch-thread" onClick={() => onThread(m.thread!.id)}><Icon name="thread" size={16} /> <strong>{m.thread.name}</strong> {m.thread.count > 0 && <span>{messagesLabel(m.thread.count)}</span>}</button>}
        {menu && (
          <div className="ch-menu">
            <Emojis server={emojis} label="Reagovat" onPick={(k) => { setMenu(false); onReact(k, true); }} />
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

/** Jeden kanál nebo vlákno: hlavička, zprávy a psaní. Číst a psát smí jen to, co povolí server. */
export function Conversation({ id, serverId, emojis, onOpen, onBack, onSeen }: {
  id: string; serverId: string; emojis: ServerEmoji[]; onOpen: (id: string) => void; onBack: () => void; onSeen: (id: string, last: string) => void;
}) {
  const [room, setRoom] = useState<Room | null>(null);
  const [picker, setPicker] = useState(false);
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
  const loading = useRef(false);
  const keep = useRef<number | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ room: Room; messages: ChatMessage[]; more: boolean }>(`/api/studio/discord/messages?channel=${id}`);
    setRoom(r.room);
    const last = r.messages.at(-1);
    if (last) onSeen(id, last.id);
    setMessages((old) => {
      if (!old) { setMore(r.more); return r.messages; }
      // Starší načtené zprávy zůstanou; posledních 50 se nahradí, takže zmizí i smazané a přibudou úpravy.
      const first = r.messages[0];
      return first ? [...old.filter((m) => BigInt(m.id) < BigInt(first.id)), ...r.messages] : [];
    });
    setError(null);
  }, [id, onSeen]);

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
    if (!first || loading.current) return;
    loading.current = true;
    try {
      const r = await api<{ messages: ChatMessage[]; more: boolean }>(`/api/studio/discord/messages?channel=${id}&before=${first.id}`);
      keep.current = scroller.current!.scrollHeight - scroller.current!.scrollTop;
      setMore(r.more);
      setMessages((old) => [...r.messages, ...(old ?? [])]);
    } catch (e) { setMore(false); setError((e as Error).message); } finally { loading.current = false; }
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
  function insert(k: string) {
    const el = input.current!, v = k.includes(":") ? `<:${k}>` : k, at = el.selectionStart;
    setText(text.slice(0, at) + v + text.slice(el.selectionEnd));
    setPicker(false);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + v.length, at + v.length); });
  }
  const key = (d: string) => new Date(d).toDateString();
  const voice = room?.kind === "voice" || room?.kind === "stage";
  return (
    <section className="ch-room" aria-label={room?.name}>
      <header className="ch-top">
        <button type="button" className="st-icon ch-back" aria-label="Zpět na kanály" onClick={onBack}><Icon name="back" /></button>
        {room && <Icon name={KIND_ICON[room.kind]} size={20} />}
        <div>
          {room?.parent && <button type="button" className="ch-parent" onClick={() => onOpen(room.parent!.id)}>{room.parent.name} ›</button>}
          <h2>{room?.name ?? "…"}</h2>
          {room?.topic && <p title={room.topic}>{room.topic}</p>}
        </div>
        {voice && <a className="st-chip" href={`https://discord.com/channels/${serverId}/${id}`} target="_blank" rel="noopener noreferrer">Připojit se hlasem</a>}
      </header>
      {room && !room.open && <p className="ch-private"><Icon name="lock" size={16} /> Vidí ho jen správa. Umělcům ho ukážeš v nastavení kanálů.</p>}
      <div className="ch-scroll" ref={scroller} onScroll={(e) => { const el = e.currentTarget; if (more && !loading.current && el.scrollTop < 120) void older(); atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {!messages && !error && <p className="muted ch-quiet">Načítám zprávy…</p>}
        {more && <button type="button" className="st-chip ch-older" onClick={() => void older()}>Starší zprávy</button>}
        {messages?.length === 0 && <p className="muted ch-quiet">{room?.canWrite ? "Zatím je tu ticho. Napiš první zprávu." : "Zatím tu žádná zpráva není."}</p>}
        <ol aria-label={`Zprávy: ${room?.name ?? ""}`}>
          {messages?.map((m, i) => {
            const p = messages[i - 1];
            const newDay = !p || key(p.at) !== key(m.at);
            const grouped = !newDay && !m.reply && p.author.name === m.author.name && p.author.fromStudio === m.author.fromStudio && p.author.avatar === m.author.avatar && Date.parse(m.at) - Date.parse(p.at) < 420_000;
            return [
              newDay && <li key={`d${m.id}`} className="ch-day"><span>{day.format(new Date(m.at))}</span></li>,
              <Message key={m.id} m={m} grouped={grouped} canWrite={room?.canWrite ?? false} emojis={emojis} onThread={onOpen}
                onReply={() => { setReply(m); input.current?.focus(); }}
                onReact={(emoji, on) => void act(() => api("/api/studio/discord/reactions", { method: "PUT", body: { channel: id, message: m.id, emoji, on } }))}
                onDelete={() => void act(() => api(`/api/studio/discord/messages?channel=${id}&id=${m.id}`, { method: "DELETE" }))} />,
            ];
          })}
        </ol>
      </div>
      {error && <p className="field-error ch-error" role="alert">{error}</p>}
      {!room ? null : room.canWrite ? (
        <form className="ch-form" onSubmit={submit}>
          {reply && <p className="ch-replying">Odpověď pro <strong>{reply.author.name}</strong><button type="button" className="st-icon" aria-label="Zrušit odpověď" onClick={() => setReply(null)}><Icon name="close" size={16} /></button></p>}
          {image && <p className="ch-replying"><img src={image.url} alt="Přiložený obrázek" /><button type="button" className="st-icon" aria-label="Odebrat obrázek" onClick={() => { URL.revokeObjectURL(image.url); setImage(null); }}><Icon name="close" size={16} /></button></p>}
          {picker && <Emojis server={emojis} label="Vložit emoji" onPick={insert} />}
          <label className="st-icon st-file" aria-label="Přiložit obrázek"><Icon name="plus" /><input type="file" accept="image/*" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <textarea
            ref={input} aria-label={`Zpráva: ${room.name}`} rows={1} value={text} maxLength={1700} placeholder={`Napsat do ${room.kind === "text" || room.kind === "news" ? "#" : ""}${room.name}`}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); attach(f); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void submit(); } }}
          />
          <button type="button" className="st-icon" aria-label="Emoji" aria-expanded={picker} onClick={() => setPicker(!picker)}><Icon name="smile" /></button>
          <button type="submit" className="st-icon ch-send" aria-label="Odeslat" disabled={busy || (!text.trim() && !image)}><Icon name="send" /></button>
        </form>
      ) : <p className="st-note ch-readonly">Sem se z aplikace psát nedá, kanál je jen ke čtení.</p>}
    </section>
  );
}
