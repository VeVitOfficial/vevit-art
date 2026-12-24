"use client";

import { useArtistPopup } from "./ArtistPopupProvider";
import ProtectedArt from "./ProtectedArt";

export type LatestCard = {
  nick: string;
  name: string;
  field?: string;
  image?: { src: string; alt: string; width: number; height: number };
};

/** Dva nejnovější umělci vedle sebe; klik otevře portfolio v okně. */
export default function LatestCards({ cards }: { cards: LatestCard[] }) {
  const openArtistPopup = useArtistPopup();

  return (
    <ul className="latest">
      {cards.map((c) => (
        <li key={c.nick}>
          <figure className="plate">
            <a
              className="plate-image"
              href={`/portfolios/${c.nick}`}
              aria-label={`Otevřít portfolio, ${c.name}`}
              onClick={(e) => {
                e.preventDefault();
                openArtistPopup(c.nick, e.currentTarget, c.name);
              }}
            >
              {c.image ? (
                <ProtectedArt src={c.image.src} alt={c.image.alt} width={c.image.width} height={c.image.height} />
              ) : (
                <span className="latest-blank" aria-hidden="true">
                  {c.name.charAt(0)}
                </span>
              )}
            </a>
            <figcaption>
              <strong>{c.name}</strong>
              {c.field}
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
