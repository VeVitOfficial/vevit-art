import LogoutButton from "@/components/LogoutButton";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import { artistNameFor, getPortalAccess } from "@/lib/zakulisi/access";
import { listGuides, listTips, type Guide } from "@/lib/zakulisi/store";
import {
  DISCIPLINES,
  TOPICS,
  disciplineLabel,
  disciplinesLabel,
  isDiscipline,
  isTopic,
  topicLabel,
  type DisciplineId,
  type TopicId,
} from "@/lib/zakulisi/taxonomy";
import { readingMinutes } from "@/lib/zakulisi/text";

export const dynamic = "force-dynamic";

type Search = { obor?: string; tema?: string; q?: string };
type Props = { searchParams: Promise<Search> };

/** Odkaz filtru: změní jeden parametr, ostatní ponechá. */
function hrefWith(current: Search, key: keyof Search, value: string | null): string {
  const params = new URLSearchParams();
  for (const k of ["obor", "tema", "q"] as const) {
    const v = k === key ? value : current[k];
    if (v) params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `/zakulisi?${qs}` : "/zakulisi";
}

function GuideMeta({ guide }: { guide: Guide }) {
  return (
    <span className="zk-guide-meta">
      <strong>{disciplinesLabel(guide.disciplines)}</strong>
      <span>
        {guide.author_label} · {readingMinutes(guide.body)} min
      </span>
      {guide.status === "draft" && <span className="zk-draft">Koncept</span>}
    </span>
  );
}

export default async function ZakulisiPage({ searchParams }: Props) {
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next="/zakulisi" />;

  const sp = await searchParams;
  const topic: TopicId | undefined = isTopic(sp.tema) ? sp.tema : undefined;
  const discipline: DisciplineId | undefined = isDiscipline(sp.obor) ? sp.obor : undefined;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const current: Search = { obor: discipline, tema: topic, q: q || undefined };
  const filtered = Boolean(topic || discipline || q);

  const [guides, tips, name] = await Promise.all([
    listGuides({ topic, discipline, q, includeDrafts: access.admin }),
    listTips({ status: "approved", topic, discipline, q, limit: 8 }),
    artistNameFor(access.user),
  ]);
  const starters = filtered
    ? []
    : guides
        .filter((g) => g.status === "published" && g.featured_rank != null)
        .sort((a, b) => (a.featured_rank ?? 9) - (b.featured_rank ?? 9));
  const groups = TOPICS.map((t) => ({ ...t, items: guides.filter((g) => g.topic === t.id) })).filter(
    (g) => g.items.length > 0
  );

  return (
    <>
      <header className="zk-head">
        <div className="zk-head-text">
          <p className="label">Jen pro umělce VeVit Art</p>
          <h1 className="display">Zákulisí</h1>
          <p className="lede">
            Návody, tipy a triky, které by se hodily už na začátku. Od týmu VeVit Art i od umělců, kteří si tím už
            prošli.
          </p>
        </div>
        <div className="zk-account">
          <span className="muted">
            Přihlášeni jako <strong>{name}</strong>
          </span>
          <a className="btn" href="/atelier">
            Otevřít VeVit Ateliér
          </a>
          {access.admin && (
            <a className="btn btn--ghost" href="/zakulisi/sprava">
              Správa
            </a>
          )}
          <LogoutButton />
        </div>
      </header>

      <nav className="zk-filters" aria-label="Filtr návodů a tipů">
        <div className="zk-filter">
          <span className="zk-filter-label" id="zk-f-obor">
            Obor
          </span>
          <ul className="zk-pills" aria-labelledby="zk-f-obor">
            <li>
              <a href={hrefWith(current, "obor", null)} aria-current={!discipline ? "true" : undefined}>
                Všechny obory
              </a>
            </li>
            {DISCIPLINES.map((d) => (
              <li key={d.id}>
                <a href={hrefWith(current, "obor", d.id)} aria-current={discipline === d.id ? "true" : undefined}>
                  {d.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="zk-filter">
          <span className="zk-filter-label" id="zk-f-tema">
            Téma
          </span>
          <ul className="zk-pills" aria-labelledby="zk-f-tema">
            <li>
              <a href={hrefWith(current, "tema", null)} aria-current={!topic ? "true" : undefined}>
                Vše
              </a>
            </li>
            {TOPICS.map((t) => (
              <li key={t.id}>
                <a href={hrefWith(current, "tema", t.id)} aria-current={topic === t.id ? "true" : undefined}>
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <form className="zk-filter" action="/zakulisi" method="get" role="search">
          <label className="zk-filter-label" htmlFor="zk-q">
            Hledat
          </label>
          <div className="zk-search">
            {discipline && <input type="hidden" name="obor" value={discipline} />}
            {topic && <input type="hidden" name="tema" value={topic} />}
            <input id="zk-q" type="search" name="q" defaultValue={q} maxLength={80} placeholder="Hledat v návodech a tipech…" />
            <button className="btn btn--ghost" type="submit">
              Hledat
            </button>
          </div>
        </form>
      </nav>

      {starters.length > 0 && (
        <section className="zk-section" aria-labelledby="zk-start">
          <h2 className="zk-section-title" id="zk-start">
            Začněte tady
          </h2>
          <div className="zk-starter">
            {starters.map((g, i) => (
              <a key={g.id} href={`/zakulisi/${g.slug}`}>
                <span className="zk-starter-num" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="label">{topicLabel(g.topic)}</span>
                <span className="zk-starter-title">{g.title}</span>
                <span className="zk-desc">{g.summary}</span>
                <span className="zk-meta">
                  {g.author_label} · {readingMinutes(g.body)} min čtení
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="zk-section" aria-labelledby="zk-guides">
        <div className="zk-section-row">
          <h2 className="zk-section-title" id="zk-guides">
            {filtered ? "Nalezené návody" : "Všechny návody"}
          </h2>
          {filtered && (
            <a className="text-cta" href="/zakulisi">
              Zrušit filtr
            </a>
          )}
        </div>
        {groups.length === 0 ? (
          <p className="zk-empty">{filtered ? "Tomu filtru zatím žádný návod neodpovídá." : "Návody se právě chystají."}</p>
        ) : (
          groups.map((group) => (
            <div key={group.id}>
              <p className="label zk-group-label">{group.label}</p>
              <ul className="zk-guides">
                {group.items.map((g) => (
                  <li key={g.id}>
                    <a href={`/zakulisi/${g.slug}`}>
                      <span className="zk-guide-title">{g.title}</span>
                      <span className="zk-desc">{g.summary}</span>
                    </a>
                    <GuideMeta guide={g} />
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="zk-section" aria-labelledby="zk-tips">
        <div className="zk-section-row">
          <h2 className="zk-section-title" id="zk-tips">
            Rychlé tipy
          </h2>
          <a className="btn btn--ghost" href="/zakulisi/pridat-tip">
            + Přidat vlastní tip
          </a>
        </div>
        {tips.length === 0 ? (
          <p className="zk-empty">
            {filtered ? "Tomu filtru zatím žádný tip neodpovídá." : "Zatím tu žádné tipy nejsou. Pošlete první!"}
          </p>
        ) : (
          <ul className="zk-tips">
            {tips.map((t) => (
              <li key={t.id}>
                <blockquote>„{t.body}“</blockquote>
                <p className="zk-tip-by">
                  <strong>{t.author_name}</strong> · {disciplineLabel(t.discipline)} · {topicLabel(t.topic)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
