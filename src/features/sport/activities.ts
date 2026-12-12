// Inne aktywności: rodzaje podstawowe (S2ActivityDialog) z intensywnością MET i liczenie kcal.

export type ActivityKind = { name: string; color: string; hasDistance: boolean; met: number };

// Paleta i kolory rodzajów z makiety CMSport
export const ACTIVITY_COLORS = ["#2f5fd0", "#0e7490", "#be185d", "#7c3aed", "#c2410c", "#4d7c0f"];
// Własny rodzaj: średnia intensywność
const DOMYSLNE_MET = 5;

// [nazwa, MET, dystans, kolor]
const PODSTAWOWE: [string, number, boolean, string][] = [
  ["Tenis", 7.3, false, "#2f5fd0"],
  ["Rower", 7.5, true, "#0e7490"],
  ["Pływanie", 7, true, "#0369a1"],
  ["Pole dance", 5, false, "#be185d"],
  ["Joga", 2.5, false, "#7c3aed"],
  ["Squash", 12, false, "#b45309"],
  ["Padel", 6, false, "#4d7c0f"],
  ["Piłka nożna", 7, false, "#3f7350"],
  ["Koszykówka", 6.5, false, "#c2410c"],
  ["Wspinaczka", 8, false, "#a16207"],
  ["Taniec", 5, false, "#db2777"],
  ["Pilates", 3, false, "#9333ea"],
  ["Boks", 9, false, "#b42318"],
  ["Spacer", 3.5, true, "#3f7350"],
  ["Rolki", 7, true, "#475569"],
  ["Narty", 6, false, "#0369a1"],
];

export type ActivityKindRow = { name: string; color: string; has_distance: boolean };

// Podstawowe z nadpisanym kolorem, potem własne w kolejności z bazy
export function activityKinds(custom: ActivityKindRow[]): ActivityKind[] {
  const wlasne = new Map(custom.map((k) => [k.name.toLowerCase(), k]));
  const podstawowe = PODSTAWOWE.map(([name, met, hasDistance, color]) => ({
    name,
    met,
    hasDistance,
    color: wlasne.get(name.toLowerCase())?.color ?? color,
  }));
  const nazwy = new Set(podstawowe.map((k) => k.name.toLowerCase()));
  return [
    ...podstawowe,
    ...custom
      .filter((k) => !nazwy.has(k.name.toLowerCase()))
      .map((k) => ({ name: k.name, color: k.color, hasDistance: k.has_distance, met: DOMYSLNE_MET })),
  ];
}

// MET × waga × godziny; bez wagi albo czasu nie liczymy
export function activityKcal(met: number, durationS: number | null, weightKg: number | null): number | null {
  if (durationS === null || weightKg === null) return null;
  return Math.round((met * weightKg * durationS) / 3600);
}
