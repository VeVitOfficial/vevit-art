import handler from "vinext/server/fetch-handler";

/** Vstupní bod Cloudflare Workeru: předává požadavky aplikaci. */

type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };
type Context = { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void };

const { fetch: appFetch } = handler as unknown as {
  fetch(request: Request, env: Env, ctx: Context): Promise<Response>;
};

const CLIENT_FORWARDING_HEADERS = [
  "forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-port", "x-forwarded-proto",
  "x-real-ip", "x-vercel-forwarded-for",
];

/** Hlavičky, které na Vercelu nastavuje platforma, by tu mohl podvrhnout klient (kontrola původu, IP). */
function withTrustedHeaders(request: Request, url: URL): Request {
  const headers = new Headers(request.headers);
  for (const name of CLIENT_FORWARDING_HEADERS) headers.delete(name);
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.slice(0, -1));
  const ip = headers.get("cf-connecting-ip");
  if (ip) {
    headers.set("x-forwarded-for", ip);
    headers.set("x-real-ip", ip);
  }
  return new Request(request, { headers });
}

const worker = {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    // Přihlášení i kontrola původu počítají s jedinou doménou.
    if (url.hostname === "www.vevit.art") {
      url.hostname = "vevit.art";
      return Response.redirect(url.toString(), 308);
    }
    return appFetch(withTrustedHeaders(request, url), env, ctx);
  },
};

export default worker;
