import { NextResponse } from "next/server";
import { STATE_COOKIE, STATE_TTL_S, accountUrl, isSsoConfigured, newState, safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/auth/sso/start?next=/atelier — zahájí přihlášení VeVit účtem; s `register=1` nejdřív založení účtu. */
export async function GET(request: Request) {
  if (!isSsoConfigured()) {
    return NextResponse.json({ error: "Přihlášení VeVit účtem není nastavené." }, { status: 503 });
  }
  const params = new URL(request.url).searchParams;
  const next = safeNext(params.get("next"));
  const state = newState();

  const target = new URL("/account/api/art-sso", accountUrl());
  target.searchParams.set("state", state);
  if (params.get("register") === "1") target.searchParams.set("register", "1");

  const res = NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "no-store" } });
  // State (a kam se vrátit) jen v cookie tohoto prohlížeče: ticket pak platí jen tady (ochrana proti login CSRF).
  res.cookies.set(STATE_COOKIE, Buffer.from(JSON.stringify({ s: state, next })).toString("base64url"), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: STATE_TTL_S,
  });
  return res;
}
