import LatestCards from "./LatestCards";
import { listLatestPortfolios } from "@/lib/portfolio/store";
import { artUrl } from "@/lib/art-token";

// Serverová komponenta: nejnovější portfolia z databáze při každém vykreslení,
// podepsané odkazy na díla se počítají tady.
export default async function LatestArtists() {
  const portfolios = await listLatestPortfolios(2);
  return (
    <LatestCards
      cards={portfolios.map(({ nick, content }) => {
        const image = content.heroImage ?? content.gallery[0];
        return {
          nick,
          name: content.name || nick,
          field: content.tagline,
          image: image && {
            src: artUrl(image.path),
            alt: image.alt,
            width: image.width,
            height: image.height,
          },
        };
      })}
    />
  );
}
