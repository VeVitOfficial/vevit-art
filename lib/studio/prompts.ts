// lib/studio/prompts.ts: denní výzva. Podle data, takže ji mají všichni umělci stejnou a mohou porovnávat.

const SUBJECTS = [
  "Noční trh pod mostem", "Postava, která právě našla něco, co nehledala", "Zvíře, které hlídá knihovnu", "Kuchyně čarodějky v paneláku",
  "Poslední tramvaj", "Portrét někoho, kdo lže", "Skleník na cizí planetě", "Ruce při práci", "Kostým z věcí z kuchyně",
  "Město postavené na zádech obra", "Dva kamarádi a déšť", "Opuštěné kino", "Drak, který se bojí výšek", "Autoportrét jako postava z pohádky",
  "Obchod s použitými sny", "Zimní ráno na zastávce", "Mořský hlavolam", "Hudebník na střeše", "Zátiší s něčím živým", "Maska, která má vlastní náladu",
  "Maják ve vnitrozemí", "Rytíř po šichtě", "Tajná zahrada na balkoně", "Stroj na počasí", "Babička superhrdinka", "Dveře, které tam včera nebyly",
  "Tanec ve vodě", "Kočičí porada", "Cestovatel s příliš velkým batohem", "Oheň, který nehřeje", "Ztracená věc a ten, kdo ji našel",
];
const LIMITS = [
  "jen tři barvy", "bez obrysových linek", "jen stíny, žádné linky", "jedno silné světlo zboku", "do 20 minut", "jen teplé barvy a jeden studený akcent",
  "z ptačí perspektivy", "z žabí perspektivy", "jedním štětcem", "bez gumy", "jen v odstínech jedné barvy", "s doplňkovými barvami",
  "silueta musí být čitelná i zmenšená", "ve dvoubodové perspektivě", "co nejméně tahy", "obráceně: začni pozadím", "bez černé",
];

export type Prompt = { subject: string; limit: string };

/** Výzva pro den ve tvaru „2027-01-31“. */
export function promptFor(day: string): Prompt {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  // Posuny nesoudělné s délkou seznamů: dvojice se zopakuje až po 31 × 17 dnech.
  return { subject: SUBJECTS[(n * 12) % SUBJECTS.length], limit: LIMITS[(n * 5) % LIMITS.length] };
}

export const todayInPrague = (now = new Date()): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(now);
