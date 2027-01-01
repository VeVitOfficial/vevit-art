"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/studio/icons";
import { newDoc, newId, type Doc } from "@/lib/studio/draw/doc";
import { DEFAULT_SETTINGS, Engine, type Settings } from "@/lib/studio/draw/engine";
import { readPicture, thumbnail } from "@/lib/studio/draw/export";
import { ApiError, forkLocal, getMeta, loadLocal, pull, push, saveLocal } from "@/lib/studio/draw/storage";
import ColorPanel from "./ColorPanel";
import ExportPanel from "./ExportPanel";
import ToolWheel, { TOOLS } from "./ToolWheel";
import { GuidesPanel, LayersPanel, LookFilters, LookPanel, ReferenceWindow, SettingsPanel, SketchTimer, ToolPanel, VersionsPanel, lookFilter, type Look } from "./panels";

type Panel = "color" | "tool" | "layers" | "guides" | "look" | "more" | "export" | "settings" | "versions";
const TITLES: Record<Panel, string> = {
  color: "Barva", tool: "Nástroj", layers: "Vrstvy", guides: "Vodítka", look: "Kontrola obrazu", more: "Kresba", export: "Uložit a sdílet", settings: "Nastavení", versions: "Předchozí verze",
};
const SETTINGS_KEY = "vv-studio-settings";
const PEN_KEY = "vv-studio-pen";
const SYNC_MS = 25_000;

function readSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...s, tools: { ...DEFAULT_SETTINGS.tools, ...s.tools } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

type Props = { uid: string; artist: string; canGallery: boolean };
type Saving = "saved" | "saving" | "device" | "error";

export default function DrawApp({ uid, artist, canGallery }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    let live: Engine | null = null, gone = false;
    (async () => {
      const q = new URLSearchParams(location.search);
      const id = q.get("id");
      let doc: Doc | null = null;
      if (id) {
        doc = await loadLocal(id, uid);
        const meta = doc && (await getMeta(id));
        // V účtu může být novější verze; rozdělané místní změny mají přednost a vyřeší je odeslání.
        if (!doc || (meta && meta.synced >= meta.updated && navigator.onLine)) {
          doc = await (async () => {
            if (doc && meta) {
              const r = await fetch(`/api/studio/drawings/${id}`, { cache: "no-store" }).then((x) => (x.ok ? (x.json() as Promise<{ rev: number }>) : null)).catch(() => null);
              if (!r || r.rev <= meta.rev) return doc;
            }
            return pull(id, uid);
          })();
        }
      } else {
        doc = newDoc((q.get("tema") ?? "").slice(0, 120) || undefined);
      }
      if (gone || !canvas.current || !overlay.current) return;
      live = new Engine(canvas.current, overlay.current, doc, readSettings());
      live.penSeen = localStorage.getItem(PEN_KEY) === "1";
      setEngine(live);
    })().catch((e) => { if (!gone) setFatal(e instanceof ApiError ? e.message : "Kresbu se nepodařilo otevřít."); });
    return () => { gone = true; live?.destroy(); };
  }, [uid]);

  // Plátno zůstane otevřitelné i bez internetu: service worker si tuhle stránku uloží.
  useEffect(() => { void navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ type: "keep", url: location.pathname })); }, []);

  return (
    <div className="dr">
      <LookFilters />
      <div className="dr-stage">
        <canvas ref={canvas} className="dr-canvas" />
        <canvas ref={overlay} className="dr-overlay" aria-label="Plátno" />
      </div>
      {fatal ? <div className="dr-fatal" role="alert"><p>{fatal}</p><a className="st-btn" href="/atelier/kresby">Zpět na kresby</a></div>
        : engine ? <Workspace engine={engine} canvas={canvas} uid={uid} artist={artist} canGallery={canGallery} /> : <p className="dr-loading">Otevírám plátno…</p>}
    </div>
  );
}

