import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from "@react-email/components";
import type { ApplicationData } from "@/lib/apply-schema";
import { DISCORD_URL, bioTag } from "@/lib/apply";
import { ApplicationRecap, colors, type RecapFile } from "./application-recap";

/** Automatické potvrzení pro uchazeče: přijetí, další kroky a přepis přihlášky. */
export default function ApplicationConfirmationTemplate({
  data,
  files,
}: {
  data: ApplicationData;
  files: RecapFile[];
}) {
  const step = { margin: "0 0 10px", fontSize: 15, color: colors.fg, lineHeight: 1.55 } as const;
  return (
    <Html lang="cs">
      <Head />
      <Preview>Vaši přihlášku do VeVit Art jsme přijali, ozveme se vám.</Preview>
      <Body style={{ backgroundColor: colors.bg, color: colors.fg, fontFamily: "Arial, Helvetica, sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "32px 24px" }}>
          <Heading style={{ fontSize: 22, color: colors.accent, margin: "0 0 4px" }}>Přihlášku jsme přijali</Heading>
          <Text style={{ fontSize: 13, color: colors.muted, margin: "0 0 24px" }}>VeVit Art</Text>

          <Text style={step}>Ahoj {data.nick},</Text>
          <Text style={step}>
            děkujeme, že se chceš přidat k VeVit Art. Tvoji přihlášku jsme zpracovali a co nejdříve se ti ozveme
            na tento e-mail.
          </Text>

          <Hr style={{ borderColor: colors.rule, margin: "24px 0" }} />
          <Heading as="h2" style={{ fontSize: 17, color: colors.fg, margin: "0 0 12px" }}>
            Co od tebe zatím potřebujeme
          </Heading>
          <Text style={step}>
            1. Připoj se do naší komunity na Discordu:{" "}
            <Link href={DISCORD_URL} style={{ color: colors.accent }}>
              {DISCORD_URL}
            </Link>
          </Text>
          <Text style={step}>2. Do bia na svém uměleckém profilu (Instagram, TikTok, Spotify…) přidej:</Text>
          <Section style={{ background: "rgba(255,255,255,0.06)", padding: "12px 16px", margin: "0 0 10px" }}>
            <Text style={{ margin: 0, fontSize: 16, color: colors.fg, fontWeight: 600 }}>{bioTag(data.typy)}</Text>
          </Section>

          <Hr style={{ borderColor: colors.rule, margin: "24px 0" }} />
          <Heading as="h2" style={{ fontSize: 17, color: colors.fg, margin: "0 0 12px" }}>
            Co jsi nám poslal(a)
          </Heading>
          <ApplicationRecap data={data} files={files} />

          <Hr style={{ borderColor: colors.rule, margin: "24px 0" }} />
          <Text style={{ fontSize: 12, color: colors.muted, margin: 0, lineHeight: 1.5 }}>
            Tento e-mail ti přišel, protože jsi vyplnil(a) přihlášku na vevit.art. Pokud jsi to nebyl(a) ty, napiš
            nám na info@vevit.art a údaje smažeme. Jak s údaji zacházíme:{" "}
            <Link href="https://vevit.art/zpracovani-osobnich-udaju" style={{ color: colors.muted }}>
              vevit.art/zpracovani-osobnich-udaju
            </Link>
            .
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
