import { OPERATOR_FULL } from "@/lib/operator";

const FOOTER_LINKS = [
  { href: "/", label: "Domů" },
  { href: "/list", label: "Umělci" },
  { href: "/#about", label: "O nás" },
  { href: "/#contact", label: "Spolupráce" },
  { href: "/stat-se-umelcem", label: "Stát se umělcem" },
  { href: "/zpracovani-osobnich-udaju", label: "Ochrana osobních údajů" },
  { href: "/ai-policy", label: "Zásady AI" },
];

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <a href="/" className="wordmark" aria-label="VeVit Art, úvodní stránka">
              VeVit <span>Art</span>
            </a>
            <p>Komunitní prostor pro začínající umělce všech oborů.</p>
          </div>
          <nav className="footer-col" aria-label="Navigace v zápatí">
            <h2>Na webu</h2>
            <ul>
              {FOOTER_LINKS.map((l) => (
                <li key={l.href}>
                  <a href={l.href}>{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="footer-col">
            <h2>Spojte se</h2>
            <ul>
              <li>
                <a href="https://discord.gg/kPPNp4JVum" target="_blank" rel="noopener noreferrer">
                  Discord
                </a>
              </li>
              <li>
                <a href="https://www.instagram.com/vevit_art" target="_blank" rel="noopener noreferrer">
                  Instagram
                </a>
              </li>
              <li>
                <a href="mailto:info@vevit.art">info@vevit.art</a>
              </li>
            </ul>
          </div>
        </div>
        <p className="footer-note">
          Díla jsou chráněna autorským právem jejich autorů. Užití pro trénování AI a vytěžování dat je zakázáno.
        </p>
        <p className="footer-legal">
          Provozovatel: {OPERATOR_FULL} Kontakt: <a href="mailto:info@vevit.art">info@vevit.art</a>.
        </p>
        <div className="footer-base">
          <span>&copy; 2026 VeVit Art</span>
          <span>
            Projekt od{" "}
            <a href="https://vevit.cz" target="_blank" rel="noopener noreferrer">
              VeVit Technologies
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
