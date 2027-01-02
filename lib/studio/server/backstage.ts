import "server-only";
import { guideMarks } from "@/lib/studio/server/guides";
import { listGuides, listMyTips, listTips, type TipStatus } from "@/lib/zakulisi/store";
import { DISCIPLINES, TOPICS, disciplineLabel, disciplinesLabel, topicLabel } from "@/lib/zakulisi/taxonomy";
import { readingMinutes } from "@/lib/zakulisi/text";

const STATUS: Record<TipStatus, string> = { pending: "čeká na schválení", approved: "zveřejněno", rejected: "zamítnuto", hidden: "skryto" };

/** Zákulisí pro jednoho umělce: návody i s textem, tipy a co už má uložené a přečtené. Stejná data pro web i aplikaci pro Android. */
export async function backstage(uid: string, admin: boolean) {
  const [guides, tips, mine, marks] = await Promise.all([
    listGuides({ includeDrafts: admin }), listTips({ status: "approved", limit: 60 }), listMyTips(uid), guideMarks(uid),
  ]);
  return {
    topics: TOPICS.map((t) => ({ id: t.id as string, label: t.label as string })),
    disciplines: DISCIPLINES.map((d) => ({ id: d.id as string, label: d.label as string })),
    guides: guides.map((g) => ({
      id: g.id, slug: g.slug, title: g.title, summary: g.summary, topic: g.topic as string, topicLabel: topicLabel(g.topic), disciplines: g.disciplines as string[],
      forWhom: disciplinesLabel(g.disciplines), author: g.author_label, minutes: readingMinutes(g.body), draft: g.status === "draft", featured: g.featured_rank,
      text: g.body, saved: marks[g.id]?.saved ?? false, read: marks[g.id]?.read ?? false,
    })),
    tips: tips.map((t) => ({
      id: t.id, body: t.body, author: t.author_name, topic: t.topic as string, topicLabel: topicLabel(t.topic), discipline: t.discipline as string, forWhom: disciplineLabel(t.discipline),
    })),
    mine: mine.map((t) => ({ id: t.id, body: t.body, status: STATUS[t.status] })),
  };
}
