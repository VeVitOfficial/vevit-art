import { Body, Container, Head, Heading, Hr, Html, Preview, Text } from "@react-email/components";
import type { ApplicationData } from "@/lib/apply-schema";
import { bioTag } from "@/lib/apply";
import { ApplicationRecap, colors, type RecapFile } from "./application-recap";

/** Přihláška nového umělce pro tým (info@vevit.art), s odkazy na nahrané soubory. */
export default function ApplicationTeamTemplate({
  data,
  files,
  applicationId,
  linkDays,
  vevitUserId,
  rankGranted,
}: {
  data: ApplicationData;
  files: RecapFile[];
  applicationId: string | null;
  linkDays: number;
  vevitUserId: string;
  rankGranted: boolean;
}) {
  const heading = "Nová přihláška umělce";
  return (
    <Html lang="cs">
      <Head />
      <Preview>{`${heading}: ${data.nick}`}</Preview>
      <Body style={{ backgroundColor: colors.bg, color: colors.fg, fontFamily: "Arial, Helvetica, sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "32px 24px" }}>
          <Heading style={{ fontSize: 22, color: colors.accent, margin: "0 0 4px" }}>{heading}</Heading>
          <Text style={{ fontSize: 13, color: colors.muted, margin: "0 0 24px" }}>
            VeVit Art, formulář „Stát se umělcem“
          </Text>
          <Hr style={{ borderColor: colors.rule, margin: "0 0 24px" }} />

          <ApplicationRecap data={data} files={files} />

          <Hr style={{ borderColor: colors.rule, margin: "24px 0" }} />
          <Text style={{ fontSize: 13, color: colors.muted, margin: "0 0 6px", lineHeight: 1.5 }}>
            VeVit účet: {vevitUserId}.{" "}
            {rankGranted
              ? "Účet dostal automaticky rank „artist“, profil vidí na vevit.cz/account/art."
              : "Rank „artist“ se nepodařilo přidělit automaticky, přidělte ho v konzoli vevit.cz/account/admin."}{" "}
            Po přijetí nastavte v Supabase projektu vevit-art, tabulka artist_profiles, status „accepted“ a public_nick
            (nick portfolia, podle něj se párují nabídky). Při zamítnutí nastavte status „rejected“ a v konzoli rank odeberte.
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted, margin: "0 0 6px", lineHeight: 1.5 }}>
            Uchazeč dostal pokyn připojit se na Discord a dát si do bia: {bioTag(data.typy)}
          </Text>
          {files.length > 0 && (
            <Text style={{ fontSize: 13, color: colors.muted, margin: "0 0 6px", lineHeight: 1.5 }}>
              Odkazy na soubory platí {linkDays} dní. Trvale jsou v Supabase Storage, bucket „applications“
              {applicationId ? `, složka ${applicationId}` : ""}.
            </Text>
          )}
          <Text style={{ fontSize: 13, color: colors.muted, margin: 0, lineHeight: 1.5 }}>
            Odpovědět můžete přímo uchazeči ({data.email}) přes Reply. Souhlasy se zpracováním údajů, s právy k dílům
            a s věkovou podmínkou uchazeč potvrdil při odeslání přihlášky.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
