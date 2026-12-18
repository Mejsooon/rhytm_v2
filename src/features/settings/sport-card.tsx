"use client";

import * as React from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { INPUT } from "@/features/sport/sport-dialog";
import { plPlural } from "@/features/sport/model";
import type { TrackedSports } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { saveGoals, saveTrackedSports } from "./actions";
import { useAutosave } from "./autosave";
import { Row, RowError, RowIcon, Section, Step, Toggle } from "./section";

const km = (n: number) => `${String(n).replace(".", ",")} km`;
const sessions = (n: number) => plPlural(n, "sesja", "sesje", "sesji");

// "Twój sport": the "Ten tydzień" tiles on /dzis and the filter in the sport module depend on it. The running goal is
// kilometers from the profile, the goal of other sports is sessions per week, and the gym counts toward "Treningi w
// tygodniu" of the goals card.
export function SportCard({
  saved,
  run,
  kinds,
}: {
  saved: TrackedSports;
  run: { kmOn: boolean; km: number };
  kinds: { name: string; color: string }[];
}) {
  const sport = useAutosave<{ sports: TrackedSports }>({ sports: saved }, (p) => (p.sports ? saveTrackedSports(p.sports) : Promise.resolve({ ok: true as const })));
  const runGoal = useAutosave(run, (p) =>
    saveGoals({ ...(p.kmOn !== undefined && { km_goal_on: p.kmOn }), ...(p.km !== undefined && { weekly_km_goal: p.km }) }),
  );
  const [draft, setDraft] = React.useState("");
  const [lastSportError, setLastSportError] = React.useState(false);
  const { sports } = sport.value;

  const kindByName = new Map(kinds.map((k) => [k.name.toLowerCase(), k]));
  const rows = [
    { key: "run", name: "Bieganie", short: "BG", color: "#3f7350" },
    { key: "gym", name: "Siłownia", short: "SI", color: "#2643a8" },
    ...Object.keys(sports)
      .filter((k) => k !== "run" && k !== "gym")
      .map((k) => {
        const name = kindByName.get(k)?.name ?? k.charAt(0).toLocaleUpperCase("pl") + k.slice(1);
        return { key: k, name, short: name.slice(0, 2).toLocaleUpperCase("pl"), color: kindByName.get(k)?.color ?? "#3f3f46" };
      }),
  ];
  const toAdd = kinds.filter((k) => !(k.name.toLowerCase() in sports));
  const enabledCount = rows.filter((row) => sports[row.key]?.on).length;

  function update(key: string, patch: Partial<TrackedSports[string]>) {
    const next = { ...sports, [key]: { ...(sports[key] ?? { on: true, goal: null }), ...patch } };
    // Without any sport /dzis and the sport module would have nothing to show
    const none = !Object.values(next).some((s) => s.on);
    setLastSportError(none);
    if (!none) sport.set({ sports: next });
  }

  function addCustom() {
    const name = draft.trim().slice(0, 40).toLowerCase();
    setDraft("");
    if (name) update(name, { on: true });
  }

  return (
    <Section
      testId="sport-card"
      nr="04"
      title="Twój sport"
      description="Zaznacz, co trenujesz. Od tego zależą kafelki „Ten tydzień” na ekranie Dziś i filtr w Sporcie."
      meta={`${enabledCount} z ${rows.length} wł.`}
    >
      {rows.map((row) => {
        const { on = false, goal = null } = sports[row.key] ?? {};
        const note = !on
          ? "wyłączony, nie liczy się do celów"
          : row.key === "gym"
            ? "liczy się do celu „Treningi w tygodniu”"
            : row.key === "run"
              ? runGoal.value.kmOn
                ? `cel ${km(runGoal.value.km)} w tygodniu`
                : "bez celu kilometrów"
              : goal === null
                ? "bez celu w tygodniu"
                : `cel ${sessions(goal)} w tygodniu`;
        return (
          <Row
            key={row.key}
            label={row.name}
            title={row.name}
            description={note}
            icon={
              <RowIcon color={row.color} background={`color-mix(in srgb, ${row.color} 10%, white)`}>
                {row.short}
              </RowIcon>
            }
          >
            {on && row.key === "run" && (
              <Step
                label="Kilometry biegu w tygodniu"
                value={runGoal.value.kmOn ? km(runGoal.value.km) : "bez celu"}
                decDisabled={!runGoal.value.kmOn}
                incDisabled={runGoal.value.kmOn && runGoal.value.km >= 300}
                onDec={() => runGoal.set(runGoal.value.km <= 1 ? { kmOn: false } : { km: Math.max(1, Math.ceil(runGoal.value.km) - 1) })}
                onInc={() => runGoal.set(runGoal.value.kmOn ? { km: Math.min(300, Math.floor(runGoal.value.km) + 1) } : { kmOn: true })}
              />
            )}
            {on && row.key !== "run" && row.key !== "gym" && (
              <Step
                label={`Cel w tygodniu: ${row.name}`}
                value={goal === null ? "bez celu" : sessions(goal)}
                decDisabled={goal === null}
                incDisabled={goal === 14}
                onDec={() => update(row.key, { goal: goal === null || goal <= 1 ? null : goal - 1 })}
                onInc={() => update(row.key, { goal: (goal ?? 0) + 1 })}
              />
            )}
            <Toggle label={row.name} checked={on} onChange={(v) => update(row.key, { on: v })} />
          </Row>
        );
      })}
      <RowError>{lastSportError ? "Zostaw co najmniej jeden sport." : sport.error || runGoal.error}</RowError>
      <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-b-[12px] border-t border-black/[.07] bg-[#fafafa] px-6 py-2.5">
        <span className="kk mr-1">Dodaj sport</span>
        {toAdd.map((k) => (
          <Button key={k.name} type="button" variant="outline" className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-[13px] has-[>svg]:px-2.5" onClick={() => update(k.name.toLowerCase(), { on: true })}>
            <Plus aria-hidden="true" className="size-3.5" />
            {k.name}
          </Button>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <Input
            aria-label="Nazwa własnego sportu"
            placeholder="Inny, np. żagle"
            maxLength={40}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className={cn(INPUT, "h-[30px] w-[150px] font-sans text-[13px]")}
          />
          {draft.trim() && (
            <Button type="submit" variant="outline" className="h-[30px] border-black/10 bg-white px-2.5 text-[13px]">
              Dodaj
            </Button>
          )}
        </form>
      </div>
    </Section>
  );
}
