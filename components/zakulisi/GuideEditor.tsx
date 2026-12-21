"use client";

import { useRef, useState } from "react";
import Markdown from "@/components/zakulisi/Markdown";
import { applyFormat, type FormatKind } from "@/lib/zakulisi/format";
import { slugify } from "@/lib/zakulisi/text";

type Option = { id: string; label: string };
export type EditorGuide = {
  id: string | null;
  slug: string;
  title: string;
  summary: string;
  body: string;
  topic: string;
  disciplines: string[];
  author_label: string;
  featured_rank: number | null;
  status: "draft" | "published";
};

const HELP = "Označte text a klikněte na tlačítko nad polem. Tučně také Ctrl+B, odkaz Ctrl+K. Hotový vzhled ukáže Náhled.";

/** Tlačítka lišty nad textem; značky Markdownu za autora doplní applyFormat. */
const TOOLS: { kind: FormatKind; label: string; title: string }[] = [
  { kind: "heading", label: "Nadpis", title: "Nadpis části" },
  { kind: "bold", label: "Tučně", title: "Tučně (Ctrl+B)" },
  { kind: "bullet", label: "Odrážky", title: "Seznam s odrážkami" },
  { kind: "numbered", label: "Číslování", title: "Číslovaný seznam" },
  { kind: "quote", label: "Tip", title: "Zvýrazněný tip (citace)" },
  { kind: "link", label: "Odkaz", title: "Odkaz (Ctrl+K)" },
];

/** Pole pod „Další nastavení“; když v nich je chyba, sekce se otevře. */
const MORE_FIELDS = ["slug", "author_label", "disciplines", "featured_rank"];

