import type { Metadata } from "next";
import RecentDrawings from "@/components/studio/RecentDrawings";
import { Icon } from "@/components/studio/icons";
import { studioPage } from "@/lib/studio/server/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kresby" };

export default function DrawingsPage() {
  return studioPage("/atelier/kresby", async ({ user }) => (
    <>
      <header className="sh-head"><h1 className="title">Kresby</h1><div className="st-row"><a className="st-chip sh-only-phone" href="/atelier/barvy"><Icon name="palette" size={18} /> Barvy</a><a className="st-btn" href="/atelier/platno"><Icon name="plus" size={20} /> Nová kresba</a></div></header>
      <RecentDrawings uid={user.uid} manage />
      <p className="st-note">Kresby se ukládají do zařízení a na pozadí i do tvého účtu. Nikdo jiný je nevidí, dokud je nezačneš sdílet.</p>
    </>
  ));
}
