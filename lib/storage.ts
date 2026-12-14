import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { APPLY_BUCKET } from "@/lib/apply";
import type { StoredFile } from "@/lib/apply-schema";
import type { RecapFile } from "@/emails/application-recap";

export const LINK_DAYS = 30;

/**
 * Ověří, že soubory opravdu leží ve složce přihlášky, a vrátí je s podepsanými odkazy
 * (platnost LINK_DAYS) pro e-mail týmu.
 */
export async function verifyAndSignFiles(
  applicationId: string | null | undefined,
  files: StoredFile[]
): Promise<{ ok: true; files: RecapFile[] } | { ok: false; status: number; error: string }> {
  if (files.length === 0 || !applicationId) return { ok: true, files: [] };
  const bucket = supabaseAdmin().storage.from(APPLY_BUCKET);

  const { data: listed, error: listError } = await bucket.list(applicationId, { limit: 100 });
  if (listError) {
    console.error("storage: list failed", listError);
    return { ok: false, status: 500, error: "Soubory se nepodařilo ověřit" };
  }
  const present = new Set((listed ?? []).map((o) => `${applicationId}/${o.name}`));
  if (files.some((f) => !present.has(f.path))) {
    return { ok: false, status: 422, error: "Některé soubory se nenahrály, zkuste to prosím znovu." };
  }

  const { data: signed, error: signError } = await bucket.createSignedUrls(
    files.map((f) => f.path),
    LINK_DAYS * 24 * 60 * 60
  );
  if (signError || !signed) {
    console.error("storage: createSignedUrls failed", signError);
    return { ok: false, status: 500, error: "Soubory se nepodařilo zpracovat" };
  }
  return {
    ok: true,
    files: files.map((f, i) => ({ name: f.name || f.path, kind: f.kind, url: signed[i]?.signedUrl ?? undefined })),
  };
}
