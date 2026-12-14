import type { Metadata } from "next";

// Na tuhle stránku odkazují robots.txt, ai.txt, llms.txt, /.well-known/tdmrep.json,
// hlavičky tdm-policy a metadata XMP v souborech děl. Musí zůstat veřejná
// (middleware.ts ji nechává číst i AI robotům).

export const metadata: Metadata = {
  title: "Zásady používání AI",
  description:
    "Zásady používání AI a výhrada vytěžování textů a dat na vevit.art podle § 39c autorského zákona a směrnice (EU) 2019/790.",
  alternates: { canonical: "https://vevit.art/ai-policy" },
};

const VALID_FROM = "14. 12. 2026";

export default function AiPolicyPage() {
  return (
    <div className="page">
      <div className="wrap wrap--narrow">
        <header className="page-head">
          <span className="label">Ochrana děl</span>
          <h1 className="display">Zásady používání AI a výhrada vytěžování dat</h1>
          <p className="lede">Platí od {VALID_FROM}.</p>
        </header>

        <div className="prose legal">
          <p>
            Obsah webu vevit.art, zejména díla umělců v portfoliích, nesmí být použit k vytěžování textů a dat, včetně
            trénování, dolaďování a validace modelů umělé inteligence.
          </p>
          <p>
            Provozovatel vevit.art jménem autorů i svým jménem tímto výslovně vyhrazuje práva podle § 39c zákona č.
            121/2000 Sb. (autorský zákon) a čl. 4 odst. 3 směrnice (EU) 2019/790.
          </p>

          <h2 className="subtitle">Strojově čitelné vyjádření výhrady</h2>
          <ul>
            <li>
              <a href="/robots.txt">vevit.art/robots.txt</a>
            </li>
            <li>
              <a href="/ai.txt">vevit.art/ai.txt</a>
            </li>
            <li>
              <a href="/llms.txt">vevit.art/llms.txt</a>
            </li>
            <li>
              <a href="/.well-known/tdmrep.json">vevit.art/.well-known/tdmrep.json</a>
            </li>
            <li>
              hlavičky HTTP <code>tdm-reservation: 1</code> a <code>X-Robots-Tag: noai, noimageai</code>
            </li>
            <li>
              metadata XMP <code>plus:DataMining</code> v každém souboru díla
            </li>
          </ul>

          <h2 className="subtitle">Žádost o licenci</h2>
          <p>
            Pro licenci nebo jiné použití děl kontaktujte autora přes jeho portfolio nebo nás na{" "}
            <a href="mailto:info@vevit.art">info@vevit.art</a>.
          </p>

          <h2 className="subtitle" lang="en">
            English summary
          </h2>
          <p lang="en">
            Text and data mining of any content on vevit.art, including training, fine-tuning or validating AI models,
            is prohibited. Rights are expressly reserved under Article 4(3) of Directive (EU) 2019/790 and § 39c of the
            Czech Copyright Act. Licensing requests: <a href="mailto:info@vevit.art">info@vevit.art</a>.
          </p>

          <p className="muted legal-updated">Platí od: {VALID_FROM}</p>
        </div>
      </div>
    </div>
  );
}
