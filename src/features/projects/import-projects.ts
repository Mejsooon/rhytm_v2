// Jednorazowe przejęcie projektów z dawnej tabeli (strona z szablonu Projekty). Każda wartość jest czyszczona osobno:
// zła daje pustą, żeby jeden wiersz nie zablokował reszty.
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldType, type PageField } from "@/features/pages/fields";
import { PROJECT_COLORS, type ProjectStatus } from "./model";

// Klucze = kolumny projects, zamiast area_id nazwa obszaru; resztę uzupełnia ensure_projects
export type NewProject = {
  title: string;
  area: string;
  status: ProjectStatus;
  due_on: IsoDate | null;
  resumed_on: IsoDate | null;
  repo: string;
  color: number;
  source_row_id: string;
  created_at: string;
  deleted_at: string | null;
};

const STATUSY = new Map<string, ProjectStatus>([
  ["W toku", "wip"],
  ["Do zrobienia", "plan"],
  ["Wstrzymane", "hold"],
  ["Zrobione", "done"],
]);
// Te obszary zakłada ensure_projects
const NA_START = ["studia", "własne", "klient", "praca"];

export function projectsFromTable(
  fields: PageField[],
  rows: { id: string; values: Record<string, unknown>; createdAt: string; deletedAt: string | null }[],
  pageDeletedAt: string | null,
  today: IsoDate,
): { areas: string[]; projects: NewProject[] } {
  const poNazwie = (name: string, type: FieldType) => fields.find((f) => !f.isTitle && f.type === type && f.name.trim() === name);
  const jedyne = (type: FieldType) => {
    const pola = fields.filter((f) => f.type === type);
    return pola.length === 1 ? pola[0] : undefined;
  };
  const tytul = fields.find((f) => f.isTitle);
  const status = poNazwie("Status", "status") ?? jedyne("status");
  const obszar = poNazwie("Obszar", "select") ?? jedyne("select");
  const termin = poNazwie("Termin", "date") ?? jedyne("date");
  const repo = poNazwie("Repo", "url") ?? jedyne("url");

  const projects = rows.map((r, i): NewProject => {
    const wartosc = (f: PageField | undefined) => (f ? normalizeValue(f, r.values[f.id]) : null);
    const tekst = (f: PageField | undefined) => String(wartosc(f) ?? "").trim();
    const opcja = (f: PageField | undefined) => f?.config.options?.find((o) => o.id === wartosc(f))?.label.trim() ?? "";
    // Do 30 znaków liczonych jak w bazie (całe znaki, nie połówki emoji)
    const area = [...opcja(obszar)].slice(0, 30).join("").trim() || "Własne";
    const stan = STATUSY.get(opcja(status)) ?? "plan";
    return {
      title: tekst(tytul) || "Bez tytułu",
      area: area.toLowerCase() === "wszystkie" ? "Wszystkie (obszar)" : area,
      status: stan,
      due_on: wartosc(termin) as IsoDate | null,
      // Przez pierwszy tydzień po przejęciu kondycja to „Za wcześnie”
      resumed_on: stan === "wip" ? today : null,
      repo: tekst(repo),
      color: i % PROJECT_COLORS.length,
      source_row_id: r.id,
      created_at: r.createdAt,
      deleted_at: r.deletedAt ?? pageDeletedAt,
    };
  });

  // Użyte obszary spoza startowych, bez powtórzeń różniących się tylko wielkością liter
  const areas = new Map<string, string>();
  for (const { area } of projects) {
    const klucz = area.toLowerCase();
    if (!NA_START.includes(klucz) && !areas.has(klucz)) areas.set(klucz, area);
  }
  return { areas: [...areas.values()], projects };
}
