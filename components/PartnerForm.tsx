"use client";

import { useRef, useState } from "react";
import { artistsData } from "@/lib/artists";
import { COLLAB_TYPES } from "@/lib/partner";
import { getTurnstileToken, TURNSTILE_HEADER } from "@/lib/turnstile-client";

/** Formulář pro firmy, které chtějí spolupracovat s VeVit Art a jeho umělci. */
export default function PartnerForm() {
  const [status, setStatus] = useState<{ text: string; state: "idle" | "ok" | "error" }>({
    text: "",
    state: "idle",
  });
  const [sending, setSending] = useState(false);
  const turnstileRef = useRef<HTMLDivElement>(null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setSending(true);
    setStatus({ text: "", state: "idle" });

    // Honeypot: tiše přijmeme, nic neodešleme.
    if (fd.get("botcheck")) {
      setSending(false);
      form.reset();
      return;
    }

    try {
      const token = await getTurnstileToken(turnstileRef.current, "partner");
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", [TURNSTILE_HEADER]: token },
        body: JSON.stringify({
          firma: fd.get("firma"),
          jmeno: fd.get("jmeno"),
          email: fd.get("email"),
          telefon: fd.get("telefon") || null,
          typ: fd.get("typ"),
          umelec: fd.get("umelec") || null,
          zprava: fd.get("zprava"),
          source: "partner",
        }),
      });
      if (!res.ok) throw new Error("Request failed");
      setStatus({
        text: "Děkujeme! Vaši poptávku jsme přijali a ozveme se vám co nejdříve.",
        state: "ok",
      });
      form.reset();
    } catch {
      setStatus({
        text: "Poptávku se nepodařilo odeslat. Zkuste to prosím znovu nebo napište na info@vevit.art.",
        state: "error",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="form" id="partner-form" onSubmit={onSubmit} aria-describedby="form-status">
      <p className="form-note">Pole označená jako nepovinná můžete vynechat, ostatní jsou povinná.</p>
      <div className="hp" aria-hidden="true">
        <label>
          Nevyplňujte
          <input type="checkbox" name="botcheck" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="partner-company">Firma</label>
          <input
            id="partner-company"
            type="text"
            name="firma"
            autoComplete="organization"
            placeholder="Název firmy"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="partner-name">Kontaktní osoba</label>
          <input id="partner-name" type="text" name="jmeno" autoComplete="name" placeholder="Jméno a příjmení" required />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="partner-email">E-mail</label>
          <input id="partner-email" type="email" name="email" autoComplete="email" placeholder="vas@firma.cz" required />
        </div>
        <div className="field">
          <label htmlFor="partner-phone">Telefon (nepovinné)</label>
          <input id="partner-phone" type="tel" name="telefon" autoComplete="tel" placeholder="+420 …" />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="partner-type">Typ spolupráce</label>
          <select name="typ" id="partner-type" required defaultValue="">
            <option value="" disabled>
              Vyberte typ spolupráce
            </option>
            {COLLAB_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="partner-artist">Umělec (nepovinné)</label>
          <select name="umelec" id="partner-artist" defaultValue="">
            <option value="">Zatím nevím / kdokoli</option>
            {artistsData.map((a) => (
              <option key={a.nick} value={a.nick}>
                {a.name}, {a.fieldLabel}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="partner-message">Popis spolupráce</label>
        <textarea
          id="partner-message"
          name="zprava"
          rows={5}
          placeholder="Co plánujete, v jakém termínu a případně s jakým rozpočtem…"
          required
        />
      </div>
      <div ref={turnstileRef} />
      <button type="submit" className="btn" id="partner-submit" disabled={sending} aria-busy={sending}>
        <span className="btn-label">{sending ? "Odesílám…" : "Odeslat poptávku"}</span>
      </button>
      <p
        id="form-status"
        className="status"
        role={status.state === "error" ? "alert" : "status"}
        aria-live={status.state === "error" ? "assertive" : "polite"}
        data-state={status.state}
      >
        {status.text}
      </p>
    </form>
  );
}
