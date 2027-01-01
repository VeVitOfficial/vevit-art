"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { api } from "@/lib/studio/draw/storage";

/** Konec návodu: kdo sem dočte, má ho přečtený. */
export default function GuideFooter({ id, saved: initial, read: wasRead }: { id: string; saved: boolean; read: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [read, setRead] = useState(wasRead);
  const ref = useRef<HTMLDivElement>(null);
  const put = (body: object) => api(`/api/studio/guides/${id}`, { method: "PUT", body });

  useEffect(() => {
    if (read) return;
    const o = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      o.disconnect();
      put({ read: true }).then(() => setRead(true), () => undefined);
    });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, [read]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="gd-foot" ref={ref}>
      <button type="button" className="st-chip" aria-pressed={saved} onClick={() => { setSaved(!saved); put({ saved: !saved }).catch(() => setSaved(saved)); }}><Icon name="star" size={18} /> {saved ? "Uloženo" : "Uložit na později"}</button>
      {read && <span className="muted">Přečteno</span>}
    </div>
  );
}
