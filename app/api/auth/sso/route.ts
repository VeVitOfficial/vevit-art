import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import {
  SESSION_COOKIE,
  SESSION_TTL_S,
  STATE_COOKIE,
  STATE_PATTERN,
  createSessionToken,
  isSsoConfigured,
  safeNext,
  verifyTicket,
  EXPIRED_HOST_COOKIE,
} from "@/lib/auth";
import { claimTicketNonce } from "@/lib/db";

export const dynamic = "force-dynamic";

function fail(request: Request, reason: string) {
  console.warn(`[art-sso] ticket odmítnut: ${reason}`);
  const res = NextResponse.redirect(new URL(`/prihlaseni?chyba=${encodeURIComponent(reason)}`, request.url), 302);
  res.cookies.set(STATE_COOKIE, "", EXPIRED_HOST_COOKIE);
  return res;
}

/** GET /api/auth/sso?ticket=… — vymění ticket z vevit.cz za session na vevit.art. */
export async function GET(request: Request) {
  if (!isSsoConfigured()) return fail(request, "nenastaveno");

  const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
  const result = verifyTicket(ticket);
  if (!result.ok) return fail(request, result.reason);
  const c = result.claims;

  // Ticket musí patřit prohlížeči, který přihlášení zahájil.
  const store = await cookies();
  let saved: { s?: string; next?: string } = {};
  try {
    saved = JSON.parse(Buffer.from(store.get(STATE_COOKIE)?.value ?? "", "base64url").toString("utf8"));
  } catch {
    saved = {};
  }
  const s = typeof saved.s === "string" ? saved.s : "";
  if (!STATE_PATTERN.test(s) || s.length !== c.s.length || !timingSafeEqual(Buffer.from(s), Buffer.from(c.s))) {
    return fail(request, "state");
  }

  // Jednorázovost: nonce zapíšeme do DB; druhé použití selže na unikátním klíči.
  const claimed = await claimTicketNonce(c.n, new Date(c.exp));
  if (claimed === "used") return fail(request, "pouzity");
  if (claimed === "error") return fail(request, "nedostupne");

  const res = NextResponse.redirect(new URL(safeNext(saved.next), request.url), {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
  res.cookies.set(STATE_COOKIE, "", EXPIRED_HOST_COOKIE);
  res.cookies.set(SESSION_COOKIE, createSessionToken({ uid: c.uid, nick: c.nick, email: c.email, name: c.name }), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
  return res;
}
