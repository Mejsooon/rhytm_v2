"use client";

import { saveFoodGoal } from "@/features/food/goal-actions";
import { autoMacro, GOALS, goalKcal, restCarbs, type GoalKind } from "@/features/food/goals";
import { plPlural } from "@/features/sport/model";
import { saveGoals } from "./actions";
import { useAutosave } from "./autosave";
import { hourOptions, Pick, Row, RowError, Section, Seg, Step } from "./section";

export type GoalsValues = {
  sleep: number;
  bed: string;
  // Cel treningów: przełącznik i liczba; wyłączony można mieć tylko przy włączonych kilometrach (Twój sport)
  trOn: boolean;
  tr: number;
  week: "mon" | "sun";
  // Cel nauki w godzinach na tydzień
  learn: number;
};
// Odżywianie: kcal bez treningów, cel, makro własne albo liczone z wagi i białko z tłuszczem (g) dla własnych
export type FoodGoalValues = { kcal: number; goal: GoalKind; ownMacro: boolean; protein: number; fat: number };

const CELE_ODZYWIANIA = (Object.keys(GOALS) as GoalKind[]).map((value) => ({ value, label: GOALS[value].label }));
const tysiace = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// weightKg: zapisana waga z Profilu, z niej liczą się automatyczne cele makro
export function GoalsCard({ saved, food, weightKg }: { saved: GoalsValues; food: FoodGoalValues; weightKg: number | null }) {
  const cele = useAutosave<GoalsValues>(saved, (p) =>
    saveGoals({
      ...(p.sleep !== undefined && { sleep_goal_min: p.sleep }),
      ...(p.bed !== undefined && { sleep_bedtime: p.bed }),
      ...(p.trOn !== undefined && { workouts_goal_on: p.trOn }),
      ...(p.tr !== undefined && { weekly_workouts_goal: p.tr }),
      ...(p.week !== undefined && { week_start: p.week }),
      ...(p.learn !== undefined && { learn_goal_hours: p.learn }),
    }),
  );
  // Cel odżywiania to jeden wiersz na dzień, więc zawsze idzie w całości
  const jedzenie = useAutosave<FoodGoalValues>(food, (p) => {
    const g = { ...food, ...p };
    return saveFoodGoal({ baseKcal: g.kcal, goal: g.goal, own: g.ownMacro, proteinG: g.protein, fatG: g.fat });
  });
  const { value, set } = cele;
  const j = jedzenie.value;
  const zmienJedzenie = (patch: Partial<FoodGoalValues>) => jedzenie.set({ ...j, ...patch });

  // Makro: automatyczne z wagi, własne z pól; węgle to zawsze reszta kcal
  const auto = autoMacro(j.goal, weightKg);
  const makro = j.ownMacro ? { proteinG: j.protein, fatG: j.fat } : auto;
  const kcalDnia = goalKcal({ baseKcal: j.kcal, goal: j.goal });
  const wegle = makro && restCarbs(kcalDnia, makro.proteinG, makro.fatG);
  const procent = Math.round((GOALS[j.goal].factor - 1) * 100);
  const naKg = (g: number) => (weightKg ? `${(g / weightKg).toFixed(1).replace(".", ",")} g na kg` : "");

  // „Własne” zaczyna od policzonych liczb, a powrót do automatycznych zostawia je na później
  const zmienMakro = (own: boolean) => zmienJedzenie(own && auto ? { ownMacro: true, protein: auto.proteinG, fat: auto.fatG } : { ownMacro: own });

  return (
    <Section testId="karta-cele" nr="03" title="Cele" description="Pokazywane na ekranie Dziś, w Sporcie, Nauce, Odżywianiu i przy śnie.">
      <Row title="Cel snu" description="Pierścień snu na ekranie Dziś liczy się do tej wartości">
        <Step
          label="Cel snu"
          value={`${Math.floor(value.sleep / 60)} h${value.sleep % 60 ? ` ${value.sleep % 60} min` : ""}`}
          decDisabled={value.sleep <= 300}
          incDisabled={value.sleep >= 660}
          onDec={() => set({ sleep: value.sleep - 15 })}
          onInc={() => set({ sleep: value.sleep + 15 })}
        />
      </Row>
      <Row title="Pora snu" description="O tej godzinie przypomnimy o wyciszeniu się, jeśli włączysz to w Powiadomieniach">
        <Pick label="Pora snu" mono width={120} value={value.bed} onChange={(bed) => set({ bed })} options={hourOptions(20 * 60, 27 * 60, 30, value.bed)} />
      </Row>
      <Row title="Treningi w tygodniu" description="Wszystkie zaznaczone w „Twój sport”">
        <Step
          label="Treningi w tygodniu"
          value={value.trOn ? plPlural(value.tr, "trening", "treningi", "treningów") : "bez celu"}
          decDisabled={!value.trOn || value.tr <= 1}
          incDisabled={value.trOn && value.tr >= 14}
          onDec={() => set({ tr: value.tr - 1 })}
          onInc={() => set(value.trOn ? { tr: value.tr + 1 } : { trOn: true })}
        />
      </Row>
      <Row title="Cel nauki w tygodniu" description="Wspólny dla Książek i Kursów">
        <Step
          label="Cel nauki w tygodniu"
          value={`${value.learn} h`}
          decDisabled={value.learn <= 1}
          incDisabled={value.learn >= 40}
          onDec={() => set({ learn: value.learn - 1 })}
          onInc={() => set({ learn: value.learn + 1 })}
        />
      </Row>
      <Row title="Zapotrzebowanie podstawowe" description="bez treningów, kcal z nich dochodzą same">
        <Step
          label="Zapotrzebowanie podstawowe"
          value={`${tysiace(j.kcal)} kcal`}
          decDisabled={j.kcal <= 1200}
          incDisabled={j.kcal >= 5000}
          onDec={() => zmienJedzenie({ kcal: Math.max(1200, j.kcal - 50) })}
          onInc={() => zmienJedzenie({ kcal: Math.min(5000, j.kcal + 50) })}
        />
        <Seg label="Cel odżywiania" value={j.goal} onChange={(goal) => zmienJedzenie({ goal })} options={CELE_ODZYWIANIA} />
      </Row>
      <Row
        title="Cele makro"
        description={
          j.ownMacro
            ? "Ustawiasz białko i tłuszcz, węgle to reszta kcal"
            : makro
              ? "Z wagi, kcal i celu, węgle to reszta kcal"
              : "Podaj wagę w Profilu, a policzymy cele"
        }
      >
        <Seg
          label="Cele makro"
          value={j.ownMacro ? "own" : "auto"}
          onChange={(m) => zmienMakro(m === "own")}
          options={[
            { value: "auto", label: "Licz automatycznie" },
            { value: "own", label: "Własne" },
          ]}
        />
      </Row>
      {makro && wegle !== null && (
        <div className="grid grid-cols-4 border-t border-black/[.07] bg-[#fafafa]">
          {(
            [
              { nazwa: "Kcal na dzień", liczba: tysiace(kcalDnia), opis: `${procent ? `${procent > 0 ? "+" : "−"}${Math.abs(procent)}% · ` : ""}bez treningu` },
              { nazwa: "Białko", pole: "protein", max: 400, liczba: `${makro.proteinG} g`, g: makro.proteinG, opis: naKg(makro.proteinG) },
              { nazwa: "Tłuszcz", pole: "fat", max: 250, liczba: `${makro.fatG} g`, g: makro.fatG, opis: naKg(makro.fatG) },
              { nazwa: "Węgle", liczba: `${Math.max(0, wegle)} g`, opis: "plus 1 g na 4 kcal treningu" },
            ] as { nazwa: string; pole?: "protein" | "fat"; max?: number; liczba: string; g?: number; opis: string }[]
          ).map(({ nazwa, pole, max = 0, liczba, g = 0, opis }) => (
            <div key={nazwa} className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-4 py-3.5 first:border-l-0 first:pl-6">
              <span className="kk">{nazwa}</span>
              {pole && j.ownMacro ? (
                <Step
                  label={nazwa}
                  narrow
                  value={liczba}
                  decDisabled={g <= 5}
                  incDisabled={g >= max}
                  onDec={() => zmienJedzenie({ [pole]: Math.max(5, g - 5) })}
                  onInc={() => zmienJedzenie({ [pole]: Math.min(max, g + 5) })}
                />
              ) : (
                <b className="font-mono text-xl leading-8 font-semibold tracking-[-.02em] tabular-nums">{liczba}</b>
              )}
              <span className="text-[12.5px] leading-[17px] text-muted-foreground">{opis}</span>
            </div>
          ))}
        </div>
      )}
      {makro && wegle !== null && wegle < 50 && (
        <p role="alert" className="m-0 border-t border-black/[.07] bg-[#fdf8e4] px-6 py-2.5 text-[13px] leading-[18px] text-[#5c4608]">
          {wegle < 0
            ? "Białko i tłuszcz mają razem więcej kcal niż cel dnia. Zmniejsz je albo podnieś kcal."
            : `Na węgle zostaje tylko ${wegle} g. Zmniejsz białko albo tłuszcz, jeśli to nie jest celowe.`}
        </p>
      )}
      <p className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[12.5px] leading-[17px] text-muted-foreground">
        Zmiany działają od dziś, minione dni zachowują swoje cele. To ogólne wskaźniki dla zdrowych osób, nie dieta od specjalisty.
      </p>
      <Row title="Tydzień zaczyna się w" description="Dotyczy Kalendarza, Sportu i statystyk">
        <Seg
          label="Początek tygodnia"
          value={value.week}
          onChange={(week) => set({ week })}
          options={[
            { value: "mon", label: "Poniedziałek" },
            { value: "sun", label: "Niedziela" },
          ]}
        />
      </Row>
      <RowError>{cele.error || jedzenie.error}</RowError>
    </Section>
  );
}
