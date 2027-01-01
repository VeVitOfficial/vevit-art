import LogoutButton from "@/components/LogoutButton";
import AndroidApp from "@/components/studio/AndroidApp";
import RecentDrawings from "@/components/studio/RecentDrawings";
import { Icon } from "@/components/studio/icons";
import { promptFor, todayInPrague } from "@/lib/studio/prompts";
import { guideMarks } from "@/lib/studio/server/guides";
import { studioPage } from "@/lib/studio/server/page";
import { getOwnPortfolio, previews } from "@/lib/studio/server/portfolio";
import { artistNameFor } from "@/lib/zakulisi/access";
import { listGuides } from "@/lib/zakulisi/store";
import { readingMinutes } from "@/lib/zakulisi/text";

export const dynamic = "force-dynamic";

/** Výpadek jedné části nesmí shodit celý přehled. */
async function soft<T>(what: string, p: Promise<T>, fallback: T): Promise<T> {
  try { return await p; } catch (e) { console.error(`[studio/prehled] ${what}`, e); return fallback; }
}

export default function StudioHome() {
  return studioPage("/atelier", async ({ user }) => {
    const [name, portfolio, guides, marks] = await Promise.all([
      artistNameFor(user),
      soft("portfolio", getOwnPortfolio(user.uid), null),
      soft("návody", listGuides(), []),
      soft("záložky", guideMarks(user.uid), {}),
    ]);
    const prompt = promptFor(todayInPrague());
    const unread = guides.filter((g) => !marks[g.id]?.read).sort((a, b) => Number(marks[b.id]?.saved ?? false) - Number(marks[a.id]?.saved ?? false)).slice(0, 3);
    const images = portfolio ? Object.values(previews(portfolio.content)).slice(0, 4) : [];
    return (
      <>
        <header className="sh-head"><h1 className="title">Ahoj, {name}</h1><LogoutButton /></header>

        <section className="hm-prompt" aria-labelledby="hm-prompt">
          <div>
            <p>Dnešní výzva</p>
            <h2 id="hm-prompt">{prompt.subject}</h2>
            <p>Omezení: {prompt.limit}</p>
          </div>
          <a className="st-btn" href={`/atelier/platno?tema=${encodeURIComponent(prompt.subject)}`}><Icon name="draw" size={20} /> Začít kreslit</a>
        </section>

        <section className="sh-section"><div className="sh-row"><h2 className="subtitle">Pokračovat v kresbě</h2><a className="text-cta" href="/atelier/kresby">Všechny kresby</a></div><RecentDrawings uid={user.uid} limit={4} /></section>

        <div className="hm-two">
          <section className="sh-section">
            <div className="sh-row"><h2 className="subtitle">Portfolio</h2>{portfolio && <a className="text-cta" href="/atelier/portfolio">Upravit</a>}</div>
            {portfolio ? (
              <>
                {images.length > 0 && <div className="hm-images">{images.map((src) => <img key={src} src={src} alt="" draggable={false} />)}</div>}
                <p className="muted">vevit.art/{portfolio.nick}</p>
              </>
            ) : <p className="muted">Zatím ho nemáš zveřejněné. Jakmile ti ho tým připraví, budeš ho upravovat tady.</p>}
          </section>
          <section className="sh-section">
            <div className="sh-row"><h2 className="subtitle">Ze Zákulisí</h2><a className="text-cta" href="/atelier/zakulisi">Otevřít</a></div>
            {unread.length ? (
              <ul className="st-list">{unread.map((g) => <li key={g.id}><a href={`/atelier/zakulisi/${g.slug}`}>{g.title}</a><span>{readingMinutes(g.body)} min{marks[g.id]?.saved ? " · uloženo" : ""}</span></li>)}</ul>
            ) : <p className="muted">{guides.length ? "Všechno máš přečtené." : "Návody se právě chystají."}</p>}
          </section>
        </div>

        <AndroidApp />
      </>
    );
  });
}
