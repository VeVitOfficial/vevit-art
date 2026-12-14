// components/ProtectedArt.tsx: zobrazení díla tak, aby nešlo běžně uložit.
//
// - Dílo není <img>, ale pozadí prvku, takže „Uložit obrázek jako…“ nemá co uložit.
// - Přes dílo leží průhledný štít: pravé tlačítko, přetažení a dlouhý stisk
//   na mobilu chytí štít, ne obrázek. Kliknutí probublá dál (odkaz na portfolio funguje).
// - URL je podepsaná a za 10–20 minut vyprší (lib/art-token.ts, lib/artist-art.ts).
// - Čtečky obrazovky dostanou popis přes role="img" + aria-label.
// - Na díla nepoužívej next/image: vytvořil by veřejné kopie mimo ochranu.
//
// Jen <span> prvky, aby šla komponenta vložit i do <a> a <figure> se stávajícím popiskem.

"use client";

import type { CSSProperties, SyntheticEvent } from "react";

type Props = {
  /** Podepsaná URL z artUrl() / withArt(). */
  src: string;
  /** Popis díla pro čtečky obrazovky. */
  alt: string;
  width: number;
  height: number;
  className?: string;
};

const stop = (e: SyntheticEvent) => e.preventDefault();

export default function ProtectedArt({ src, alt, width, height, className }: Props) {
  const style: CSSProperties = {
    aspectRatio: `${width} / ${height}`,
    backgroundImage: `url("${src}")`,
  };

  return (
    <span className={className ? `vv-art ${className}` : "vv-art"} data-vv-art>
      <span className="vv-art__canvas" role="img" aria-label={alt} style={style} />
      <span
        className="vv-art__shield"
        aria-hidden="true"
        onContextMenu={stop}
        onDragStart={stop}
        onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
      />
      <span className="vv-art__print-note">Tisk děl z vevit.art není povolen. Dílo najdeš na vevit.art.</span>
    </span>
  );
}
