import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Markdown from "@/components/zakulisi/Markdown";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import { getPortalAccess } from "@/lib/zakulisi/access";
import { getGuideBySlug, listGuides } from "@/lib/zakulisi/store";
import { disciplinesLabel, topicLabel } from "@/lib/zakulisi/taxonomy";
import { headingsOf, readingMinutes } from "@/lib/zakulisi/text";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// Název návodu do titulku jen pro přihlášené umělce; ostatní (i roboti) vidí obecný titulek.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const access = await getPortalAccess();
  if (access.state !== "ok") return {};
  const guide = await getGuideBySlug((await params).slug).catch(() => null);
  return guide ? { title: guide.title } : {};
}

const dateCs = (iso: string) =>
  new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(iso));

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next={`/zakulisi/${encodeURIComponent(slug)}`} />;

  const guide = /^[a-z0-9-]{1,80}$/.test(slug) ? await getGuideBySlug(slug) : null;
  if (!guide || (guide.status !== "published" && !access.admin)) notFound();

  const toc = headingsOf(guide.body);
  const related = (await listGuides({ topic: guide.topic })).filter((g) => g.id !== guide.id).slice(0, 3);

  return (
    <>
      <a className="back-link" href="/zakulisi">
        ← Zpět do Zákulisí
      </a>
      <header className="page-head zk-article-head">
        <p className="label">
          {topicLabel(guide.topic)} · {disciplinesLabel(guide.disciplines)}
        </p>
        <h1 className="display">{guide.title}</h1>
        <p className="lede">{guide.summary}</p>
        <p className="zk-meta">
          {guide.author_label} · aktualizováno {dateCs(guide.updated_at)} · {readingMinutes(guide.body)} min čtení
          {guide.status === "draft" && " · koncept (vidí jen správa)"}
        </p>
        {access.admin && (
          <a className="text-cta" href={`/zakulisi/sprava/navody/${guide.id}`}>
            Upravit návod
          </a>
        )}
      </header>

      <div className="grid zk-article">
        {toc.length > 1 && (
          <nav className="zk-toc" aria-label="Obsah návodu">
            <p className="label">V tomto návodu</p>
            <ol>
              {toc.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`}>{h.text}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className={`zk-body${toc.length > 1 ? "" : " zk-body--wide"}`}>
          <Markdown source={guide.body} />
          {related.length > 0 && (
            <div className="zk-related">
              <p className="label">Navazuje</p>
              {related.map((g) => (
                <a key={g.id} className="text-cta" href={`/zakulisi/${g.slug}`}>
                  {g.title}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
