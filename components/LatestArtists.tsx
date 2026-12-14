import ArtistEntries from "./ArtistEntries";
import { getLatestArtists } from "@/lib/artists";
import { withArtAll } from "@/lib/artist-art";

// Serverová komponenta: podepsané odkazy na díla se počítají při vykreslení.
export default function LatestArtists() {
  return <ArtistEntries artists={withArtAll(getLatestArtists(3))} />;
}
