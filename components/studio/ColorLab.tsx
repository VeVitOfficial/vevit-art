"use client";

import { useEffect, useState } from "react";
import ColorPanel from "./draw/ColorPanel";
import { LookFilters, lookFilter, type Look } from "./draw/panels";
import { CVD, harmony, mix, shadeRamp, type CvdId } from "@/lib/studio/color";

const KEY = "vv-studio-lab";

/** Zkouška barev na hotové scéně: paleta se hned ukáže na obloze, kopcích a světle, ne jen ve čtverečcích. */
export default function ColorLab() {
  const [color, setColor] = useState("#3f7d6b");
  const [palette, setPalette] = useState<string[]>([]);
  const [look, setLook] = useState<Look>("none");
  const [copied, setCopied] = useState(false);

  useEffect(() => { try { setPalette(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]); } catch { /* poškozený záznam */ } }, []);
  const save = (p: string[]) => { setPalette(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* soukromý režim */ } };

  const [, second, third] = harmony(color, "split");
  const r = shadeRamp(color, "warm"), sky = shadeRamp(second, "warm"), sun = shadeRamp(third, "warm");
  const looks: [Look, string][] = [["none", "Normálně"], ["values", "Černobíle"], ["tones", "Tři tóny"], ...(Object.keys(CVD) as CvdId[]).map((id): [Look, string] => [id, CVD[id].label])];
  return (
    <div className="lab">
      <LookFilters />
      <div className="lab-scene">
        <svg viewBox="0 0 640 420" role="img" aria-label="Zkušební krajina ve zvolené barvě a jejích dvou doplňcích" style={{ filter: lookFilter(look) }}>
          <rect width="640" height="420" fill={sky[5]} />
          <rect y="120" width="640" height="160" fill={mix(sky[5], sun[5], 0.6)} />
          <circle cx="452" cy="150" r="54" fill={sun[4]} />
          <path d="M0 250Q90 150 190 214T360 190T520 220T640 170V420H0Z" fill={mix(r[4], sky[4], 0.55)} />
          <path d="M0 300Q120 220 250 280T470 262T640 290V420H0Z" fill={r[4]} />
          <path d="M250 280Q360 240 470 262L430 330Z" fill={r[5]} />
          <path d="M0 350Q160 290 330 346T640 330V420H0Z" fill={r[2]} />
          <path d="M118 352L150 190L182 352Z" fill={r[1]} /><path d="M150 190L182 352H150Z" fill={r[3]} />
          <path d="M196 356L218 246L240 356Z" fill={r[1]} /><path d="M218 246L240 356H218Z" fill={r[3]} />
          <path d="M420 352v-56l44-30 44 30v56z" fill={sun[3]} /><path d="M464 266l44 30v56h-44z" fill={sun[2]} /><path d="M410 300l54-38 54 38-8 8-46-32-46 32z" fill={sky[1]} />
          <rect x="434" y="312" width="18" height="18" fill={sun[6]} />
        </svg>
        <div className="st-pills" role="group" aria-label="Náhled">{looks.map(([id, label]) => <button key={id} type="button" aria-pressed={look === id} onClick={() => setLook(id)}>{label}</button>)}</div>
        {palette.length > 0 && <button type="button" className="st-chip" onClick={() => void navigator.clipboard?.writeText(palette.join("\n")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? "Zkopírováno" : "Zkopírovat kódy palety"}</button>}
      </div>
      <ColorPanel color={color} onColor={setColor} paper="#ffffff" palette={palette} onPalette={save} />
    </div>
  );
}
