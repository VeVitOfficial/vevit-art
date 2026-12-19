import type { Metadata } from "next";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import TipForm from "@/components/zakulisi/TipForm";
import { artistNameFor, getPortalAccess } from "@/lib/zakulisi/access";
import { listMyTips, type TipStatus } from "@/lib/zakulisi/store";
import { DISCIPLINES, TOPICS } from "@/lib/zakulisi/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Přidat tip" };

const STATE: Record<TipStatus, string> = {
  pending: "Čeká na schválení",
  approved: "Zveřejněno",
  rejected: "Zamítnuto",
  hidden: "Skryto",
};

export default async function AddTipPage() {
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next="/zakulisi/pridat-tip" />;

  const [mine, name] = await Promise.all([listMyTips(access.user.uid), artistNameFor(access.user)]);

  return (
    <>
      <a className="back-link" href="/zakulisi">
        ← Zpět do Zákulisí
      </a>
      <header className="page-head">
        <h1 className="title">Přidat tip</h1>
        <p className="lede">
          Co byste poradili sami sobě na začátku? Krátký tip stačí. Než se zobrazí ostatním pod jménem {name}, projde ho
          tým.
        </p>
      </header>
      <div className="grid zk-form-layout">
        <TipForm disciplines={DISCIPLINES} topics={[...TOPICS]} />
        <aside className="zk-aside" aria-labelledby="zk-mine">
          <p className="label" id="zk-mine">
            Moje tipy
          </p>
          {mine.length === 0 ? (
            <p className="muted">Zatím jste žádný tip neposlali.</p>
          ) : (
            <ul>
              {mine.map((t) => (
                <li key={t.id}>
                  <span>„{t.body.length > 120 ? `${t.body.slice(0, 120)}…` : t.body}“</span>
                  <span className={`zk-state zk-state--${t.status}`}>{STATE[t.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
