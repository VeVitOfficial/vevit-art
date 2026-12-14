import { accountUrl } from "@/lib/auth";

/** Výzva k přihlášení VeVit účtem (server komponenta). */
export default function LoginPrompt({ next, title = "Přihlaste se VeVit účtem" }: { next: string; title?: string }) {
  const start = `/api/auth/sso/start?next=${encodeURIComponent(next)}`;
  const dev = process.env.NODE_ENV === "development" ? `/api/auth/dev?next=${encodeURIComponent(next)}` : null;
  return (
    <section className="form login-prompt" aria-labelledby="login-title">
      <h2 className="subtitle" id="login-title">
        {title}
      </h2>
      <p className="prose">
        Přihlášku podáváte se svým VeVit účtem, stejným jako na vevit.cz. Po odeslání v něm budete upravovat údaje
        o sobě a po přijetí tam uvidíte i nabídky spolupráce, které vám přijdou.
      </p>
      <a className="btn" href={start}>
        Přihlásit se VeVit účtem
      </a>
      <p className="muted">
        Nemáte účet?{" "}
        <a href={`${accountUrl()}/account/register`} target="_blank" rel="noopener noreferrer">
          Založte si ho na vevit.cz<span className="sr-only"> (otevře se v novém okně)</span>
        </a>{" "}
        a pak se sem vraťte.
      </p>
      {dev && (
        <p className="field-hint">
          Vývoj: <a href={dev}>přihlásit testovacím účtem</a>
        </p>
      )}
    </section>
  );
}
