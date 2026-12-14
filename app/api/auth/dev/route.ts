import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_TTL_S, createSessionToken, isSsoConfigured, safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Jen pro lokální vývoj: přihlášení testovacím účtem bez vevit.cz.
 * V produkčním buildu (NODE_ENV=production, i na Vercel preview) vrací 404.
 */
export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development" || !isSsoConfigured()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const url = new URL(request.url);
  const res = NextResponse.redirect(new URL(safeNext(url.searchParams.get("next")), request.url), 302);
  res.cookies.set(
    SESSION_COOKIE,
    createSessionToken({
      uid: "dev-00000000-test",
      nick: url.searchParams.get("nick") || "DevArtist",
      email: url.searchParams.get("email") || "dev@example.com",
      name: "Vývojový účet",
    }),
    { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_TTL_S }
  );
  return res;
}
