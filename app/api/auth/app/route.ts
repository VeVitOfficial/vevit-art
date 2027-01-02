import { NextResponse } from "next/server";
import { z } from "zod";
import { CHALLENGE_PATTERN } from "@/lib/app-login";
import { createAppToken, getSession, isSsoConfigured, issueAppCode, openAppCode } from "@/lib/auth";
import { claimTicketNonce } from "@/lib/db";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

const PACKAGE = "art.vevit.atelier";
const input = z.object({ code: z.string().max(4096), verifier: z.string().min(43).max(128) });

/** GET ?challenge=…: aplikace pro Android si v prohlížeči řekne o přihlášení (viz lib/app-login.ts). */
export async function GET(request: Request) {
  if (!isSsoConfigured()) return json({ error: "Přihlášení VeVit účtem není nastavené." }, 503);
  const url = new URL(request.url);
  const challenge = url.searchParams.get("challenge") ?? "";
  if (!CHALLENGE_PATTERN.test(challenge)) return json({ error: "Neplatný požadavek." }, 400);

  // Vývojová verze aplikace má vlastní název balíčku; produkční web ji nepustí.
  const dev = process.env.NODE_ENV === "development" && url.searchParams.get("dev") === "1";

  // Kód dostane jen přihlášení z prohlížeče. Aplikace by si jinak svým tokenem vydávala nové
  // přihlášení pořád dokola a limit 90 dní by neplatil.
  const user = await getSession();
  if (!user || user.app !== undefined || request.headers.has("authorization")) {
    const start = new URL("/api/auth/sso/start", request.url);
    start.searchParams.set("next", `/api/auth/app?challenge=${challenge}${dev ? "&dev=1" : ""}`);
    return NextResponse.redirect(start, { status: 302, headers: { "Cache-Control": "no-store" } });
  }

  const code = issueAppCode(user, challenge);
  const intent = `intent://prihlaseni?code=${code}#Intent;scheme=vevit-atelier;package=${PACKAGE}${dev ? ".dev" : ""};end`;
  // Kód je base64url s tečkou, v HTML ani v adrese není co escapovat.
  const html = `<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Přihlášení do Ateliéru</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark"><meta http-equiv="refresh" content="0;url=${intent}">
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;padding:24px;font:17px/1.5 system-ui,sans-serif;text-align:center;background:#fff;color:#161616}
a{padding:13px 22px;border-radius:2px;background:#1f6b4a;color:#fff;font-weight:600;text-decoration:none}p{margin:0;max-width:34ch}
@media(prefers-color-scheme:dark){body{background:#121212;color:#ededed}a{background:#6cc99c;color:#121212}}</style></head>
<body><p>Účet je ověřený. Zbývá se vrátit do aplikace.</p><a href="${intent}">Otevřít VeVit Ateliér</a></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
    },
  });
}

/** POST {code, verifier}: aplikace vymění jednorázový kód za svůj token. */
export async function POST(request: Request) {
  if (!isSsoConfigured()) return json({ error: "Přihlášení VeVit účtem není nastavené." }, 503);
  const body = input.safeParse(await readJson(request));
  const code = body.success ? openAppCode(body.data.code, body.data.verifier) : null;
  if (!code) return json({ error: "Přihlášení vypršelo. Zkus to prosím znovu." }, 401);
  const claimed = await claimTicketNonce(code.n, new Date(code.exp));
  if (claimed === "used") return json({ error: "Přihlášení už bylo použité. Zkus to prosím znovu." }, 401);
  if (claimed === "error") return json({ error: "Přihlášení teď nejde dokončit. Zkus to za chvíli." }, 503);
  return json({ token: createAppToken(code, Date.now()) });
}
