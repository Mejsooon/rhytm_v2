import { useState } from "react";
import { View } from "react-native";

import { repeatsText } from "@/features/calendar/recurrence-text";
import type { BlockPatch, Scope } from "@/features/calendar/scope";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import type { SheetParts } from "~/components/sheet";
import { type Clock, dayText } from "~/screens/today/words";

import { Footnote } from "./block-sheet";
import { changesText, type Draft, limitsOf, type Original, SCOPES } from "./form-model";
import type { LoadedCalendar } from "./model";

// `draft`: the form that asked, which comes back when the question is closed
export type Question = { intent: "delete" | "move" | "edit"; original: Original; patch: BlockPatch; tasks: string[] | null; draft?: Draft };

const VERB = { delete: "Usuń", move: "Przenieś", edit: "Zapisz" };
const NAME: Record<Scope, string> = { this: "tylko ten", following: "ten i następne", all: "wszystkie" };

type Props = { question: Question; data: Pick<LoadedCalendar, "categories">; today: string; clock: Clock; onPick: (scope: Scope) => void };

export function scopeParts(id: number, { question, data, today, clock, onPick }: Props): SheetParts {
  const { intent, original, patch, draft } = question;
  const { occurrence } = original;
  const changes = changesText(original, patch, { category: data.categories.find((category) => category.id === patch.categoryId)?.name, project: draft?.project?.title }, today, clock);
  return {
    title: intent === "delete" ? "Które bloki usunąć?" : "Które bloki zmienić?",
    subtitle: `„${occurrence.title}” powtarza się ${occurrence.recurrence ? repeatsText(occurrence.recurrence) : "co tydzień"}${changes && `: ${changes}`}.`,
    body: <ScopeBody key={id} question={question} today={today} onPick={onPick} />,
  };
}

function ScopeBody({ question: { intent, original, patch }, today, onPick }: Pick<Props, "question" | "today" | "onPick">) {
  const limits = intent === "delete" ? {} : limitsOf(original, patch);
  const [scope, setScope] = useState(() => SCOPES.find((option) => !limits[option]));
  const { date } = original.occurrence;
  const details: Record<Scope, string> = { this: dayText(date, today), following: `od ${dm(date)}`, all: "także wcześniejsze" };
  const notes = [
    ...new Set(Object.values(limits)),
    intent === "delete" ? "Zadania z usuniętych wystąpień zostaną usunięte razem z nimi." : scope !== "this" && scope !== undefined && "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte.",
    "project" in patch && (patch.project ? "„Wszystkie” dolicza do projektu także minione, zrobione bloki." : "„Wszystkie” odejmuje od projektu także minione bloki."),
  ].filter((note) => typeof note === "string");
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Których wystąpień dotyczy">
        <CardList>
          {SCOPES.map((option) => {
            const isOff = limits[option] !== undefined;
            return (
              <Row
                key={option}
                title={{ this: "Tylko ten", following: "Ten i następne", all: "Wszystkie" }[option]}
                detail={details[option]}
                accessibilityRole="radio"
                accessibilityState={{ checked: scope === option, disabled: isOff }}
                disabled={isOff}
                onPress={() => setScope(option)}
                trailing={<RadioMark isOn={scope === option} />}
              />
            );
          })}
        </CardList>
      </View>
      {notes.map((note) => (
        <Footnote key={note}>{note}</Footnote>
      ))}
      <Button label={`${VERB[intent]}${scope ? ` ${NAME[scope]}` : ""}`} disabled={!scope} isDanger={intent === "delete"} onPress={() => scope && onPick(scope)} />
    </>
  );
}
