import { z } from "zod";
import { verifyTurnstile } from "@/lib/turnstile";
import { TURNSTILE_HEADER } from "@/lib/turnstile-client";
import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isAllowedOrigin } from "@/lib/origin";
import { ALLOWED_MIME, APPLY_BUCKET, MAX_FILE_BYTES, MAX_WORK_FILES } from "@/lib/apply";

// Velké soubory nejdou přes nás: vydáme podepsané
// URL a prohlížeč je nahraje rovnou do soukromého Supabase bucketu.
const schema = z.object({
  files: z
    .array(
      z.object({
        kind: z.enum(["profile", "work"]),
        type: z.string().refine((t) => t in ALLOWED_MIME, "Nepodporovaný typ souboru"),
        size: z.number().int().positive().max(MAX_FILE_BYTES),
      })
    )
    .min(1)
    .max(MAX_WORK_FILES + 1)
    .refine((f) => f.filter((x) => x.kind === "profile").length <= 1, "Jen jedna profilová fotka")
    .refine((f) => f.filter((x) => x.kind === "work").length <= MAX_WORK_FILES, "Příliš mnoho ukázek"),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return Response.json({ error: "Nepovolený původ" }, { status: 403 });
  }
  if (!(await verifyTurnstile(request, request.headers.get(TURNSTILE_HEADER), "apply_upload"))) return Response.json({ error: "Přístup odepřen" }, { status: 403 });
  // Nahrávat smí jen přihlášený VeVit účtem (přihláška i úprava profilu).
  if (!(await getSession())) return Response.json({ error: "Přihlaste se VeVit účtem" }, { status: 401 });

  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return Response.json({ error: "Neplatná data" }, { status: 422 });
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return Response.json({ error: "Neplatné soubory", issues: parsed.error.flatten() }, { status: 422 });
  }

  const applicationId = crypto.randomUUID();
  const bucket = supabaseAdmin().storage.from(APPLY_BUCKET);

  // Názvy souborů v úložišti skládáme sami (bez jména od uživatele).
  let workIndex = 0;
  const uploads = [];
  for (const file of parsed.data.files) {
    const ext = ALLOWED_MIME[file.type];
    const name = file.kind === "profile" ? `profile.${ext}` : `work-${String(++workIndex).padStart(2, "0")}.${ext}`;
    const path = `${applicationId}/${name}`;
    const { data: signed, error } = await bucket.createSignedUploadUrl(path);
    if (error || !signed) {
      console.error("apply/upload: createSignedUploadUrl failed", error);
      return Response.json({ error: "Nahrávání se nepodařilo připravit" }, { status: 500 });
    }
    uploads.push({ path, token: signed.token });
  }

  return Response.json({ applicationId, uploads }, { status: 200 });
}

export async function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