function Workspace({ engine, canvas, uid, artist, canGallery }: Props & { engine: Engine; canvas: React.RefObject<HTMLCanvasElement | null> }) {
  useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [look, setLook] = useState<Look>("none");
  const [wheel, setWheel] = useState(true);
  const [reference, setReference] = useState<string | null>(null);
  const [timer, setTimer] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const saving = useSaving(engine, uid, setToast);
  const { doc, tool, settings } = engine;
  const toggle = (p: Panel) => setPanel((old) => (old === p ? null : p));
  const say = useCallback((text: string) => setToast(text), []);

  useEffect(() => { engine.onBlocked = (m) => { setToast(m); setPanel("layers"); }; }, [engine]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* soukromý režim */ } }, [settings]);
  useEffect(() => { if (engine.penSeen) try { localStorage.setItem(PEN_KEY, "1"); } catch { /* soukromý režim */ } }, [engine.penSeen]);
  useEffect(() => { if (canvas.current) canvas.current.style.filter = lookFilter(look) ?? ""; }, [look, canvas]);

  // Na telefonu panel zakrývá půlku plátna: první dotyk plátna ho zavře, na tabletu zůstane vedle.
  useEffect(() => {
    const stage = canvas.current?.parentElement;
    const close = () => { if (innerWidth < 700) setPanel(null); };
    stage?.addEventListener("pointerdown", close);
    return () => stage?.removeEventListener("pointerdown", close);
  }, [canvas]);

  const insert = useCallback(async (file: Blob) => {
    try {
      const pic = await readPicture(file);
      const b = engine.visibleBox(), w = b.x1 - b.x0, h = b.y1 - b.y0, k = Math.min((w * 0.6) / pic.w, (h * 0.6) / pic.h);
      engine.addItems([{ k: "i", id: newId(), l: engine.layerId, ...pic, o: 1, t: Date.now(), m: [k, 0, 0, k, (b.x0 + b.x1) / 2 - (pic.w * k) / 2, (b.y0 + b.y1) / 2 - (pic.h * k) / 2] }]);
      setPanel(null);
    } catch (e) { say((e as Error).message); }
  }, [engine, say]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) { e.preventDefault(); void insert(f); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [insert]);

  const top: [Panel, IconName, string][] = [["look", "look", "Kontrola obrazu"], ["guides", "guides", "Vodítka a symetrie"], ["layers", "layers", "Vrstvy"], ["export", "send", "Uložit a sdílet"], ["more", "more", "Další"]];
  const selected = tool === "select" ? engine.selection.size : 0;
  const pickFile = (run: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) run(f); e.target.value = ""; };

  return (
    <div className="dr-ui" data-left={settings.leftHanded || undefined}>
      <header className="dr-top">
        <div className="dr-group">
          <a className="st-icon" href="/atelier/kresby" aria-label="Zpět na kresby" onClick={(e) => { e.preventDefault(); void saving.flush().then(() => { location.href = "/atelier/kresby"; }); }}><Icon name="back" /></a>
          <input className="dr-title" aria-label="Název kresby" value={doc.title} maxLength={120} onChange={(e) => engine.patch({ title: e.target.value })} onBlur={() => { if (!doc.title.trim()) engine.patch({ title: "Bez názvu" }); }} />
          <span className="dr-saved" role="status">{{ saved: "Uloženo", saving: "Ukládám…", device: "Jen v zařízení", error: "Neuloženo!" }[saving.state]}</span>
        </div>
        <div className="dr-group">
          <button type="button" className="st-icon" aria-label="Krok zpět" disabled={!engine.canUndo} onClick={() => engine.undo()}><Icon name="undo" /></button>
          <button type="button" className="st-icon" aria-label="Krok vpřed" disabled={!engine.canRedo} onClick={() => engine.redo()}><Icon name="redo" /></button>
          {top.map(([p, icon, label]) => <button key={p} type="button" className="st-icon" aria-label={label} title={label} aria-expanded={panel === p} data-on={(p === "look" && look !== "none") || (p === "guides" && (doc.guide.kind !== "none" || doc.symmetry.kind !== "none")) || undefined} onClick={() => toggle(p)}><Icon name={icon} /></button>)}
        </div>
      </header>

      {engine.pickMode && <p className="dr-hint">Ťukni na barvu v kresbě. <button type="button" className="st-link" onClick={() => engine.setPickMode(false)}>Zrušit</button></p>}

      {selected > 0 && (
        <div className="dr-selection" role="toolbar" aria-label="Vybrané tahy">
          <span>{selected}</span>
          <button type="button" className="st-icon" aria-label="Přebarvit na aktuální barvu" title="Přebarvit" onClick={() => engine.updateSelected((i) => (i.k === "s" ? { ...i, c: engine.color } : i))}><span className="dr-chip" style={{ background: engine.color }} /></button>
          <button type="button" className="st-icon" aria-label="Ztenčit čáry" title="Ztenčit" onClick={() => engine.updateSelected((i) => (i.k === "s" ? { ...i, s: i.s / 1.2 } : i))}>−</button>
          <button type="button" className="st-icon" aria-label="Zesílit čáry" title="Zesílit" onClick={() => engine.updateSelected((i) => (i.k === "s" ? { ...i, s: i.s * 1.2 } : i))}>+</button>
          <button type="button" className="st-icon" aria-label="Zdvojit" title="Zdvojit" onClick={() => engine.duplicateSelected()}><Icon name="copy" size={20} /></button>
          <button type="button" className="st-icon" aria-label="Vybrat všechny tahy stejné barvy" title="Stejná barva" onClick={() => engine.selectSameColor()}><Icon name="palette" size={20} /></button>
          <button type="button" className="st-icon" aria-label="Přesunout do aktuální vrstvy" title={`Do vrstvy ${engine.layer.name}`} onClick={() => engine.updateSelected((i) => ({ ...i, l: engine.layerId }))}><Icon name="layers" size={20} /></button>
          <button type="button" className="st-icon" aria-label="Smazat výběr" title="Smazat" onClick={() => engine.deleteSelected()}><Icon name="trash" size={20} /></button>
        </div>
      )}

      {wheel
        ? <ToolWheel tool={tool} color={engine.color} setting={settings.tools[tool]} onTool={(t) => { engine.setTool(t); if (panel === "color") setPanel(null); }} onSetting={(s) => engine.setToolSetting(tool, s)} onColor={() => toggle("color")} onOptions={() => toggle("tool")} onCollapse={() => setWheel(false)} />
        : <button type="button" className="tw-mini" aria-label="Otevřít kolo nástrojů" onClick={() => setWheel(true)}><Icon name={TOOLS.find((t) => t.id === tool)!.icon} /><span style={{ background: engine.color }} /></button>}

      {panel && (
        <aside className="dr-panel" aria-label={TITLES[panel]}>
          <header><h2>{panel === "tool" ? TOOLS.find((t) => t.id === tool)!.label : TITLES[panel]}</h2><button type="button" className="st-icon" aria-label="Zavřít" onClick={() => setPanel(null)}><Icon name="close" size={18} /></button></header>
          <div className="dr-panel-body">
            {panel === "color" && <ColorPanel color={engine.color} onColor={(c) => engine.setColor(c)} paper={doc.bg} palette={doc.palette} onPalette={(palette) => engine.patch({ palette })} onPipette={() => { engine.setPickMode(true); setPanel(null); }} />}
            {panel === "tool" && <ToolPanel engine={engine} />}
            {panel === "layers" && <LayersPanel engine={engine} />}
            {panel === "guides" && <GuidesPanel engine={engine} />}
            {panel === "look" && <LookPanel engine={engine} look={look} onLook={setLook} />}
            {panel === "export" && <ExportPanel doc={doc} artist={artist} canGallery={canGallery} />}
            {panel === "settings" && <SettingsPanel engine={engine} />}
            {panel === "versions" && <VersionsPanel id={doc.id} onRestore={(d) => { engine.edit({ items: d.items, layers: d.layers, bg: d.bg, guide: d.guide }); setPanel(null); say("Starší verze je zpátky. Krokem zpět se vrátíš."); }} />}
            {panel === "more" && (
              <div className="st-menu">
                <label className="st-file"><Icon name="image" /> Vložit obrázek do kresby<input type="file" accept="image/*" onChange={pickFile((f) => void insert(f))} /></label>
                <label className="st-file"><Icon name="look" /> Otevřít předlohu vedle plátna<input type="file" accept="image/*" onChange={pickFile((f) => { if (reference) URL.revokeObjectURL(reference); setReference(URL.createObjectURL(f)); setPanel(null); })} /></label>
                <div className="st-menu-timer"><span>Skica na čas</span>{[1, 2, 5, 10, 25].map((m) => <button key={m} type="button" className="st-chip" onClick={() => { setTimer(m); setPanel(null); }}>{m} min</button>)}</div>
                <button type="button" onClick={() => setPanel("versions")}><Icon name="undo" /> Předchozí verze</button>
                <button type="button" onClick={() => setPanel("settings")}><Icon name="settings" /> Pero, gesta a nastavení</button>
                <button type="button" onClick={() => { void saving.flush().then(() => { location.href = "/atelier/platno"; }); }}><Icon name="plus" /> Nová kresba</button>
              </div>
            )}
          </div>
        </aside>
      )}

      {reference && <ReferenceWindow src={reference} onColor={(c) => engine.setColor(c)} onClose={() => { URL.revokeObjectURL(reference); setReference(null); }} />}
      {timer !== null && <SketchTimer key={timer} minutes={timer} onClose={() => setTimer(null)} />}
      {toast && <p className="dr-toast" role="status">{toast}</p>}
    </div>
  );
}

