import ArtistEntries from "./ArtistEntries";
import { artistsData } from "@/lib/artists";
import { withArtAll } from "@/lib/artist-art";

// Serverová komponenta: podepsané odkazy na díla se počítají při vykreslení.
export default function ArtistsGrid() {
  return <ArtistEntries artists={withArtAll(artistsData)} />;
}
