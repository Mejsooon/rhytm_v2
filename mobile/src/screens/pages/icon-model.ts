import emojiFile from "@/features/pages/emoji-pl.json";
import { ICON_KEYWORDS, normalizeQuery, searchIcons } from "@/features/pages/icon-keywords";

export type IconKind = "lucide" | "emoji";
export type IconGroup = { title: string; ids: string[] };
export const IN_ROW = 7;
export type IconLine = { key: string; title: string } | { key: string; ids: string[] };

const LABELS: Record<IconKind, Map<string, string>> = {
  lucide: new Map(ICON_KEYWORDS.map(([name, words]) => [name, words.split(" ")[0]])),
  emoji: new Map(emojiFile.groups.flatMap(({ emoji }) => emoji.map(([id, label]) => [id, label] as const))),
};
export const labelOf = (kind: IconKind, id: string): string => LABELS[kind].get(id) ?? id;

let words: Map<string, string> | null = null;
const emojiWords = () => (words ??= new Map(emojiFile.groups.flatMap(({ emoji }) => emoji.map(([id, label, more]) => [id, normalizeQuery(`${label} ${more}`)] as const))));

export function iconGroups(kind: IconKind, query: string, recent: string[]): IconGroup[] {
  const needle = normalizeQuery(query);
  const all: IconGroup[] =
    kind === "lucide"
      ? [{ title: needle ? "Wyniki" : "Wszystkie", ids: searchIcons(query, []) }]
      : emojiFile.groups.map(({ name, emoji }) => ({ title: name, ids: emoji.map(([id]) => id).filter((id) => !needle || emojiWords().get(id)!.includes(needle)) }));
  return [...(needle ? [] : [{ title: "Ostatnie", ids: recent }]), ...all].filter(({ ids }) => ids.length > 0);
}

// Titles and rows of icons, for a list that draws only what is on the screen
export const linesOfIcons = (groups: IconGroup[]): IconLine[] =>
  groups.flatMap(({ title, ids }) => [
    { key: title, title },
    ...Array.from({ length: Math.ceil(ids.length / IN_ROW) }, (_, i) => ({ key: `${title} ${i}`, ids: ids.slice(i * IN_ROW, (i + 1) * IN_ROW) })),
  ]);
