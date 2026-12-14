import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuideEditor from "@/components/zakulisi/GuideEditor";
import PortalLocked from "@/components/zakulisi/PortalLocked";
import { getPortalAccess } from "@/lib/zakulisi/access";
import { DISCIPLINES, TOPICS } from "@/lib/zakulisi/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nový návod" };

export default async function NewGuidePage() {
  const access = await getPortalAccess();
  if (access.state !== "ok") return <PortalLocked access={access} next="/zakulisi/sprava/navody/novy" />;
  if (!access.admin) notFound();

  return (
    <>
      <a className="back-link" href="/zakulisi/sprava">
        ← Zpět do správy
      </a>
      <header className="page-head">
        <h1 className="title">Nový návod</h1>
      </header>
      <div className="grid">
        <GuideEditor
          topics={[...TOPICS]}
          disciplines={DISCIPLINES}
          guide={{
            id: null,
            slug: "",
            title: "",
            summary: "",
            body: "",
            topic: TOPICS[0].id,
            disciplines: [],
            author_label: "Tým VeVit Art",
            featured_rank: null,
            status: "draft",
          }}
        />
      </div>
    </>
  );
}
