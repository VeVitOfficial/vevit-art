"use client";

import { useArtistPopup } from "./ArtistPopupProvider";
import ProtectedArt from "./ProtectedArt";
import type { ArtistWithArt } from "@/lib/artist-art";

/** Dvě „zavěšená“ díla v hero: tvorba členů, každé s popiskem. */
export default function HeroPlates({ artists }: { artists: ArtistWithArt[] }) {
  const openArtistPopup = useArtistPopup();
  const featured = artists.slice(0, 2);
  if (featured.length === 0) return null;

  return (
    <div className="plates">
      {featured.map((artist) => (
        <figure className="plate" key={artist.nick}>
          <a
            className="plate-image"
            href={encodeURI(artist.portfolioUrl)}
            aria-label={`Otevřít portfolio, ${artist.name}`}
            onClick={(e) => {
              e.preventDefault();
              openArtistPopup(artist.nick, e.currentTarget);
            }}
          >
            <ProtectedArt
              src={artist.imageSrc}
              alt={artist.imageAlt}
              width={artist.imageWidth}
              height={artist.imageHeight}
            />
          </a>
          <figcaption>
            <strong>{artist.name}</strong>
            {artist.fieldLabel}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
