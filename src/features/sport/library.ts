// A built-in exercise comes from EXERCISE_LIBRARY, every other exercise of the user is custom
import { isBodyweightKind, kindOf, type ExerciseKind, type ExerciseRow } from "./model";

export const MUSCLE_GROUPS = ["Klatka", "Plecy", "Barki", "Biceps", "Triceps", "Nogi", "Brzuch", "Inne"] as const;
export const EQUIPMENT = ["Sztanga", "Hantle", "Kettlebell", "Wyciąg", "Maszyna", "Masa ciała", "Guma"] as const;

// [name, muscle group, equipment, measurement]; the order is the one on the list in the template editor
const BUILT_IN: [string, (typeof MUSCLE_GROUPS)[number], (typeof EQUIPMENT)[number], ExerciseKind][] = [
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
  // Outside the mockup: users have them in templates and workouts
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

// With bodyweight, kg in a workout is the profile weight + optional added weight
export const EXERCISE_LIBRARY = BUILT_IN.map(([name, group, equipment, kind]) => ({ name, group, equipment, kind, bodyweight: isBodyweightKind(kind) }));

export const fromLibrary = (name: string) => EXERCISE_LIBRARY.find((l) => l.name.toLowerCase() === name.trim().toLowerCase());

// A built-in exercise has the name and measurement from the library. A custom one whose name was added there later
// ("Deska" with a weight) stays custom. Weighted bodyweight matches: this is how older rows without a measurement and
// the bodyweight switch count.
export function isLibrary(e: { name: string; kind: string | null; bodyweight: boolean }): boolean {
  const builtIn = fromLibrary(e.name);
  const kind = kindOf(e);
  return builtIn !== undefined && (kind === builtIn.kind || (kind === "wbw" && (builtIn.kind === "wr" || builtIn.kind === "bw")));
}

// Muscle group from the database ("triceps", "pośladki") → list from the mockup
function muscleGroup(group: string | null): string {
  const g = (group ?? "").toLowerCase();
  return g === "pośladki" ? "Nogi" : (MUSCLE_GROUPS.find((p) => p.toLowerCase() === g) ?? "Inne");
}

export type CatalogItem = {
  // null = a built-in exercise the user does not have in the table yet
  id: string | null;
  name: string;
  group: string;
  // "" = no equipment
  equipment: string;
  kind: ExerciseKind;
  own: boolean;
  hidden: boolean;
  restS: number | null;
  note: string;
};

// Alphabetical. Includes hidden ones: the screen leaves them out of the choice.
export function exerciseCatalog(rows: ExerciseRow[]): CatalogItem[] {
  const sa = new Set(rows.map((e) => e.name.toLowerCase()));
  return [
    ...rows.map((e): CatalogItem => {
      const builtIn = fromLibrary(e.name);
      return {
        id: e.id,
        name: e.name,
        group: muscleGroup(e.muscle_group ?? builtIn?.group ?? null),
        equipment: EQUIPMENT.find((s) => s === e.equipment) ?? builtIn?.equipment ?? "",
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

export const catalogMeta = (p: CatalogItem) => [p.group, p.equipment.toLowerCase(), p.own && "moje"].filter(Boolean).join(" · ");
