import type { Metadata } from "next";
import DrawApp from "@/components/studio/draw/DrawApp";
import { DESIGN_FIELDS } from "@/lib/portfolio/content";
import { studioPage } from "@/lib/studio/server/page";
import { getOwnPortfolio } from "@/lib/studio/server/portfolio";
import { artistNameFor } from "@/lib/zakulisi/access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plátno" };

export default function CanvasPage() {
  return studioPage("/atelier/platno", async ({ user }) => {
    const [artist, portfolio] = await Promise.all([artistNameFor(user), getOwnPortfolio(user.uid).catch(() => null)]);
    return <DrawApp uid={user.uid} artist={artist} canGallery={portfolio !== null && DESIGN_FIELDS[portfolio.design].includes("gallery")} />;
  }, { bare: true });
}
