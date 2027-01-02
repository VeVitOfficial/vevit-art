import type { Metadata } from "next";
import GuideBrowser from "@/components/studio/GuideBrowser";
import TipForm from "@/components/zakulisi/TipForm";
import { backstage } from "@/lib/studio/server/backstage";
import { studioPage } from "@/lib/studio/server/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Zákulisí" };

export default function StudioBackstage() {
  return studioPage("/atelier/zakulisi", async ({ user, admin }) => {
    const { guides, tips, mine, topics, disciplines } = await backstage(user.uid, admin);
    return (
      <>
        <header className="sh-head"><h1 className="title">Zákulisí</h1>{admin && <a className="st-chip" href="/zakulisi/sprava">Správa</a>}</header>
        <GuideBrowser topics={topics} disciplines={disciplines} guides={guides} tips={tips} />
        <section className="sh-section" id="tip">
          <h2 className="subtitle">Poraď ostatním</h2>
          <TipForm disciplines={disciplines} topics={topics} />
          {mine.length > 0 && <ul className="st-list">{mine.map((t) => <li key={t.id}><span>{t.body}</span><span>{t.status}</span></li>)}</ul>}
        </section>
      </>
    );
  });
}
