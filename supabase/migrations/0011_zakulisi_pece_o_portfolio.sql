-- Zákulisí: místo konceptu „Portfolio, které funguje“ (jak si portfolio postavit) návod, jak se starat
-- o portfolio, které umělci mají u nás a upravují ve VeVit účtu. Zůstává koncept a „Začněte tady: 2“.
-- Opakované spuštění nic nezmění (hledá se podle staré adresy).

update public.portal_guides
set
  slug = 'jak-se-starat-o-portfolio',
  title = 'Jak se starat o své portfolio',
  summary = 'Kde své portfolio na VeVit Art upravíte, co v něm můžete měnit, jak často ho aktualizovat a kam dát odkaz na něj.',
  body = $md$
Portfolio na VeVit Art vám připravíme a provozujeme my: vzhled, ochranu děl i technickou stránku máme na starost. Obsah je ale váš a můžete ho kdykoli upravit sami.

## Kde portfolio upravíte

1. Přihlaste se svým VeVit účtem na [vevit.cz/account/art](https://www.vevit.cz/account/art).
2. V části **Portfolio na vevit.art** změňte, co potřebujete, a klikněte na **Uložit portfolio**.
3. Změna je na webu hned. Tlačítkem **Zobrazit portfolio** si ji můžete rovnou prohlédnout.

Část Portfolio na vevit.art se v účtu objeví, jakmile vaše portfolio zveřejníme. Prázdná pole se na stránce nezobrazí, takže nemusíte vyplňovat všechno.

## Co můžete měnit sami

- **Texty:** úvod, text O mně, nadpisy sekcí a text u kontaktu.
- **Obrázky:** úvodní fotku i další obrázky nahrajete, vyměníte nebo odeberete. Pro web je upravíme automaticky.
- **Zkušenosti:** každá nová zkušenost se na stránce objeví jako další řádek ve stejném stylu.
- **Odkazy na sítě a platformy:** Instagram, TikTok, Spotify, YouTube a další.

Podle vzhledu vašeho portfolia v editoru najdete i další části, třeba galerii nebo písničku ze Spotify. Barvy, písmo a rozložení stránky v editoru nejsou, ty pro vás upravíme my. Stačí napsat.

## Jak často ho aktualizovat

- **Po každé větší věci.** Vydaný singl, výstava, koncert nebo dokončená zakázka patří do zkušeností hned, dokud je čerstvá.
- **Jednou za pár měsíců projděte celé portfolio.** Vyměňte starší práce za novější a zkontrolujte, že úvod i text O mně pořád sedí.
- **Nejlepší věci dejte dopředu.** Návštěvník většinou vidí jen první obrázky, na začátek proto patří to, za čím si stojíte nejvíc.
- **Ke každému obrázku napište krátký popis toho, co na něm je.** Pomůže lidem, kteří používají čtečku obrazovky, i vyhledávačům.
- **Zkontrolujte odkazy.** Když si na síti změníte jméno účtu, starý odkaz přestane fungovat.

## Kam dát odkaz na portfolio

Vaše portfolio má krátkou adresu ve tvaru **vevit.art/přezdívka**, třeba vevit.art/art3mis. Najdete ji ve VeVit účtu na [vevit.cz/account/art](https://www.vevit.cz/account/art), kde ji jde i zkopírovat.

Dejte ji jako odkaz na svůj umělecký profil (odkaz v biu na Instagramu, TikToku nebo Spotify), do podpisu e-mailu a všude, kde se představujete.

## Zprávy z portfolia

Zprávy, které vám lidé pošlou přes formulář na portfoliu, najdete ve VeVit účtu v části **Nabídky spolupráce**.

## Když si nevíte rady

Když se něco nedaří uložit, chcete změnit vzhled nebo přidat část, kterou editor nemá, napište nám na info@vevit.art nebo na Discordu. Portfolio upravíme spolu s vámi.
$md$,
  updated_at = now()
where slug = 'portfolio-ktere-funguje';
