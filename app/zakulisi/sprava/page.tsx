import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import TipReview from "@/components/zakulisi/TipReview";
import { getPortalAccess } from "@/lib/zakulisi/access";
import { listGuides, listTips } from "@/lib/zakulisi/store";
import { disciplineLabel, disciplinesLabel, topicLabel } from "@/lib/zakulisi/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Správa" };

const dateCs = (iso: string) =>
  new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(iso));

export default async function AdminPage() {
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next="/zakulisi/sprava" />;
  if (!access.admin) notFound();

  const [pending, approved, guides] = await Promise.all([
    listTips({ status: "pending" }),
    listTips({ status: "approved", limit: 50 }),
    listGuides({ includeDrafts: true }),
  ]);

  return (
    <>
      <a className="back-link" href="/zakulisi">
        ← Zpět do Zákulisí
      </a>
      <header className="page-head">
        <p className="label">Zákulisí</p>
        <h1 className="title">Správa</h1>
      </header>

      <section className="zk-section" aria-labelledby="zk-a-pending">
        <div className="zk-section-row">
          <h2 className="zk-section-title" id="zk-a-pending">
            Tipy ke schválení ({pending.length})
          </h2>
        </div>
        {pending.length === 0 ? (
          <p className="zk-empty">Nic nečeká. Až někdo pošle tip, přijde vám e-mail.</p>
        ) : (
          <ul className="zk-admin-list">
            {pending.map((t) => (
              <li key={t.id}>
                <div className="zk-admin-row">
                  <strong>{t.author_name}</strong>
                  <span className="zk-meta">
                    {disciplineLabel(t.discipline)} · {topicLabel(t.topic)} · {dateCs(t.created_at)}
                  </span>
                </div>
                <TipReview id={t.id} body={t.body} mode="pending" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="zk-section" aria-labelledby="zk-a-guides">
        <div className="zk-section-row">
          <h2 className="zk-section-title" id="zk-a-guides">
            Návody ({guides.length})
          </h2>
          <a className="btn" href="/zakulisi/sprava/navody/novy">
            Nový návod
          </a>
        </div>
        {guides.length === 0 ? (
          <p className="zk-empty">Zatím žádné návody.</p>
        ) : (
          <ul className="zk-guides">
            {guides.map((g) => (
              <li key={g.id}>
                <a href={`/zakulisi/sprava/navody/${g.id}`}>
                  <span className="zk-guide-title">{g.title}</span>
                  <span className="zk-desc">{g.summary}</span>
                </a>
                <span className="zk-guide-meta">
                  <strong>{topicLabel(g.topic)}</strong>
                  <span>{disciplinesLabel(g.disciplines)}</span>
                  {g.status === "draft" ? <span className="zk-draft">Koncept</span> : <span>Zveřejněno</span>}
                  {g.featured_rank && <span>Začněte tady: {g.featured_rank}.</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="zk-section" aria-labelledby="zk-a-approved">
        <div className="zk-section-row">
          <h2 className="zk-section-title" id="zk-a-approved">
            Zveřejněné tipy
          </h2>
        </div>
        {approved.length === 0 ? (
          <p className="zk-empty">Zatím žádné.</p>
        ) : (
          <ul className="zk-admin-list">
            {approved.map((t) => (
              <li key={t.id}>
                <div className="zk-admin-row">
                  <span>
                    <strong>{t.author_name}</strong>: „{t.body}“
                  </span>
                  <span className="zk-meta">
                    {disciplineLabel(t.discipline)} · {topicLabel(t.topic)}
                  </span>
                </div>
                <TipReview id={t.id} body={t.body} mode="approved" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
