// Sdílené definice přihlášky „Stát se umělcem“: klientský formulář, API i e-maily.

export const DISCORD_URL = "https://discord.gg/kPPNp4JVum";

/** Obory, které uchazeč může zaškrtnout. `bio` je anglický štítek do bia na jeho profilu. */
export const ARTIST_TYPES = [
  { id: "illustration", label: "Ilustrace a kresba", bio: "Painter" },
  { id: "painting", label: "Malba", bio: "Painter" },
  { id: "singer", label: "Zpěv", bio: "Singer" },
  { id: "musician", label: "Hudba a skladba", bio: "Musician" },
  { id: "dancer", label: "Tanec", bio: "Dancer" },
  { id: "cosplay", label: "Cosplay", bio: "Cosplayer" },
  { id: "photo", label: "Fotografie", bio: "Photographer" },
  { id: "video", label: "Video a film", bio: "Filmmaker" },
  { id: "sculpture", label: "Sochařství", bio: "Sculptor" },
  { id: "writer", label: "Psaní a poezie", bio: "Writer" },
  { id: "tattoo", label: "Tetování", bio: "Tattoo Artist" },
  { id: "props", label: "Masky a rekvizity", bio: "Prop Maker" },
  { id: "other", label: "Jiný obor", bio: "Artist" },
] as const;

export type ArtistTypeId = (typeof ARTIST_TYPES)[number]["id"];
export const ARTIST_TYPE_IDS = ARTIST_TYPES.map((t) => t.id) as [ArtistTypeId, ...ArtistTypeId[]];

export function artistTypeLabels(ids: readonly ArtistTypeId[], other?: string | null): string[] {
  return ids.map((id) =>
    id === "other" && other ? `Jiný obor: ${other}` : ARTIST_TYPES.find((t) => t.id === id)?.label ?? id
  );
}

/** Text do bia, např. „🟢 VeVit Art - Singer & Musician 🟢“. */
export function bioTag(ids: readonly ArtistTypeId[]): string {
  const labels = [...new Set(ids.map((id) => ARTIST_TYPES.find((t) => t.id === id)?.bio ?? "Artist"))];
  return `🟢 VeVit Art - ${labels.join(" & ") || "Artist"} 🟢`;
}

// ---------- Soubory ----------
export const APPLY_BUCKET = "applications";
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_WORK_FILES = 10;

export const ALLOWED_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

export type FileKind = "profile" | "work";
