"use client";

import * as React from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { POLE } from "@/features/sport/sport-dialog";
import { plPlural } from "@/features/sport/model";
import type { TrackedSports } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { saveGoals, saveTrackedSports } from "./actions";
import { useAutosave } from "./autosave";
import { Row, RowError, RowIcon, Section, Step, Toggle } from "./section";

const km = (n: number) => `${String(n).replace(".", ",")} km`;
const sesje = (n: number) => plPlural(n, "sesja", "sesje", "sesji");

// „Twój sport”: od niego zależą kafelki „Ten tydzień” na Dziś i filtr w Sporcie. Cel biegu to kilometry z profilu, cel innych
// sportów to sesje w tygodniu, a siłownia liczy się do „Treningi w tygodniu” z karty Cele.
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
  const bieg = useAutosave(run, (p) =>
    saveGoals({ ...(p.kmOn !== undefined && { km_goal_on: p.kmOn }), ...(p.km !== undefined && { weekly_km_goal: p.km }) }),
  );
  const [szkic, setSzkic] = React.useState("");
  const [ostatni, setOstatni] = React.useState(false);
  const { sports } = sport.value;

  const rodzaje = new Map(kinds.map((k) => [k.name.toLowerCase(), k]));
  const wiersze = [
    { klucz: "run", nazwa: "Bieganie", skrot: "BG", kolor: "#3f7350" },
    { klucz: "gym", nazwa: "Siłownia", skrot: "SI", kolor: "#2643a8" },
    ...Object.keys(sports)
      .filter((k) => k !== "run" && k !== "gym")
      .map((k) => {
        const nazwa = rodzaje.get(k)?.name ?? k.charAt(0).toLocaleUpperCase("pl") + k.slice(1);
        return { klucz: k, nazwa, skrot: nazwa.slice(0, 2).toLocaleUpperCase("pl"), kolor: rodzaje.get(k)?.color ?? "#3f3f46" };
      }),
  ];
  const doDodania = kinds.filter((k) => !(k.name.toLowerCase() in sports));
  const wlaczone = wiersze.filter((w) => sports[w.klucz]?.on).length;

  function ustaw(klucz: string, zmiana: Partial<TrackedSports[string]>) {
    const nowe = { ...sports, [klucz]: { ...(sports[klucz] ?? { on: true, goal: null }), ...zmiana } };
    // Bez żadnego sportu Dziś i Sport nie miałyby czego pokazać
    const brak = !Object.values(nowe).some((s) => s.on);
    setOstatni(brak);
    if (!brak) sport.set({ sports: nowe });
  }

  function dodajWlasny() {
    const nazwa = szkic.trim().slice(0, 40).toLowerCase();
    setSzkic("");
    if (nazwa) ustaw(nazwa, { on: true });
  }

  return (
    <Section
      testId="karta-sport"
      nr="04"
      title="Twój sport"
      description="Zaznacz, co trenujesz. Od tego zależą kafelki „Ten tydzień” na ekranie Dziś i filtr w Sporcie."
      meta={`${wlaczone} z ${wiersze.length} wł.`}
    >
      {wiersze.map((w) => {
        const { on = false, goal = null } = sports[w.klucz] ?? {};
        const opis = !on
          ? "wyłączony, nie liczy się do celów"
          : w.klucz === "gym"
            ? "liczy się do celu „Treningi w tygodniu”"
            : w.klucz === "run"
              ? bieg.value.kmOn
                ? `cel ${km(bieg.value.km)} w tygodniu`
                : "bez celu kilometrów"
              : goal === null
                ? "bez celu w tygodniu"
                : `cel ${sesje(goal)} w tygodniu`;
        return (
          <Row
            key={w.klucz}
            label={w.nazwa}
            title={w.nazwa}
            description={opis}
            icon={
              <RowIcon color={w.kolor} background={`color-mix(in srgb, ${w.kolor} 10%, white)`}>
                {w.skrot}
              </RowIcon>
            }
          >
            {on && w.klucz === "run" && (
              <Step
                label="Kilometry biegu w tygodniu"
                value={bieg.value.kmOn ? km(bieg.value.km) : "bez celu"}
                decDisabled={!bieg.value.kmOn}
                incDisabled={bieg.value.kmOn && bieg.value.km >= 300}
                onDec={() => bieg.set(bieg.value.km <= 1 ? { kmOn: false } : { km: Math.max(1, Math.ceil(bieg.value.km) - 1) })}
                onInc={() => bieg.set(bieg.value.kmOn ? { km: Math.min(300, Math.floor(bieg.value.km) + 1) } : { kmOn: true })}
              />
            )}
            {on && w.klucz !== "run" && w.klucz !== "gym" && (
              <Step
                label={`Cel w tygodniu: ${w.nazwa}`}
                value={goal === null ? "bez celu" : sesje(goal)}
                decDisabled={goal === null}
                incDisabled={goal === 14}
                onDec={() => ustaw(w.klucz, { goal: goal === null || goal <= 1 ? null : goal - 1 })}
                onInc={() => ustaw(w.klucz, { goal: (goal ?? 0) + 1 })}
              />
            )}
            <Toggle label={w.nazwa} checked={on} onChange={(v) => ustaw(w.klucz, { on: v })} />
          </Row>
        );
      })}
      <RowError>{ostatni ? "Zostaw co najmniej jeden sport." : sport.error || bieg.error}</RowError>
      <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-b-[12px] border-t border-black/[.07] bg-[#fafafa] px-6 py-2.5">
        <span className="kk mr-1">Dodaj sport</span>
        {doDodania.map((k) => (
          <Button key={k.name} type="button" variant="outline" className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-[13px] has-[>svg]:px-2.5" onClick={() => ustaw(k.name.toLowerCase(), { on: true })}>
            <Plus aria-hidden="true" className="size-3.5" />
            {k.name}
          </Button>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            dodajWlasny();
          }}
        >
          <Input
            aria-label="Nazwa własnego sportu"
            placeholder="Inny, np. żagle"
            maxLength={40}
            value={szkic}
            onChange={(e) => setSzkic(e.target.value)}
            className={cn(POLE, "h-[30px] w-[150px] font-sans text-[13px]")}
          />
          {szkic.trim() && (
            <Button type="submit" variant="outline" className="h-[30px] border-black/10 bg-white px-2.5 text-[13px]">
              Dodaj
            </Button>
          )}
        </form>
      </div>
    </Section>
  );
}
