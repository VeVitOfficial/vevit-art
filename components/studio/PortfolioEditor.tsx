"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import {
  DESIGN_FIELDS, LIMITS, PLATFORMS,
  type DesignKey, type FieldKey, type Platform, type PortfolioContent, type PortfolioImage,
} from "@/lib/portfolio/content";
import { ApiError } from "@/lib/studio/draw/storage";

type Props = { nick: string; design: DesignKey; initial: PortfolioContent; updatedAt: string; previews: Record<string, string> };
type Fail = { field: string; message: string } | null;
const PENDING = "vv-studio-to-portfolio";

const TEXTS: Partial<Record<FieldKey, { label: string; max: number; long?: boolean; hint?: string }>> = {
  name: { label: "Jméno", max: LIMITS.name }, tagline: { label: "Čím jsi", max: LIMITS.tagline, hint: "Krátký štítek v úvodu, třeba Ilustrátorka." },
  intro: { label: "Úvodní text", max: LIMITS.intro, long: true }, aboutHeading: { label: "Nadpis O mně", max: LIMITS.heading },
  aboutText: { label: "Text O mně", max: LIMITS.aboutText, long: true, hint: "Odstavce odděl prázdným řádkem." }, aboutHighlight: { label: "Zvýrazněná věta", max: LIMITS.aboutHighlight },
  inspirations: { label: "Inspirace", max: LIMITS.inspirations }, experiencesHeading: { label: "Nadpis zkušeností", max: LIMITS.heading },
  contactHeading: { label: "Nadpis kontaktu", max: LIMITS.heading }, contactText: { label: "Text u kontaktu", max: LIMITS.contactText, long: true },
  contactInstagram: { label: "Instagram pro zprávy", max: LIMITS.url, hint: "Celý odkaz včetně https://" },
};
const IMAGES: Partial<Record<FieldKey, string>> = { heroImage: "Úvodní fotka", aboutImage: "Portrét", bandImage: "Fotka přes celou šířku" };

async function send<T>(url: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) throw new ApiError("Chybí připojení k internetu.", 0);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; field?: string };
  if (!res.ok) throw Object.assign(new ApiError(data.error ?? "Nepovedlo se to. Zkus to prosím znovu.", res.status), { field: data.field });
  return data;
}

