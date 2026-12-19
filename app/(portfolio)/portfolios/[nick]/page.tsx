import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import AnellyDesign from "@/components/portfolio/AnellyDesign";
import Art3misDesign from "@/components/portfolio/Art3misDesign";
import PortfolioGuard from "@/components/portfolio/PortfolioGuard";
import { getPortfolio } from "@/lib/portfolio/store";

// Portfolio umělce z tabulky portfolios. Umělec ho upravuje ve VeVit účtu a změny jsou vidět
// hned, proto se stránka vždy vykresluje znovu (a obrázky mají podepsané odkazy s krátkou platností).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const load = cache(getPortfolio);

export async function generateMetadata({ params }: { params: Promise<{ nick: string }> }): Promise<Metadata> {
  const { nick } = await params;
  const p = await load(nick);
  if (!p) return { title: "Stránka nenalezena", robots: { index: false } };
  const c = p.content;
  return {
    title: c.name,
    description: c.intro ?? c.tagline,
    alternates: { canonical: `/portfolios/${p.nick}` },
  };
}

export default async function PortfolioPage({ params }: { params: Promise<{ nick: string }> }) {
  const { nick } = await params;
  const p = await load(nick);
  if (!p) notFound();
  return (
    <>
      {p.design === "art3mis" ? <Art3misDesign portfolio={p} /> : <AnellyDesign portfolio={p} />}
      {p.protected && <PortfolioGuard />}
    </>
  );
}
