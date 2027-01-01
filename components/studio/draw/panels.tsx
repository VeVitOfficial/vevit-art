"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/studio/icons";
import { CVD, type CvdId } from "@/lib/studio/color";
import { BLENDS, MAX_LAYERS, type Blend, type Doc } from "@/lib/studio/draw/doc";
import type { Engine, EraserMode, PenButton } from "@/lib/studio/draw/engine";
import type { GuideKind, Symmetry } from "@/lib/studio/draw/geometry";
import { listVersions, openVersion } from "@/lib/studio/draw/storage";
import { TOOLS, sizeToSlider, sliderToSize } from "./ToolWheel";

export function Range({ label, value, text, onChange, min = 0, max = 1, step = 0.01 }: {
  label: string; value: number; text: string; onChange: (v: number) => void; min?: number; max?: number; step?: number;
}) {
  return (
    <label className="st-range">
      <span>{label}<output>{text}</output></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="st-toggle">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Pills<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="st-pills" role="group" aria-label={label}>
      {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
    </div>
  );
}

const percent = (v: number) => `${Math.round(v * 100)} %`;

// ---------- Nástroj ----------
const TOOL_NOTES: Partial<Record<Engine["tool"], string>> = {
  pen: "Čistá linka. Tlak mění tloušťku.", pencil: "Má zrno papíru. Když ji položíš na bok, stínuje široce.",
  ink: "Od vlasové linky po plný tah. Hodí se na konturování.", marker: "Průsvitný fix, překryvy tmavnou.",
  water: "Průsvitná plocha se zrnem pigmentu.", air: "Měkký okraj na přechody a atmosféru.",
  fill: "Obtáhni tvar a vyplní se barvou.", select: "Zakroužkuj tahy, nebo na jeden ťukni. Pak je přesuneš, zvětšíš, otočíš nebo přebarvíš.",
  nudge: "Dotlač čáru na místo, bez překreslování.",
};
const ERASERS: readonly (readonly [EraserMode, string])[] = [["soft", "Gumovat"], ["slice", "Řezat čáry"], ["stroke", "Celé tahy"]];

export function ToolPanel({ engine }: { engine: Engine }) {
  const t = engine.tool, s = engine.settings.tools[t];
  return (
    <>
      <p className="st-note">{t === "eraser" ? { soft: "Maže jako na papíře, jen v aktuální vrstvě.", slice: "Čáru rozřízne. Zbylé kusy zůstanou samostatné a jde s nimi hýbat.", stroke: "Dotkni se tahu a zmizí celý." }[engine.settings.eraser] : TOOL_NOTES[t]}</p>
      {t === "eraser" && <Pills label="Druh gumy" options={ERASERS} value={engine.settings.eraser} onChange={(eraser) => engine.setSettings({ eraser })} />}
      {t !== "select" && t !== "fill" && <Range label="Velikost" value={sizeToSlider(s.size)} step={0.005} text={`${s.size}`.replace(".", ",")} onChange={(v) => engine.setToolSetting(t, { size: sliderToSize(v) })} />}
      {t !== "select" && t !== "nudge" && <Range label="Krytí" min={0.05} value={s.opacity} text={percent(s.opacity)} onChange={(opacity) => engine.setToolSetting(t, { opacity })} />}
      {t !== "select" && t !== "nudge" && <Range label="Vyhlazení ruky" value={s.smooth} text={percent(s.smooth)} onChange={(smooth) => engine.setToolSetting(t, { smooth })} />}
    </>
  );
}

// ---------- Vrstvy ----------
export function LayersPanel({ engine }: { engine: Engine }) {
  const { layers, items } = engine.doc;
  const active = engine.layer;
  const [name, setName] = useState(active.name);
  const [opacity, setOpacity] = useState(active.opacity);
  useEffect(() => { setName(active.name); setOpacity(active.opacity); }, [active.id, active.name, active.opacity]);
  const count = (id: string) => items.reduce((n, i) => n + (i.l === id ? 1 : 0), 0);
  const commitOpacity = () => { if (opacity !== active.opacity) engine.updateLayer(active.id, { opacity }); };
  return (
    <>
      <ul className="ly">
        {[...layers].reverse().map((l) => (
          <li key={l.id} data-active={l.id === active.id || undefined}>
            <button type="button" className="ly-name" aria-pressed={l.id === active.id} onClick={() => engine.setLayer(l.id)}>
              {l.name}<small>{count(l.id)} {l.opacity < 1 && `· ${percent(l.opacity)}`}</small>
            </button>
            <button type="button" className="st-icon" aria-label={l.locked ? `Odemknout ${l.name}` : `Zamknout ${l.name}`} aria-pressed={l.locked} onClick={() => engine.updateLayer(l.id, { locked: !l.locked })}><Icon name={l.locked ? "lock" : "unlock"} size={18} /></button>
            <button type="button" className="st-icon" aria-label={l.visible ? `Skrýt ${l.name}` : `Ukázat ${l.name}`} aria-pressed={!l.visible} onClick={() => engine.updateLayer(l.id, { visible: !l.visible })}><Icon name={l.visible ? "eye" : "eyeoff"} size={18} /></button>
          </li>
        ))}
        <li className="ly-paper">
          <label>Papír<input type="color" value={engine.doc.bg} onChange={(e) => engine.patch({ bg: e.target.value })} /></label>
        </li>
      </ul>
      <div className="st-row">
        <button type="button" className="st-chip" disabled={layers.length >= MAX_LAYERS} onClick={() => engine.addLayer()}><Icon name="plus" size={18} /> Nová</button>
        <button type="button" className="st-icon" aria-label="Posunout vrstvu výš" disabled={layers.at(-1) === active} onClick={() => engine.moveLayer(active.id, 1)}><Icon name="up" size={18} /></button>
        <button type="button" className="st-icon" aria-label="Posunout vrstvu níž" disabled={layers[0] === active} onClick={() => engine.moveLayer(active.id, -1)}><Icon name="down" size={18} /></button>
        <button type="button" className="st-icon" aria-label="Zkopírovat vrstvu" disabled={layers.length >= MAX_LAYERS} onClick={() => engine.duplicateLayer(active.id)}><Icon name="copy" size={18} /></button>
        <button type="button" className="st-icon" aria-label="Smazat vrstvu" disabled={layers.length < 2} onClick={() => engine.removeLayer(active.id)}><Icon name="trash" size={18} /></button>
      </div>
      <label className="st-field">Název vrstvy
        <input className="st-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => { const n = name.trim(); if (n && n !== active.name) engine.updateLayer(active.id, { name: n }); else setName(active.name); }} />
      </label>
      <label className="st-range" onPointerUp={commitOpacity} onKeyUp={commitOpacity} onBlur={commitOpacity}>
        <span>Krytí vrstvy<output>{percent(opacity)}</output></span>
        <input type="range" min={0} max={1} step={0.01} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
      </label>
      <label className="st-field">Prolnutí
        <select className="st-input" value={active.blend} onChange={(e) => engine.updateLayer(active.id, { blend: e.target.value as Blend })}>
          {BLENDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </>
  );
}

// ---------- Vodítka ----------
const GUIDES: readonly (readonly [GuideKind, string])[] = [["none", "Žádná"], ["grid", "Mřížka"], ["iso", "Izometrie"], ["persp1", "1 úběžník"], ["persp2", "2 úběžníky"], ["persp3", "3 úběžníky"]];
const SYMMETRIES: readonly (readonly [Symmetry["kind"], string])[] = [["none", "Žádná"], ["vertical", "Svislá"], ["horizontal", "Vodorovná"], ["radial", "Paprsky"]];

export function GuidesPanel({ engine }: { engine: Engine }) {
  const { guide, symmetry } = engine.doc;
  return (
    <>
      <h3>Perspektiva a mřížka</h3>
      <Pills label="Vodítka" options={GUIDES} value={guide.kind} onChange={(k) => engine.setGuide(k)} />
      {guide.kind !== "none" && <Toggle label="Přichytávat čáry" hint="Tah se srovná do směru, kterým ho začneš" checked={guide.snap} onChange={(snap) => engine.updateGuide({ snap })} />}
      {guide.vps.length > 0 && <p className="st-note">Úběžníky (kolečka na plátně) můžeš přetáhnout.</p>}
      {(guide.kind === "grid" || guide.kind === "iso") && <Range label="Rozteč" min={8} max={400} step={4} value={guide.step} text={`${guide.step}`} onChange={(step) => engine.patch({ guide: { ...guide, step } })} />}
      <h3>Symetrie</h3>
      <Pills label="Symetrie" options={SYMMETRIES} value={symmetry.kind} onChange={(k) => engine.setSymmetry(k)} />
      {symmetry.kind === "radial" && <Range label="Počet paprsků" min={2} max={24} step={1} value={symmetry.n} text={`${symmetry.n}`} onChange={(n) => engine.setSymmetry("radial", n)} />}
      {symmetry.kind !== "none" && <p className="st-note">Střed symetrie (kolečko) můžeš přetáhnout.</p>}
    </>
  );
}

// ---------- Kontrola obrazu ----------
export type Look = "none" | "values" | "tones" | "squint" | CvdId;
const LOOKS: readonly (readonly [Look, string])[] = [["none", "Normálně"], ["values", "Černobíle"], ["tones", "Tři tóny"], ["squint", "Přimhouřit oči"]];
export const lookFilter = (l: Look) => (l === "none" ? undefined : l === "values" ? "url(#st-values)" : l === "squint" ? "blur(7px)" : `url(#st-${l})`);

/** Filtry jen pro náhled, kresba se nemění. */
export function LookFilters() {
  const gray = "0.2126 0.7152 0.0722 0 0 ".repeat(3) + "0 0 0 1 0";
  const steps = <feComponentTransfer>{(["R", "G", "B"] as const).map((c) => { const F = `feFunc${c}` as "feFuncR"; return <F key={c} type="discrete" tableValues="0.12 0.5 0.5 0.93" />; })}</feComponentTransfer>;
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
      <filter id="st-values" colorInterpolationFilters="linearRGB"><feColorMatrix values={gray} /></filter>
      <filter id="st-tones" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="2" /><feColorMatrix values={gray} />{steps}</filter>
      {(Object.keys(CVD) as CvdId[]).map((id) => {
        const m = CVD[id].m;
        return <filter key={id} id={`st-${id}`} colorInterpolationFilters="linearRGB"><feColorMatrix values={`${m.slice(0, 3).join(" ")} 0 0 ${m.slice(3, 6).join(" ")} 0 0 ${m.slice(6, 9).join(" ")} 0 0 0 0 0 1 0`} /></filter>;
      })}
    </svg>
  );
}

export function LookPanel({ engine, look, onLook }: { engine: Engine; look: Look; onLook: (l: Look) => void }) {
  return (
    <>
      <h3>Čerstvý pohled</h3>
      <div className="st-row">
        <button type="button" className="st-chip" aria-pressed={engine.view.flip} onClick={() => engine.toggleFlip()}><Icon name="flip" size={18} /> Zrcadlově</button>
        <button type="button" className="st-chip" onClick={() => engine.fit()}><Icon name="fit" size={18} /> Celá kresba</button>
        {Math.abs(engine.view.angle) > 0.001 && <button type="button" className="st-chip" onClick={() => engine.resetAngle()}>Srovnat natočení</button>}
      </div>
      <p className="st-note">Zrcadlový pohled hned ukáže křivé oči a nakloněné postavy. Otočí se jen pohled, kreslit můžeš dál.</p>
      <h3>Světlo a stín</h3>
      <Pills label="Náhled hodnot" options={LOOKS} value={look} onChange={onLook} />
      <p className="st-note">Když obraz drží i černobíle nebo ve třech tónech, má dobře rozvržené světlo.</p>
      <h3>Jak to vidí barvoslepí</h3>
      <Pills label="Barvoslepost" options={(Object.keys(CVD) as CvdId[]).map((id) => [id, CVD[id].label] as const)} value={look as CvdId} onChange={(l) => onLook(l === look ? "none" : l)} />
    </>
  );
}

// ---------- Nastavení ----------
const BUTTONS: readonly (readonly [PenButton, string])[] = [["eraser", "Guma"], ["pick", "Kapátko"], ["select", "Výběr"]];

export function SettingsPanel({ engine }: { engine: Engine }) {
  const s = engine.settings;
  const curve = s.curve < -0.15 ? "lehká ruka" : s.curve > 0.15 ? "těžká ruka" : "vyvážená";
  return (
    <>
      <Range label="Citlivost na tlak" min={-1} max={1} step={0.05} value={s.curve} text={curve} onChange={(v) => engine.setSettings({ curve: v })} />
      <h3>Tlačítko na peru</h3>
      <Pills label="Tlačítko na peru" options={BUTTONS} value={s.penButton} onChange={(penButton) => engine.setSettings({ penButton })} />
      <p className="st-note">Platí pro S Pen, Surface Pen, Wacom a další pera s bočním tlačítkem. Guma na druhém konci pera gumuje vždy. Apple Pencil gesto ťuknutí a stisku webovým aplikacím nepředává.</p>
      <Toggle label="Kreslit prstem" hint={engine.penSeen ? "Teď kreslí jen pero, prst posouvá plátno" : "Vypne se samo, jakmile použiješ pero"} checked={s.fingerDraws ?? !engine.penSeen} onChange={(fingerDraws) => engine.setSettings({ fingerDraws })} />
      <Toggle label="Podržením narovnat tvar" hint="Nakresli čáru, kruh nebo obdélník a na konci chvíli počkej" checked={s.holdShapes} onChange={(holdShapes) => engine.setSettings({ holdShapes })} />
      <Toggle label="Stejná tloušťka při přiblížení" hint="Štětec se nezvětšuje s plátnem" checked={s.screenSize} onChange={(screenSize) => engine.setSettings({ screenSize })} />
      <Toggle label="Kreslím levou rukou" hint="Kolo nástrojů se přesune doprava" checked={s.leftHanded} onChange={(leftHanded) => engine.setSettings({ leftHanded })} />
      <h3>Gesta</h3>
      <dl className="st-keys">
        <dt>Dva prsty</dt><dd>posun, přiblížení a otočení</dd>
        <dt>Ťuknutí dvěma prsty</dt><dd>krok zpět</dd>
        <dt>Ťuknutí třemi prsty</dt><dd>krok vpřed</dd>
        <dt>Podržení prstu</dt><dd>kapátko (když kreslíš perem)</dd>
      </dl>
      <h3>Klávesy</h3>
      <dl className="st-keys">
        {TOOLS.map((t) => <div key={t.id}><dt>{t.key}</dt><dd>{t.label}</dd></div>)}
        <div><dt>[ ]</dt><dd>velikost</dd></div><div><dt>I</dt><dd>kapátko</dd></div><div><dt>H</dt><dd>zrcadlo</dd></div>
        <div><dt>0</dt><dd>celá kresba</dd></div><div><dt>mezerník</dt><dd>posun</dd></div>
      </dl>
    </>
  );
}

// ---------- Předchozí verze ----------
export function VersionsPanel({ id, onRestore }: { id: string; onRestore: (d: Doc) => void }) {
  const [list, setList] = useState<Awaited<ReturnType<typeof listVersions>> | null>(null);
  useEffect(() => { listVersions(id).then(setList, () => setList([])); }, [id]);
  if (!list) return <p className="st-note">Načítám…</p>;
  return (
    <>
      <p className="st-note">Průběžné verze se ukládají v tomhle zařízení, nejvýš jednou za pět minut. Obnovení jde vzít krokem zpět.</p>
      {list.length === 0 ? <p>Zatím tu žádná není.</p> : (
        <ul className="st-list">
          {list.map((v) => (
            <li key={v.key}>
              <span>{new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short" }).format(v.at)}</span>
              <button type="button" className="st-link" onClick={() => { const d = openVersion(v); if (d) onRestore(d); }}>Obnovit</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ---------- Plovoucí předloha ----------
/** Okno s předlohou nad plátnem: ťuknutím z ní jde nabrat barvu. Do kresby se neukládá. */
export function ReferenceWindow({ src, onColor, onClose }: { src: string; onColor: (hex: string) => void; onClose: () => void }) {
  const [pos, setPos] = useState({ x: 16, y: 72 });
  const [wide, setWide] = useState(240);
  const [flip, setFlip] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const img = useRef<HTMLImageElement>(null);

  function pick(e: React.MouseEvent) {
    const i = img.current!, b = i.getBoundingClientRect(), c = document.createElement("canvas");
    let u = (e.clientX - b.left) / b.width;
    if (flip) u = 1 - u;
    c.width = c.height = 1;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(i, -Math.floor(u * i.naturalWidth), -Math.floor(((e.clientY - b.top) / b.height) * i.naturalHeight));
    const [r, g, bl] = ctx.getImageData(0, 0, 1, 1).data;
    onColor(`#${[r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
  }
  return (
    <div className="rw" style={{ left: pos.x, top: pos.y, width: wide }}>
      <div
        className="rw-bar"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button")) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; }}
        onPointerMove={(e) => { if (drag.current) setPos({ x: Math.min(innerWidth - 80, Math.max(0, e.clientX - drag.current.x)), y: Math.min(innerHeight - 60, Math.max(0, e.clientY - drag.current.y)) }); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      >
        <span>Předloha</span>
        <button type="button" className="st-icon" aria-label="Zmenšit předlohu" onClick={() => setWide((w) => Math.max(140, w / 1.3))}>−</button>
        <button type="button" className="st-icon" aria-label="Zvětšit předlohu" onClick={() => setWide((w) => Math.min(innerWidth - 24, w * 1.3))}>+</button>
        <button type="button" className="st-icon" aria-label="Převrátit předlohu" aria-pressed={flip} onClick={() => setFlip(!flip)}><Icon name="flip" size={16} /></button>
        <button type="button" className="st-icon" aria-label="Zavřít předlohu" onClick={onClose}><Icon name="close" size={16} /></button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={img} src={src} alt="Předloha, ťuknutím nabereš barvu" style={{ transform: flip ? "scaleX(-1)" : undefined }} onClick={pick} draggable={false} />
    </div>
  );
}

// ---------- Časovač skic ----------
export function SketchTimer({ minutes, onClose }: { minutes: number; onClose: () => void }) {
  const [end, setEnd] = useState(() => Date.now() + minutes * 60_000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  useEffect(() => { if (left === 0) navigator.vibrate?.([80, 60, 80]); }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="tm" role="timer" data-done={left === 0 || undefined}>
      <strong>{left === 0 ? "Hotovo, protáhni ruku" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</strong>
      {left === 0 && <button type="button" className="st-link" onClick={() => setEnd(Date.now() + minutes * 60_000)}>Znovu</button>}
      <button type="button" className="st-icon" aria-label="Zavřít časovač" onClick={onClose}><Icon name="close" size={16} /></button>
    </div>
  );
}

