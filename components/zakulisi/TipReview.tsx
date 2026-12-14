"use client";

import { useState } from "react";

type Props = {
  id: string;
  body: string;
  /** pending = fronta (oprava textu, schválit/zamítnout), approved = zveřejněný (skrýt). */
  mode: "pending" | "approved";
};

/** Rozhodnutí o jednom tipu ve správě Zákulisí. */
export default function TipReview({ id, body: initial, mode }: Props) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "approve" | "reject" | "hide") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/zakulisi/tips/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "approve" ? { action, body } : { action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Nepodařilo se uložit.");
        return;
      }
      setDone(action === "approve" ? "Schváleno" : action === "reject" ? "Zamítnuto" : "Skryto");
    } catch {
      setError("Nepodařilo se uložit. Zkontrolujte připojení.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="zk-state zk-state--approved" role="status">{done}</p>;

  return (
    <div className="field">
      {mode === "pending" && (
        <textarea
          aria-label="Text tipu (můžete opravit před schválením)"
          value={body}
          maxLength={400}
          onChange={(e) => setBody(e.target.value)}
        />
      )}
      <div className="zk-actions">
        {mode === "pending" ? (
          <>
            <button className="btn" type="button" disabled={busy || !body.trim()} onClick={() => act("approve")}>
              Schválit
            </button>
            <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => act("reject")}>
              Zamítnout
            </button>
          </>
        ) : (
          <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => act("hide")}>
            Skrýt
          </button>
        )}
        {error && (
          <span className="field-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
