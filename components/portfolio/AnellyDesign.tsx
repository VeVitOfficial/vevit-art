/* eslint-disable @next/next/no-img-element -- fotky jdou přes podepsané /art-img, ne přes next/image */
import { EB_Garamond, Jost } from "next/font/google";
import { artUrl } from "@/lib/art-token";
import { PLATFORMS, paragraphs, spotifyTrackId, type PortfolioImage } from "@/lib/portfolio/content";
import type { Portfolio } from "@/lib/portfolio/store";
import { hasAbout, heroActions, navItems } from "@/lib/portfolio/view";
import PlatformIcon from "./PlatformIcon";
import PortfolioContactForm from "./PortfolioContactForm";
import PortfolioMenu from "./PortfolioMenu";
import s from "./anelly.module.css";

// Design „Anelly“: tmavý elegantní vzhled s hudebními a křesťanskými prvky (notová osnova,
// křížek). Sekce bez obsahu se vynechají. Zkušenosti jsou řádky stejného stylu, takže každá
// nová přibude jako další řádek. Přehrávač Spotify se skládá jen z ID skladby.

const serif = EB_Garamond({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  variable: "--an-serif",
  display: "swap",
  preload: false,
});
const sans = Jost({ subsets: ["latin", "latin-ext"], variable: "--an-sans", display: "swap", preload: false });

function Img({ img, className, eager }: { img: PortfolioImage; className?: string; eager?: boolean }) {
  return (
    <img
      src={artUrl(img.path)}
      alt={img.alt}
      width={img.width}
      height={img.height}
      className={className}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
    />
  );
}

