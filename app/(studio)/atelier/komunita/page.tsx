import type { Metadata } from "next";
import Chat from "@/components/studio/Chat";
import { DISCORD_URL } from "@/lib/apply";
import { SNOWFLAKE } from "@/lib/studio/discord-format";
import { community, isDiscordConfigured } from "@/lib/studio/server/discord";
import { studioPage } from "@/lib/studio/server/page";
import { artistNameFor } from "@/lib/zakulisi/access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Komunita" };

export default function CommunityPage({ searchParams }: { searchParams: Promise<{ kanal?: string | string[] }> }) {
  return studioPage("/atelier/komunita", async ({ user, admin }) => {
    const ready = isDiscordConfigured();
    const [{ kanal }, name, initial] = await Promise.all([
      searchParams, artistNameFor(user),
      ready ? community(admin).catch((e) => { console.error("[studio/komunita]", e); return null; }) : null,
    ]);
    return <Chat initial={initial} kanal={typeof kanal === "string" && SNOWFLAKE.test(kanal) ? kanal : null} ready={ready} admin={admin} name={name} invite={DISCORD_URL} />;
  });
}
