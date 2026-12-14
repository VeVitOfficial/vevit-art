import LogoutButton from "@/components/LogoutButton";
import { accountUrl } from "@/lib/auth";
import type { PortalAccess } from "@/lib/zakulisi/access";

const LockIcon = () => (
  <span className="zk-lock" aria-hidden="true">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  </span>
);

/** Co uvidí ten, kdo do Zákulisí nemůže: nepřihlášený, bez ranku, nebo když vevit.cz neodpovídá. */
export default function PortalLocked({ access, next }: { access: Exclude<PortalAccess, { state: "ok" }>; next: string }) {
  if (access.state === "anon") {
    const start = `/api/auth/sso/start?next=${encodeURIComponent(next)}`;
    const dev = process.env.NODE_ENV === "development" ? `/api/auth/dev?next=${encodeURIComponent(next)}` : null;
    return (
      <section className="zk-locked" aria-labelledby="zk-locked-title">
        <LockIcon />
        <p className="label">Zákulisí</p>
        <h1 className="title" id="zk-locked-title">
          Jen pro umělce VeVit Art
        </h1>
        <p>
          Návody, tipy a triky od týmu i od zkušenějších umělců. Přihlaste se stejným VeVit účtem, se kterým jste
          podávali přihlášku.
        </p>
        <a className="btn" href={start}>
          Přihlásit se VeVit účtem
        </a>
        <p className="small">
          Ještě nejste umělcem VeVit Art? <a href="/stat-se-umelcem">Podejte přihlášku</a>, přístup se vám otevře hned
          po odeslání. Nemáte VeVit účet?{" "}
          <a href={`${accountUrl()}/account/register`} target="_blank" rel="noopener noreferrer">
            Založte si ho na vevit.cz<span className="sr-only"> (otevře se v novém okně)</span>
          </a>
          .
        </p>
        {dev && (
          <p className="field-hint">
            Vývoj: <a href={dev}>přihlásit testovacím účtem</a>
          </p>
        )}
      </section>
    );
  }

  const unavailable = access.state === "unavailable";
  return (
    <section className="zk-locked" aria-labelledby="zk-locked-title">
      <LockIcon />
      <p className="label">Zákulisí</p>
      <h1 className="title" id="zk-locked-title">
        {unavailable ? "Zákulisí je dočasně nedostupné" : "Sem zatím nemáte přístup"}
      </h1>
      {unavailable ? (
        <p>Nepodařilo se ověřit váš přístup u VeVit účtu. Zkuste to prosím za chvíli znovu.</p>
      ) : (
        <p>
          Zákulisí je pro umělce VeVit Art. Váš účet zatím nemá rank artist. Dostanete ho hned po odeslání přihlášky.
        </p>
      )}
      {unavailable ? (
        <a className="btn" href={next}>
          Zkusit znovu
        </a>
      ) : (
        <a className="btn" href="/stat-se-umelcem">
          Podat přihlášku
        </a>
      )}
      <div className="zk-account">
        <span className="muted">Přihlášeni jako {access.user.email || access.user.nick}</span>
        <LogoutButton />
      </div>
    </section>
  );
}
