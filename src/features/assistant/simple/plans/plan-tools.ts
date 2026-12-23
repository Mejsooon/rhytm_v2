// The tools that draft a week and four weeks of training, and the question before them
import { tool } from "ai";

import type { IsoDate } from "@/components/controls/calendar-math";
import { NO_PICKS } from "../../changes/menu";
import { fitsInRow, fromPlan, TRAINING_DAYS, type PlanForm } from "../../changes/plan";
import { SOURCES, type ChangeModule } from "../../sources";
import type { SimpleDeps } from "../tools";
import { datesFrom } from "./plan-limit";
import { questionSchema } from "./question";
import { buildTraining, trainingSchema } from "./training";
import { buildWeek, weekSchema, type Built } from "./week";

export const TOO_BIG = "Plan jest za duży, żeby go zapisać. Podziel go albo skróć.";
const problemsText = (problems: string[]) => `Planu jeszcze nie ma.\n${problems.join("\n")}`;
const NO_TEMPLATES = problemsText(["Ta osoba nie ma żadnego szablonu siłowni. Powiedz to i zaproponuj szablony w tekście. Nie twórz ich, dopóki się nie zgodzi."]);
const offText = (module: ChangeModule) => `Zmiany w module ${SOURCES[module].short} są wyłączone w Ustawieniach asystenta.`;

// seen: the numbers that the model has been shown
export function planTools(deps: SimpleDeps, seen: ReadonlySet<string>) {
  const unread = (numbers: (string | null | undefined)[], module: ChangeModule) => {
    const unknown = [...new Set(numbers.filter((n): n is string => Boolean(n) && !seen.has(n!)))];
    return unknown.length > 0 ? problemsText([`Nieznane numery: ${unknown.join(", ")}. Najpierw przeczytaj moduł ${module} przez read i użyj numerów z wyniku.`]) : null;
  };
  const show = async (built: Built<PlanForm>): Promise<string> => {
    if ("problems" in built) return problemsText(built.problems);
    if (!fitsInRow(built.form)) return problemsText([TOO_BIG]);
    return `${await deps.apply({ ...fromPlan(built.form, NO_PICKS), needsClick: true, plan: built.form })}\n${built.text}`;
  };
  return {
    plan_week: tool({
      description: "Układa od 1 do 7 dni nowych bloków i pokazuje je na karcie do zapisania. Najpierw przeczytaj kalendarz i projekty. Numer projektu, np. Q1, jest w wyniku read modułu projects. Przy 7 dniach zostaw co najmniej jeden bez nowych bloków. Stałe bloki zostają, jak są. Za każdym razem podaj cały plan: nowy zastępuje poprzedni. Aplikacja sprawdza kolizje i sama szuka drugich terminów.",
      inputSchema: weekSchema,
      execute: async (input) => {
        if (!deps.changeModules.includes("calendar")) return offText("calendar");
        const refusal = (await deps.planRefusal({ kind: "week", dates: datesFrom(input.from as IsoDate, input.days) })) ?? unread(input.blocks.map((b) => b.project), "projects");
        return refusal ?? show(buildWeek(input, await deps.targets(), deps.lastWeek));
      },
    }),
    plan_training: tool({
      description: "Układa cztery tygodnie biegania albo siłowni i pokazuje je na karcie do zapisania. Najpierw przeczytaj sport i kalendarz. Siłownia tylko z szablonów tej osoby: numer szablonu, np. G1, jest w wyniku read modułu sport. Gdy nie ma żadnego szablonu, nie twórz ich sam przez act: zaproponuj je w tekście i poczekaj na zgodę. Tygodnie biegania rosną najwyżej o 10%, a czwarty jest lżejszy. Za każdym razem podaj cały plan: nowy zastępuje poprzedni. Aplikacja sprawdza kolizje i obciążenie, a ciężary liczy sama.",
      inputSchema: trainingSchema,
      execute: async (input) => {
        const sport = deps.changeModules.includes("sport") ? await deps.sport() : null;
        if (!sport) return offText("sport");
        // With pain there is no plan at all, so neither the limit nor the numbers matter
        const refusal = input.pain !== "none" ? null : ((await deps.planRefusal({ kind: input.sport, dates: datesFrom(input.from as IsoDate, TRAINING_DAYS) })) ?? (input.sport === "gym" && sport.templates.length === 0 ? NO_TEMPLATES : null) ?? unread(input.weeks.flatMap((w) => w.workouts.map((x) => x.template)), "sport"));
        return refusal ?? show(buildTraining(input, sport, await deps.targets()));
      },
    }),
    ask: tool({
      description: "Pokazuje pod odpowiedzią jedno pytanie z przyciskami przed ułożeniem planu. Kliknięcie wysyła odpowiedź jako następną wiadomość, a ta osoba może też napisać własną.",
      inputSchema: questionSchema,
      execute: async (question) =>
        deps.ask(question) ? "Pytanie jest pod odpowiedzią. Zakończ krótkim tekstem, nic więcej nie rób." : "Pytania nie ma, bo pod tą odpowiedzią jest już karta zmiany. Zapytaj w tekście.",
    }),
  };
}
