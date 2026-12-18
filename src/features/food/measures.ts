// Product measures and their forms: [1, 2–4, 5 and more, fraction]
const FORMS = {
  "szt.": ["szt.", "szt.", "szt.", "szt."],
  puszka: ["puszka", "puszki", "puszek", "puszki"],
  kromka: ["kromka", "kromki", "kromek", "kromki"],
  ząbek: ["ząbek", "ząbki", "ząbków", "ząbka"],
  łyżka: ["łyżka", "łyżki", "łyżek", "łyżki"],
  łyżeczka: ["łyżeczka", "łyżeczki", "łyżeczek", "łyżeczki"],
  szczypta: ["szczypta", "szczypty", "szczypt", "szczypty"],
  szklanka: ["szklanka", "szklanki", "szklanek", "szklanki"],
  opakowanie: ["opakowanie", "opakowania", "opakowań", "opakowania"],
  plaster: ["plaster", "plastry", "plastrów", "plastra"],
};
export type Measure = keyof typeof FORMS;
export const MEASURES = Object.keys(FORMS) as Measure[];

// "2 kromki", "0,5 szt."
export function measureText(n: number, m: Measure): string {
  const v = Math.round(n * 100) / 100;
  const few = v % 10 >= 2 && v % 10 <= 4 && (v % 100 < 12 || v % 100 > 14);
  return `${String(v).replace(".", ",")} ${FORMS[m][v % 1 ? 3 : v === 1 ? 0 : few ? 1 : 2]}`;
}
