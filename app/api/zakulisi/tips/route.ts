import { createElement } from "react";
import PortalTipTemplate from "@/emails/portal-tip-template";
import { bearerToken } from "@/lib/app-login";
import { isAllowedOrigin } from "@/lib/origin";
import { getResend } from "@/lib/resend";
import { artistNameFor, getPortalAccess } from "@/lib/zakulisi/access";
import { tipInput } from "@/lib/zakulisi/schema";
import { countPendingTips, createTip } from "@/lib/zakulisi/store";
import { disciplineLabel, topicLabel } from "@/lib/zakulisi/taxonomy";

export const dynamic = "force-dynamic";

const MAX_PENDING = 3;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** POST /api/zakulisi/tips — umělec pošle tip ke schválení. */
export async function POST(request: Request) {
  // Aplikace pro Android původ neposílá; hlásí se tokenem, který cizí web v prohlížeči poslat neumí.
  const app = bearerToken(request.headers.get("authorization")) !== null;
  if (!app && !isAllowedOrigin(request)) return json({ error: "Nepovolený původ" }, 403);

  const access = await getPortalAccess();
  if (access.state === "anon") return json({ error: "Přihlaste se VeVit účtem" }, 401);
  if (access.state === "unavailable") return json({ error: "Přístup teď nejde ověřit. Zkuste to za chvíli." }, 503);
  if (access.state === "denied") return json({ error: "Zákulisí je jen pro umělce VeVit Art" }, 403);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: "Neplatná data" }, 422);
  }
  const parsed = tipInput.safeParse(raw);
  if (!parsed.success) return json({ error: "Zkontrolujte tip: 1 až 400 znaků, obor a téma." }, 422);

  if ((await countPendingTips(access.user.uid)) >= MAX_PENDING) {
    return json({ error: `Najednou můžete mít ke schválení nejvýš ${MAX_PENDING} tipy. Počkejte prosím, než je projdeme.` }, 429);
  }

  const name = await artistNameFor(access.user);
  const tip = await createTip({ ...parsed.data, uid: access.user.uid, name });

  // E-mail týmu; jeho selhání tip neruší (je uložený a ve správě ho najdeme).
  // Při lokálním vývoji se neposílá, ať testovací tipy nechodí do schránky týmu.
  if (process.env.NODE_ENV === "development") {
    console.info(`zakulisi tip: e-mail týmu vynechán (vývoj), tip ${tip.id}`);
    return json({ ok: true }, 201);
  }
  try {
    const { error } = await getResend().emails.send({
      from: "VeVit Art <no-reply@vevit.art>",
      to: "info@vevit.art",
      subject: `Nový tip do Zákulisí od ${name} | VeVit Art`,
      react: createElement(PortalTipTemplate, {
        autor: name,
        obor: disciplineLabel(tip.discipline),
        tema: topicLabel(tip.topic),
        text: tip.body,
        spravaUrl: "https://vevit.art/zakulisi/sprava",
      }),
    });
    if (error) console.error("zakulisi tip: e-mail se nepodařilo odeslat", error);
  } catch (err) {
    console.error("zakulisi tip: e-mail se nepodařilo odeslat", err);
  }

  return json({ ok: true }, 201);
}

export function GET() {
  return json({ error: "Method not allowed" }, 405);
}
