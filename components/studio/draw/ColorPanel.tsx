"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/studio/icons";
import {
  HARMONIES, contrast, describeColor, extractPalette, harmony, hexToOklch, hexToRgb, maxChroma, mix, normalizeHex, oklchToHex, shadeRamp, temperature, valueOf,
  type HarmonyId,
} from "@/lib/studio/color";

const SIZE = 104; // malý kruh zvětšený v CSS: přepočítá se při každém tahu posuvníku

/** Kruh: úhel = odstín, vzdálenost od středu = sytost. Okraj je nejsytější barva, jakou displej při téhle světlosti umí. */
function Wheel({ color, points, onPick }: { color: string; points: string[]; onPick: (hex: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { l, c, h } = hexToOklch(color);
  const light = Math.round(l * 50) / 50;

  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    const img = ctx.createImageData(SIZE, SIZE), R = SIZE / 2;
    const limits = Array.from({ length: 72 }, (_, i) => maxChroma(light, i * 5));
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x + 0.5 - R, dy = R - y - 0.5, r = Math.hypot(dx, dy) / R;
        if (r > 1) continue;
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const i = Math.floor(hue / 5) % 72, f = hue / 5 - i, limit = limits[i] * (1 - f) + limits[(i + 1) % 72] * f;
        const [cr, cg, cb] = hexToRgb(oklchToHex({ l: light, c: r * limit, h: hue }));
        img.data.set([cr, cg, cb, 255 * Math.min(1, (1 - r) * R)], (y * SIZE + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [light]);

  const pick = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    const dx = e.clientX - b.left - b.width / 2, dy = b.height / 2 - (e.clientY - b.top);
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    onPick(oklchToHex({ l, c: Math.min(1, Math.hypot(dx, dy) / (b.width / 2)) * maxChroma(l, hue), h: hue }));
  };
  const spot = (hex: string) => {
    const o = hexToOklch(hex), a = (o.h * Math.PI) / 180, r = Math.min(1, o.c / (maxChroma(o.l, o.h) || 1)) * 50;
    // Zaokrouhlení: server a prohlížeč počítají poslední desetinná místa různě.
    return { left: `${(50 + Math.cos(a) * r).toFixed(1)}%`, top: `${(50 - Math.sin(a) * r).toFixed(1)}%` };
  };
  const key = (e: React.KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] };
    if (!d[e.key]) return;
    e.preventDefault();
    onPick(oklchToHex({ l, c: Math.max(0, c + d[e.key][1]), h: h + d[e.key][0] }));
  };
  return (
    <div
      className="cp-wheel" role="slider" tabIndex={0} aria-label="Odstín a sytost" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(h)}
      aria-valuetext={describeColor(color)} onKeyDown={key}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }}
      onPointerMove={(e) => { if (e.buttons) pick(e); }}
    >
      <canvas ref={ref} width={SIZE} height={SIZE} />
      {points.filter((p) => p !== color).map((p, i) => <span key={i} className="cp-dot" style={{ ...spot(p), background: p }} />)}
      <span className="cp-dot cp-dot--main" style={{ ...spot(color), background: color }} />
    </div>
  );
}

function Swatches({ colors, onPick, current, label }: { colors: string[]; onPick: (hex: string) => void; current?: string; label: string }) {
  return (
    <div className="cp-swatches" role="group" aria-label={label}>
      {colors.map((c, i) => (
        <button key={`${c}${i}`} type="button" style={{ background: c }} aria-label={`${describeColor(c)}, ${c}`} title={c} aria-pressed={c === current} onClick={() => onPick(c)} />
      ))}
    </div>
  );
}

const readList = (key: string): string[] => {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
};

type Props = {
  color: string;
  onColor: (hex: string) => void;
  /** Barva papíru, proti které se měří kontrast. */ paper: string;
  palette: string[];
  onPalette: (p: string[]) => void;
  onPipette?: () => void;
};

