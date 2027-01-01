import LogoutButton from "@/components/LogoutButton";
import { currentPath } from "@/lib/auth";
import type { PortalAccess } from "@/lib/zakulisi/access";
import AndroidApp from "./AndroidApp";

/** Vstup do Ateliéru pro toho, kdo zatím dovnitř nemůže. */
export default async function Locked({ access, next }: { access: Exclude<PortalAccess, { state: "ok" }>; next: string }) {
  const q = encodeURIComponent(await currentPath(next));
  return (
    <main className="lk">
      <div className="lk-text">
        <p className="wordmark">VeVit <span>Ateliér</span></p>
        {access.state === "anon" && (
          <>
            <h1 className="title">Kresli, ukazuj a mluv s ostatními z jedné aplikace</h1>
            <p>Ateliér je pro umělce VeVit Art. Přihlas se stejným VeVit účtem jako na vevit.cz.</p>
            <a className="btn" href={`/api/auth/sso/start?next=${q}`}>Přihlásit se VeVit účtem</a>
            <p className="small">Ještě nejsi v VeVit Art? <a href="/stat-se-umelcem">Podej přihlášku</a>, přístup dostaneš hned po odeslání. Nemáš účet? <a href={`/api/auth/sso/start?register=1&next=${q}`}>Založ si ho na vevit.cz</a>.</p>
            {process.env.NODE_ENV === "development" && <p className="small">Vývoj: <a href={`/api/auth/dev?next=${q}`}>přihlásit testovacím účtem</a></p>}
            <AndroidApp />
          </>
        )}
        {access.state === "denied" && (
          <>
            <h1 className="title">Chybí už jen přihláška</h1>
            <p>Účet {access.user.email || access.user.nick} zatím není mezi umělci VeVit Art. Přístup dostaneš hned po odeslání přihlášky.</p>
            <a className="btn" href="/stat-se-umelcem">Podat přihlášku</a>
            <LogoutButton />
          </>
        )}
        {access.state === "unavailable" && (
          <>
            <h1 className="title">Přihlášení teď neodpovídá</h1>
            <p>Nepodařilo se ověřit tvůj VeVit účet. Kresby uložené v zařízení jsou v pořádku, zkus to za chvíli znovu.</p>
            <a className="btn" href={next}>Zkusit znovu</a>
          </>
        )}
      </div>
      <svg className="lk-art" viewBox="0 0 400 400" aria-hidden="true">
        <path d="M30 250c60-130 110-170 150-150s-10 130 40 140 70-110 130-120" />
        <path d="M60 320c70-40 120 20 180-10s60-70 110-60" />
        <circle cx="285" cy="95" r="42" />
      </svg>
    </main>
  );
}
