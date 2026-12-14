import { z } from "zod";
import { ARTIST_TYPE_IDS } from "@/lib/apply";

const req = (max: number) => z.string().trim().min(1).max(max);
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

/** Údaje profilu (texty z přihlášky). E-mail se nebere od klienta, ale z VeVit účtu. */
export const profileFields = z.object({
  // Kontakt
  nick: req(80),
  jmeno: req(120),
  lokalita: req(120),
  discord: opt(60),
  // Obor
  typy: z.array(z.enum(ARTIST_TYPE_IDS)).min(1).max(6),
  jiny_obor: opt(60),
  styl: req(120),
  // Obsah portfolia (podle sekcí stávajících portfolií)
  kratce: req(220),
  o_mne: req(3000),
  jak_tvorim: opt(2000),
  zkusenosti: opt(2000),
  plany: opt(2000),
  // Odkazy
  instagram: opt(300),
  tiktok: opt(300),
  youtube: opt(300),
  spotify: opt(300),
  dalsi_odkazy: opt(1000),
});

const fileList = z
  .array(
    z.object({
      path: z.string().max(200),
      name: z.string().trim().max(200),
      kind: z.enum(["profile", "work"]),
    })
  )
  .max(11)
  .default([]);

const otherNeedsText = (d: { typy: string[]; jiny_obor: string | null }) => !d.typy.includes("other") || !!d.jiny_obor;

const filesBelongTo = (d: { applicationId?: string | null; files: { path: string }[] }) =>
  d.files.every((f) => d.applicationId && f.path.startsWith(`${d.applicationId}/`));

/** Nová přihláška: profil + soubory + souhlasy. */
export const applicationSchema = profileFields
  .extend({
    applicationId: z.string().uuid().nullish(),
    files: fileList,
    souhlas_gdpr: z.literal(true),
    souhlas_prava: z.literal(true),
    souhlas_vek: z.literal(true),
    botcheck: z.string().optional(),
  })
  .refine(otherNeedsText, { path: ["jiny_obor"], message: "Upřesněte jiný obor" })
  .refine(filesBelongTo, { path: ["files"] });

export type ProfileData = z.infer<typeof profileFields>;
export type StoredFile = { path: string; name: string; kind: "profile" | "work" };

/** Profil v e-mailech a rekapitulaci: texty + e-mail účtu. */
export type ApplicationData = ProfileData & { email: string };

export function pickProfile(d: ProfileData): ProfileData {
  return profileFields.parse(d);
}
