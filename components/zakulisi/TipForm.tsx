"use client";

import { useState } from "react";

type Option = { id: string; label: string };
const MAX = 400;

/** Formulář tipu do Zákulisí. Po odeslání obnoví stránku, aby se tip objevil v „Moje tipy“. */
export default function TipForm({ disciplines, topics }: { disciplines: Option[]; topics: Option[] }) {
  const [body, setBody] = useState("");
  const [discipline, setDiscipline] = useState("all");
  const [topic, setTopic] = useState(topics[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ state: "ok" | "error"; text: string } | null>(null);
  const length = body.trim().length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (length === 0 || length > MAX) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/zakulisi/tips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, discipline, topic }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatus({ state: "error", text: data.error ?? "Tip se nepodařilo odeslat. Zkuste to prosím znovu." });
        return;
      }
      setBody("");
      setStatus({ state: "ok", text: "Díky! Tip jsme dostali, po schválení ho uvidí ostatní." });
      window.location.reload();
    } catch {
      setStatus({ state: "error", text: "Tip se nepodařilo odeslat. Zkontrolujte připojení a zkuste to znovu." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="zk-form" onSubmit={submit} noValidate>
      <div className="field-row">
        <div className="field">
          <label htmlFor="tip-obor">Obor</label>
          <select id="tip-obor" value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
            <option value="all">Všechny obory</option>
            {disciplines.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tip-tema">Téma</label>
          <select id="tip-tema" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="tip-text">Tip</label>
        <textarea
          id="tip-text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Například: Originály nikam nenahrávej, na sítě dávej jen zmenšené verze s vodoznakem."
          aria-describedby="tip-hint tip-count"
          aria-invalid={length > MAX ? true : undefined}
          required
        />
        <span className="zk-counter" id="tip-count" data-over={length > MAX}>
          {length} / {MAX}
        </span>
        <span className="field-hint" id="tip-hint">
          Zobrazí se pod vaším uměleckým jménem, až ho projde tým.
        </span>
      </div>
      <button className="btn" type="submit" disabled={busy || length === 0 || length > MAX}>
        {busy ? "Odesílám…" : "Poslat ke schválení"}
      </button>
      <p className="status" role="status" data-state={status?.state}>
        {status?.text}
      </p>
    </form>
  );
}