export default function ColorPanel({ color, onColor, paper, palette, onPalette, onPipette }: Props) {
  const [id, setId] = useState<HarmonyId>("split");
  const [light, setLight] = useState<"warm" | "cool">("warm");
  const [hex, setHex] = useState(color);
  const [history, setHistory] = useState<string[]>([]);
  const [mixWith, setMixWith] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setHistory(readList("vv-studio-colors")), []);
  useEffect(() => {
    setHex(color);
    // Do historie až barva, u které uživatel chvíli zůstane, ne celý tah po kruhu.
    const t = setTimeout(() => setHistory((old) => {
      const next = [color, ...old.filter((c) => c !== color)].slice(0, 18);
      try { localStorage.setItem("vv-studio-colors", JSON.stringify(next)); } catch { /* soukromý režim */ }
      return next;
    }), 900);
    return () => clearTimeout(t);
  }, [color]);

  const lch = hexToOklch(color);
  const scheme = HARMONIES.find((x) => x.id === id)!;
  const set = harmony(color, id);
  const ramp = shadeRamp(color, light);
  const ratio = contrast(color, paper);
  const add = (colors: string[]) => onPalette([...new Set([...palette, ...colors])].slice(0, 48));

  async function fromPicture(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 160 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      add(extractPalette(ctx.getImageData(0, 0, c.width, c.height).data, 7));
    } catch {
      setError("Tenhle obrázek se nepodařilo otevřít.");
    }
  }

  return (
    <div className="cp">
      <div className="cp-top">
        <Wheel color={color} points={set} onPick={onColor} />
        <div className="cp-now">
          <span className="cp-big" style={{ background: color }} aria-hidden="true" />
          <strong>{describeColor(color)}</strong>
          <span>{temperature(color)}, světlost {valueOf(color)} %</span>
          <span>kontrast s papírem {ratio.toFixed(1).replace(".", ",")} : 1</span>
        </div>
      </div>

      <label className="st-range">
        <span>Světlost</span>
        <input
          type="range" min={2} max={99} value={Math.round(lch.l * 100)}
          style={{ background: `linear-gradient(90deg, ${[0.05, 0.25, 0.5, 0.75, 0.97].map((l) => oklchToHex({ ...lch, l })).join(",")})` }}
          onChange={(e) => onColor(oklchToHex({ ...lch, l: Number(e.target.value) / 100 }))}
        />
      </label>
      <div className="cp-row">
        <form onSubmit={(e) => { e.preventDefault(); const n = normalizeHex(hex); if (n) onColor(n); else setHex(color); }}>
          <label className="sr-only" htmlFor="cp-hex">Kód barvy</label>
          <input id="cp-hex" className="st-input" value={hex} onChange={(e) => setHex(e.target.value)} onBlur={() => { const n = normalizeHex(hex); if (n) onColor(n); else setHex(color); }} spellCheck={false} autoComplete="off" />
        </form>
        {onPipette && <button type="button" className="st-chip" onClick={onPipette}><Icon name="pick" size={18} /> Kapátko</button>}
        <button type="button" className="st-chip" onClick={() => add([color])}><Icon name="plus" size={18} /> Do palety</button>
      </div>

      <section>
        <h3>Harmonie</h3>
        <div className="st-pills">
          {HARMONIES.map((x) => <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.label}</button>)}
        </div>
        <div className="cp-line"><Swatches colors={set} current={color} onPick={onColor} label="Barvy harmonie" /><button type="button" className="st-link" onClick={() => add(set)}>Uložit</button></div>
        <p className="st-note">{scheme.note}</p>
      </section>

      <section>
        <h3>Stín a světlo</h3>
        <div className="st-pills">
          <button type="button" aria-pressed={light === "warm"} onClick={() => setLight("warm")}>Teplé světlo</button>
          <button type="button" aria-pressed={light === "cool"} onClick={() => setLight("cool")}>Studené světlo</button>
        </div>
        <div className="cp-line"><Swatches colors={ramp} current={color} onPick={onColor} label="Odstíny od stínu ke světlu" /><button type="button" className="st-link" onClick={() => add(ramp)}>Uložit</button></div>
        <p className="st-note">
          {light === "warm" ? "Pod teplým světlem (slunce, lampa) stíny táhnou do modra." : "Pod studeným světlem (zataženo, měsíc) stíny táhnou do tepla."} Stín proto není jen tatáž barva s přidanou černou.
        </p>
      </section>

      <section>
        <h3>Míchání</h3>
        {mixWith
          ? <div className="cp-line"><Swatches colors={[0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((t) => mix(mixWith, color, t))} onPick={onColor} label="Přechod mezi barvami" /><button type="button" className="st-link" onClick={() => setMixWith(null)}>Zrušit</button></div>
          : <button type="button" className="st-chip" onClick={() => setMixWith(color)}>Zapamatovat tuto barvu a míchat ji s další</button>}
      </section>

      <section>
        <h3>Paleta kresby</h3>
        {palette.length > 0 && <Swatches colors={palette} current={color} onPick={onColor} label="Paleta kresby" />}
        <div className="cp-row">
          <label className="st-chip st-file"><Icon name="image" size={18} /> Paleta z obrázku<input type="file" accept="image/*" onChange={(e) => { void fromPicture(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {palette.includes(color) && <button type="button" className="st-chip" onClick={() => onPalette(palette.filter((c) => c !== color))}>Odebrat barvu</button>}
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </section>

      {history.length > 1 && <section><h3>Naposledy použité</h3><Swatches colors={history} current={color} onPick={onColor} label="Naposledy použité barvy" /></section>}
    </div>
  );
}
