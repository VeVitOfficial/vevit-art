"use client";

import { useState } from "react";
import type { Community } from "./Chat";
import { Icon } from "./icons";
import type { ChannelGroup } from "@/lib/studio/discord-format";
import { api } from "@/lib/studio/draw/storage";

/** Správa: co umělci v aplikaci vidí a kam smějí psát. */
export function ChatSettings({ groups, onChange, onBack }: { groups: ChannelGroup[]; onChange: (c: Community) => void; onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function put(channels: string[], want: { visible?: boolean; canWrite?: boolean }) {
    setBusy(true);
    setError(null);
    try { onChange(await api<Community>("/api/studio/discord/admin", { method: "PUT", body: { channels, ...want } })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <section className="ch-room" aria-label="Nastavení kanálů">
      <header className="ch-top">
        <button type="button" className="st-icon" aria-label="Zavřít nastavení" onClick={onBack}><Icon name="back" /></button>
        <div><h2>Nastavení kanálů</h2></div>
      </header>
      <div className="ch-scroll ch-admin">
        <p className="st-note">Kanály, které na Discordu vidí každý, se umělcům ukazují samy. Soukromé a 18+ vidíš jen ty jako správa, dokud je tu nezapneš. Zapnutý kanál uvidí každý umělec, i když na serveru není nebo tam k němu nemá roli.</p>
        {error && <p className="field-error" role="alert">{error}</p>}
        {groups.map((g) => {
          const all = g.channels.every((c) => c.open), secret = g.channels.filter((c) => !c.open && !c.isPublic).length;
          return (
            <section key={g.id}>
              <div className="sh-row"><h3>{g.name ?? "Bez kategorie"}</h3><button type="button" className="st-link" disabled={busy} onClick={() => void put(g.channels.map((c) => c.id), { visible: !all })}>{all ? "Skrýt všechny" : secret ? `Ukázat všechny i se soukromými (${secret})` : "Ukázat všechny"}</button></div>
              <ul className="st-list">
                {g.channels.map((c) => (
                  <li key={c.id}>
                    <span>{c.name}{!c.isPublic && <small data-open={c.open || undefined}>{c.open ? "Na Discordu soukromý, tady ho vidí všichni umělci" : "Soukromý"}</small>}</span>
                    <label><input type="checkbox" checked={c.open} disabled={busy} onChange={(e) => void put([c.id], { visible: e.target.checked })} /> vidí umělci</label>
                    <label><input type="checkbox" checked={c.canWrite} disabled={busy} onChange={(e) => void put([c.id], { canWrite: e.target.checked })} /> dá se psát</label>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
