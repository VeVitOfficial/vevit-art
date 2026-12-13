import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Zpracování osobních údajů",
  description: "Jak VeVit Art zpracovává osobní údaje z přihlášek umělců a z kontaktních formulářů (GDPR).",
  alternates: { canonical: "https://vevit.art/zpracovani-osobnich-udaju" },
};

const UPDATED = "13. 12. 2026";

export default function PrivacyPage() {
  return (
    <div className="page">
      <div className="wrap wrap--narrow">
        <header className="page-head">
          <span className="label">GDPR</span>
          <h1 className="display">Zpracování osobních údajů</h1>
          <p className="lede">
            Stručně a srozumitelně: jaké údaje od vás přes web vevit.art dostáváme, k čemu je používáme, jak dlouho je
            máme a jaká máte práva.
          </p>
        </header>

        <div className="prose legal">
          <h2 className="subtitle">Kdo údaje zpracovává</h2>
          <p>
            Správcem osobních údajů je Vít Vedral, IČO 30320941, se sídlem Slepá 64, 250 63 Čakovičky, fyzická osoba
            zapsaná v živnostenském rejstříku, provozovatel značky VeVit a komunity VeVit Art (dále „my“). Ve všem, co
            se týká vašich údajů, nám pište na <a href="mailto:info@vevit.art">info@vevit.art</a>.
          </p>

          <h2 className="subtitle">Přihlášení VeVit účtem</h2>
          <p>
            Přihlášku podáváte po přihlášení VeVit účtem (stejným jako na vevit.cz). Při přihlášení nám VeVit účet
            předá jeho identifikátor, přezdívku, jméno a e-mail. Na vevit.art pak uložíme do prohlížeče jen přihlašovací
            cookie, která je nezbytná pro odeslání přihlášky a platí 7 dní. Hesla ani další údaje účtu nevidíme. Hned po
            odeslání přihlášky váš VeVit účet dostane rank „umělec“ a své údaje pak upravujete a nabídky spolupráce
            vidíte ve VeVit účtu na vevit.cz v sekci VeVit Art. Tu provozuje stejný správce.
          </p>

          <h2 className="subtitle">Přihláška „Stát se umělcem“</h2>
          <p>
            <strong>Jaké údaje:</strong> umělecké jméno, jméno a příjmení, e-mail, lokalita, případně přezdívka na
            Discordu, obor a styl, texty o vás a vaší tvorbě, odkazy na vaše profily a soubory, které nahrajete (fotka,
            ukázky tvorby).
          </p>
          <p>
            <strong>Proč:</strong> abychom mohli přihlášku posoudit, ozvat se vám, po vzájemné domluvě připravit vaše
            portfolio na vevit.art a ukazovat vám ve VeVit účtu nabídky spolupráce. Právním základem je jednání o vašem členství na vaši žádost (čl. 6 odst. 1 písm. b
            GDPR) a váš souhlas, který dáváte zaškrtnutím políčka ve formuláři (čl. 6 odst. 1 písm. a GDPR).
          </p>
          <p>
            <strong>Zveřejnění:</strong> nic z přihlášky nezveřejňujeme bez vaší výslovné domluvy. Portfolio vzniká až
            po tom, co ho s vámi odsouhlasíme.
          </p>
          <p>
            <strong>Jak dlouho:</strong> pokud ke spolupráci nedojde, přihlášku i soubory smažeme nejpozději do 12
            měsíců od odeslání. Pokud se stanete členem, uchováváme údaje po dobu členství a poté je smažeme, s
            výjimkou toho, co musíme uchovat ze zákona.
          </p>
          <p>
            <strong>Mladší 15 let:</strong> pokud vám ještě nebylo 15 let, potřebujete k odeslání přihlášky souhlas
            rodiče nebo jiného zákonného zástupce.
          </p>

          <h2 className="subtitle">Formulář pro firmy a dotazy z portfolií</h2>
          <p>
            Z formuláře pro firmy zpracováváme název firmy, jméno kontaktní osoby, e-mail, případně telefon a obsah
            poptávky. Dotazy odeslané z portfolia umělce doručujeme přímo danému umělci a v kopii nám. Pokud se poptávka
            týká konkrétního umělce, uvidí ji včetně kontaktních údajů i on ve svém VeVit účtu (sekce VeVit Art na
            vevit.cz), aby se vám mohl ozvat. Údaje používáme jen k odpovědi a domluvě spolupráce (oprávněný zájem a jednání o smlouvě, čl. 6
            odst. 1 písm. b a f GDPR) a uchováváme je nejvýše 12 měsíců od poslední komunikace.
          </p>

          <h2 className="subtitle">Kdo další s údaji pracuje</h2>
          <p>Pro provoz webu využíváme tyto zpracovatele, kteří s údaji smí nakládat jen podle našich pokynů:</p>
          <ul>
            <li>
              <strong>Vercel Inc.</strong> provoz webu, ochrana formulářů proti botům a anonymní statistiky návštěvnosti
              bez cookies (USA).
            </li>
            <li>
              <strong>Supabase</strong> databáze přihlášek, profilů a nabídek a úložiště nahraných souborů, servery v EU
              (Frankfurt).
            </li>
            <li>
              <strong>Resend</strong> odesílání e-mailů z formulářů (USA).
            </li>
          </ul>
          <p>
            Předání do USA probíhá na základě rámce EU-US Data Privacy Framework nebo standardních smluvních doložek
            schválených Evropskou komisí. Údaje neprodáváme a nepoužíváme k reklamě.
          </p>
          <p>
            Discord je samostatná služba, do které se připojujete sami. Řídí se vlastními podmínkami a zásadami
            ochrany soukromí.
          </p>

          <h2 className="subtitle">Vaše práva</h2>
          <p>Máte právo:</p>
          <ul>
            <li>požádat o přístup ke svým údajům a o jejich kopii,</li>
            <li>nechat údaje opravit nebo doplnit,</li>
            <li>požádat o výmaz údajů nebo omezení zpracování,</li>
            <li>vznést námitku proti zpracování na základě oprávněného zájmu,</li>
            <li>na přenositelnost údajů,</li>
            <li>kdykoli odvolat souhlas, aniž by tím bylo dotčeno zpracování před odvoláním,</li>
            <li>
              podat stížnost u Úřadu pro ochranu osobních údajů (
              <a href="https://uoou.gov.cz" target="_blank" rel="noopener noreferrer">
                uoou.gov.cz
              </a>
              ).
            </li>
          </ul>
          <p>
            Stačí napsat na <a href="mailto:info@vevit.art">info@vevit.art</a>. Odpovíme nejpozději do jednoho měsíce.
          </p>

          <p className="muted legal-updated">Poslední aktualizace: {UPDATED}</p>
        </div>
      </div>
    </div>
  );
}
