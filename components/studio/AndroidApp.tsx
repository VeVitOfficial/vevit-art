/** Stažení aplikace pro Android (složka android). V nainstalované aplikaci ho skryje styles/studio.css. */
export default function AndroidApp() {
  return (
    <section className="st-app" aria-labelledby="st-app">
      <h2 id="st-app" className="subtitle">Ateliér jako aplikace pro Android</h2>
      <p className="muted">Otevře se na celou obrazovku a má ikonu mezi ostatními aplikacemi. Po stažení otevři soubor a povol prohlížeči instalaci aplikací.</p>
      <a className="st-btn st-btn--ghost" href="/vevit-atelier.apk" download="vevit-atelier.apk">Stáhnout APK</a>
    </section>
  );
}
