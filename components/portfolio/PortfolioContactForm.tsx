"use client";

import { useState } from "react";

// Kontaktní formulář portfolia: zpráva jde přes /api/contact umělci (source "portfolio").
export default function PortfolioContactForm({
  artistNick,
  classes,
}: {
  artistNick: string;
  classes: { form: string; input: string; textarea: string; submit: string; status: string };
}) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const f = e.currentTarget;
    const fd = new FormData(f);
    setSending(true);
    setStatus("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jmeno: String(fd.get("name") ?? ""),
          email: String(fd.get("email") ?? ""),
          zprava: String(fd.get("message") ?? ""),
          source: "portfolio",
          artistNick,
        }),
      });
      if (res.ok) {
        setStatus("Díky! Zpráva byla odeslána.");
        f.reset();
      } else {
        setStatus("Něco se pokazilo. Zkuste to znovu.");
      }
    } catch {
      setStatus("Něco se pokazilo. Zkuste to znovu.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className={classes.form} onSubmit={onSubmit}>
      <input className={classes.input} name="name" type="text" placeholder="Jméno" aria-label="Jméno" required />
      <input className={classes.input} name="email" type="email" placeholder="Tvůj e-mail" aria-label="Tvůj e-mail" required />
      <textarea className={classes.textarea} name="message" placeholder="Zpráva" aria-label="Zpráva" required rows={4} />
      <button type="submit" className={classes.submit} disabled={sending}>
        {sending ? "Odesílám…" : "Odeslat"}
      </button>
      <p className={classes.status} role="status">
        {status}
      </p>
    </form>
  );
}
