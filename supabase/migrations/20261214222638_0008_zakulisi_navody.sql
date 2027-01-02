-- Zákulisí: tři úvodní návody jako KONCEPTY. Tým je projde, upraví a zveřejní ve správě
-- (/zakulisi/sprava). Opakované spuštění nic nepřepíše (on conflict do nothing).

insert into public.portal_guides (slug, title, summary, body, topic, disciplines, featured_rank, status)
values
(
  'ochrana-tvorby-pred-ai',
  'Jak chránit svou tvorbu před AI a kopírováním',
  'Co jde udělat proti stahování a trénování AI na vašich dílech, co dělá VeVit Art za vás a kde jsou hranice ochrany.',
  $md$
Úplně zabránit tomu, aby si někdo vaše dílo stáhl, nejde. Co jde: ztížit to, zmenšit hodnotu toho, co si odnese, a mít v ruce důkazy, že dílo je vaše.

## Co dělá VeVit Art za vás

- Obrázky v portfoliích se posílají zmenšené a přes dočasné odkazy, originály v plném rozlišení na webu nejsou.
- Web roboty, kteří sbírají data pro AI, odmítá a ve hlavičkách i v robots.txt říká, že obsah není určený k vytěžování.
- Na webu je zveřejněná výhrada vytěžování textů a dat (strojově čitelná). Tu česká i evropská pravidla počítají jako způsob, jak vytěžování pro AI odmítnout.

Tohle platí jen pro vevit.art. Na sociálních sítích a jiných webech se řiďte tím, co nabízí daná služba.

## Co můžete udělat sami

1. **Nenahrávejte originály.** Na web stačí delší strana kolem 1600 px. Tisková data posílejte jen tomu, s kým máte domluvu.
2. **Podepisujte.** Nenápadný podpis nebo vodoznak přes část motivu, ne do rohu, kde jde snadno oříznout.
3. **Uchovávejte pracovní soubory.** Vrstvy, skici a postupné verze s daty jsou nejlepší důkaz autorství, když dojde ke sporu.
4. **Zkontrolujte nastavení sítí.** Některé služby mají v nastavení volbu, jestli smí váš obsah použít k trénování AI. Projděte ji u každé sítě, kterou používáte.
5. **Hledejte kopie.** Občas zkuste zpětné vyhledávání obrázku (třeba přes Google Obrázky nebo TinEye).

## Když najdete kopii

> Nejdřív si udělejte snímek obrazovky s adresou a datem. Teprve pak pište.

Zdvořile, ale jasně napište tomu, kdo dílo použil, a požádejte o odstranění nebo uvedení autorství. Když nereaguje, většina platforem má formulář pro nahlášení porušení autorských práv. Když si nevíte rady, napište nám, poradíme, jak postupovat.
$md$,
  'ochrana', '{}', 1, 'draft'
),
(
  'portfolio-ktere-funguje',
  'Portfolio, které funguje',
  'Kolik prací vybrat, v jakém pořadí a co k nim napsat, aby se v portfoliu člověk rychle zorientoval.',
  $md$
Portfolio nemusí ukázat všechno, co umíte. Má ukázat, co chcete dělat dál, a to tak, aby to člověk pochopil za pár vteřin.

## Méně je víc

- Vyberte **10 až 20 nejlepších prací**. Jedna slabší práce sníží dojem z celku víc, než kolik přidá.
- Držte se jednoho směru. Když děláte víc oborů, rozdělte je do samostatných sekcí.
- Staré práce, za kterými už nestojíte, klidně vyřaďte.

## Pořadí

1. Na začátek dejte práci, kterou chcete dělat nejvíc, ne tu nejstarší.
2. Doprostřed patří šíře: různé motivy, techniky nebo formáty.
3. Na konec zase něco silného, ať si člověk odnese dobrý dojem.

## Co napsat k pracím

Stačí krátce: název, technika, rok a případně pro koho vznikla. U zakázek pomůže jedna věta o tom, jaké bylo zadání.

## O vás

Napište pár vět o tom, co děláte a co vás baví. Přidejte, jak vás kontaktovat a jestli berete zakázky. Lidé se nejčastěji ptají právě na to.

## Pravidelně obnovujte

Jednou za čas portfolio projděte a nové silné práce vyměňte za ty slabší. Když chcete něco vyměnit v portfoliu na VeVit Art, napište nám.
$md$,
  'portfolio', '{}', 2, 'draft'
),
(
  'jak-nacenit-zakazku',
  'Jak nacenit první zakázky',
  'Jak dojít k ceně, co si domluvit předem a jak se nebát říct si o zálohu.',
  $md$
Na začátku se cena hledá těžko. Pomůže mít jednoduchý postup, ať každou zakázku nenaceňujete od nuly.

## Spočítejte si základ

1. Odhadněte, kolik hodin vám práce zabere, **včetně** domluvy, skic a úprav.
2. Určete si hodinovou sazbu, se kterou budete spokojeni. Podívejte se, kolik si účtují lidé s podobnou úrovní a ve stejném oboru.
3. Přičtěte materiál, tisk nebo poštovné.

Cena = hodiny × sazba + náklady. Pak ji zaokrouhlete.

## Co ovlivní cenu

- **Účel použití.** Obrázek pro osobní radost je něco jiného než obal produktu nebo reklama. U komerčního použití je běžné účtovat víc.
- **Termín.** Spěšná zakázka může být dražší.
- **Počet úprav.** Domluvte si předem, kolik kol úprav je v ceně (třeba dvě) a kolik stojí další.

## Domluvte se písemně

I krátký e-mail stačí. Ať je v něm: co přesně dodáte, termín, cena, počet úprav, záloha a k čemu smí zákazník dílo použít.

## Záloha je normální

> Záloha 30 až 50 % předem je běžná praxe, ne neslušnost.

Chrání vás, když zákazník uprostřed práce zmizí. Zbytek se platí při předání.

## Nepodceňujte se

Příliš nízká cena neláká lepší zákazníky, jen víc práce za málo peněz. Cenu můžete s každou další zakázkou postupně zvedat.
$md$,
  'ceny', '{}', 3, 'draft'
)
on conflict (slug) do nothing;
