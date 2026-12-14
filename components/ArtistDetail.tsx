"use client";

import Image from "next/image";
import { useArtistPopup } from "./ArtistPopupProvider";
import type { Artist } from "@/lib/artists";

export default function ArtistDetail({ artist }: { artist: Artist }) {
  const openArtistPopup = useArtistPopup();
  const skills = artist.skills ?? [];

  return (
    <article className="grid">
      <figure className="profile-media plate">
        <div className="plate-image">
          <Image
            src={encodeURI(artist.image)}
            alt={artist.imageAlt}
            width={artist.imageWidth}
            height={artist.imageHeight}
            sizes="(max-width: 960px) 90vw, 460px"
            priority
          />
        </div>
      </figure>
      <div className="profile-body">
        <h1 className="display">{artist.name}</h1>
        <p className="entry-field">{artist.fieldLabel}</p>
        <p className="lede">{artist.longDescription}</p>
        <dl className="facts">
          <dt>Lokalita</dt>
          <dd>{artist.location}</dd>
          <dt>Členem od</dt>
          <dd>{artist.joinDate}</dd>
        </dl>
        {skills.length > 0 && (
          <div>
            <h2 className="label" style={{ marginBottom: 10 }}>
              Dovednosti
            </h2>
            <ul className="chips">
              {skills.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <a
          href={encodeURI(artist.portfolioUrl)}
          className="btn"
          onClick={(e) => {
            e.preventDefault();
            openArtistPopup(artist.nick, e.currentTarget);
          }}
        >
          Otevřít portfolio
        </a>
      </div>
    </article>
  );
}
