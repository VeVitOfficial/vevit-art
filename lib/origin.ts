/**
 * Kontrola původu požadavku (CSRF) pro formulářová API.
 * Povolí produkční doménu z CONTACT_ALLOWED_ORIGIN, náhledy *.vercel.app a same-origin
 * (formulář z téhož hostu, např. localhost v devu). Bez env proměnné kontrolu přeskočí.
 */
export function isAllowedOrigin(request: Request): boolean {
  const allowedOrigin = process.env.CONTACT_ALLOWED_ORIGIN;
  if (!allowedOrigin) return true;
  const origin = request.headers.get("origin");
  if (origin == null) return false;
  return (
    origin === allowedOrigin || origin === new URL(request.url).origin || origin.endsWith(".vercel.app")
  );
}