function Cross() {
  return (
    <svg aria-hidden="true" width="14" height="20" viewBox="0 0 14 20" style={{ flex: "none", display: "block" }}>
      <path d="M7 1v18M2 6.5h10" stroke="#c9a96e" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function StaffLines({ viewBoxH, ys, stroke, opacity, className }: { viewBoxH: number; ys: number[]; stroke: string; opacity: number; className: string }) {
  return (
    <svg aria-hidden="true" viewBox={`0 0 100 ${viewBoxH}`} preserveAspectRatio="none" className={className}>
      {ys.map((y) => (
        <line key={y} x1="0" x2="100" y1={y} y2={y} stroke={stroke} strokeOpacity={opacity} strokeWidth="1" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** Notová osnova s křížkem uprostřed: oddělovač sekcí. */
function StaffDivider() {
  const lines = <StaffLines viewBoxH={28} ys={[2, 8, 14, 20, 26]} stroke="#c9a96e" opacity={0.32} className={s.staffLine} />;
  return (
    <div aria-hidden="true" className={s.staff}>
      {lines}
      <Cross />
      {lines}
    </div>
  );
}

export default function AnellyDesign({ portfolio }: { portfolio: Portfolio }) {
  const { nick, content: c } = portfolio;
  const actions = heroActions(c, "anelly");
  const about = paragraphs(c.aboutText);
  const trackId = c.release ? spotifyTrackId(c.release.spotifyUrl) : null;
  const showTvorba = Boolean(c.release) || c.links.length > 0;
  const showLive = Boolean(c.bandImage) || c.experiences.length > 0;

  return (
    <div
      className={`${s.root} ${serif.variable} ${sans.variable}`}
      data-design="anelly"
      {...(portfolio.protected ? { "data-vv-protected": "" } : {})}
    >
      <header className={s.header}>
        <a href="https://vevit.art" className={s.back}>
          <span aria-hidden="true">←</span>
          <span>Zpět na vevit.art</span>
        </a>
        <a href="#uvod" className={s.logo}>
          {c.name}
        </a>
        <PortfolioMenu
          items={navItems(c, "anelly")}
          classes={{ burger: s.burger, nav: s.nav, open: s.open, link: s.navLink }}
        />
      </header>

      <section id="uvod" className={s.hero}>
        {c.heroImage && <Img img={c.heroImage} className={s.heroImg} eager />}
        <div className={s.heroShade} />
        <div className={s.heroInner}>
          {c.tagline && (
            <p className={s.tagline}>
              <Cross />
              <span>{c.tagline}</span>
            </p>
          )}
          <h1 className={s.h1}>{c.name}</h1>
          {c.intro && <p className={s.intro}>{c.intro}</p>}
          {actions.length > 0 && (
            <div className={s.heroBtns}>
              {actions.map((a) =>
                a.kind === "spotify" ? (
                  <a key={a.href} href={a.href} target="_blank" rel="noopener" className={s.btnPrimary}>
                    <PlatformIcon platform="spotify" />
                    <span>{a.label}</span>
                  </a>
                ) : (
                  <a key={a.href} href={a.href} className={s.btnGhost}>
                    {a.label}
                  </a>
                )
              )}
            </div>
          )}
        </div>
      </section>

      {hasAbout(c) && (
        <section id="o-mne" className={`${s.about}${c.aboutImage ? "" : ` ${s.aboutSolo}`}`}>
          <div>
            {c.aboutHeading && <h2 className={s.h2About}>{c.aboutHeading}</h2>}
            {(about.length > 0 || c.aboutHighlight) && (
              <div className={s.aboutBody}>
                {about.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                {c.aboutHighlight && <p className={s.highlight}>{c.aboutHighlight}</p>}
              </div>
            )}
            {c.inspirations && <p className={s.inspo}>Největší inspirace: {c.inspirations.replace(/\.$/, "")}.</p>}
          </div>
          {c.aboutImage && (
            <figure className={s.portrait}>
              <Img img={c.aboutImage} />
            </figure>
          )}
        </section>
      )}

      <StaffDivider />

      {showTvorba && (
        <section id="tvorba" className={s.tvorba}>
          <div className={s.tvorbaInner}>
            {c.release && (
              <>
                <div className={s.relHead}>
                  <StaffLines viewBoxH={80} ys={[10, 25, 40, 55, 70]} stroke="#22241a" opacity={0.16} className={s.relStaff} />
                  <div className={s.relRow}>
                    <h2 className={s.h2Release}>{c.release.title}</h2>
                    {c.release.label && <p className={s.relLabel}>{c.release.label}</p>}
                  </div>
                </div>
                {trackId && (
                  <iframe
                    src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`}
                    title={`${c.name}: ${c.release.title} (Spotify)`}
                    width="100%"
                    height="352"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className={s.embed}
                  />
                )}
                {c.release.previous && (
                  <p className={s.prev}>
                    Předchozí singl:{" "}
                    <a href={c.release.previous.url} target="_blank" rel="noopener">
                      {c.release.previous.title}
                    </a>
                  </p>
                )}
              </>
            )}
            {c.links.length > 0 && (
              <div className={`${s.platforms}${c.release ? "" : ` ${s.platformsSolo}`}`}>
                {c.links.map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener" className={s.platform}>
                    <PlatformIcon platform={l.platform} />
                    <span>{PLATFORMS[l.platform].label}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {showLive && (
        <section id="live" className={s.live}>
          {c.bandImage && (
            <div className={s.band}>
              <Img img={c.bandImage} className={s.bandImg} />
              <div className={s.bandShade} />
            </div>
          )}
          {c.experiences.length > 0 && (
            <div className={s.expInner}>
              {c.experiencesHeading && <h2 className={s.h2Exp}>{c.experiencesHeading}</h2>}
              <div className={s.rows}>
                {c.experiences.map((e, i) => (
                  <div key={i} className={s.row}>
                    <p className={s.rowTitle}>{e.title}</p>
                    {e.text && <p className={s.rowText}>{e.text}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <StaffDivider />

      <section id="kontakt">
        <div className={s.contact}>
          <div>
            {c.contactHeading && <h2 className={s.h2Contact}>{c.contactHeading}</h2>}
            {c.contactText && <p className={s.contactText}>{c.contactText}</p>}
            {c.contactInstagram && (
              <a href={c.contactInstagram} target="_blank" rel="noopener" className={s.igLink}>
                <PlatformIcon platform="instagram" />
                <span>Napsat na Instagramu</span>
              </a>
            )}
          </div>
          <PortfolioContactForm
            artistNick={nick}
            classes={{ form: s.form, input: s.input, textarea: s.textarea, submit: s.submit, status: s.status }}
          />
        </div>
        <div className={s.foot}>
          <span>
            {c.name}, {new Date().getFullYear()}
          </span>
          {c.tagline && (
            <span className={s.footTag}>
              <Cross />
              <span>{c.tagline}</span>
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
