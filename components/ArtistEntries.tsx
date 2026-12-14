"use client";

import Image from "next/image";
import { useArtistPopup } from "./ArtistPopupProvider";
import type { Artist } from "@/lib/artists";

export function NoArtistsYet() {
  return (
    <div className="notice">
      <h2>Staň se naším prvním umělcem</h2>
      <p>Buďte první, kdo se připojí k VeVit Art. Vyplňte přihlášku a společně vytvoříme prostor, kde umění roste.</p>
      <a href="/stat-se-umelcem" className="btn">
        Stát se umělcem
      </a>
    </div>
  );
}

/** Katalog umělců: každý záznam je jedna „stěna“ s dílem, jménem a odkazem na portfolio. */
export default function ArtistEntries({ artists }: { artists: Artist[] }) {
  const openArtistPopup = useArtistPopup();

  if (artists.length === 0) return <NoArtistsYet />;

  return (
    <div className="entries">
      {artists.map((artist, i) => (
        <article
          key={artist.nick}
          className="entry"
          data-nick={artist.nick}
         
        >
          <div className="entry-media">
            <a
              className="plate-image"
              href={encodeURI(artist.portfolioUrl)}
              aria-label={`Otevřít portfolio, ${artist.name}`}
              onClick={(e) => {
                e.preventDefault();
                openArtistPopup(artist.nick, e.currentTarget);
              }}
            >
              <Image
                src={encodeURI(artist.image)}
                alt={artist.imageAlt}
                width={artist.imageWidth}
                height={artist.imageHeight}
                sizes="(max-width: 960px) 90vw, 360px"
              />
            </a>
          </div>
          <div className="entry-body">
            <h3 className="entry-name">{artist.name}</h3>
            <p className="entry-field">{artist.fieldLabel}</p>
            <p className="entry-desc">{artist.description}</p>
            <p className="label">{artist.location}</p>
            <div className="entry-actions">
              <a
                className="btn"
                href={encodeURI(artist.portfolioUrl)}
                onClick={(e) => {
                  e.preventDefault();
                  openArtistPopup(artist.nick, e.currentTarget.closest(".entry")?.querySelector<HTMLElement>(".plate-image") ?? null);
                }}
              >
                Otevřít portfolio
              </a>
              <a className="text-cta" href={`/artist?nick=${artist.nick}`}>
                O umělci
              </a>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
