import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LoginPrompt from "@/components/LoginPrompt";
import { getSession, safeNext } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Přihlášení",
  robots: { index: false },
};

const ERRORS: Record<string, string> = {
  vyprsel: "Přihlášení trvalo příliš dlouho. Zkuste to prosím znovu.",
  state: "Přihlášení se nepovedlo ověřit. Začněte ho prosím znovu z této stránky.",
  pouzity: "Tento odkaz na přihlášení už byl použitý. Zkuste to prosím znovu.",
  nedostupne: "Přihlášení je dočasně nedostupné. Zkuste to prosím za chvíli.",
  nenastaveno: "Přihlášení VeVit účtem zatím není nastavené.",
};

type Props = { searchParams: Promise<{ next?: string; chyba?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next: rawNext, chyba } = await searchParams;
  const next = safeNext(rawNext);
  if (await getSession()) redirect(next);
  const error = chyba ? ERRORS[chyba] ?? "Přihlášení se nepovedlo. Zkuste to prosím znovu." : null;

  return (
    <div className="page">
      <div className="wrap wrap--narrow">
        <header className="page-head">
          <span className="label">VeVit účet</span>
          <h1 className="display">Přihlášení</h1>
        </header>
        {error && (
          <p className="field-error login-error" role="alert">
            {error}
          </p>
        )}
        <LoginPrompt next={next} title="Pokračujte VeVit účtem" />
      </div>
    </div>
  );
}
