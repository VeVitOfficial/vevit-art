import type { Metadata } from "next";
import LatestArtists from "@/components/LatestArtists";
import HeroPlates from "@/components/HeroPlates";
import ProtectedArt from "@/components/ProtectedArt";
import { artistsData } from "@/lib/artists";
import { withArtAll } from "@/lib/artist-art";
import { artUrl } from "@/lib/art-token";
import PartnerForm from "@/components/PartnerForm";
import CopyEmailButton from "@/components/CopyEmailButton";

export const metadata: Metadata = {
  title: "VeVit Art",
  alternates: { canonical: "https://vevit.art/" },
};

// Podepsané odkazy na díla platí 10–20 minut, proto se stránka vykresluje při každém
// požadavku. Statické HTML (nebo ISR) by po čase obsahovalo vypršelé odkazy.
export const dynamic = "force-dynamic";

const activeOfferings = [
  {
    title: "Portfolio zdarma",
    desc: "Vlastní online portfolio, kde prezentujete svou tvorbu zcela zdarma a bez starostí s technikou.",
  },
  {
    title: "Komunitní prostor",
    desc: "Diskord, kde sdílíme práci, radíme si a povídáme si o tvorbě.",
  },
  {
    title: "Mentoring",
    desc: "Možnost poradit se a popovídat si se zkušenějšími umělci z komunity.",
  },
];

const plannedOfferings = [
  {
    title: "Workshopy",
    desc: "Workshop, kde si mezi sebou ukážeme vlastní postupy a techniky.",
  },
  {
    title: "Výstavy",
    desc: "Až nás bude víc, chceme uspořádat první společnou výstavu. Zatím je nás na to málo.",
  },
  {
    title: "Zastoupení na akcích",
    desc: "Na conech a dalších akcích s artist alley bude mít VeVit Art vlastní stánek, kde naši umělci můžou bez poplatku prodávat svá díla.",
  },
];

/** Co budou mít umělci v Dílnách (hlavní cíl VeVit Art). */
const workshopRooms = [
  "Kreslířské stoly",
  "Nahrávací studia",
  "Klidné místnosti na psaní",
  "Plně vybavené místo na šití cosplayů",
];

const audiences = [
  { title: "Začínající umělci", desc: "Hledáte první kroky, inspiraci a podpůrné prostředí pro váš rozvoj." },
  { title: "Zkušení umělci", desc: "Chcete sdílet své know-how, mentorovat a propojit se s dalšími profesionály." },
  { title: "Cosplay komunita", desc: "Tvoříte kostýmy, rekvizity nebo se chcete naučit nové techniky craftingu." },
  {
    title: "Všestranní tvořivci",
    desc: "Kreslíte a zároveň zpíváte, nebo šijete kostýmy a fotíte, a nechcete se škatulkovat do jednoho oboru.",
  },
];

