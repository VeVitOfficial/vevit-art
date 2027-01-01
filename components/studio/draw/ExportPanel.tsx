"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/studio/icons";
import type { Doc } from "@/lib/studio/draw/doc";
import { canRecord, deliver, exportBox, exportJpeg, exportPng, exportPsd, exportSvg, fileName, recordTimelapse } from "@/lib/studio/draw/export";
import type { ChannelGroup } from "@/lib/studio/discord-format";
import { api } from "@/lib/studio/draw/storage";
import { Pills, Toggle } from "./panels";

type Format = "png" | "svg" | "psd";
const FORMATS: readonly (readonly [Format, string])[] = [["png", "PNG"], ["psd", "PSD s vrstvami"], ["svg", "SVG"]];
const SCALES: readonly (readonly ["1" | "2" | "4", string])[] = [["1", "1×"], ["2", "2×"], ["4", "4×"]];
const PENDING = "vv-studio-to-portfolio";
type Channel = { id: string; name: string };

export default function ExportPanel({ doc, artist, canGallery }: { doc: Doc; artist: string; canGallery: boolean }) {
  const [format, setFormat] = useState<Format>("png");
  const [scale, setScale] = useState<"1" | "2" | "4">("2");
  const [transparent, setTransparent] = useState(false);
  const [mark, setMark] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [channel, setChannel] = useState("");
  const [text, setText] = useState("");
  const [shareMark, setShareMark] = useState(true);
  const abort = useRef<AbortController | null>(null);
  const box = exportBox(doc);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    api<{ groups: ChannelGroup[] }>("/api/studio/discord/channels").then(
      ({ groups }) => { const w = groups.flatMap((g) => g.channels).filter((c) => c.open && c.canWrite && (c.kind === "text" || c.kind === "news")); setChannels(w); setChannel(w[0]?.id ?? ""); },
      () => setChannels([]),
    );
  }, []);

  async function run(label: string, job: () => Promise<string | void>) {
    setBusy(label);
    setMessage(null);
    try {
      const done = await job();
      if (done) setMessage({ ok: true, text: done });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMessage({ ok: false, text: e instanceof Error ? e.message : "Nepovedlo se to." });
    } finally {
      setBusy(null);
    }
  }

  if (!box) return <p>Plátno je zatím prázdné. Jakmile něco nakreslíš, půjde to odsud uložit i sdílet.</p>;

  const save = () => run("Připravuji soubor…", async () => {
    const blob = format === "png" ? await exportPng(doc, box, { scale: Number(scale), transparent, artist, watermark: mark })
      : format === "psd" ? await exportPsd(doc, box, Number(scale)) : exportSvg(doc, box, transparent);
    await deliver(blob, fileName(doc.title, format));
  });

  const share = () => run("Posílám na Discord…", async () => {
    const form = new FormData();
    form.set("channel", channel);
    form.set("text", text);
    form.set("image", await exportJpeg(doc, box, { edge: 2048, maxBytes: 3_900_000, watermark: shareMark ? `© ${artist} · vevit.art` : undefined }), "kresba.jpg");
    await api("/api/studio/discord/messages", { method: "POST", body: form });
    setText("");
    return "Kresba je na Discordu.";
  });

  const toPortfolio = () => run("Nahrávám do portfolia…", async () => {
    // Bez vodoznaku: ten přidá server podle nastavení portfolia.
    const image = await exportJpeg(doc, box, { edge: 2400, maxBytes: 9_500_000 });
    const up = await api<{ url: string; path: string }>("/api/studio/portfolio/upload", { method: "POST", body: { type: "image/jpeg", size: image.size } });
    const put = await fetch(up.url, { method: "PUT", body: image, headers: { "Content-Type": "image/jpeg" } });
    if (!put.ok) throw new Error("Kresbu se nepodařilo nahrát.");
    const r = await api<{ path: string; width: number; height: number; url: string }>("/api/studio/portfolio/process", { method: "POST", body: { path: up.path } });
    sessionStorage.setItem(PENDING, JSON.stringify({ ...r, alt: doc.title }));
    location.href = "/atelier/portfolio#gallery";
  });

  const film = () => run("Nahrávám video…", async () => {
    abort.current = new AbortController();
    const seconds = Math.min(30, Math.max(6, doc.items.length / 12));
    const { blob, ext } = await recordTimelapse(doc, { seconds, signal: abort.current.signal, progress: (p) => setBusy(`Nahrávám video… ${Math.round(p * 100)} %`) });
    await deliver(blob, fileName(`${doc.title} postup`, ext));
  });

  return (
    <>
      <h3>Uložit soubor</h3>
      <Pills label="Formát" options={FORMATS} value={format} onChange={setFormat} />
      {format !== "svg" && <Pills label="Zvětšení" options={SCALES} value={scale} onChange={setScale} />}
      {format !== "psd" && <Toggle label="Průhledné pozadí" checked={transparent} onChange={setTransparent} />}
      {format === "png" && <Toggle label="Vodoznak" hint={`© ${artist} · vevit.art`} checked={mark} onChange={setMark} />}
      <p className="st-note">{{ png: "Do souboru se zapíše autor a zákaz použití pro trénování AI.", psd: "Otevře se ve Photoshopu, Procreate, Clip Studiu i Kritě.", svg: "Vektor pro tisk v jakékoli velikosti. Zrno tužky se převede na hladký tvar." }[format]}</p>
      <button type="button" className="st-btn" disabled={busy !== null} onClick={save}>Uložit {format.toUpperCase()}</button>

      <h3>Ukázat na Discordu</h3>
      {channels === null ? <p className="st-note">Načítám kanály…</p> : channels.length === 0 ? <p className="st-note">Žádný kanál teď není k dispozici.</p> : (
        <>
          <label className="st-field">Kanál
            <select className="st-input" value={channel} onChange={(e) => setChannel(e.target.value)}>{channels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}</select>
          </label>
          <label className="st-field">Vzkaz k obrázku
            <input className="st-input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Třeba: co říkáte na světlo?" />
          </label>
          <Toggle label="S vodoznakem" checked={shareMark} onChange={setShareMark} />
          <button type="button" className="st-btn" disabled={busy !== null} onClick={share}><Icon name="send" size={18} /> Poslat</button>
        </>
      )}

      {canGallery && (
        <>
          <h3>Do portfolia</h3>
          <p className="st-note">Kresba se připraví do tvé galerie. Popis doplníš a zveřejníš až na další obrazovce.</p>
          <button type="button" className="st-btn st-btn--ghost" disabled={busy !== null} onClick={toPortfolio}><Icon name="portfolio" size={18} /> Přidat do galerie</button>
        </>
      )}

      {canRecord() && (
        <>
          <h3>Video postupu</h3>
          <p className="st-note">Kresba vznikne znovu tah po tahu, rovnou na Reels nebo TikTok. Nahrávat během kreslení nebylo potřeba.</p>
          <button type="button" className="st-btn st-btn--ghost" disabled={busy !== null} onClick={film}>Vytvořit video</button>
        </>
      )}
      <p className="status" role="status" data-state={message ? (message.ok ? "ok" : "error") : undefined}>{busy ?? message?.text}</p>
    </>
  );
}
