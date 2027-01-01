import type { Metadata } from "next";
import Chat from "@/components/studio/Chat";
import { DISCORD_URL } from "@/lib/apply";
import { isDiscordConfigured, listChannels } from "@/lib/studio/server/discord";
import { studioPage } from "@/lib/studio/server/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Komunita" };

export default function CommunityPage() {
  return studioPage("/atelier/komunita", async ({ admin }) => {
    const ready = isDiscordConfigured();
    const channels = ready ? await listChannels().catch((e) => { console.error("[studio/komunita]", e); return null; }) : [];
    return <Chat channels={channels} ready={ready} admin={admin} invite={DISCORD_URL} />;
  });
}
