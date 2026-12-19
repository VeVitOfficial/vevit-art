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
        // X-Frame-Options: SAMEORIGIN nastavuje vercel.json.
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noai, noimageai" },
          // W3C TDM Reservation Protocol (směrnice EU 2019/790, § 39c autorského zákona)
          { key: "tdm-reservation", value: "1" },
          { key: "tdm-policy", value: AI_POLICY_URL },
          // Cizí weby nesmí vevit.art vkládat do iframe. 'self' kvůli popupu s portfoliem.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      // Zákulisí je jen pro umělce: nic z něj do vyhledávačů ani k AI (pozdější pravidlo přepíše hlavičku výše).
      ...["/zakulisi", "/zakulisi/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noai, noimageai" }],
      })),
    ];
  },
  async redirects() {
    return [
      // Legacy /<nick> shortcut pages (were meta-refresh HTML files) → homepage popup
      { source: "/anelly", destination: "/?open=anelly", permanent: false },
      { source: "/art3mis", destination: "/?open=art3mis", permanent: false },
      { source: "/anelly/", destination: "/?open=anelly", permanent: false },
      { source: "/art3mis/", destination: "/?open=art3mis", permanent: false },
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