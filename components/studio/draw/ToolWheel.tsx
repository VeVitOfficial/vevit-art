"use client";

import { useRef } from "react";
import { Icon, iconPath, type IconName } from "@/components/studio/icons";
import { describeColor, luminance } from "@/lib/studio/color";
import type { ToolId, ToolSetting } from "@/lib/studio/draw/engine";

export const TOOLS: { id: ToolId; label: string; icon: IconName; key: string }[] = [
  { id: "pen", label: "Pero", icon: "pen", key: "P" }, { id: "pencil", label: "Tužka", icon: "pencil", key: "T" },
  { id: "ink", label: "Štětec", icon: "ink", key: "B" }, { id: "marker", label: "Fix", icon: "marker", key: "F" },
  { id: "water", label: "Akvarel", icon: "water", key: "W" }, { id: "air", label: "Airbrush", icon: "air", key: "R" },
  { id: "fill", label: "Plocha", icon: "fill", key: "V" }, { id: "eraser", label: "Guma", icon: "eraser", key: "E" },
  { id: "select", label: "Výběr", icon: "select", key: "S" }, { id: "nudge", label: "Postrčit", icon: "nudge", key: "N" },
];

const SIZE_MIN = 0.5, SIZE_MAX = 600;
/** Velikost na posuvníku logaritmicky: rozdíl 1 a 2 px je vidět víc než 400 a 401. */
export const sizeToSlider = (s: number) => Math.log(s / SIZE_MIN) / Math.log(SIZE_MAX / SIZE_MIN);
export const sliderToSize = (t: number) => {
  const s = SIZE_MIN * (SIZE_MAX / SIZE_MIN) ** Math.min(1, Math.max(0, t));
  return s < 10 ? Math.round(s * 10) / 10 : Math.round(s);
};

const C = 120, R_OUT = 116, R_MID = 72, R_IN = 36;
const polar = (r: number, deg: number) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)];
function ring(r0: number, r1: number, a0: number, a1: number): string {
  const [x0, y0] = polar(r1, a0), [x1, y1] = polar(r1, a1), [x2, y2] = polar(r0, a1), [x3, y3] = polar(r0, a0);
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${x0} ${y0}A${r1} ${r1} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${big} 0 ${x3} ${y3}Z`;
}

type Knob = "size" | "opacity" | "smooth";
type Props = {
  tool: ToolId; color: string; setting: ToolSetting;
  onTool: (t: ToolId) => void; onSetting: (s: Partial<ToolSetting>) => void;
  onColor: () => void; onOptions: () => void; onCollapse: () => void;
};

/**
 * Kolo nástrojů: po obvodu nástroje, uvnitř velikost, krytí a vyhlazení (tažením nahoru a dolů), uprostřed barva.
 * Všechno je na dosah palce ruky, která zrovna nedrží pero.
 */
export default function ToolWheel({ tool, color, setting, onTool, onSetting, onColor, onOptions, onCollapse }: Props) {
  const drag = useRef<{ knob: Knob; y: number; from: number; moved: boolean } | null>(null);
  const knobs: { id: Knob; label: string; value: number; text: string }[] = [
    { id: "size", label: "Velikost", value: sizeToSlider(setting.size), text: `${String(setting.size).replace(".", ",")}` },
    { id: "opacity", label: "Krytí", value: setting.opacity, text: `${Math.round(setting.opacity * 100)} %` },
    { id: "smooth", label: "Hladkost", value: setting.smooth, text: `${Math.round(setting.smooth * 100)} %` },
  ];
  if (tool === "select") for (const k of knobs) k.text = "–"; // výběr nic nekreslí
  const apply = (k: Knob, v: number) => {
    if (tool === "select") return;
    const t = Math.min(1, Math.max(0, v));
    onSetting(k === "size" ? { size: sliderToSize(t) } : k === "opacity" ? { opacity: Math.max(0.05, Math.round(t * 100) / 100) } : { smooth: Math.round(t * 100) / 100 });
  };
  const press = (run: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } };

  return (
    <div className="tw">
      <svg viewBox="0 0 240 240" role="group" aria-label="Nástroje">
        {TOOLS.map((t, i) => {
          const a = -90 + i * 36, [x, y] = polar((R_OUT + R_MID) / 2, a);
          const pick = () => (t.id === tool ? onOptions() : onTool(t.id));
          return (
            <g key={t.id} className="tw-tool" role="button" tabIndex={0} aria-pressed={t.id === tool} aria-label={t.label} onClick={pick} onKeyDown={press(pick)}>
              <title>{`${t.label} (${t.key})`}</title>
              <path className="tw-seg" d={ring(R_MID, R_OUT, a - 18, a + 18)} />
              <g transform={`translate(${x - 12} ${y - 12})`}><path className="tw-icon" d={iconPath(t.icon)} /></g>
            </g>
          );
        })}
        {knobs.map((k, i) => {
          const a = -90 + i * 120, [x, y] = polar((R_MID + R_IN) / 2, a);
          return (
            <g
              key={k.id} className="tw-knob" role="slider" tabIndex={0} aria-label={k.label} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={Math.round(k.value * 100)} aria-valuetext={k.text}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { knob: k.id, y: e.clientY, from: k.value, moved: false }; }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.knob !== k.id) return;
                if (Math.abs(e.clientY - d.y) > 3) d.moved = true;
                if (d.moved) apply(k.id, d.from + (d.y - e.clientY) / 260);
              }}
              onPointerUp={() => { if (drag.current && !drag.current.moved) onOptions(); drag.current = null; }}
              onPointerCancel={() => { drag.current = null; }}
              onKeyDown={(e) => {
                const step = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02 }[e.key];
                if (step) { e.preventDefault(); apply(k.id, k.value + step); } else if (e.key === "Enter") onOptions();
              }}
            >
              <title>{`${k.label}: táhni nahoru nebo dolů`}</title>
              <path className="tw-seg" d={ring(R_IN, R_MID, a - 60, a + 60)} />
              <text x={x} y={y + 1} className="tw-value">{k.text}</text>
              <text x={x} y={y + 13} className="tw-label">{k.label}</text>
            </g>
          );
        })}
        <g className="tw-color" role="button" tabIndex={0} aria-label={`Barva: ${describeColor(color)}`} onClick={onColor} onKeyDown={press(onColor)}>
          <circle cx={C} cy={C} r={R_IN - 1.5} fill={color} />
          <g transform={`translate(${C - 10} ${C - 10}) scale(0.83)`}><path className="tw-icon" d={iconPath("palette")} style={{ stroke: luminance(color) > 0.35 ? "#161616" : "#fff" }} /></g>
        </g>
      </svg>
      <button type="button" className="tw-min" onClick={onCollapse} aria-label="Zmenšit kolo nástrojů"><Icon name="close" size={16} /></button>
    </div>
  );
}
