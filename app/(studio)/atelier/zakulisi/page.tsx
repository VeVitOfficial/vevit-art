import type { Metadata } from "next";
import GuideBrowser from "@/components/studio/GuideBrowser";
import TipForm from "@/components/zakulisi/TipForm";
import { guideMarks } from "@/lib/studio/server/guides";
import { studioPage } from "@/lib/studio/server/page";
import { listGuides, listMyTips, listTips } from "@/lib/zakulisi/store";
import { DISCIPLINES, TOPICS, disciplineLabel, disciplinesLabel, topicLabel } from "@/lib/zakulisi/taxonomy";
import { readingMinutes } from "@/lib/zakulisi/text";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Zákulisí" };
const STATUS = { pending: "čeká na schválení", approved: "zveřejněno", rejected: "zamítnuto", hidden: "skryto" };

export default function StudioBackstage() {
  return studioPage("/atelier/zakulisi", async ({ user, admin }) => {
    const [guides, tips, mine, marks] = await Promise.all([
      listGuides({ includeDrafts: admin }), listTips({ status: "approved", limit: 60 }), listMyTips(user.uid), guideMarks(user.uid),
    ]);
    return (
      <>
        <header className="sh-head"><h1 className="title">Zákulisí</h1>{admin && <a className="st-chip" href="/zakulisi/sprava">Správa</a>}</header>
        <GuideBrowser
          topics={TOPICS.map((t) => ({ id: t.id, label: t.label }))}
          disciplines={DISCIPLINES}
          guides={guides.map((g) => ({
            id: g.id, slug: g.slug, title: g.title, summary: g.summary, topic: g.topic, topicLabel: topicLabel(g.topic), disciplines: g.disciplines, forWhom: disciplinesLabel(g.disciplines),
            minutes: readingMinutes(g.body), draft: g.status === "draft", featured: g.featured_rank, text: g.body, saved: marks[g.id]?.saved ?? false, read: marks[g.id]?.read ?? false,
          }))}
          tips={tips.map((t) => ({ id: t.id, body: t.body, author: t.author_name, topic: t.topic, topicLabel: topicLabel(t.topic), discipline: t.discipline, forWhom: disciplineLabel(t.discipline) }))}
        />
        <section className="sh-section" id="tip">
          <h2 className="subtitle">Poraď ostatním</h2>
          <TipForm disciplines={DISCIPLINES} topics={TOPICS.map((t) => ({ id: t.id, label: t.label }))} />
          {mine.length > 0 && <ul className="st-list">{mine.map((t) => <li key={t.id}><span>{t.body}</span><span>{STATUS[t.status]}</span></li>)}</ul>}
        </section>
      </>
    );
  });
}
