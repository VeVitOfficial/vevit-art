import { NextResponse } from "next/server";
import { EXPIRED_HOST_COOKIE, SESSION_COOKIE } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/origin";

/** POST /api/auth/logout — odhlášení z vevit.art (účet na vevit.cz zůstává přihlášený). */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return NextResponse.json({ error: "Nepovolený původ" }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", EXPIRED_HOST_COOKIE);
  return res;
}
