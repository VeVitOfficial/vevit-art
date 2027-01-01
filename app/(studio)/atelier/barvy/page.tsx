import type { Metadata } from "next";
import ColorLab from "@/components/studio/ColorLab";
import { studioPage } from "@/lib/studio/server/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Barvy" };

export default function ColorsPage() {
  return studioPage("/atelier/barvy", async () => (
    <>
      <header className="sh-head"><h1 className="title">Barvy</h1></header>
      <ColorLab />
    </>
  ));
}
