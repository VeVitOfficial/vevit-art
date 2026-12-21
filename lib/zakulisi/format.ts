// Lišta v editoru návodů: tlačítko upraví text v Markdownu a vrátí nový výběr, takže autor
// značky (##, **, - …) nemusí znát. Čistá funkce, testy v format.test.mjs.

export type FormatKind = "heading" | "bold" | "bullet" | "numbered" | "quote" | "link";
export type TextSelection = { value: string; start: number; end: number };

type LineKind = "heading" | "bullet" | "numbered" | "quote";

/** Značka na začátku řádku, podle které se pozná, že řádek už formát má. */
const LINE_MARK: Record<LineKind, RegExp> = {
  heading: /^#{1,6} /,
  bullet: /^[-*] /,
  numbered: /^\d+\. /,
  quote: /^> ?/,
};

export function applyFormat(sel: TextSelection, kind: FormatKind): TextSelection {
  if (kind === "bold") return toggleWrap(sel, "**", "tučný text");
  if (kind === "link") return link(sel);
  return toggleLines(sel, kind);
}

function toggleWrap({ value, start, end }: TextSelection, mark: string, placeholder: string): TextSelection {
  const inner = value.slice(start, end);
  // Značky jsou součástí výběru: odebrat.
  if (inner.length >= 2 * mark.length && inner.startsWith(mark) && inner.endsWith(mark)) {
    const bare = inner.slice(mark.length, -mark.length);
    return { value: value.slice(0, start) + bare + value.slice(end), start, end: start + bare.length };
  }
  // Značky jsou těsně kolem výběru: odebrat.
  if (start >= mark.length && value.slice(start - mark.length, start) === mark && value.slice(end, end + mark.length) === mark) {
    return {
      value: value.slice(0, start - mark.length) + inner + value.slice(end + mark.length),
      start: start - mark.length,
      end: end - mark.length,
    };
  }
  const text = inner || placeholder;
  return {
    value: value.slice(0, start) + mark + text + mark + value.slice(end),
    start: start + mark.length,
    end: start + mark.length + text.length,
  };
}

function link({ value, start, end }: TextSelection): TextSelection {
  const URL_HINT = "https://";
  const text = value.slice(start, end);
  const label = text || "text odkazu";
  const next = value.slice(0, start) + `[${label}](${URL_HINT})` + value.slice(end);
  // S vybraným textem chybí jen adresa; bez výběru nejdřív text odkazu.
  if (text) {
    const urlStart = start + label.length + 3;
    return { value: next, start: urlStart, end: urlStart + URL_HINT.length };
  }
  return { value: next, start: start + 1, end: start + 1 + label.length };
}

function toggleLines({ value, start, end }: TextSelection, kind: LineKind): TextSelection {
  // Výběr končící hned za koncem řádku do dalšího řádku nezasahuje.
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const from = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
  const newline = value.indexOf("\n", last);
  const to = newline === -1 ? value.length : newline;

  const mark = LINE_MARK[kind];
  const lines = value.slice(from, to).split("\n");
  const filled = lines.filter((l) => l.trim() !== "");
  const remove = filled.length > 0 && filled.every((l) => mark.test(l));

  let n = 0;
  const block = lines
    .map((line) => {
      if (line.trim() === "") return line;
      const bare = line.replace(mark, "");
      if (remove) return bare;
      n += 1;
      const prefix = kind === "heading" ? "## " : kind === "bullet" ? "- " : kind === "numbered" ? `${n}. ` : "> ";
      return prefix + bare;
    })
    .join("\n");

  // Seznam a tip potřebují od okolního textu prázdný řádek, jinak se text pod nimi přilepí
  // k poslednímu bodu. Nadpis ho nepotřebuje.
  let before = "";
  let after = "";
  if (!remove && kind !== "heading") {
    const prevLine = from === 0 ? null : value.slice(from >= 2 ? value.lastIndexOf("\n", from - 2) + 1 : 0, from - 1);
    const nextEnd = value.indexOf("\n", to + 1);
    const nextLine = to >= value.length ? null : value.slice(to + 1, nextEnd === -1 ? value.length : nextEnd);
    const apart = (line: string | null) => line !== null && line.trim() !== "" && !mark.test(line);
    if (apart(prevLine)) before = "\n";
    if (apart(nextLine)) after = "\n";
  }

  const start2 = from + before.length;
  return {
    value: value.slice(0, from) + before + block + after + value.slice(to),
    start: start2,
    end: start2 + block.length,
  };
}
