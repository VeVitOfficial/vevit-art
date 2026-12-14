import type { Metadata } from "next";
import "@/styles/zakulisi.css";

// Celé Zákulisí je jen pro umělce: mimo vyhledávače (viz i robots.txt a X-Robots-Tag v next.config.ts).
export const metadata: Metadata = {
  title: { default: "Zákulisí", template: "%s | Zákulisí | VeVit Art" },
  robots: { index: false, follow: false },
};

export default function ZakulisiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <div className="wrap">
        {children}
        <p className="zk-note">Obsah Zákulisí je jen pro umělce VeVit Art. Prosíme, nešiřte ho dál.</p>
      </div>
    </div>
  );
}
