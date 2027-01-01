"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "./icons";
import { api, listLocal, removeLocal, type RemoteDrawing } from "@/lib/studio/draw/storage";

type Entry = { id: string; title: string; thumb: string | null; updated: number; where: "both" | "device" | "account" };

/** Kresby ze zařízení i z účtu v jednom seznamu. Bez internetu ukáže aspoň ty ze zařízení. */
export default function RecentDrawings({ uid, limit, manage }: { uid: string; limit?: number; manage?: boolean }) {
  const [list, setList] = useState<Entry[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const local = await listLocal(uid).catch(() => []);
    const show = (remote: RemoteDrawing[]) => {
      const map = new Map<string, Entry>(remote.map((r) => [r.id, { id: r.id, title: r.title, thumb: r.thumb, updated: Date.parse(r.updated_at), where: "account" }]));
      for (const m of local) {
        const inAccount = map.has(m.id);
        map.set(m.id, { id: m.id, title: m.title, thumb: m.thumb ?? map.get(m.id)?.thumb ?? null, updated: m.updated, where: inAccount && m.synced >= m.updated ? "both" : "device" });
      }
      setList([...map.values()].sort((a, b) => b.updated - a.updated));
    };
    if (local.length) show([]);
    try {
      show((await api<{ drawings: RemoteDrawing[] }>("/api/studio/drawings")).drawings);
      setNote(null);
    } catch (e) {
      show([]);
      setNote(`${(e as Error).message} Vidíš jen kresby z tohoto zařízení.`);
    }
  }, [uid]);
  useEffect(() => {
    void load();
    if (manage) void navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ type: "keep", url: location.pathname }));
  }, [load, manage]);

  async function remove(e: Entry) {
    setAsking(null);
    try {
      // Účet první: kdyby selhal, kresba by se z něj při dalším načtení vrátila.
      if (e.where !== "device" || navigator.onLine) await api(`/api/studio/drawings/${e.id}`, { method: "DELETE" });
      await removeLocal(e.id);
      await load();
    } catch (err) {
      setNote(`Kresbu se nepodařilo smazat. ${(err as Error).message}`);
    }
  }

  if (!list) return <p className="muted">Načítám kresby…</p>;
  const shown = limit ? list.slice(0, limit) : list;
  return (
    <>
      {note && <p className="st-note" role="status">{note}</p>}
      {shown.length === 0 ? <p className="muted">Zatím tu nic není. Otevři prázdné plátno a zkus třeba dnešní výzvu.</p> : (
        <ul className="dw">
          {shown.map((d) => (
            <li key={d.id}>
              <a href={`/atelier/platno?id=${d.id}`}>
                <span className="dw-thumb">{d.thumb ? <img src={d.thumb} alt="" draggable={false} /> : <Icon name="draw" size={28} />}</span>
                <strong>{d.title}</strong>
                <small>{new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(d.updated)}{manage && ` · ${{ both: "v účtu", device: "jen v zařízení", account: "v účtu" }[d.where]}`}</small>
              </a>
              {manage && (asking === d.id
                ? <span className="dw-ask">Smazat natrvalo? <button type="button" className="st-link" onClick={() => void remove(d)}>Smazat</button> <button type="button" className="st-link" onClick={() => setAsking(null)}>Nechat</button></span>
                : <button type="button" className="st-icon dw-del" aria-label={`Smazat ${d.title}`} onClick={() => setAsking(d.id)}><Icon name="trash" size={18} /></button>)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
