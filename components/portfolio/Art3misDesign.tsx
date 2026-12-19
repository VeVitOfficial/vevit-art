/* eslint-disable @next/next/no-img-element -- díla jdou přes podepsané /art-img, ne přes next/image */
import { Nunito } from "next/font/google";
import { artUrl } from "@/lib/art-token";
import { PLATFORMS, paragraphs, type PortfolioImage } from "@/lib/portfolio/content";
import type { Portfolio } from "@/lib/portfolio/store";
import { hasAbout, heroActions, navItems } from "@/lib/portfolio/view";
import PortfolioContactForm from "./PortfolioContactForm";
import PortfolioMenu from "./PortfolioMenu";
import s from "./art3mis.module.css";

// Design „Art3mis“: světlé bubliny, jasné barvy, rotované prvky. Všechno se skládá z dat:
// sekce bez obsahu se vynechají, barvy a natočení zkušeností a rámečků galerie se cyklicky
// opakují (CSS nth-child), takže nová položka dostane stejný styl jako ty dosavadní.

const nunito = Nunito({ subsets: ["latin", "latin-ext"], variable: "--a3-font", display: "swap", preload: false });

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

const PILL_CLASS: Record<string, string> = {
  instagram: s.pillInstagram,
  pinterest: s.pillPinterest,
  spotify: s.pillMint,
  tiktok: s.pillSky,
  youtube: s.pillYellow,
  applemusic: s.pillPink,
};

export default function Art3misDesign({ portfolio }: { portfolio: Portfolio }) {
  const { nick, content: c } = portfolio;
  const actions = heroActions(c, "art3mis");
  const about = paragraphs(c.aboutText);

  return (
    <div className={`${s.root} ${nunito.variable}`} data-design="art3mis" {...(portfolio.protected ? { "data-vv-protected": "" } : {})}>
      <div aria-hidden="true" className={s.blob1} />
      <div aria-hidden="true" className={s.blob2} />

      <header className={s.header}>
        <a href="https://vevit.art" className={s.back}>
          <span aria-hidden="true">←</span>
          <span>Zpět na vevit.art</span>
        </a>
        <a href="#uvod" className={s.logo}>
          {c.name}
        </a>
        <PortfolioMenu
          items={navItems(c, "art3mis")}
          classes={{ burger: s.burger, nav: s.nav, open: s.open, link: s.navLink }}
        />
      </header>

      <section id="uvod" className={s.hero}>
        <div className={`${s.heroGrid}${c.heroImage ? "" : ` ${s.heroSolo}`}`}>
          <div className={s.heroText}>
            {c.tagline && <p className={s.badge}>{c.tagline}</p>}
            <h1 className={s.h1}>{c.name}</h1>
            {c.intro && <p className={s.intro}>{c.intro}</p>}
            {actions.length > 0 && (
              <div className={s.btns}>
                {actions.map((a) => (
                  <a
                    key={a.href}
                    href={a.href}
                    className={`${s.btn} ${a.kind === "instagram" ? s.btnInstagram : s.btnSecondary}`}
                    {...(a.external ? { target: "_blank", rel: "noopener" } : {})}
                  >
                    {a.label}
                  </a>
                ))}
              </div>
            )}
          </div>
          {c.heroImage && (
            <div className={s.heroArt}>
              <div aria-hidden="true" className={s.heroBlob} />
              <Img img={c.heroImage} className={s.heroImg} eager />
              <div aria-hidden="true" className={s.dot1} />
              <div aria-hidden="true" className={s.dot2} />
            </div>
          )}
        </div>
      </section>

      {(c.gallery.length > 0 || c.links.length > 0) && (
        <section id="galerie" className={s.section}>
          <div className={s.galleryWrap}>
            <div className={s.galleryHead}>
              <div>
                <p className={s.eyebrow}>Tvorba</p>
                <h2 className={s.h2Gallery}>Galerie</h2>
              </div>
              {c.links.length > 0 && (
                <div className={s.pills}>
                  {c.links.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener" className={`${s.pill} ${PILL_CLASS[l.platform]}`}>
                      {PLATFORMS[l.platform].label} ↗
                    </a>
                  ))}
                </div>
              )}
            </div>
            {c.gallery.length > 0 && (
              <div className={s.gal}>
                {c.gallery.map((img) => (
                  <figure key={img.path} className={s.fig}>
                    <Img img={img} className={s.figImg} />
                  </figure>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {hasAbout(c) && (
        <section id="o-mne" className={s.about}>
          <div className={s.aboutCard}>
            <div>
              <p className={s.eyebrow}>O mně</p>
              {c.aboutHeading && <h2 className={s.h2About}>{c.aboutHeading}</h2>}
            </div>
            {about.length > 0 && (
              <div className={s.aboutText}>
                {about.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {c.experiences.length > 0 && (
        <section id="zkusenosti">
          <div className={s.expWrap}>
            {c.experiencesHeading && <h2 className={s.h2Exp}>{c.experiencesHeading}</h2>}
            <div className={s.exp}>
              {c.experiences.map((e, i) => (
                <div key={i} className={s.bubble}>
                  <p className={s.bubbleTitle}>{e.title}</p>
                  {e.text && <p className={s.bubbleText}>{e.text}</p>}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="kontakt" className={s.section}>
        <div className={s.contactWrap}>
          <div>
            <p className={s.eyebrow}>Kontakt</p>
            {c.contactHeading && <h2 className={s.h2Contact}>{c.contactHeading}</h2>}
            {c.contactText && <p className={s.contactText}>{c.contactText}</p>}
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
          {c.tagline && <span>{c.tagline}</span>}
        </div>
      </section>
    </div>
  );
}
