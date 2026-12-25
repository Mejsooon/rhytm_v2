import type { PhonePage } from "@/features/phone/contract";
import { rowsForm, rowsLabel } from "@/features/pages/rows-label";
import { foldText } from "@/features/pages/table-model";

export const NEW_PAGE = "Nowa strona";
export const nameOf = ({ title }: { title: string }) => title.trim() || NEW_PAGE;

export const pageNote = ({ databases, rows, tasks, text }: PhonePage) => (databases ? `baza danych, ${rowsLabel(rows)}` : tasks ? `do zrobienia: ${tasks}` : text.trim() ? "notatka" : "pusta strona");

// The search also finds subpages, texts and names of rows
export function foundPages(pages: PhonePage[], query: string): PhonePage[] {
  const wanted = foldText(query.trim());
  return wanted ? pages.filter(({ title, text, names }) => foldText([title, text, ...names].join(" ")).includes(wanted)) : pages.filter(({ isTop }) => isTop);
}

// All top pages in the new order; null: it is already at the end of its part of the list
export function movedPages(pages: PhonePage[], id: string, by: -1 | 1): string[] | null {
  const top = pages.filter(({ isTop }) => isTop);
  const page = top.find((one) => one.id === id);
  if (!page) return null;
  const part = top.filter(({ favorite }) => favorite === page.favorite);
  const other = part[part.indexOf(page) + by];
  if (!other) return null;
  return top.map((one) => (one === page ? other.id : one === other ? id : one.id));
}

export function deleteText({ rows, hasSubpages, hasCalendar }: { rows: number; hasSubpages: boolean; hasCalendar: boolean }): string {
  const what = rows ? `${rowsLabel(rows)} ${{ one: "trafi", few: "trafią", many: "trafi" }[rowsForm(rows)]}` : "Strona trafi";
  return `${what} do Kosza na 30 dni.${hasSubpages ? " Podstrony też." : ""}${hasCalendar ? " Daty z tej strony znikną z kalendarza." : ""}`;
}
