// lib/studio/draw/storage.ts: kresby v zařízení (IndexedDB) a jejich záloha do VeVit účtu. Jen prohlížeč.
//
// Zařízení má vždycky přednost: kreslí se offline a do účtu se odesílá na pozadí. Když se stejná kresba
// mezitím změnila jinde, nic se nepřepíše: místní verze se uloží jako kopie.

import { newId, parseDoc, serializeDoc, type Doc } from "./doc.ts";

export type Meta = {
  id: string; title: string; updated: number; thumb: string | null;
  /** Čí kresba to je (uid účtu). Na sdíleném tabletu se kresby účtů nemíchají. */ owner: string;
  /** Poslední verze uložená v účtu; 0 = ještě nikdy. */ rev: number;
  /** `updated` té verze; když je menší než `updated`, je co odeslat. */ synced: number;
  /** Poslední odeslané soubory. Když se ztratí jen odpověď serveru, pozná se podle nich vlastní verze. */ sent?: { path: string; updated: number }[];
};
type Version = { key: string; id: string; at: number; json: string };
const KEEP_VERSIONS = 12;
const VERSION_EVERY = 5 * 60_000;

let opened: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opened ??= new Promise((ok, bad) => {
    const r = indexedDB.open("vevit-studio", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("docs");
      r.result.createObjectStore("meta", { keyPath: "id" });
      r.result.createObjectStore("versions", { keyPath: "key" }).createIndex("id", "id");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opened = null; bad(r.error); };
  });
  return opened;
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, run: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const t = (await db()).transaction(stores, mode);
  const req = run(t);
  return new Promise((ok, bad) => {
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = t.onabort = () => bad(t.error ?? new Error("Úložiště zařízení selhalo."));
  });
}

export const listLocal = async (owner: string): Promise<Meta[]> =>
  ((await tx<Meta[]>(["meta"], "readonly", (t) => t.objectStore("meta").getAll())) ?? []).filter((m) => m.owner === owner).sort((a, b) => b.updated - a.updated);

export const getMeta = (id: string) => tx<Meta | undefined>(["meta"], "readonly", (t) => t.objectStore("meta").get(id));

export async function loadLocal(id: string, owner: string): Promise<Doc | null> {
  if ((await getMeta(id))?.owner !== owner) return null;
  const json = await tx<string | undefined>(["docs"], "readonly", (t) => t.objectStore("docs").get(id));
  return json ? parseDoc(JSON.parse(json)) : null;
}

/** Přečte a přepíše údaje v jedné transakci: stránka při zavírání a nově otevřená si je nepřepíšou. */
async function editMeta(id: string, change: (old: Meta | undefined) => Meta, json?: string): Promise<Meta> {
  let next!: Meta;
  await tx(["docs", "meta"], "readwrite", (t) => {
    const store = t.objectStore("meta"), read = store.get(id) as IDBRequest<Meta | undefined>;
    read.onsuccess = () => { next = change(read.result); store.put(next); };
    if (json !== undefined) t.objectStore("docs").put(json, id);
  });
  return next;
}

const lastVersion = new Map<string, number>();

export async function saveLocal(doc: Doc, owner: string, thumb?: string | null): Promise<Meta> {
  const json = serializeDoc(doc);
  const meta = await editMeta(doc.id, (old) => ({
    id: doc.id, title: doc.title, updated: doc.updated, owner,
    thumb: thumb === undefined ? old?.thumb ?? null : thumb, rev: old?.rev ?? 0, synced: old?.synced ?? 0, sent: old?.sent,
  }), json);
  if (Date.now() - (lastVersion.get(doc.id) ?? 0) > VERSION_EVERY && doc.items.length) {
    lastVersion.set(doc.id, Date.now());
    await tx(["versions"], "readwrite", (t) => { t.objectStore("versions").put({ key: `${doc.id}:${Date.now()}`, id: doc.id, at: Date.now(), json } satisfies Version); });
    const all = await listVersions(doc.id);
    await tx(["versions"], "readwrite", (t) => all.slice(KEEP_VERSIONS).forEach((v) => t.objectStore("versions").delete(v.key)));
  }
  return meta;
}

export async function listVersions(id: string): Promise<Version[]> {
  const v = await tx<Version[]>(["versions"], "readonly", (t) => t.objectStore("versions").index("id").getAll(id));
  return (v ?? []).sort((a, b) => b.at - a.at);
}
export const openVersion = (v: Version): Doc | null => parseDoc(JSON.parse(v.json));

