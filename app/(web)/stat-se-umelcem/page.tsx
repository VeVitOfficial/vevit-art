import type { Metadata } from "next";
import ApplicationForm, { Requirements } from "@/components/ApplicationForm";
import LoginPrompt from "@/components/LoginPrompt";
import LogoutButton from "@/components/LogoutButton";
import { getSession } from "@/lib/auth";
import { getProfile, type ArtistProfile } from "@/lib/db";
import { getPortfolio } from "@/lib/portfolio/store";
import { portfolioShortUrl } from "@/lib/short-link";

const STATUS: Record<ArtistProfile["status"], { title: string; text: string }> = {
  pending: {
    title: "Přihlášku už máme",
    text: "Posuzujeme ji a ozveme se vám e-mailem. Svůj profil už vidíte a upravíte ve VeVit účtu na vevit.cz. Mezitím se připojte na Discord a přidejte si VeVit Art do bia.",
  },
  accepted: {
    title: "Jste členem VeVit Art",
    text: "Svůj umělecký profil a nabídky spolupráce najdete ve VeVit účtu na vevit.cz.",
  },
  rejected: {
    title: "Tentokrát to nevyšlo",
    text: "Přihlášku jsme tentokrát nepřijali. Podrobnosti najdete v e-mailu, případně napište na info@vevit.art.",
  },
};

export const metadata: Metadata = {
  title: "Stát se umělcem",
  description:
    "Přihlaste se do VeVit Art. Vyplňte přihlášku, pošlete ukázky své tvorby a připravíme vám vlastní online portfolio zdarma.",
  alternates: { canonical: "https://vevit.art/stat-se-umelcem" },
};

export default async function ApplyPage() {
  const user = await getSession();
  // Kdo už přihlášku poslal, vidí její stav; rank artist dostal hned po odeslání, údaje upravuje ve VeVit účtu.
  const existing = user
    ? await getProfile(user.uid).catch((err) => {
        console.error("apply page: getProfile failed", err);
        return null;
      })
    : null;
  // Přijatý umělec s portfoliem v databázi dostane v požadavcích rovnou jeho adresu.
  const portfolio =
    existing?.status === "accepted" && existing.public_nick
      ? await getPortfolio(existing.public_nick).catch((err) => {
          console.error("apply page: getPortfolio failed", err);
          return null;
        })
      : null;
  const portfolioUrl = portfolio ? portfolioShortUrl(portfolio.nick) : null;

  return (
    <div className="page">
      <div className="wrap grid apply-layout">
        <header className="page-head apply-intro">
          <h1 className="display">
            Stát se umělcem
          </h1>
          <p className="lede">
            Řekněte nám o sobě a o své tvorbě. Z přihlášky vám připravíme vlastní portfolio na vevit.art, stejně jako
            mají naši současní umělci.
          </p>
          <ol className="apply-how">
            <li>Přihlásíte se svým VeVit účtem.</li>
            <li>Vyplníte přihlášku a pošlete ukázky tvorby.</li>
            <li>Na e-mail vám přijde potvrzení s přepisem přihlášky.</li>
            <li>Připojíte se na náš Discord a přidáte si VeVit Art do bia.</li>
            <li>Ozveme se vám a společně připravíme vaše portfolio. Odkaz na něj si pak dáte na svůj umělecký profil.</li>
            <li>Hned po odeslání se vám ve VeVit účtu na vevit.cz odemkne sekce VeVit Art s vaším profilem.</li>
          </ol>
        </header>
        {!user ? (
          <LoginPrompt next="/stat-se-umelcem" />
        ) : (
          <div className="apply-main">
            <div className="signed-in">
              <span className="muted">Přihlášeni jako {user.email}</span>
              <LogoutButton />
            </div>
            {existing ? (
              <section className="form next-steps" aria-labelledby="applied-title">
                <h2 className="title" id="applied-title">
                  {STATUS[existing.status].title}
                </h2>
                <p className="prose">{STATUS[existing.status].text}</p>
                {existing.status !== "rejected" && <Requirements types={existing.data.typy} portfolioUrl={portfolioUrl} />}
                {existing.status !== "rejected" && (
                  <a className="btn" href="https://www.vevit.cz/account/art">
                    Otevřít můj profil na vevit.cz
                  </a>
                )}
              </section>
            ) : (
              <ApplicationForm account={{ email: user.email, nick: user.nick, name: user.name }} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
