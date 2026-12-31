"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  ALLOWED_MIME,
  APPLY_BUCKET,
  ARTIST_TYPES,
  DISCORD_URL,
  MAX_FILE_BYTES,
  MAX_WORK_FILES,
  bioTag,
  type ArtistTypeId,
  type FileKind,
} from "@/lib/apply";
import { getTurnstileToken, TURNSTILE_HEADER } from "@/lib/turnstile-client";

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
const WORK_ACCEPT = Object.keys(ALLOWED_MIME).join(",");
const MB = 1024 * 1024;

type Status = { text: string; state: "idle" | "ok" | "error" };

function checkFiles(files: File[], max: number): string | null {
  if (files.length > max) return `Vyberte nejvýš ${max} ${max === 1 ? "soubor" : "souborů"}.`;
  for (const f of files) {
    if (!(f.type in ALLOWED_MIME)) return `Soubor „${f.name}“ má nepodporovaný formát.`;
    if (f.size > MAX_FILE_BYTES) return `Soubor „${f.name}“ je větší než ${MAX_FILE_BYTES / MB} MB.`;
  }
  return null;
}

const fmtSize = (b: number) => (b >= MB ? `${(b / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);

type Props = {
  /** Údaje z VeVit účtu: e-mail se nepíše ručně, potvrzení jde vždy na účet. */
  account: { email: string; nick: string; name: string };
};

/**
 * Přihláška „Stát se umělcem“. Otázky kopírují sekce stávajících portfolií.
 * Po odeslání dostane účet rank artist a údaje se pak upravují ve VeVit účtu na vevit.cz/account/art.
 */
export default function ApplicationForm({ account }: Props) {
  const router = useRouter();
  const [types, setTypes] = useState<ArtistTypeId[]>([]);
  const [profile, setProfile] = useState<File[]>([]);
  const [works, setWorks] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState("");
  const [status, setStatus] = useState<Status>({ text: "", state: "idle" });
  const [done, setDone] = useState<{ types: ArtistTypeId[]; email: string; confirmationSent: boolean } | null>(null);
  const firstTypeRef = useRef<HTMLInputElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  // Po prvním pokusu o odeslání jsou nevyplněná povinná pole červeně (styles: .apply-form.is-attempted).
  const [attempted, setAttempted] = useState(false);
  const typesMissing = attempted && types.length === 0;

  const toggleType = (id: ArtistTypeId, checked: boolean) => {
    setTypes((prev) => (checked ? [...prev, id] : prev.filter((t) => t !== id)));
    firstTypeRef.current?.setCustomValidity("");
  };

  const onFiles = (kind: FileKind, list: FileList | null) => {
    const files = Array.from(list ?? []);
    const err = checkFiles(files, kind === "profile" ? 1 : MAX_WORK_FILES);
    setFileError(err);
    if (err) return;
    if (kind === "profile") setProfile(files);
    else setWorks(files);
  };

  const uploadFiles = async () => {
    const all = [
      ...profile.map((file) => ({ file, kind: "profile" as const })),
      ...works.map((file) => ({ file, kind: "work" as const })),
    ];
    if (all.length === 0) return { applicationId: null, files: [] };

    const token = await getTurnstileToken(turnstileRef.current, "apply_upload");
    const res = await fetch("/api/apply/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json", [TURNSTILE_HEADER]: token },
      body: JSON.stringify({ files: all.map(({ file, kind }) => ({ kind, type: file.type, size: file.size })) }),
    });
    if (!res.ok) throw new Error("upload-prepare");
    const { applicationId, uploads } = (await res.json()) as {
      applicationId: string;
      uploads: { path: string; token: string }[];
    };

    const storage = createClient().storage.from(APPLY_BUCKET);
    for (let i = 0; i < all.length; i++) {
      setProgress(`Nahrávám soubory (${i + 1}/${all.length})…`);
      const { error } = await storage.uploadToSignedUrl(uploads[i].path, uploads[i].token, all[i].file, {
        contentType: all[i].file.type,
      });
      if (error) throw new Error("upload");
    }
    return {
      applicationId,
      files: all.map(({ file, kind }, i) => ({ path: uploads[i].path, name: file.name, kind })),
    };
  };

  // Klik na „Odeslat“ (i Enter v poli) proběhne ještě před kontrolou prohlížeče, která odeslání zastaví.
  const markAttempt = (e: React.MouseEvent<HTMLButtonElement>) => {
    setAttempted(true);
    const form = e.currentTarget.form;
    if (form && (types.length === 0 || !form.checkValidity())) {
      setStatus({ text: "Vyplňte prosím pole zvýrazněná červeně.", state: "error" });
    }
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;

    if (types.length === 0) {
      firstTypeRef.current?.setCustomValidity("Zaškrtněte alespoň jeden obor.");
      firstTypeRef.current?.reportValidity();
      return;
    }
    if (fileError) return;

    const fd = new FormData(form);
    const text = (name: string) => String(fd.get(name) ?? "");

    setSending(true);
    setStatus({ text: "", state: "idle" });

    // Honeypot: tiše „odešleme“, nic se nepošle.
    if (fd.get("botcheck")) {
      setSending(false);
      setDone({ types, email: account.email, confirmationSent: true });
      return;
    }

    try {
      const uploaded = await uploadFiles();
      setProgress("Odesílám přihlášku…");
      const token = await getTurnstileToken(turnstileRef.current, "apply");
      const res = await fetch("/api/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", [TURNSTILE_HEADER]: token },
        body: JSON.stringify({
          nick: text("nick"),
          jmeno: text("jmeno"),
          lokalita: text("lokalita"),
          discord: text("discord"),
          typy: types,
          jiny_obor: text("jiny_obor"),
          styl: text("styl"),
          kratce: text("kratce"),
          o_mne: text("o_mne"),
          jak_tvorim: text("jak_tvorim"),
          zkusenosti: text("zkusenosti"),
          plany: text("plany"),
          instagram: text("instagram"),
          tiktok: text("tiktok"),
          youtube: text("youtube"),
          spotify: text("spotify"),
          dalsi_odkazy: text("dalsi_odkazy"),
          applicationId: uploaded.applicationId,
          files: uploaded.files,
          souhlas_gdpr: fd.get("souhlas_gdpr") === "on",
          souhlas_prava: fd.get("souhlas_prava") === "on",
          souhlas_vek: fd.get("souhlas_vek") === "on",
        }),
      });
      // Přihláška už existuje (např. odeslaná v jiném okně): stránka pak ukáže její stav.
      if (res.status === 409) {
        router.refresh();
        return;
      }
      if (!res.ok) throw new Error("submit");
      const body = (await res.json()) as { confirmationSent?: boolean };
      setDone({ types, email: account.email, confirmationSent: body.confirmationSent !== false });
    } catch {
      setStatus({
        text: "Přihlášku se nepodařilo odeslat. Zkuste to prosím znovu, nebo napište na info@vevit.art.",
        state: "error",
      });
    } finally {
      setSending(false);
      setProgress("");
    }
  };

  if (done) return <NextSteps {...done} />;

  return (
    <form className={`form apply-form${attempted ? " is-attempted" : ""}`} id="apply-form" onSubmit={onSubmit} aria-describedby="apply-status">
      <p className="form-note">
        Pole označená „nepovinné“ můžete vynechat, ostatní jsou povinná.
      </p>
      <div className="hp" aria-hidden="true">
        <label>
          Nevyplňujte
          <input type="checkbox" name="botcheck" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="form-step">
        <legend>
          Kontakt
        </legend>
        <div className="field-row">
          <div className="field">
            <label htmlFor="ap-nick">Umělecké jméno</label>
            <input
              id="ap-nick"
              name="nick"
              maxLength={80}
              placeholder="Např. ART3MIS"
              defaultValue={account.nick}
              required
            />
            <span className="field-hint">Pod tímto jménem vás představíme na webu.</span>
          </div>
          <div className="field">
            <label htmlFor="ap-name">Jméno a příjmení</label>
            <input
              id="ap-name"
              name="jmeno"
              maxLength={120}
              autoComplete="name"
              defaultValue={account.name}
              required
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="ap-email">E-mail</label>
            <input id="ap-email" type="email" value={account.email} readOnly aria-describedby="ap-email-hint" />
            <span className="field-hint" id="ap-email-hint">
              E-mail vašeho VeVit účtu. Změníte ho v nastavení účtu na vevit.cz.
            </span>
          </div>
          <div className="field">
            <label htmlFor="ap-location">Odkud jste</label>
            <input id="ap-location" name="lokalita" maxLength={120} placeholder="Např. Praha, CZ" required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ap-discord">Přezdívka na Discordu (nepovinné)</label>
          <input id="ap-discord" name="discord" maxLength={60} placeholder="Pokud už Discord máte" />
        </div>
      </fieldset>

      <fieldset className="form-step">
        <legend>
          Obor
        </legend>
        <div className="field">
          <span className="field-label" id="ap-types-label">
            Čemu se věnujete? Můžete zaškrtnout víc oborů.
          </span>
          <div
            className="checks"
            role="group"
            aria-labelledby="ap-types-label"
            aria-describedby={typesMissing ? "ap-types-error" : undefined}
            data-invalid={typesMissing || undefined}
          >
            {ARTIST_TYPES.map((t, i) => (
              <label className="check" key={t.id}>
                <input
                  ref={i === 0 ? firstTypeRef : undefined}
                  type="checkbox"
                  value={t.id}
                  checked={types.includes(t.id)}
                  onChange={(e) => toggleType(t.id, e.target.checked)}
                />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
          {typesMissing && (
            <span className="field-error" id="ap-types-error">
              Zaškrtněte alespoň jeden obor.
            </span>
          )}
        </div>
        <div className="field" hidden={!types.includes("other")}>
          <label htmlFor="ap-other">Jaký obor?</label>
          <input id="ap-other" name="jiny_obor" maxLength={60} required={types.includes("other")} />
        </div>
        <div className="field">
          <label htmlFor="ap-style">Styl nebo žánr</label>
          <input id="ap-style" name="styl" maxLength={120} placeholder="Např. pop, indie pop / anime ilustrace" required />
        </div>
      </fieldset>

      <fieldset className="form-step">
        <legend>
          O vás a vaší tvorbě
        </legend>
        <div className="field">
          <label htmlFor="ap-short">Krátké představení</label>
          <input
            id="ap-short"
            name="kratce"
            maxLength={220}
            placeholder="Jedna dvě věty, např. „Zpěvačka a autorka písní z Prahy.“"
            required
          />
          <span className="field-hint">Objeví se v úvodu vašeho portfolia.</span>
        </div>
        <div className="field">
          <label htmlFor="ap-about">O mně</label>
          <textarea
            id="ap-about"
            name="o_mne"
            rows={5}
            maxLength={3000}
            placeholder="Jak jste se k tvorbě dostali, co vás inspiruje, o čem tvoříte…"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="ap-how">Jak tvoříte (nepovinné)</label>
          <textarea
            id="ap-how"
            name="jak_tvorim"
            rows={3}
            maxLength={2000}
            placeholder="Nástroje, techniky, oblíbené barvy, jak se učíte…"
          />
        </div>
        <div className="field">
          <label htmlFor="ap-exp">Zkušenosti (nepovinné)</label>
          <textarea
            id="ap-exp"
            name="zkusenosti"
            rows={3}
            maxLength={2000}
            placeholder="Vystoupení, výstavy, soutěže, spolupráce. Nevadí, když zatím žádné nemáte."
          />
        </div>
        <div className="field">
          <label htmlFor="ap-plans">Plány (nepovinné)</label>
          <textarea id="ap-plans" name="plany" rows={3} maxLength={2000} placeholder="Co chystáte a s kým byste rádi spolupracovali…" />
        </div>
      </fieldset>

      <fieldset className="form-step">
        <legend>
          Kde vás najdeme (nepovinné)
        </legend>
        <div className="field-row">
          <div className="field">
            <label htmlFor="ap-ig">Instagram</label>
            <input id="ap-ig" name="instagram" maxLength={300} placeholder="@profil nebo odkaz" />
          </div>
          <div className="field">
            <label htmlFor="ap-tt">TikTok</label>
            <input id="ap-tt" name="tiktok" maxLength={300} placeholder="@profil nebo odkaz" />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="ap-yt">YouTube</label>
            <input id="ap-yt" name="youtube" maxLength={300} placeholder="Odkaz na kanál nebo video" />
          </div>
          <div className="field">
            <label htmlFor="ap-sp">Spotify</label>
            <input id="ap-sp" name="spotify" maxLength={300} placeholder="Odkaz na profil umělce" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ap-links">Další odkazy</label>
          <textarea
            id="ap-links"
            name="dalsi_odkazy"
            rows={2}
            maxLength={1000}
            placeholder="Pinterest, Apple Music, web, Behance… každý na nový řádek"
          />
        </div>
      </fieldset>

      <fieldset className="form-step">
        <legend>
          Soubory (nepovinné)
        </legend>
        <div className="field">
          <label htmlFor="ap-profile">Profilová fotka nebo hlavní dílo</label>
          <input id="ap-profile" type="file" accept={IMAGE_ACCEPT} onChange={(e) => onFiles("profile", e.target.files)} />
          <span className="field-hint">Obrázek do úvodu portfolia. JPG, PNG, WebP nebo GIF, max. 10 MB.</span>
        </div>
        <div className="field">
          <label htmlFor="ap-works">Ukázky tvorby</label>
          <input id="ap-works" type="file" multiple accept={WORK_ACCEPT} onChange={(e) => onFiles("work", e.target.files)} />
          <span className="field-hint">
            Až {MAX_WORK_FILES} souborů: obrázky, PDF nebo zvuk (MP3, WAV), každý max. 10 MB. Hudbu a video můžete
            místo toho poslat odkazem výše.
          </span>
        </div>
        {(profile.length > 0 || works.length > 0) && (
          <ul className="file-list">
            {[...profile, ...works].map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span>{f.name}</span>
                <span className="muted">{fmtSize(f.size)}</span>
              </li>
            ))}
          </ul>
        )}
        {fileError && (
          <p className="field-error" role="alert">
            {fileError}
          </p>
        )}
      </fieldset>

      <fieldset className="form-step consents">
        <legend>
          Podmínky
        </legend>
        <label className="check">
          <input type="checkbox" name="souhlas_gdpr" required />
          <span>
            Souhlasím se zpracováním osobních údajů pro posouzení přihlášky a komunikaci se mnou podle{" "}
            <a href="/zpracovani-osobnich-udaju" target="_blank" rel="noopener">
              zásad zpracování osobních údajů<span className="sr-only"> (otevře se v novém okně)</span>
            </a>
            .
          </span>
        </label>
        <label className="check">
          <input type="checkbox" name="souhlas_prava" required />
          <span>
            Potvrzuji, že zaslaná díla jsou moje vlastní tvorba (nebo k nim mám práva) a VeVit Art je může použít k
            posouzení přihlášky. Na webu je zveřejníme až po domluvě se mnou.
          </span>
        </label>
        <label className="check">
          <input type="checkbox" name="souhlas_vek" required />
          <span>Je mi alespoň 15 let, nebo mám k odeslání přihlášky souhlas zákonného zástupce.</span>
        </label>
      </fieldset>

      <div ref={turnstileRef} />
      <button type="submit" className="btn" disabled={sending} aria-busy={sending} onClick={markAttempt}>
        <span className="btn-label">{sending ? progress || "Odesílám…" : "Odeslat přihlášku"}</span>
      </button>
      <p
        id="apply-status"
        className="status"
        role={status.state === "error" ? "alert" : "status"}
        aria-live={status.state === "error" ? "assertive" : "polite"}
        data-state={status.state}
      >
        {sending ? progress : status.text}
      </p>
    </form>
  );
}

/** Text s tlačítkem „Zkopírovat“ (text do bia, odkaz na portfolio). */
function CopyBox({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <div className="bio-tag">
        <code>{text}</code>
        <button type="button" className="btn btn--ghost" onClick={copy}>
          {copied ? "Zkopírováno" : "Zkopírovat"}
        </button>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? `${label} zkopírován do schránky` : ""}
      </span>
    </>
  );
}

/**
 * Požadavky komunity. `portfolioUrl` je adresa zveřejněného portfolia (vevit.art/portfolios/<nick>);
 * dokud portfolio není, krok s odkazem jen říká, co udělat, až bude hotové.
 */
export function Requirements({ types, portfolioUrl }: { types: ArtistTypeId[]; portfolioUrl?: string | null }) {
  return (
    <ol className="steps">
      <li>
        <strong>Připojte se do naší komunity na Discordu.</strong>
        <a className="btn" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
          Připojit se na Discord<span className="sr-only"> (otevře se v novém okně)</span>
        </a>
      </li>
      <li>
        <strong>Přidejte si do bia na svém uměleckém profilu</strong> (Instagram, TikTok, Spotify…) tento text:
        <CopyBox text={bioTag(types)} label="Text" />
      </li>
      <li>
        {portfolioUrl ? (
          <>
            <strong>Jako odkaz na svém uměleckém profilu</strong> (odkaz v biu na Instagramu, TikToku, Spotify…) uveďte
            své portfolio na VeVit Art:
            <CopyBox text={portfolioUrl} label="Odkaz" />
          </>
        ) : (
          <>
            <strong>Až vaše portfolio na VeVit Art zveřejníme, dejte si odkaz na něj na svůj umělecký profil</strong>
            <span>
              jako odkaz v biu (Instagram, TikTok, Spotify…). Adresu portfolia pak najdete ve VeVit účtu na{" "}
              <a href="https://www.vevit.cz/account/art">vevit.cz/account/art</a>.
            </span>
          </>
        )}
      </li>
    </ol>
  );
}

function NextSteps({
  types,
  email,
  confirmationSent,
}: {
  types: ArtistTypeId[];
  email: string;
  confirmationSent: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Po odeslání přesuneme pohled i fokus na potvrzení (čtečky ho hned přečtou).
  useEffect(() => {
    headingRef.current?.scrollIntoView({ block: "center" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="form next-steps" aria-labelledby="next-steps-title">
      <h2 className="title" id="next-steps-title" ref={headingRef} tabIndex={-1}>
        Děkujeme, máme ji!
      </h2>
      <p className="prose">
        {confirmationSent
          ? `Na ${email} jsme vám poslali potvrzení s přepisem přihlášky. Ozveme se vám co nejdříve.`
          : "Přihlášku jsme přijali a ozveme se vám co nejdříve. Potvrzovací e-mail se nepodařilo odeslat, napište nám prosím na info@vevit.art."}
      </p>

      <h3 className="subtitle">Co od vás zatím potřebujeme</h3>
      <Requirements types={types} />
      <p className="muted">
        Svůj umělecký profil už najdete ve VeVit účtu na{" "}
        <a href="https://www.vevit.cz/account/art">vevit.cz/account/art</a>. Nabídky spolupráce se tam objeví, až vás
        přijmeme.
      </p>
    </section>
  );
}
