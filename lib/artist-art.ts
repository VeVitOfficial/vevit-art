import "server-only";
import { artUrl } from "@/lib/art-token";
import type { Artist } from "@/lib/artists";

/** Umělec s podepsaným odkazem na dílo (platí 10–20 minut). Počítá se při každém vykreslení. */
export type ArtistWithArt = Artist & { imageSrc: string };

export function withArt(artist: Artist): ArtistWithArt {
  return { ...artist, imageSrc: artUrl(artist.artPath) };
}

export function withArtAll(artists: Artist[]): ArtistWithArt[] {
  return artists.map(withArt);
}
