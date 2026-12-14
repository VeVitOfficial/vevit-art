import { Link, Section, Text } from "@react-email/components";
import type { ApplicationData } from "@/lib/apply-schema";
import { artistTypeLabels } from "@/lib/apply";

export const colors = {
  bg: "#0D0D0D",
  fg: "#FFFFFF",
  accent: "#2E9E6B",
  muted: "rgba(255,255,255,0.6)",
  rule: "rgba(255,255,255,0.1)",
};

export function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <Section style={{ marginBottom: 6 }}>
      <Text style={{ margin: 0, fontSize: 12, color: colors.accent, fontWeight: 600 }}>{label.toUpperCase()}</Text>
      <Text style={{ margin: "2px 0 0", fontSize: 15, color: colors.fg, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
        {value}
      </Text>
    </Section>
  );
}

export type RecapFile = { name: string; kind: "profile" | "work"; url?: string };

/** Přepis všeho, co uchazeč do přihlášky vyplnil. Volitelná pole bez hodnoty se vynechají. */
export function ApplicationRecap({ data, files }: { data: ApplicationData; files: RecapFile[] }) {
  return (
    <>
      <Field label="Umělecké jméno" value={data.nick} />
      <Field label="Jméno a příjmení" value={data.jmeno} />
      <Field label="E-mail" value={data.email} />
      <Field label="Lokalita" value={data.lokalita} />
      <Field label="Discord" value={data.discord} />
      <Field label="Obor" value={artistTypeLabels(data.typy, data.jiny_obor).join(", ")} />
      <Field label="Styl / žánr" value={data.styl} />
      <Field label="Krátké představení" value={data.kratce} />
      <Field label="O mně" value={data.o_mne} />
      <Field label="Jak tvořím" value={data.jak_tvorim} />
      <Field label="Zkušenosti" value={data.zkusenosti} />
      <Field label="Plány" value={data.plany} />
      <Field label="Instagram" value={data.instagram} />
      <Field label="TikTok" value={data.tiktok} />
      <Field label="YouTube" value={data.youtube} />
      <Field label="Spotify" value={data.spotify} />
      <Field label="Další odkazy" value={data.dalsi_odkazy} />
      {files.length > 0 && (
        <Section style={{ marginBottom: 6 }}>
          <Text style={{ margin: 0, fontSize: 12, color: colors.accent, fontWeight: 600 }}>SOUBORY</Text>
          {files.map((f, i) => (
            <Text key={i} style={{ margin: "2px 0 0", fontSize: 15, color: colors.fg, lineHeight: 1.5 }}>
              {f.kind === "profile" ? "Profilová fotka: " : "Ukázka: "}
              {f.url ? (
                <Link href={f.url} style={{ color: colors.accent }}>
                  {f.name}
                </Link>
              ) : (
                f.name
              )}
            </Text>
          ))}
        </Section>
      )}
    </>
  );
}
