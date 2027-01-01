import type { Metadata } from "next";
import PortfolioEditor from "@/components/studio/PortfolioEditor";
import { studioPage } from "@/lib/studio/server/page";
import { getOwnPortfolio, previews } from "@/lib/studio/server/portfolio";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portfolio" };

export default function PortfolioPage() {
  return studioPage("/atelier/portfolio", async ({ user }) => {
    const p = await getOwnPortfolio(user.uid);
    if (!p) {
      return (
        <>
          <header className="sh-head"><h1 className="title">Portfolio</h1></header>
          <p className="lede">Portfolio ještě nemáš zveřejněné. Vzhled ti připraví tým VeVit Art po přijetí přihlášky, obsah pak budeš upravovat tady.</p>
          <p className="muted">Mezitím můžeš <a href="/atelier/platno">kreslit</a> a hotové věci sbírat v <a href="/atelier/kresby">Kresbách</a>. Čekáš už dlouho? Napiš na <a href="mailto:info@vevit.art">info@vevit.art</a>.</p>
        </>
      );
    }
    return <PortfolioEditor nick={p.nick} design={p.design} initial={p.content} updatedAt={p.updatedAt} previews={previews(p.content)} />;
  });
}
