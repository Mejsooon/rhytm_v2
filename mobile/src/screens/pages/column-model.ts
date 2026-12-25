import { type ColumnDraft, draftErrors, type PageField, type PageFieldType } from "@/features/pages/page-model";

const TYPE_HINTS: Partial<Record<PageFieldType, string>> = {
  url: "Otworzysz go jednym dotknięciem.",
  select: "Tablica może grupować po tej kolumnie.",
  status: "Tablica może grupować po tej kolumnie.",
  checkbox: "Pole do odhaczania.",
  rating: "Pięć kwadratów, dotknięcie ustawia ocenę.",
};
export const typeHint = (type: PageFieldType): string => TYPE_HINTS[type] ?? "";

export const hasOptions = (type: PageFieldType) => type === "select" || type === "status";

// Options left without a name are not saved
export const cleanDraft = (draft: ColumnDraft): ColumnDraft => (hasOptions(draft.type) ? { ...draft, options: draft.options.filter(({ label }) => label.trim() !== "") } : draft);

// What is missing, said on the button; "" when the draft can be saved
export function columnProblem(draft: ColumnDraft, fields: PageField[], fieldId: string | null): string {
  if (!draft.name.trim()) return "Wpisz nazwę kolumny";
  const clean = cleanDraft(draft);
  const { name, options, max } = draftErrors(clean, fields, fieldId);
  if (name) return "Taka kolumna już jest";
  if (options && !clean.options.length) return "Dodaj choć jedną opcję";
  if (options) return clean.options.length > new Set(clean.options.map(({ label }) => label.trim().toLowerCase())).size ? "Dwie opcje są takie same" : options.replace(/\.$/, "");
  return max ? "Pełne musi być większe od zera" : "";
}
