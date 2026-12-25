// Provozovatel vevit.art: údaje, které musí podnikatel (OSVČ) uvádět na webu. Shodné s vevit-web-app
// src/lib/operator.ts (patičky vevit.cz); při změně upravit obojí i stránku Ochrana osobních údajů.
// DIČ se na webu záměrně neuvádí, u fyzické osoby vychází z rodného čísla.
export const OPERATOR = {
  name: "Vít Vedral",
  ico: "30320941",
  address: "Slepá 64, 250 63 Čakovičky",
  register: "Fyzická osoba zapsaná v živnostenském rejstříku",
  vatPayer: false,
} as const;

/** „Vít Vedral, IČO 30320941, Slepá 64, 250 63 Čakovičky. Fyzická osoba zapsaná v živnostenském rejstříku. Nejsem plátce DPH.“ */
export const OPERATOR_FULL = `${OPERATOR.name}, IČO ${OPERATOR.ico}, ${OPERATOR.address}. ${OPERATOR.register}. ${
  OPERATOR.vatPayer ? "Plátce DPH." : "Nejsem plátce DPH."
}`;
