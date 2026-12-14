import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuideEditor from "@/components/zakulisi/GuideEditor";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import { getPortalAccess } from "@/lib/zakulisi/access";
import { UUID } from "@/lib/zakulisi/api";
import { getGuideById } from "@/lib/zakulisi/store";
import { DISCIPLINES, TOPICS } from "@/lib/zakulisi/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Upravit návod" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ulozeno?: string }> };

export default async function EditGuidePage({ params, searchParams }: Props) {
  const { id } = await params;
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next={`/zakulisi/sprava/navody/${encodeURIComponent(id)}`} />;
  if (!access.admin || !UUID.test(id)) notFound();
  const guide = await getGuideById(id);
  if (!guide) notFound();
  const { ulozeno } = await searchParams;

  return (
    <>
      <a className="back-link" href="/zakulisi/sprava">
        ← Zpět do správy
      </a>
      <header className="page-head">
        <h1 className="title">Upravit návod</h1>
        {ulozeno && (
          <p className="status" data-state="ok" role="status">
            Návod je uložený.
          </p>
        )}
      </header>
      <div className="grid">
        <GuideEditor
          topics={[...TOPICS]}
          disciplines={DISCIPLINES}
          guide={{
            id: guide.id,
            slug: guide.slug,
            title: guide.title,
            summary: guide.summary,
            body: guide.body,
            topic: guide.topic,
            disciplines: guide.disciplines,
            author_label: guide.author_label,
            featured_rank: guide.featured_rank,
            status: guide.status,
          }}
        />
      </div>
    </>
  );
}
