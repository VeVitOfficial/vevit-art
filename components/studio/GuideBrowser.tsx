"use client";

import { useState } from "react";
import { Icon } from "./icons";
import { api } from "@/lib/studio/draw/storage";

type Option = { id: string; label: string };
export type GuideCard = {
  id: string; slug: string; title: string; summary: string; topic: string; topicLabel: string; disciplines: string[]; forWhom: string;
  minutes: number; draft: boolean; featured: number | null; text: string; saved: boolean; read: boolean;
};
type TipCard = { id: string; body: string; author: string; topic: string; topicLabel: string; discipline: string; forWhom: string };

/** Hledání bez ohledu na háčky a velikost písmen: „cenik“ najde „Ceník“. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function GuideBrowser({ guides: initial, tips, topics, disciplines }: { guides: GuideCard[]; tips: TipCard[]; topics: Option[]; disciplines: Option[] }) {
  const [guides, setGuides] = useState(initial);
  const [topic, setTopic] = useState<string | null>(null);
  const [field, setField] = useState("");
  const [saved, setSaved] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  const words = plain(q).split(/\s+/).filter(Boolean);
  const hit = (...parts: string[]) => { const t = plain(parts.join(" ")); return words.every((w) => t.includes(w)); };
  const shown = guides
    .filter((g) => (!topic || g.topic === topic) && (!saved || g.saved) && (!field || !g.disciplines.length || g.disciplines.includes(field)) && hit(g.title, g.summary, g.text))
    .sort((a, b) => (a.featured ?? 9) - (b.featured ?? 9));
  const shownTips = saved ? [] : tips.filter((t) => (!topic || t.topic === topic) && (!field || t.discipline === "all" || t.discipline === field) && hit(t.body, t.author));
  const done = guides.filter((g) => g.read && !g.draft).length, total = guides.filter((g) => !g.draft).length;

  async function toggle(g: GuideCard) {
    const flip = (to: boolean) => setGuides((all) => all.map((x) => (x.id === g.id ? { ...x, saved: to } : x)));
    flip(!g.saved);
    setError(null);
    try { await api(`/api/studio/guides/${g.id}`, { method: "PUT", body: { saved: !g.saved } }); } catch (e) { flip(g.saved); setError((e as Error).message); }
  }

  return (
    <>
      <div className="gb-filter">
        <input type="search" className="st-input" aria-label="Hledat v návodech a tipech" placeholder="Hledat v návodech a tipech" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="st-input" aria-label="Obor" value={field} onChange={(e) => setField(e.target.value)}><option value="">Všechny obory</option>{disciplines.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
      </div>
      <div className="st-pills" role="group" aria-label="Téma">
        <button type="button" aria-pressed={!topic && !saved} onClick={() => { setTopic(null); setSaved(false); }}>Vše</button>
        <button type="button" aria-pressed={saved} onClick={() => setSaved(!saved)}>Uložené</button>
        {topics.map((t) => <button key={t.id} type="button" aria-pressed={topic === t.id} onClick={() => setTopic(topic === t.id ? null : t.id)}>{t.label}</button>)}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}

      <section className="sh-section">
        <div className="sh-row"><h2 className="subtitle">Návody</h2>{total > 0 && <span className="muted">přečteno {done} z {total}</span>}</div>
        {shown.length === 0 ? <p className="muted">{guides.length ? "Tomuhle výběru nic neodpovídá." : "Návody se právě chystají."}</p> : (
          <ul className="gb-list">
            {shown.map((g) => (
              <li key={g.id} data-read={g.read || undefined}>
                <a href={`/atelier/zakulisi/${g.slug}`}><strong>{g.title}</strong><span>{g.summary}</span><small>{g.topicLabel}, {g.forWhom.toLowerCase()} · {g.minutes} min{g.read && " · přečteno"}{g.draft && " · koncept"}</small></a>
                <button type="button" className="st-icon" aria-pressed={g.saved} aria-label={g.saved ? `Odebrat z uložených: ${g.title}` : `Uložit na později: ${g.title}`} onClick={() => void toggle(g)}><Icon name="star" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {shownTips.length > 0 && (
        <section className="sh-section">
          <div className="sh-row"><h2 className="subtitle">Tipy od umělců</h2><a className="text-cta" href="#tip">Přidat vlastní</a></div>
          <ul className="zk-tips">{shownTips.map((t) => <li key={t.id}><blockquote>„{t.body}“</blockquote><p className="zk-tip-by"><strong>{t.author}</strong> · {t.forWhom} · {t.topicLabel}</p></li>)}</ul>
        </section>
      )}
    </>
  );
}
