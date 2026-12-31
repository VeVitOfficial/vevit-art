import { createElement } from "react";
import { verifyTurnstile } from "@/lib/turnstile";
import { TURNSTILE_HEADER } from "@/lib/turnstile-client";
import { getResend } from "@/lib/resend";
import { getSession, requestArtistRank } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/origin";
import { applicationSchema, pickProfile } from "@/lib/apply-schema";
import { createProfile } from "@/lib/db";
import { LINK_DAYS, verifyAndSignFiles } from "@/lib/storage";
import ApplicationTeamTemplate from "@/emails/application-team-template";
import ApplicationConfirmationTemplate from "@/emails/application-confirmation-template";

/**
 * POST /api/apply — přihláška „Stát se umělcem“.
 * Jen pro přihlášené VeVit účtem: potvrzení jde na e-mail účtu, ne na adresu z formuláře,
 * takže formulář nejde zneužít k posílání e-mailů cizím lidem. Navíc Turnstile.
 */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return Response.json({ error: "Nepovolený původ" }, { status: 403 });
  }
  if (!(await verifyTurnstile(request, request.headers.get(TURNSTILE_HEADER), "apply"))) return Response.json({ error: "Přístup odepřen" }, { status: 403 });

  const user = await getSession();
  if (!user) return Response.json({ error: "Přihlaste se VeVit účtem" }, { status: 401 });
  if (!user.email) return Response.json({ error: "Účet nemá e-mail" }, { status: 422 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Neplatná data" }, { status: 422 });
  }

  const parsed = applicationSchema.safeParse(raw);
  // Honeypot: bot vyplnil skryté pole; tiše přijmeme, ale nic neuložíme ani nepošleme.
  if (parsed.success && parsed.data.botcheck) {
    return Response.json({ ok: true, confirmationSent: true }, { status: 200 });
  }
  if (!parsed.success) {
    return Response.json({ error: "Neplatná data", issues: parsed.error.flatten() }, { status: 422 });
  }

  const input = parsed.data;
  const profile = pickProfile(input);
  const signed = await verifyAndSignFiles(input.applicationId, input.files);
  if (!signed.ok) return Response.json({ error: signed.error }, { status: signed.status });

  try {
    const created = await createProfile({
      uid: user.uid,
      email: user.email,
      data: profile,
      files: input.files,
      applicationId: input.applicationId ?? null,
    });
    if (created === "exists") {
      return Response.json({ error: "Přihlášku už máte odeslanou. Upravit ji můžete v profilu." }, { status: 409 });
    }
  } catch (err) {
    console.error("apply: saving profile failed", err);
    return Response.json({ error: "Přihlášku se nepodařilo uložit" }, { status: 500 });
  }

  // Rank artist hned po odeslání: ve VeVit účtu se uchazeči odemkne sekce VeVit Art.
  const rankGranted = await requestArtistRank(user.uid);

  const data = { ...profile, email: user.email };
  const resend = getResend();

  const team = await resend.emails.send({
    from: "VeVit Art <no-reply@vevit.art>",
    to: "info@vevit.art",
    replyTo: user.email,
    subject: `Nová přihláška umělce: ${data.nick} | VeVit Art`,
    react: createElement(ApplicationTeamTemplate, {
      data,
      files: signed.files,
      applicationId: input.applicationId ?? null,
      linkDays: LINK_DAYS,
      vevitUserId: user.uid,
      rankGranted,
    }),
  });
  if (team.error) console.error("apply: team email failed", team.error);

  // Potvrzení uchazeči na e-mail jeho VeVit účtu; bez odkazů na soubory, jen jejich názvy.
  const confirmation = await resend.emails.send({
    from: "VeVit Art <no-reply@vevit.art>",
    to: user.email,
    replyTo: "info@vevit.art",
    subject: "Přijali jsme vaši přihlášku | VeVit Art",
    react: createElement(ApplicationConfirmationTemplate, {
      data,
      files: signed.files.map(({ name, kind }) => ({ name, kind })),
    }),
  });
  if (confirmation.error) console.error("apply: confirmation email failed", confirmation.error);

  return Response.json({ ok: true, confirmationSent: !confirmation.error }, { status: 200 });
}

export async function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
