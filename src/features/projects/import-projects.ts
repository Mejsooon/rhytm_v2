// A one-time import of projects from the old table (a page from the Projects template). Every value is cleaned
// separately: a bad one becomes empty, so that one row does not block the rest.
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldType, type PageField } from "@/features/pages/fields";
import { PROJECT_COLORS, type ProjectStatus } from "./model";

// Keys = columns of projects, with the area name instead of area_id; ensure_projects fills in the rest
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

const STATUSES = new Map<string, ProjectStatus>([
  ["W toku", "wip"],
  ["Do zrobienia", "plan"],
  ["Wstrzymane", "hold"],
  ["Zrobione", "done"],
]);
// ensure_projects creates these areas
const INITIAL_AREAS = ["studia", "własne", "klient", "praca"];

export function projectsFromTable(
  fields: PageField[],
  rows: { id: string; values: Record<string, unknown>; createdAt: string; deletedAt: string | null }[],
  pageDeletedAt: string | null,
  today: IsoDate,
): { areas: string[]; projects: NewProject[] } {
  const byName = (name: string, type: FieldType) => fields.find((f) => !f.isTitle && f.type === type && f.name.trim() === name);
  const onlyOfType = (type: FieldType) => {
    const ofType = fields.filter((f) => f.type === type);
    return ofType.length === 1 ? ofType[0] : undefined;
  };
  const titleField = fields.find((f) => f.isTitle);
  const status = byName("Status", "status") ?? onlyOfType("status");
  const areaField = byName("Obszar", "select") ?? onlyOfType("select");
  const dueField = byName("Termin", "date") ?? onlyOfType("date");
  const repo = byName("Repo", "url") ?? onlyOfType("url");

  const projects = rows.map((r, i): NewProject => {
    const value = (f: PageField | undefined) => (f ? normalizeValue(f, r.values[f.id]) : null);
    const text = (f: PageField | undefined) => String(value(f) ?? "").trim();
    const option = (f: PageField | undefined) => f?.config.options?.find((o) => o.id === value(f))?.label.trim() ?? "";
    // Up to 30 characters counted as in the database (whole characters, not halves of an emoji)
    const area = [...option(areaField)].slice(0, 30).join("").trim() || "Własne";
    const projectStatus = STATUSES.get(option(status)) ?? "plan";
    return {
      title: text(titleField) || "Bez tytułu",
      area: area.toLowerCase() === "wszystkie" ? "Wszystkie (obszar)" : area,
      status: projectStatus,
      due_on: value(dueField) as IsoDate | null,
      // In the first week after the import the condition is "Za wcześnie"
      resumed_on: projectStatus === "wip" ? today : null,
      repo: text(repo),
      color: i % PROJECT_COLORS.length,
      source_row_id: r.id,
      created_at: r.createdAt,
      deleted_at: r.deletedAt ?? pageDeletedAt,
    };
  });

  const areas = new Map<string, string>();
  for (const { area } of projects) {
    const key = area.toLowerCase();
    if (!INITIAL_AREAS.includes(key) && !areas.has(key)) areas.set(key, area);
  }
  return { areas: [...areas.values()], projects };
}
