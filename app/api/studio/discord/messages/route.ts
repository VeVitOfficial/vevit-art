import { z } from "zod";
import { SNOWFLAKE } from "@/lib/studio/discord-format";
import { deleteMessage, readMessages, sendMessage } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { artistNameFor } from "@/lib/zakulisi/access";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

const MAX_IMAGE = 4 * 1024 * 1024; // tělo požadavku na serveru má limit 4,5 MB
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const fields = z.object({
  channel: z.string().regex(SNOWFLAKE),
  text: z.string().trim().max(1700), // 2000 minus citace u odpovědi
  replyTo: z.string().regex(SNOWFLAKE).nullable(),
});

/** GET ?channel=…&before=…: zprávy od nejstarší po nejnovější. */
export function GET(request: Request) {
  return discordRoute(request, {}, async (a) => {
    const q = new URL(request.url).searchParams;
    const before = q.get("before");
    if (before !== null && !SNOWFLAKE.test(before)) return json({ error: "Neplatný požadavek." }, 422);
    const r = await readMessages({ uid: a.user.uid, admin: a.admin }, q.get("channel") ?? "", before);
    return r ? json(r) : json({ error: "Kanál v aplikaci není." }, 404);
  });
}

/** POST (formulář): zpráva pod uměleckým jménem, volitelně s obrázkem. */
export function POST(request: Request) {
  return discordRoute(request, {}, async (a) => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE + 20_000) return json({ error: "Obrázek může mít nejvýš 4 MB." }, 413);
    const form = await request.formData().catch(() => null);
    const body = fields.safeParse({ channel: form?.get("channel"), text: form?.get("text") ?? "", replyTo: form?.get("replyTo") || null });
    if (!body.success) return json({ error: "Zpráva může mít nejvýš 1700 znaků." }, 422);
    const file = form?.get("image");
    const image = file instanceof Blob && file.size > 0 ? file : null;
    if (image && (image.size > MAX_IMAGE || !IMAGE_TYPES.includes(image.type))) return json({ error: "Obrázek musí být JPG, PNG nebo WEBP do 4 MB." }, 422);
    if (!body.data.text && !image) return json({ error: "Napiš zprávu nebo přilož obrázek." }, 422);
    const r = await sendMessage({ uid: a.user.uid, name: await artistNameFor(a.user), admin: a.admin }, { ...body.data, image });
    return r.ok ? json({ id: r.id }, 201) : json({ error: r.error }, r.status);
  });
}

/** DELETE ?channel=…&id=…: smaže vlastní zprávu. */
export function DELETE(request: Request) {
  return discordRoute(request, {}, async (a) => {
    const q = new URL(request.url).searchParams;
    const r = await deleteMessage(a.user.uid, a.admin, q.get("channel") ?? "", q.get("id") ?? "");
    return r === "ok" ? json({ ok: true }) : json({ error: "Smazat jde jen vlastní zpráva z aplikace." }, 404);
  });
}
