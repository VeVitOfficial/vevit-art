import { notFound, redirect } from "next/navigation";
import { getArtistByNick } from "@/lib/artists";
import { getPortfolio } from "@/lib/portfolio/store";
import { shortLinkTarget } from "@/lib/short-link";

// Krátký odkaz vevit.art/<nick> (umělci ho mají jako odkaz na svém uměleckém profilu).
// Statické stránky a soubory z public/ mají přednost, sem dojde jen neznámá adresa o jedné úrovni.

type Props = { params: Promise<{ nick: string }> };

export default async function ShortLinkPage({ params }: Props) {
  const nick = (await params).nick.toLowerCase();
  const onHomepage = Boolean(getArtistByNick(nick));
  const hasPortfolio = onHomepage || Boolean(await getPortfolio(nick));
  const target = shortLinkTarget(nick, { onHomepage, hasPortfolio });
  if (!target) notFound();
  redirect(target);
}
