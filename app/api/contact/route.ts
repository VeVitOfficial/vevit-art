import { createElement } from "react";
import { z } from "zod";
import { getResend } from "@/lib/resend";
import { getArtistByNick } from "@/lib/artists";
import { getArtistContactEmail } from "@/lib/artist-contact";
import PartnerInquiryTemplate from "@/emails/partner-inquiry-template";
import { COLLAB_TYPES } from "@/lib/partner";
import { isAllowedOrigin } from "@/lib/origin";
import { verifyTurnstile } from "@/lib/turnstile";
import { TURNSTILE_HEADER } from "@/lib/turnstile-client";
import { saveOffer } from "@/lib/db";
import PortfolioInquiryTemplate from "@/emails/portfolio-inquiry-template";

const base = {
  jmeno: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  zprava: z.string().trim().min(1).max(5000),
  botcheck: z.string().optional(),
};

const schema = z.discriminatedUnion("source", [
  // Firma, která chce spolupracovat s VeVit Art / jeho umělci → tým.
  z.object({
    ...base,
    source: z.literal("partner"),
    firma: z.string().trim().min(1).max(200),
    telefon: z.string().trim().max(50).nullable().optional(),
    typ: z.enum(COLLAB_TYPES),
    umelec: z.string().nullable().optional(),
  }),
  // Dotaz z portfolia umělce → přímo umělci.
  z.object({
    ...base,
    source: z.literal("portfolio"),
    artistNick: z.string(),
  }),
]);

export async function POST(request: Request) {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "Neplatná data" }, { status: 422 });
  }

  // Honeypot — bot vyplnil skryté pole; tiše přijmeme, ale nic nepošleme.
  const parsed = schema.safeParse(data);
  if (parsed.success && parsed.data.botcheck && parsed.data.botcheck.length > 0) {
    return Response.json({ ok: true }, { status: 200 });
  }

  // Kontrola původu (CSRF).
  if (!isAllowedOrigin(request)) {
    return Response.json({ error: "Nepovolený původ" }, { status: 403 });
  }

  if (!parsed.success) {
    return Response.json(
      { error: "Neplatná data", issues: parsed.error.flatten() },
      { status: 422 }
    );
  }

  const { jmeno, email, zprava } = parsed.data;

  // Turnstile jen pro formulář firem: dotaz z portfolia jde vždy jen danému umělci,
  // ne na libovolnou adresu.
  if (parsed.data.source === "partner") {
    if (!(await verifyTurnstile(request, request.headers.get(TURNSTILE_HEADER), "partner"))) return Response.json({ error: "Přístup odepřen" }, { status: 403 });
  }

  // Portfolio: doručit PŘÍMO umělci (e-mail z server-only mapy, nikdy od klienta)
  // a přidat BCC na info@vevit.art (záznam/log pro tým).
  if (parsed.data.source === "portfolio") {
    const { artistNick } = parsed.data;
    const artistEmail = getArtistContactEmail(artistNick);
    const artist = getArtistByNick(artistNick);
    if (!artistEmail || !artist) {
      return Response.json({ error: "Neznámý umělec" }, { status: 422 });
    }

    const { error } = await getResend().emails.send({
      from: "VeVit Art <no-reply@vevit.art>",
      to: artistEmail,
      bcc: "info@vevit.art",
      replyTo: email,
      subject: `Nová žádost o spolupráci, ${artist.name} | VeVit Art`,
      react: createElement(PortfolioInquiryTemplate, {
        jmeno,
        email,
        zprava,
        artistName: artist.name,
        artistNick,
      }),
    });

    if (error) {
      return Response.json({ error: "Odeslání selhalo" }, { status: 500 });
    }
    await saveOfferSafe({
      artist_nick: artistNick,
      source: "portfolio",
      company: null,
      contact_name: jmeno,
      contact_email: email,
      phone: null,
      collab_type: null,
      message: zprava,
    });
    return Response.json({ ok: true }, { status: 200 });
  }

  // Firma → tým. Nick umělce přeložíme na jméno ze serverových dat (neznámý nick ignorujeme).
  const { firma, telefon, typ, umelec } = parsed.data;
  const artistName = umelec ? getArtistByNick(umelec)?.name ?? null : null;

  const { error } = await getResend().emails.send({
    from: "VeVit Art <no-reply@vevit.art>",
    to: "info@vevit.art",
    replyTo: email,
    subject: `Poptávka spolupráce: ${firma} | VeVit Art`,
    react: createElement(PartnerInquiryTemplate, {
      firma,
      jmeno,
      email,
      telefon,
      typ,
      umelec: artistName,
      zprava,
    }),
  });

  if (error) {
    return Response.json({ error: "Odeslání selhalo" }, { status: 500 });
  }

  // Firma vybrala konkrétního umělce: nabídka se mu ukáže v profilu na vevit.art.
  if (artistName && umelec) {
    await saveOfferSafe({
      artist_nick: umelec,
      source: "partner",
      company: firma,
      contact_name: jmeno,
      contact_email: email,
      phone: telefon ?? null,
      collab_type: typ,
      message: zprava,
    });
  }

  return Response.json({ ok: true }, { status: 200 });
}

/** Uložení nabídky je doplněk k e-mailu: když DB nejede, e-mail už odešel, takže jen zalogujeme. */
async function saveOfferSafe(offer: Parameters<typeof saveOffer>[0]) {
  try {
    await saveOffer(offer);
  } catch (err) {
    console.error("contact: saving offer failed", err);
  }
}

export async function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}