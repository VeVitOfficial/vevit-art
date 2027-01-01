import type { NextConfig } from "next";

const AI_POLICY_URL = "https://vevit.art/ai-policy";

const nextConfig: NextConfig = {
  trailingSlash: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      {
        // Strojově čitelná výhrada vytěžování dat na každé odpovědi webu (vč. souborů z /public).
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noai, noimageai" },
          // W3C TDM Reservation Protocol (směrnice EU 2019/790, § 39c autorského zákona)
          { key: "tdm-reservation", value: "1" },
          { key: "tdm-policy", value: AI_POLICY_URL },
          // Cizí weby nesmí vevit.art vkládat do iframe. 'self' kvůli popupu s portfoliem.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Nová verze aplikace se musí projevit hned, ne až vyprší mezipaměť.
        source: "/atelier-sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        // Aplikace Ateliér pro Android (components/studio/AndroidApp.tsx).
        source: "/vevit-atelier.apk",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: 'attachment; filename="vevit-atelier.apk"' },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
      // Zákulisí a Ateliér jsou jen pro umělce: nic z nich do vyhledávačů ani k AI (pozdější pravidlo přepíše hlavičku výše).
      ...["/zakulisi", "/zakulisi/:path*", "/atelier", "/atelier/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noai, noimageai" }],
      })),
    ];
  },
  async redirects() {
    return [
      // Ateliér se krátce jmenoval Studio; /studio zůstává volné pro VeVit Software Studios, proto jen dočasně.
      { source: "/studio/:path*", destination: "/atelier/:path*", permanent: false },
      // Krátké odkazy /<nick> obsluhuje app/(web)/[nick]/page.tsx (pro každé portfolio z databáze).
      // Legacy .html routes → App Router paths
      { source: "/list.html", destination: "/list", permanent: true },
      { source: "/artist.html", destination: "/artist", permanent: true },
      { source: "/404.html", destination: "/not-found", permanent: true },
      // Dřívější statická portfolia (/portfolios/<nick>/<Jméno> Portfolio.dc.html) → stránka z databáze
      { source: "/portfolios/:nick/:file(.+\\.dc\\.html)", destination: "/portfolios/:nick", permanent: true },
    ];
  },
};

export default nextConfig;