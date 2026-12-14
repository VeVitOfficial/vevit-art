import { z } from "zod";
import { DISCIPLINE_IDS, TOPIC_IDS } from "@/lib/zakulisi/taxonomy";
import { RESERVED_SLUGS } from "@/lib/zakulisi/text";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Návod z editoru (admin). */
export const guideInput = z.object({
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Adresa smí obsahovat jen malá písmena bez diakritiky, číslice a pomlčky.")
    .refine((s) => !RESERVED_SLUGS.includes(s), "Tuhle adresu používá Zákulisí pro jinou stránku."),
  title: text(1, 140),
  summary: text(1, 300),
  body: z.string().max(40_000),
  topic: z.enum(TOPIC_IDS),
  disciplines: z.array(z.enum(DISCIPLINE_IDS)).max(DISCIPLINE_IDS.length).default([]),
  author_label: text(1, 80),
  featured_rank: z.number().int().min(1).max(3).nullable().default(null),
  status: z.enum(["draft", "published"]),
});
export type GuideInput = z.infer<typeof guideInput>;

/** Tip od umělce. */
export const tipInput = z.object({
  body: text(1, 400),
  discipline: z.union([z.enum(DISCIPLINE_IDS), z.literal("all")]),
  topic: z.enum(TOPIC_IDS),
});
export type TipInput = z.infer<typeof tipInput>;

/** Rozhodnutí admina o tipu; text jde před schválením opravit. */
export const tipReview = z.object({
  action: z.enum(["approve", "reject", "hide"]),
  body: text(1, 400).optional(),
});
export type TipReview = z.infer<typeof tipReview>;