async function upload(file: File): Promise<{ path: string; width: number; height: number; url: string }> {
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name}: obrázek má přes 10 MB.`);
  const up = await send<{ url: string; path: string }>("/api/studio/portfolio/upload", "POST", { type: file.type, size: file.size });
  const put = await fetch(up.url, { method: "PUT", body: file, headers: { "Content-Type": file.type } }).catch(() => null);
  if (!put?.ok) throw new Error(`${file.name}: nahrání se přerušilo.`);
  return send("/api/studio/portfolio/process", "POST", { path: up.path });
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const move = <T,>(list: T[], i: number, by: number): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

function Order({ what, index, count, onMove, onRemove }: { what: string; index: number; count: number; onMove: (by: number) => void; onRemove: () => void }) {
  return (
    <div className="pe-order">
      <button type="button" className="st-icon" aria-label={`Posunout ${what} dopředu`} disabled={index === 0} onClick={() => onMove(-1)}><Icon name="up" size={18} /></button>
      <button type="button" className="st-icon" aria-label={`Posunout ${what} dozadu`} disabled={index === count - 1} onClick={() => onMove(1)}><Icon name="down" size={18} /></button>
      <button type="button" className="st-icon" aria-label={`Odebrat ${what}`} onClick={onRemove}><Icon name="trash" size={18} /></button>
    </div>
  );
}

export default function PortfolioEditor({ nick, design, initial, updatedAt, previews }: Props) {
  const [c, setC] = useState(initial);
  const [base, setBase] = useState(updatedAt);
  const [urls, setUrls] = useState(previews);
  const [busy, setBusy] = useState<string | null>(null);
  const [fail, setFail] = useState<Fail>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const has = (f: FieldKey) => DESIGN_FIELDS[design].includes(f);
  const set = (p: Partial<PortfolioContent>) => { setC((old) => ({ ...old, ...p })); setDirty(true); setMessage(null); };
  const err = (field: string) => (fail?.field === field ? <span className="field-error" id={`e-${field}`}>{fail.message}</span> : null);
  const invalid = (field: string) => (fail?.field === field ? { "aria-invalid": true as const, "aria-describedby": `e-${field}` } : {});

  // Kresba poslaná z plátna čeká na popis a uložení.
  useEffect(() => {
    const raw = sessionStorage.getItem(PENDING);
    if (!raw) return;
    sessionStorage.removeItem(PENDING);
    const { url, ...image } = JSON.parse(raw) as PortfolioImage & { url: string };
    if (!image.path?.startsWith(`${nick}/`)) return;
    setUrls((u) => ({ ...u, [image.path]: url }));
    setC((old) => ({ ...old, gallery: [image, ...old.gallery] }));
    setDirty(true);
    setMessage({ ok: true, text: "Kresba je první v galerii. Doplň popis a ulož portfolio, teprve pak bude na webu." });
  }, [nick]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => { if (fail) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [fail]);

  async function addImages(files: FileList | null, place: (i: PortfolioImage) => void) {
    setMessage(null);
    const list = [...(files ?? [])];
    for (const [i, f] of list.entries()) {
      setBusy(`Nahrávám ${list.length > 1 ? `${i + 1} z ${list.length}` : "obrázek"}…`);
      try {
        const { url, ...r } = await upload(f);
        setUrls((u) => ({ ...u, [r.path]: url }));
        place({ ...r, alt: "" });
      } catch (e) {
        setMessage({ ok: false, text: (e as Error).message });
        break;
      }
    }
    setBusy(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("Ukládám…");
    setFail(null);
    setMessage(null);
    try {
      const r = await send<{ updatedAt: string }>("/api/studio/portfolio", "PUT", { content: c, basedOn: base });
      setBase(r.updatedAt);
      setDirty(false);
      setMessage({ ok: true, text: "Uloženo, na webu je to hned." });
    } catch (e) {
      const field = (e as { field?: string }).field;
      if (field) setFail({ field, message: (e as Error).message });
      setMessage({ ok: false, text: field ? "Zkontroluj označené pole." : (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const textField = (f: FieldKey) => {
    const t = TEXTS[f];
    if (!t || !has(f)) return null;
    const value = (c[f] as string | undefined) ?? "", left = t.max - Array.from(value).length;
    const props = { id: `p-${f}`, value, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [f]: e.target.value }), ...invalid(f) };
    return (
      <div className="field" key={f}>
        <label htmlFor={props.id}>{t.label}</label>
        {t.long ? <textarea {...props} rows={5} /> : <input {...props} required={f === "name"} />}
        {(t.hint || left < 40) && <span className="field-hint">{t.hint} {left < 40 && (left >= 0 ? `Zbývá ${left} znaků.` : `O ${-left} znaků víc, než se vejde.`)}</span>}
        {err(f)}
      </div>
    );
  };

  const alt = (i: PortfolioImage, field: string, onAlt: (alt: string) => void) => (
    <div className="field">
      <label htmlFor={`p-${field}`}>Popis obrázku</label>
      <input id={`p-${field}`} value={i.alt} maxLength={LIMITS.alt} placeholder="Co na obrázku je" onChange={(e) => onAlt(e.target.value)} {...invalid(`${field}.alt`)} />
      {err(`${field}.alt`)}
    </div>
  );

  const single = (f: "heroImage" | "aboutImage" | "bandImage") => {
    if (!has(f)) return null;
    const i = c[f];
    return (
      <div className="pe-single" key={f}>
        <h3>{IMAGES[f]}</h3>
        {i && <img src={urls[i.path]} alt={i.alt} width={i.width} height={i.height} draggable={false} />}
        {i && alt(i, f, (v) => set({ [f]: { ...i, alt: v } }))}
        <div className="st-row">
          <label className="st-chip st-file"><Icon name="image" size={18} /> {i ? "Vyměnit" : "Nahrát"}<input type="file" accept={ACCEPT} disabled={busy !== null} onChange={(e) => { void addImages(e.target.files, (n) => set({ [f]: { ...n, alt: i?.alt ?? "" } })); e.target.value = ""; }} /></label>
          {i && <button type="button" className="st-chip" onClick={() => set({ [f]: undefined })}>Odebrat</button>}
        </div>
        {err(f)}
      </div>
    );
  };

  return (
    <form ref={form} className="pe" onSubmit={save} noValidate>
      <header className="sh-head"><h1 className="title">Portfolio</h1><a className="text-cta" href={`/portfolios/${nick}`} target="_blank" rel="noopener">Zobrazit na webu</a></header>

      <section className="sh-section"><h2 className="subtitle">Úvod</h2>{(["name", "tagline", "intro"] as const).map(textField)}{single("heroImage")}</section>

      {has("gallery") && (
        <section className="sh-section" id="gallery">
          <div className="sh-row"><h2 className="subtitle">Galerie</h2><span className="muted">{c.gallery.length} z {LIMITS.gallery}</span></div>
          <label className="pe-drop st-file"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); void addImages(e.dataTransfer.files, (n) => setC((old) => ({ ...old, gallery: [n, ...old.gallery] }))); setDirty(true); }}>
            <Icon name="plus" size={26} /><strong>Nahrát výtvory</strong><span>JPG, PNG nebo WEBP do 10 MB, klidně víc najednou. Zmenšíme je a opatříme ochranou proti AI.</span>
            <input type="file" accept={ACCEPT} multiple disabled={busy !== null || c.gallery.length >= LIMITS.gallery} onChange={(e) => { void addImages(e.target.files, (n) => { setC((old) => ({ ...old, gallery: [n, ...old.gallery] })); setDirty(true); }); e.target.value = ""; }} />
          </label>
          <ul className="pe-gallery">
            {c.gallery.map((g, i) => (
              <li key={g.path}>
                <img src={urls[g.path]} alt={g.alt} width={g.width} height={g.height} loading="lazy" draggable={false} />
                {alt(g, `gallery.${i}`, (v) => set({ gallery: c.gallery.map((x, k) => (k === i ? { ...x, alt: v } : x)) }))}
                <Order what="obrázek" index={i} count={c.gallery.length} onMove={(by) => set({ gallery: move(c.gallery, i, by) })} onRemove={() => set({ gallery: c.gallery.filter((_, k) => k !== i) })} />
              </li>
            ))}
          </ul>
          {err("gallery")}
        </section>
      )}

      {has("release") && (
        <section className="sh-section">
          <h2 className="subtitle">Písnička</h2>
          {c.release ? (
            <>
              {([["title", "Název", LIMITS.releaseTitle], ["label", "Štítek", LIMITS.releaseLabel], ["spotifyUrl", "Odkaz na skladbu ve Spotify", LIMITS.url]] as const).map(([k, label, max]) => (
                <div className="field" key={k}><label htmlFor={`p-release-${k}`}>{label}</label><input id={`p-release-${k}`} maxLength={max} value={c.release![k] ?? ""} onChange={(e) => set({ release: { ...c.release!, [k]: e.target.value } })} {...invalid(`release.${k}`)} />{err(`release.${k}`)}</div>
              ))}
              {c.release.previous && (["title", "url"] as const).map((k) => (
                <div className="field" key={k}><label htmlFor={`p-prev-${k}`}>{k === "title" ? "Předchozí skladba" : "Odkaz na předchozí skladbu"}</label><input id={`p-prev-${k}`} value={c.release!.previous![k]} onChange={(e) => set({ release: { ...c.release!, previous: { ...c.release!.previous!, [k]: e.target.value } } })} {...invalid(`release.previous.${k}`)} />{err(`release.previous.${k}`)}</div>
              ))}
              <div className="st-row">
                <button type="button" className="st-chip" onClick={() => set({ release: { ...c.release!, previous: c.release!.previous ? undefined : { title: "", url: "" } } })}>{c.release.previous ? "Odebrat předchozí skladbu" : "Přidat předchozí skladbu"}</button>
                <button type="button" className="st-chip" onClick={() => set({ release: undefined })}>Odebrat písničku</button>
              </div>
            </>
          ) : <button type="button" className="st-chip" onClick={() => set({ release: { title: "", spotifyUrl: "" } })}><Icon name="plus" size={18} /> Přidat písničku</button>}
        </section>
      )}

      <section className="sh-section"><h2 className="subtitle">O mně</h2>{(["aboutHeading", "aboutText", "aboutHighlight", "inspirations"] as const).map(textField)}{single("aboutImage")}{single("bandImage")}</section>

      <section className="sh-section">
        <h2 className="subtitle">Zkušenosti</h2>
        {textField("experiencesHeading")}
        {c.experiences.map((x, i) => {
          const edit = (p: Partial<typeof x>) => set({ experiences: c.experiences.map((y, k) => (k === i ? { ...y, ...p } : y)) });
          return (
            <div className="pe-item" key={i}>
              <div className="field"><label htmlFor={`p-x${i}-t`}>Co to bylo</label><input id={`p-x${i}-t`} maxLength={LIMITS.expTitle} value={x.title} onChange={(e) => edit({ title: e.target.value })} {...invalid(`experiences.${i}.title`)} />{err(`experiences.${i}.title`)}</div>
              <div className="field"><label htmlFor={`p-x${i}-d`}>Podrobnosti</label><textarea id={`p-x${i}-d`} rows={3} maxLength={LIMITS.expText} value={x.text ?? ""} onChange={(e) => edit({ text: e.target.value })} {...invalid(`experiences.${i}.text`)} />{err(`experiences.${i}.text`)}</div>
              <Order what="zkušenost" index={i} count={c.experiences.length} onMove={(by) => set({ experiences: move(c.experiences, i, by) })} onRemove={() => set({ experiences: c.experiences.filter((_, k) => k !== i) })} />
            </div>
          );
        })}
        {c.experiences.length < LIMITS.experiences && <button type="button" className="st-chip" onClick={() => set({ experiences: [...c.experiences, { title: "" }] })}><Icon name="plus" size={18} /> Přidat zkušenost</button>}
      </section>

      <section className="sh-section">
        <h2 className="subtitle">Odkazy a kontakt</h2>
        {c.links.map((l, i) => {
          const edit = (p: Partial<typeof l>) => set({ links: c.links.map((y, k) => (k === i ? { ...y, ...p } : y)) });
          return (
            <div className="pe-item pe-link" key={i}>
              <div className="field"><label htmlFor={`p-l${i}-p`}>Kde</label><select id={`p-l${i}-p`} value={l.platform} onChange={(e) => edit({ platform: e.target.value as Platform })}>{Object.entries(PLATFORMS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select></div>
              <div className="field"><label htmlFor={`p-l${i}-u`}>Odkaz</label><input id={`p-l${i}-u`} type="url" inputMode="url" value={l.url} placeholder="https://" onChange={(e) => edit({ url: e.target.value })} {...invalid(`links.${i}.url`)} />{err(`links.${i}.url`)}</div>
              <Order what="odkaz" index={i} count={c.links.length} onMove={(by) => set({ links: move(c.links, i, by) })} onRemove={() => set({ links: c.links.filter((_, k) => k !== i) })} />
            </div>
          );
        })}
        {c.links.length < LIMITS.links && <button type="button" className="st-chip" onClick={() => set({ links: [...c.links, { platform: "instagram", url: "" }] })}><Icon name="plus" size={18} /> Přidat odkaz</button>}
        {(["contactHeading", "contactText", "contactInstagram"] as const).map(textField)}
      </section>

      <div className="pe-save">
        <p className="status" role="status" data-state={message ? (message.ok ? "ok" : "error") : undefined}>{busy ?? message?.text ?? (dirty ? "Máš neuložené změny." : "")}</p>
        <button className="st-btn" type="submit" disabled={busy !== null || !dirty}>Uložit portfolio</button>
      </div>
    </form>
  );
}
