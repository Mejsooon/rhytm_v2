// Opens the assistant, also with the thing on the screen that the question is about
import { useRouter } from "expo-router";

import { suggestionsFor } from "@/features/assistant/ask/suggestions";
import type { SourceKey } from "@/features/assistant/sources";
import type { AskAbout } from "@/features/assistant/store-question";

import { afterSheets } from "~/components/open-sheets";

export type AskKind = "today" | "block" | "habit" | "project";
export type AskPlace = AskAbout & { kind: AskKind };

const TODAY = ["Przesuń naukę na jutro", "Co mogę dziś odpuścić?", "Ułóż mi następny tydzień"];
const BLOCK = ["Znajdź mu lepszą porę", "Co, jeśli go odpuszczę?"];
const GENERAL = ["Czy śpię lepiej, kiedy biegam rano?", "Ułóż mi następny tydzień", "Przesuń czwartkowy bieg na jutro na 7:30"];
// Without sleep and sport
const NARROW = ["Przesuń naukę na jutro", "Znajdź lepszą porę na naukę", "Ułóż mi następny tydzień"];

export function suggestionsOf(kind: AskKind | undefined, sources: readonly SourceKey[]): readonly string[] {
  if (kind === "today") return TODAY;
  if (kind === "block") return BLOCK;
  if (kind === "habit" || kind === "project") return suggestionsFor(kind);
  return sources.includes("sleep") && sources.includes("sport") ? GENERAL : NARROW;
}

const LABEL_CHARS = 48;
export function useAskAssistant() {
  const router = useRouter();
  return ({ kind, label, ...about }: AskPlace) =>
    afterSheets(() => router.navigate({ pathname: "/asystent", params: { kind, about: JSON.stringify({ ...about, label: label.length > LABEL_CHARS ? `${label.slice(0, LABEL_CHARS - 1).trimEnd()}…` : label } satisfies AskAbout) } }));
}
