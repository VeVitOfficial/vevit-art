import "@/styles/globals.css";
import "@/styles/art-guard.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import FreeMediaBanner from "@/components/FreeMediaBanner";
import JsonLd from "@/components/JsonLd";
import ArtistPopupProvider from "@/components/ArtistPopupProvider";
import ArtGuard from "@/components/ArtGuard";

// Rám webu vevit.art: navigace, banner, patička, popup s portfoliem a ochrana děl.
// Používá ho layout skupiny (web) a stránka 404. Portfolia (/portfolios/<nick>) ho nemají:
// mají vlastní vzhled a styly webu (globals.css) se do nich nesmí dostat.

const SITE_URL = "https://vevit.art";

const rootJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "VeVit Art",
      alternateName: "VeVit Art — komunita pro umělce",
      description:
        "Komunitní prostor založený firmou VeVit Technologies, který propojuje začínající umělce všech oborů a dává jim prostor pro růst, sdílení a spolupráci.",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/logo.png`,
      email: "info@vevit.art",
      slogan: "Prostor, kde umění roste",
      foundingDate: "2026",
      areaServed: "CZ",
      knowsAbout: [
        "Ilustrace",
        "Cosplay",
        "Sochařství",
        "Fotografie",
        "Zpěváci",
        "Hudebníci",
        "Spisovatelé",
        "Tetování",
        "Masky a rekvizity",
      ],
      parentOrganization: {
        "@type": "Organization",
        name: "VeVit Technologies",
        url: "https://vevit.cz",
      },
      sameAs: ["https://www.instagram.com/vevit_art"],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "VeVit Art",
      url: `${SITE_URL}/`,
      inLanguage: "cs",
      description:
        "Komunitní prostor propojující začínající umělce všech oborů, ilustrace, cosplay, sochařství, fotografie, hudba, spisovatelé a další.",
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "ReadAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/list`,
          actionPlatform: [
            "https://schema.org/DesktopWebPlatform",
            "https://schema.org/MobileWebPlatform",
          ],
        },
      },
    },
    {
      "@type": "AboutPage",
      "@id": `${SITE_URL}/#about-page`,
      name: "O projektu VeVit Art",
      url: `${SITE_URL}/#about`,
      inLanguage: "cs",
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntity: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export default function WebChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={rootJsonLd} />
      <a href="#main" className="skip-link">
        Přeskočit na obsah
      </a>
      <ArtistPopupProvider>
        <Navbar />
        <FreeMediaBanner />
        <main id="main">{children}</main>
        <Footer />
      </ArtistPopupProvider>
      <ArtGuard />
    </>
  );
}