export async function removeLocal(id: string): Promise<void> {
  const versions = await listVersions(id);
  await tx(["docs", "meta", "versions"], "readwrite", (t) => {
    t.objectStore("docs").delete(id);
    t.objectStore("meta").delete(id);
    versions.forEach((v) => t.objectStore("versions").delete(v.key));
  });
}

// ---------- Účet ----------
export type RemoteDrawing = { id: string; title: string; rev: number; thumb: string | null; updated_at: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET", cache: "no-store",
      headers: init.body === undefined || init.body instanceof FormData ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError("Chybí připojení k internetu.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "Něco se nepovedlo. Zkus to prosím znovu.", res.status);
  return data;
}

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Blob([await new Response(stream).arrayBuffer()], { type: "application/gzip" });
}
const gunzip = (b: Blob) => new Response(b.stream().pipeThrough(new DecompressionStream("gzip"))).text();

/** Odešle místní verzi do účtu. `conflict` = v účtu je novější verze z jiného zařízení. */
export async function push(doc: Doc, meta: Meta): Promise<Meta | "conflict"> {
  const blob = await gzip(serializeDoc(doc));
  const up = await api<{ url: string; path: string }>(`/api/studio/drawings/${doc.id}/upload`, { method: "POST", body: { bytes: blob.size } });
  const put = await fetch(up.url, { method: "PUT", body: blob, headers: { "Content-Type": "application/gzip" } }).catch(() => null);
  if (!put?.ok) throw new ApiError("Kresbu se nepodařilo nahrát do účtu.", put?.status ?? 0);
  // Mezitím se mohlo kreslit dál: přepíše se jen údaj o odeslání, ne novější název nebo čas.
  const done = (rev: number, synced: number) => editMeta(doc.id, (old) => ({ ...(old ?? meta), rev, synced, sent: undefined }));
  await editMeta(doc.id, (old) => ({ ...(old ?? meta), sent: [...(old?.sent ?? []), { path: up.path, updated: doc.updated }].slice(-6) }));
  try {
    const { rev } = await api<{ rev: number }>(`/api/studio/drawings/${doc.id}`, { method: "PUT", body: { title: doc.title, thumb: meta.thumb, base: meta.rev, path: up.path } });
    return await done(rev, doc.updated);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e;
    const now = await api<{ rev: number; path: string }>(`/api/studio/drawings/${doc.id}`).catch((x: ApiError) => { if (x.status === 404) return null; throw x; });
    const fresh = await getMeta(doc.id);
    // V účtu je naše dřívější odeslání (stránka se zavřela, než přišlo potvrzení), ne cizí změna.
    const mine = now && (fresh?.sent?.find((s) => s.path === now.path) ?? (fresh?.rev === now.rev ? { updated: fresh.synced } : null));
    if (!mine) return "conflict";
    const known = await done(now.rev, mine.updated);
    return mine.updated >= doc.updated ? known : push(doc, known);
  }
}

export async function pull(id: string, owner: string): Promise<Doc> {
  const r = await api<{ url: string; rev: number; title: string; thumb: string | null }>(`/api/studio/drawings/${id}`);
  const res = await fetch(r.url).catch(() => null);
  const doc = res?.ok ? parseDoc(JSON.parse(await gunzip(await res.blob()))) : null;
  if (!doc) throw new ApiError("Kresbu se nepodařilo stáhnout z účtu.", res?.status ?? 0);
  // Id z adresy, ne ze souboru: pod ním se kresba příště zase uloží.
  const fixed = { ...doc, id };
  const json = serializeDoc(fixed);
  const meta: Meta = { id, title: r.title, updated: fixed.updated, thumb: r.thumb, owner, rev: r.rev, synced: fixed.updated };
  await tx(["docs", "meta"], "readwrite", (t) => { t.objectStore("docs").put(json, id); t.objectStore("meta").put(meta); });
  return fixed;
}

/** Konflikt: místní verze dostane nové id a jméno, původní kresba zůstane v účtu, jak je. */
export async function forkLocal(doc: Doc, owner: string): Promise<Doc> {
  const old = await getMeta(doc.id);
  const copy: Doc = { ...doc, id: newId(), title: `${doc.title} (kopie)`.slice(0, 120), updated: Date.now() };
  await saveLocal(copy, owner, old?.thumb ?? null);
  await removeLocal(doc.id);
  return copy;
}
