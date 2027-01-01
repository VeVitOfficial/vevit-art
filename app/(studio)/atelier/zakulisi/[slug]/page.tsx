import { notFound } from "next/navigation";
import GuideFooter from "@/components/studio/GuideFooter";
import Markdown from "@/components/zakulisi/Markdown";
import { guideMarks } from "@/lib/studio/server/guides";
import { studioPage } from "@/lib/studio/server/page";
import { getGuideBySlug } from "@/lib/zakulisi/store";
import { disciplinesLabel, topicLabel } from "@/lib/zakulisi/taxonomy";
import { headingsOf, readingMinutes } from "@/lib/zakulisi/text";

export const dynamic = "force-dynamic";

export default async function StudioGuide({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return studioPage(`/atelier/zakulisi/${encodeURIComponent(slug)}`, async ({ user, admin }) => {
    const guide = /^[a-z0-9-]{1,80}$/.test(slug) ? await getGuideBySlug(slug) : null;
    if (!guide || (guide.status !== "published" && !admin)) notFound();
    const marks = await guideMarks(user.uid);
    const toc = headingsOf(guide.body);
    return (
      <article className="gd">
        <a className="text-cta" href="/atelier/zakulisi">← Zákulisí</a>
        <h1 className="title">{guide.title}</h1>
        <p className="lede">{guide.summary}</p>
        <p className="muted">{topicLabel(guide.topic)}, {disciplinesLabel(guide.disciplines).toLowerCase()} · {guide.author_label} · {readingMinutes(guide.body)} min</p>
        {toc.length > 2 && <details className="gd-toc"><summary>Obsah</summary><ol>{toc.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol></details>}
        <div className="zk-body zk-body--wide"><Markdown source={guide.body} /></div>
        <GuideFooter id={guide.id} saved={marks[guide.id]?.saved ?? false} read={marks[guide.id]?.read ?? false} />
      </article>
    );
  });
}
