// Biblioteka ćwiczeń i katalog: „gotowe” to ćwiczenie z EXERCISE_LIBRARY, „moje” to każde inne ćwiczenie użytkownika.
import { isBodyweightKind, kindOf, type ExerciseKind, type ExerciseRow } from "./model";

export const PARTIE = ["Klatka", "Plecy", "Barki", "Biceps", "Triceps", "Nogi", "Brzuch", "Inne"] as const;
export const SPRZET = ["Sztanga", "Hantle", "Kettlebell", "Wyciąg", "Maszyna", "Masa ciała", "Guma"] as const;

// [nazwa, partia, sprzęt, pomiar]; kolejność = kolejność na liście w edytorze szablonu
const GOTOWE: [string, (typeof PARTIE)[number], (typeof SPRZET)[number], ExerciseKind][] = [
  ["Wyciskanie na ławce", "Klatka", "Sztanga", "wr"],
  ["Wyciskanie hantli skos", "Klatka", "Hantle", "wr"],
  ["Pompki na poręczach", "Klatka", "Masa ciała", "bw"],
  ["Wznosy bokiem", "Barki", "Hantle", "wr"],
  ["Wyciskanie żołnierskie", "Barki", "Sztanga", "wr"],
  ["Prostowanie ramion na wyciągu", "Triceps", "Wyciąg", "wr"],
  ["Wiosłowanie sztangą", "Plecy", "Sztanga", "wr"],
  ["Podciąganie", "Plecy", "Masa ciała", "bw"],
  ["Ściąganie drążka", "Plecy", "Wyciąg", "wr"],
  ["Uginanie ramion z hantlami", "Biceps", "Hantle", "wr"],
  ["Przysiad ze sztangą", "Nogi", "Sztanga", "wr"],
  ["Martwy ciąg rumuński", "Nogi", "Sztanga", "wr"],
  ["Wykroki", "Nogi", "Hantle", "wr"],
  ["Łydki na suwnicy", "Nogi", "Maszyna", "wr"],
  ["Deska", "Brzuch", "Masa ciała", "dur"],
  // Spoza makiety: użytkownicy mają je w szablonach i treningach
  ["Wyciskanie hantli nad głowę", "Barki", "Hantle", "wr"],
  ["Rozpiętki na wyciągu", "Klatka", "Wyciąg", "wr"],
  ["Wyciskanie wąsko", "Triceps", "Sztanga", "wr"],
  ["Francuskie wyciskanie", "Triceps", "Sztanga", "wr"],
  ["Pompki", "Klatka", "Masa ciała", "bw"],
  ["Martwy ciąg", "Plecy", "Sztanga", "wr"],
  ["Uginanie ramion", "Biceps", "Hantle", "wr"],
  ["Przysiad", "Nogi", "Sztanga", "wr"],
  ["Face pull", "Barki", "Wyciąg", "wr"],
  ["Uginanie hantli", "Biceps", "Hantle", "wr"],
  ["Hip thrust", "Nogi", "Sztanga", "wr"],
  ["Plank", "Brzuch", "Masa ciała", "dur"],
  ["Dipy", "Triceps", "Masa ciała", "bw"],
];

// Z masą ciała kg w treningu to mc (waga z profilu) + opcjonalne dociążenie
export const EXERCISE_LIBRARY = GOTOWE.map(([name, group, equipment, kind]) => ({ name, group, equipment, kind, bodyweight: isBodyweightKind(kind) }));

export const fromLibrary = (name: string) => EXERCISE_LIBRARY.find((l) => l.name.toLowerCase() === name.trim().toLowerCase());

// Gotowe jest ćwiczenie o nazwie i pomiarze z biblioteki. Własne, którego nazwa trafiła do niej później („Deska” z ciężarem),
// zostaje „moje”. Masa ciała z obciążeniem pasuje: tak liczą się starsze wiersze bez pomiaru i przełącznik „Z masą ciała”.
export function isLibrary(e: { name: string; kind: string | null; bodyweight: boolean }): boolean {
  const gotowe = fromLibrary(e.name);
  const kind = kindOf(e);
  return gotowe !== undefined && (kind === gotowe.kind || (kind === "wbw" && (gotowe.kind === "wr" || gotowe.kind === "bw")));
}

// Partia z bazy („triceps”, „pośladki”…) → lista z makiety
function partia(group: string | null): string {
  const g = (group ?? "").toLowerCase();
  return g === "pośladki" ? "Nogi" : (PARTIE.find((p) => p.toLowerCase() === g) ?? "Inne");
}

export type CatalogItem = {
  // null = gotowe ćwiczenie, którego użytkownik nie ma jeszcze w tabeli
  id: string | null;
  name: string;
  group: string;
  // "" = bez sprzętu
  equipment: string;
  kind: ExerciseKind;
  own: boolean;
  hidden: boolean;
  restS: number | null;
  note: string;
};

// Ćwiczenia użytkownika i reszta biblioteki, alfabetycznie. Ukryte też: z wyboru usuwa je ekran.
export function exerciseCatalog(rows: ExerciseRow[]): CatalogItem[] {
  const sa = new Set(rows.map((e) => e.name.toLowerCase()));
  return [
    ...rows.map((e): CatalogItem => {
      const gotowe = fromLibrary(e.name);
      return {
        id: e.id,
        name: e.name,
        group: partia(e.muscle_group ?? gotowe?.group ?? null),
        equipment: SPRZET.find((s) => s === e.equipment) ?? gotowe?.equipment ?? "",
        kind: kindOf(e),
        own: !isLibrary(e),
        hidden: e.hidden,
        restS: e.rest_s,
        note: e.note ?? "",
      };
    }),
    ...EXERCISE_LIBRARY.filter((l) => !sa.has(l.name.toLowerCase())).map(
      (l): CatalogItem => ({ id: null, name: l.name, group: l.group, equipment: l.equipment, kind: l.kind, own: false, hidden: false, restS: null, note: "" }),
    ),
  ].sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

// „Klatka · sztanga · moje” pod nazwą na listach wyboru
export const catalogMeta = (p: CatalogItem) => [p.group, p.equipment.toLowerCase(), p.own && "moje"].filter(Boolean).join(" · ");