export default function HomePage() {
  return (
    <>
      {/* HERO */}
      <section className="hero" id="hero" aria-labelledby="hero-title">
        <div className="wrap grid">
          <header className="hero-copy">
            <h1 className="display" id="hero-title">
              <span className="sr-only">VeVit Art: </span>
              Prostor, kde umění roste
            </h1>
            <p className="lede">
              Propojujeme začínající umělce všech oborů, od ilustrace přes cosplay až po spisovatele. Společně
              rosteme, sdílíme a tvoříme.
            </p>
            <div className="hero-actions">
              <a href="/list" className="btn">
                Prohlédněte si naše umělce
              </a>
              <a href="#about" className="text-cta">
                nebo se dozvědět více
              </a>
            </div>
          </header>
          <HeroPlates artists={withArtAll(artistsData.slice(0, 2))} />
        </div>
      </section>

      {/* LATEST ARTISTS */}
      <section id="artists" className="band band--deep" aria-labelledby="artists-title">
        <div className="wrap">
          <div className="section-head section-head--split">
            <div>
              <h2 className="title" id="artists-title">
                Poznejte nové tváře
              </h2>
              <p className="lede">Naši nejnovější členové komunity. Podívejte se, kdo se k nám přidal.</p>
            </div>
            <a href="/list" className="text-cta">
              Zobrazit všechny umělce
            </a>
          </div>
          <LatestArtists />
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="band" aria-labelledby="about-title">
        <div className="wrap grid">
          <div className="about-copy">
            <h2 className="title" id="about-title">
              Co je VeVit Art?
            </h2>
            <div className="prose">
              <p>
                VeVit Art stavíme my z VeVit Technologies jako prostor pro začínající umělce, ilustrátory,
                cosplayery, sochaře, fotografy, hudebníky i spisovatele, bez ohledu na obor či zkušenosti. Chceme,
                aby tu každý, kdo tvoří, našel podporu a místo, kde si zaslouží růst.
              </p>
              <p>
                Právě teď je nás v komunitě pár. ART3MIS a Anelly, a průběžně hledáme další. Menší komunita
                znamená, že se tu neztratíte: vaši práci uvidíme, propojíme vás s ostatními a pomůžeme vám najít
                vlastní cestu.
              </p>
            </div>
          </div>
          <figure className="about-figure plate">
            <ProtectedArt
              src={artUrl("art3mis/20260106_220425-9fe8b4e8.webp")}
              alt="Ilustrace fanart postav ze hry Hollow Knight, autorka ART3MIS"
              width={3849}
              height={2702}
            />
            <figcaption>
              <strong>ART3MIS</strong>
              Ilustrace, členka komunity
            </figcaption>
          </figure>
        </div>
      </section>

      {/* OFFERINGS */}
      <section className="band band--deep" aria-labelledby="offer-title">
        <div className="wrap">
          <div className="section-head">
            <h2 className="title" id="offer-title">
              Co pro vás chystáme
            </h2>
          </div>

          <div className="ledger-group">
            <h3 className="ledger-heading">Aktivní nyní</h3>
            <ul className="ledger">
              {activeOfferings.map((o) => (
                <li key={o.title}>
                  <h3>{o.title}</h3>
                  <p>{o.desc}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="ledger-group ledger-group--planned">
            <h3 className="ledger-heading">V přípravě</h3>
            <ul className="ledger ledger--planned">
              {plannedOfferings.map((o) => (
                <li key={o.title}>
                  <h3>{o.title}</h3>
                  <p>{o.desc}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="goal">
            <p className="goal-label">Náš hlavní cíl</p>
            <h3 className="goal-title" id="goal-title">
              Dílny
            </h3>
            <p className="goal-lede">
              Budova, kancelář nebo podobný prostor předělaný na umělecké doupě pro naše umělce. Profesionálně
              vybavené, aby se v něm dalo tvořit bez starostí o vlastní vybavení.
            </p>
            <ul className="goal-list">
              {workshopRooms.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p className="goal-note">
              A mnoho dalšího. Chodit se bude dát na výhodnou permanentku i na jednotlivé vstupy.
            </p>
          </div>

          <p className="vision">
            Kromě Dílen bychom do budoucna rádi nabídli i půjčovnu cosplay kostýmů nebo pomoc s ochranou
            autorských práv. Je to naše vize, ne blízký slib, dá smysl až ve chvíli, kdy komunita poroste.
          </p>
        </div>
      </section>

      {/* TARGET AUDIENCE */}
      <section className="band" aria-labelledby="audience-title">
        <div className="wrap grid">
          <div className="audience-head">
            <h2 className="title" id="audience-title">
              Jste na správném místě, pokud…
            </h2>
            <p className="lede">
              VeVit Art je otevřené pro každého, kdo tvoří. Nezáleží na úrovni zkušeností ani na oboru, důležitá je
              vášeň a chuť se rozvíjet.
            </p>
          </div>
          <ul className="audience">
            {audiences.map((a) => (
              <li key={a.title}>
                <h3>{a.title}</h3>
                <p>{a.desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CONTACT */}
      <section id="contact" className="band band--deep" aria-labelledby="contact-title">
        <div className="wrap grid">
          <div className="contact-intro">
            <h2 className="title" id="contact-title">
              Spolupracujte s našimi umělci
            </h2>
            <p className="prose">
              Hledáte ilustraci, hudbu na akci, kostýmy nebo kreativní kampaň? Propojíme vás s umělci z komunity,
              kteří se k zadání hodí, a pomůžeme spolupráci domluvit. Popište nám, co plánujete, a ozveme se.
            </p>
            <p className="prose">
              Jste umělec a chcete se přidat? <a href="/stat-se-umelcem">Vyplňte přihlášku</a>.
            </p>
            <ul className="channels">
              <li>
                <span className="label">Instagram</span>
                <a href="https://www.instagram.com/vevit_art" target="_blank" rel="noopener noreferrer">
                  @vevit_art<span className="sr-only"> (otevře se v novém okně)</span>
                </a>
              </li>
              <li>
                <span className="label">E-mail</span>
                <CopyEmailButton email="info@vevit.art" />
              </li>
            </ul>
          </div>
          <PartnerForm />
        </div>
      </section>
    </>
  );
}
