import type { Metadata, Viewport } from "next";
import { Newsreader, Public_Sans } from "next/font/google";

// Kořenový layout: jen <html>, <body>, písma webu, téma a analytika. Rám webu (navigace,
// patička, styly) přidává app/(web)/layout.tsx přes WebChrome, portfolia mají vlastní layout.

// Písma self-hosted při buildu (next/font); latin-ext kvůli české diakritice.
// Newsreader (serif) nese titulky a popisky děl, Public Sans běžný text a ovládací prvky.
const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const publicSans = Public_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

const SITE_URL = "https://vevit.art";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "VeVit Art", template: "%s | VeVit Art" },
  description:
    "VeVit Art je komunitní prostor, který propojuje začínající umělce všech oborů, od ilustrace přes cosplay až po spisovatele. Společně rosteme, sdílíme a tvoříme.",
  icons: { icon: "/logo.png", apple: "/logo.png" },
  openGraph: { locale: "cs_CZ", siteName: "VeVit Art", url: SITE_URL },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="cs" suppressHydrationWarning className={`${newsreader.variable} ${publicSans.variable}`}>
      <head>
        {/* Ruční volba tématu se uplatní před prvním vykreslením (bez záblesku). Bez volby platí nastavení systému. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('vv-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}",
          }}
        />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}