/** Editor návodu ve správě Zákulisí. */
export default function GuideEditor({
  guide,
  topics,
  disciplines,
}: {
  guide: EditorGuide;
  topics: Option[];
  disciplines: Option[];
}) {
  const [g, setG] = useState(guide);
  const [slugTouched, setSlugTouched] = useState(Boolean(guide.id));
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [more, setMore] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<{ state: "ok" | "error"; text: string; field?: string } | null>(null);

  const set = <K extends keyof EditorGuide>(key: K, value: EditorGuide[K]) => setG((prev) => ({ ...prev, [key]: value }));

  async function save(nextStatus: "draft" | "published") {
    setBusy(true);
    setStatus(null);
    const { id, ...payload } = g;
    try {
      const res = await fetch(id ? `/api/zakulisi/guides/${id}` : "/api/zakulisi/guides", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, status: nextStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; field?: string; guide?: { id: string } };
      if (!res.ok || !data.guide) {
        setStatus({ state: "error", text: data.error ?? "Návod se nepodařilo uložit.", field: data.field });
        if (data.field && MORE_FIELDS.includes(data.field)) setMore(true);
        return;
      }
      if (!id) {
        window.location.href = `/zakulisi/sprava/navody/${data.guide.id}?ulozeno=1`;
        return;
      }
      setG((prev) => ({ ...prev, status: nextStatus }));
      setStatus({ state: "ok", text: nextStatus === "published" ? "Uloženo a zveřejněno." : "Uloženo jako koncept." });
    } catch {
      setStatus({ state: "error", text: "Návod se nepodařilo uložit. Zkontrolujte připojení." });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!g.id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    const res = await fetch(`/api/zakulisi/guides/${g.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) {
      window.location.href = "/zakulisi/sprava";
      return;
    }
    setBusy(false);
    setConfirmDelete(false);
    setStatus({ state: "error", text: "Návod se nepodařilo smazat." });
  }

  const invalid = (field: string) => (status?.field === field ? true : undefined);

  function format(kind: FormatKind) {
    const el = bodyRef.current;
    if (!el) return;
    const next = applyFormat({ value: g.body, start: el.selectionStart, end: el.selectionEnd }, kind);
    set("body", next.value);
    // Po překreslení vrátit kurzor do pole a vybrat, co má autor přepsat.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  }

  function onBodyKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const key = e.key.toLowerCase();
    if (key === "b" || key === "k") {
      e.preventDefault();
      format(key === "b" ? "bold" : "link");
    }
  }

  return (
    <form className="zk-form zk-editor" style={{ gridColumn: "1 / -1" }} onSubmit={(e) => e.preventDefault()} noValidate>
      <div className="field">
        <label htmlFor="g-title">Název</label>
        <input
          id="g-title"
          value={g.title}
          maxLength={140}
          aria-invalid={invalid("title")}
          onChange={(e) => {
            set("title", e.target.value);
            if (!slugTouched) set("slug", slugify(e.target.value));
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="g-summary">Perex</label>
        <textarea
          id="g-summary"
          value={g.summary}
          maxLength={300}
          style={{ minHeight: 90 }}
          aria-invalid={invalid("summary")}
          onChange={(e) => set("summary", e.target.value)}
        />
        <span className="field-hint">Krátké shrnutí do seznamu návodů, max. 300 znaků.</span>
      </div>
      <div className="field">
        <label htmlFor="g-topic">Téma</label>
        <select id="g-topic" value={g.topic} onChange={(e) => set("topic", e.target.value)}>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <div className="zk-tabs" role="tablist" aria-label="Text návodu">
          <button type="button" role="tab" aria-selected={tab === "write"} onClick={() => setTab("write")}>
            Psát
          </button>
          <button type="button" role="tab" aria-selected={tab === "preview"} onClick={() => setTab("preview")}>
            Náhled
          </button>
        </div>
        {tab === "write" ? (
          <>
            <div className="zk-toolbar" role="toolbar" aria-label="Formátování textu" aria-controls="g-body">
              {TOOLS.map((t) => (
                <button
                  key={t.kind}
                  type="button"
                  className="btn btn--ghost btn--sm"
                  title={t.title}
                  // Klik nesmí vzít poli fokus, jinak by se ztratil výběr textu.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => format(t.kind)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <textarea
              id="g-body"
              ref={bodyRef}
              aria-label="Text návodu"
              aria-describedby="g-body-hint"
              value={g.body}
              maxLength={40000}
              aria-invalid={invalid("body")}
              onChange={(e) => set("body", e.target.value)}
              onKeyDown={onBodyKey}
            />
            <span className="field-hint" id="g-body-hint">
              {HELP}
            </span>
          </>
        ) : (
          <div className="zk-preview">
            {g.body.trim() ? <Markdown source={g.body} /> : <p className="muted">Zatím tu není žádný text.</p>}
          </div>
        )}
      </div>

      <details className="zk-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary>Další nastavení: adresa, autor, obory, Začněte tady</summary>
        <div className="zk-more-body">
          <div className="field">
            <label htmlFor="g-slug">Adresa</label>
            <input
              id="g-slug"
              value={g.slug}
              maxLength={80}
              aria-invalid={invalid("slug")}
              aria-describedby="g-slug-hint"
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
            />
            <span className="field-hint" id="g-slug-hint">
              vevit.art/zakulisi/{g.slug || "…"} (vyplní se sama podle názvu)
            </span>
          </div>
          <div className="field">
            <label htmlFor="g-author">Autor</label>
            <input
              id="g-author"
              value={g.author_label}
              maxLength={80}
              aria-invalid={invalid("author_label")}
              onChange={(e) => set("author_label", e.target.value)}
            />
          </div>
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend className="field-label">Obory (nic nezaškrtnuté = všechny obory)</legend>
            <div className="zk-checks">
              {disciplines.map((d) => (
                <label key={d.id} className="check">
                  <input
                    type="checkbox"
                    checked={g.disciplines.includes(d.id)}
                    onChange={(e) =>
                      set(
                        "disciplines",
                        e.target.checked ? [...g.disciplines, d.id] : g.disciplines.filter((x) => x !== d.id)
                      )
                    }
                  />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="g-featured">Sekce „Začněte tady“</label>
            <select
              id="g-featured"
              value={g.featured_rank ?? ""}
              onChange={(e) => set("featured_rank", e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Nezobrazovat</option>
              <option value="1">1. místo</option>
              <option value="2">2. místo</option>
              <option value="3">3. místo</option>
            </select>
          </div>
        </div>
      </details>

      <div className="zk-actions">
        {g.status === "published" ? (
          <>
            <button className="btn" type="button" disabled={busy} onClick={() => save("published")}>
              Uložit
            </button>
            <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => save("draft")}>
              Vrátit do konceptu
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => save("draft")}>
              Uložit koncept
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => save("published")}>
              Zveřejnit
            </button>
          </>
        )}
        {g.id && (
          <button className="text-link" type="button" disabled={busy} onClick={remove}>
            {confirmDelete ? "Opravdu smazat? Klikněte znovu" : "Smazat návod"}
          </button>
        )}
        {g.id && (
          <a className="text-link" href={`/zakulisi/${g.slug}`}>
            {g.status === "published" ? "Zobrazit návod" : "Zobrazit koncept"}
          </a>
        )}
      </div>
      <p className="status" role="status" data-state={status?.state}>
        {status?.text}
      </p>
    </form>
  );
}