/** Ukládání: do zařízení hned po změně, do účtu na pozadí. */
function useSaving(engine: Engine, uid: string, say: (t: string) => void) {
  const [state, setState] = useState<Saving>("saved");
  const flush = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let saveTimer = 0, syncTimer = 0, dirty = false, alive = true;
    let chain: Promise<void> = Promise.resolve();
    const set = (s: Saving) => { if (alive) setState(s); };

    const save = () => {
      clearTimeout(saveTimer);
      if (!dirty) return chain;
      dirty = false;
      chain = chain.then(async () => {
        const doc = engine.doc;
        await saveLocal(doc, uid, await thumbnail(doc).catch(() => undefined));
        // Nová kresba dostane adresu: obnovení stránky otevře ji, ne prázdné plátno.
        const url = `/atelier/platno?id=${doc.id}`;
        if (alive && location.pathname + location.search !== url) history.replaceState(null, "", url);
        set("device");
      }).catch((e) => {
        dirty = true;
        console.error("[studio] uložení do zařízení", e);
        set("error");
        say("Kresbu se nepodařilo uložit do zařízení. Zkontroluj volné místo a raději ji exportuj.");
      });
      return chain;
    };

    const sync = () => {
      clearTimeout(syncTimer);
      syncTimer = 0;
      chain = chain.then(async () => {
        const doc = engine.doc, meta = await getMeta(doc.id);
        if (!meta || meta.synced >= meta.updated) { if (meta && !dirty) set("saved"); return; }
        if (!navigator.onLine) return;
        set("saving");
        const r = await push(doc, meta);
        if (r === "conflict") {
          const copy = await forkLocal(engine.doc, uid);
          engine.doc = { ...engine.doc, id: copy.id, title: copy.title };
          history.replaceState(null, "", `/atelier/platno?id=${copy.id}`);
          say("Kresba se mezitím změnila na jiném zařízení. Tahle verze se uložila jako kopie.");
          dirty = true;
          changed();
          return;
        }
        set(r.synced >= engine.doc.updated ? "saved" : "device");
      }).catch((e) => {
        set("device");
        if (e instanceof ApiError && (e.status === 413 || e.status === 409)) say(e.message);
      });
      return chain;
    };

    const changed = () => {
      dirty = true;
      set("saving");
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => void save(), 900);
      if (!syncTimer) syncTimer = window.setTimeout(() => { void save(); void sync(); }, SYNC_MS);
    };

    const off = engine.onChange(changed);
    const hide = () => { if (document.visibilityState === "hidden") { void save(); void sync(); } };
    const online = () => void sync();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", save);
    window.addEventListener("online", online);
    flush.current = async () => { await save(); await Promise.race([sync(), new Promise<void>((ok) => setTimeout(ok, 4000))]); };
    void getMeta(engine.doc.id).then((m) => { if (m && m.synced < m.updated) { set("device"); void sync(); } });
    return () => {
      alive = false;
      off();
      void save();
      clearTimeout(syncTimer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("online", online);
    };
  }, [engine, uid, say]);

  return { state, flush: () => flush.current() };
}
