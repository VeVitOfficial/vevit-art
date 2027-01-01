import "server-only";
import Locked from "@/components/studio/Locked";
import Shell from "@/components/studio/Shell";
import type { ArtistAccess } from "@/lib/studio/server/access";
import { getPortalAccess } from "@/lib/zakulisi/access";

/** Každá stránka Ateliéru ověří přístup na serveru. `bare` = bez rámu aplikace (plátno). */
export async function studioPage(path: string, render: (a: ArtistAccess) => Promise<React.ReactNode>, opts: { bare?: boolean } = {}): Promise<React.ReactNode> {
  const access = await getPortalAccess();
  if (access.state !== "ok") return <Locked access={access} next={path} />;
  const content = await render(access);
  return opts.bare ? content : <Shell>{content}</Shell>;
}
