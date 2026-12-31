import type { TurnstileAction } from "./turnstile-actions";

/** Hlavička, ve které formuláře posílají token. */
export const TURNSTILE_HEADER = "x-turnstile-token";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  remove(widgetId: string): void;
};

const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

let script: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (api()) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SCRIPT_SRC;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      script = null; // další odeslání to smí zkusit znovu
      el.remove();
      reject(new Error("turnstile-script"));
    };
    document.head.appendChild(el);
  });
  return script;
}

/**
 * Nový token pro jedno odeslání (token platí jen jednou, proto má každý požadavek vlastní widget).
 * Widget je neviditelný, ukáže se v `host` jen když Cloudflare potřebuje kliknutí.
 * Bez klíče (místní vývoj) vrátí prázdný token.
 */
export async function getTurnstileToken(host: HTMLElement | null, action: TurnstileAction): Promise<string> {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!sitekey || !host) return "";
  await loadScript();
  const turnstile = api();
  if (!turnstile) throw new Error("turnstile-script");

  const box = host.appendChild(document.createElement("div"));
  let id: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      id = turnstile.render(box, {
        sitekey,
        action,
        appearance: "interaction-only",
        language: "cs",
        theme: document.documentElement.getAttribute("data-theme") ?? "auto",
        callback: resolve,
        "error-callback": (code: string) => reject(new Error(`turnstile ${code}`)),
        "timeout-callback": () => reject(new Error("turnstile timeout")),
        "unsupported-callback": () => reject(new Error("turnstile unsupported")),
      });
    });
  } finally {
    if (id) turnstile.remove(id);
    box.remove();
  }
}
