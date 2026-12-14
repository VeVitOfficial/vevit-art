// middleware.ts: tvrdá blokace AI robotů (HTTP 403), i když robots.txt ignorují.
// Na Vercelu běží jako Edge Function, proto smí importovat jen kód bez Node.js
// závislostí (žádné @supabase/ssr ani node:*), viz lib/ai-guard.ts.

import { NextResponse, type NextRequest } from "next/server";
import { ALWAYS_PUBLIC_PATHS, AI_POLICY_URL, isAiBot, isScriptClient } from "./lib/ai-guard";

function forbidden(reason: string) {
  return new NextResponse(
    `403 Forbidden: ${reason}\nAI crawling, scraping and training are not permitted on vevit.art.\nPolicy: ${AI_POLICY_URL}\n`,
    {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noai, noimageai",
        "tdm-reservation": "1",
        "tdm-policy": AI_POLICY_URL,
      },
    }
  );
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const ua = request.headers.get("user-agent") ?? "";

  // Zákaz si musí umět přečíst každý, i AI robot.
  if (ALWAYS_PUBLIC_PATHS.has(path) || path.startsWith("/.well-known/")) {
    return NextResponse.next();
  }

  // Požadavek bez User-Agent je skoro vždy skript.
  if (ua.trim() === "") return forbidden("missing user agent");

  // Známé AI roboty: zakázat celý web.
  if (isAiBot(ua)) return forbidden("AI agent");

  // Soubory děl: žádné skripty ani headless prohlížeče.
  if (path.startsWith("/art-img/") && isScriptClient(ua)) {
    return forbidden("automated client");
  }

  return NextResponse.next();
}

export const config = {
  // Vše kromě interních statických souborů Next.js.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
