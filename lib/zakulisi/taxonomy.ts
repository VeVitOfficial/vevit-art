import { ARTIST_TYPES } from "@/lib/apply";

/** Témata návodů a tipů (pevná, v adrese jako ?tema=…). */
export const TOPICS = [
  { id: "ochrana", label: "Ochrana tvorby" },
  { id: "portfolio", label: "Péče o portfolio" },
  { id: "site", label: "Sociální sítě" },
  { id: "ceny", label: "Ceny a zakázky" },
  { id: "spoluprace", label: "Spolupráce" },
  { id: "zacatky", label: "Začátky" },
] as const;

export type TopicId = (typeof TOPICS)[number]["id"];
export const TOPIC_IDS = TOPICS.map((t) => t.id) as [TopicId, ...TopicId[]];

/** Obory z přihlášky bez „Jiný obor“ (v adrese jako ?obor=…). */
export const DISCIPLINES = ARTIST_TYPES.filter((t) => t.id !== "other").map((t) => ({ id: t.id, label: t.label }));
export type DisciplineId = Exclude<(typeof ARTIST_TYPES)[number]["id"], "other">;
export const DISCIPLINE_IDS = DISCIPLINES.map((d) => d.id) as [DisciplineId, ...DisciplineId[]];

export const isTopic = (v: unknown): v is TopicId => typeof v === "string" && (TOPIC_IDS as string[]).includes(v);
export const isDiscipline = (v: unknown): v is DisciplineId =>
  typeof v === "string" && (DISCIPLINE_IDS as string[]).includes(v);

export const topicLabel = (id: string) => TOPICS.find((t) => t.id === id)?.label ?? id;

/** „all“ nebo prázdný seznam = všechny obory. */
export function disciplineLabel(id: string): string {
  if (id === "all") return "Všechny obory";
  return DISCIPLINES.find((d) => d.id === id)?.label ?? id;
}

export function disciplinesLabel(ids: readonly string[]): string {
  return ids.length === 0 ? "Všechny obory" : ids.map(disciplineLabel).join(", ");
}
