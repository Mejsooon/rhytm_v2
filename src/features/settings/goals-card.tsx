"use client";

import { saveFoodGoal } from "@/features/food/goal-actions";
import { autoMacro, GOALS, goalKcal, restCarbs, type GoalKind } from "@/features/food/goals";
import { useHealthConsent } from "@/features/health/health-gate";
import { plPlural } from "@/features/sport/model";
import { saveGoals } from "./actions";
import { useAutosave } from "./autosave";
import { hourOptions, Pick, Row, RowError, Section, Seg, Step } from "./section";

export type GoalsValues = {
  sleep: number;
  bed: string;
  // Workout goal: a switch and a number; it can be off only with kilometers on (the sport card)
  workoutsOn: boolean;
  workouts: number;
  week: "mon" | "sun";
  // Learning goal in hours per week
  learn: number;
};
// Food: kcal without workouts, the goal, own or weight-based macros, and protein with fat (g) for own ones
export type FoodGoalValues = { kcal: number; goal: GoalKind; ownMacro: boolean; protein: number; fat: number };

const FOOD_GOALS = (Object.keys(GOALS) as GoalKind[]).map((value) => ({ value, label: GOALS[value].label }));
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// weightKg: the weight saved in the profile, the automatic macro goals are computed from it
export function GoalsCard({ saved, food, weightKg }: { saved: GoalsValues; food: FoodGoalValues; weightKg: number | null }) {
  const goals = useAutosave<GoalsValues>(saved, (p) =>
    saveGoals({
      ...(p.sleep !== undefined && { sleep_goal_min: p.sleep }),
      ...(p.bed !== undefined && { sleep_bedtime: p.bed }),
      ...(p.workoutsOn !== undefined && { workouts_goal_on: p.workoutsOn }),
      ...(p.workouts !== undefined && { weekly_workouts_goal: p.workouts }),
      ...(p.week !== undefined && { week_start: p.week }),
      ...(p.learn !== undefined && { learn_goal_hours: p.learn }),
    }),
  );
  // The food goal is one row per day, so it always goes as a whole
  const foodGoal = useAutosave<FoodGoalValues>(food, (p) => {
    const g = { ...food, ...p };
    return saveFoodGoal({ baseKcal: g.kcal, goal: g.goal, own: g.ownMacro, proteinG: g.protein, fatG: g.fat });
  });
  const { value, set } = goals;
  const health = useHealthConsent();
  const foodValue = foodGoal.value;
  const changeFood = (patch: Partial<FoodGoalValues>) => foodGoal.set({ ...foodValue, ...patch });

  // Macros: automatic from the weight, own from the fields; carbs are always the rest of the kcal
  const auto = autoMacro(foodValue.goal, weightKg);
  const macro = foodValue.ownMacro ? { proteinG: foodValue.protein, fatG: foodValue.fat } : auto;
  const dayKcal = goalKcal({ baseKcal: foodValue.kcal, goal: foodValue.goal });
  const carbs = macro && restCarbs(dayKcal, macro.proteinG, macro.fatG);
  const percent = Math.round((GOALS[foodValue.goal].factor - 1) * 100);
  const perKg = (g: number) => (weightKg ? `${(g / weightKg).toFixed(1).replace(".", ",")} g na kg` : "");

  // "Własne" starts from the computed numbers, and going back to automatic keeps them for later
  const changeMacro = (own: boolean) => changeFood(own && auto ? { ownMacro: true, protein: auto.proteinG, fat: auto.fatG } : { ownMacro: own });

  return (
    <Section testId="goals-card" nr="03" title="Cele" description={health ? "Pokazywane na ekranie Dziś, w Sporcie, Nauce, Odżywianiu i przy śnie." : "Pokazywane w Nauce."}>
      {health && (
        <>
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
            value={value.workoutsOn ? plPlural(value.workouts, "trening", "treningi", "treningów") : "bez celu"}
            decDisabled={!value.workoutsOn || value.workouts <= 1}
            incDisabled={value.workoutsOn && value.workouts >= 14}
            onDec={() => set({ workouts: value.workouts - 1 })}
            onInc={() => set(value.workoutsOn ? { workouts: value.workouts + 1 } : { workoutsOn: true })}
          />
        </Row>
        </>
      )}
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
      {health && (
        <>
        <Row title="Zapotrzebowanie podstawowe" description="bez treningów, kcal z nich dochodzą same">
          <Step
            label="Zapotrzebowanie podstawowe"
            value={`${thousands(foodValue.kcal)} kcal`}
            decDisabled={foodValue.kcal <= 1200}
            incDisabled={foodValue.kcal >= 5000}
            onDec={() => changeFood({ kcal: Math.max(1200, foodValue.kcal - 50) })}
            onInc={() => changeFood({ kcal: Math.min(5000, foodValue.kcal + 50) })}
          />
          <Seg label="Cel odżywiania" value={foodValue.goal} onChange={(goal) => changeFood({ goal })} options={FOOD_GOALS} />
        </Row>
        <Row
          title="Cele makro"
          description={
            foodValue.ownMacro
              ? "Ustawiasz białko i tłuszcz, węgle to reszta kcal"
              : macro
                ? "Z wagi, kcal i celu, węgle to reszta kcal"
                : "Podaj wagę w Profilu, a policzymy cele"
          }
        >
          <Seg
            label="Cele makro"
            value={foodValue.ownMacro ? "own" : "auto"}
            onChange={(m) => changeMacro(m === "own")}
            options={[
              { value: "auto", label: "Licz automatycznie" },
              { value: "own", label: "Własne" },
            ]}
          />
        </Row>
        {macro && carbs !== null && (
          <div className="grid grid-cols-4 border-t border-black/[.07] bg-[#fafafa]">
            {(
              [
                { name: "Kcal na dzień", figure: thousands(dayKcal), note: `${percent ? `${percent > 0 ? "+" : "−"}${Math.abs(percent)}% · ` : ""}bez treningu` },
                { name: "Białko", field: "protein", max: 400, figure: `${macro.proteinG} g`, g: macro.proteinG, note: perKg(macro.proteinG) },
                { name: "Tłuszcz", field: "fat", max: 250, figure: `${macro.fatG} g`, g: macro.fatG, note: perKg(macro.fatG) },
                { name: "Węgle", figure: `${Math.max(0, carbs)} g`, note: "plus 1 g na 4 kcal treningu" },
              ] as { name: string; field?: "protein" | "fat"; max?: number; figure: string; g?: number; note: string }[]
            ).map(({ name, field, max = 0, figure, g = 0, note }) => (
              <div key={name} className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-4 py-3.5 first:border-l-0 first:pl-6">
                <span className="kk-12">{name}</span>
                {field && foodValue.ownMacro ? (
                  <Step
                    label={name}
                    narrow
                    value={figure}
                    decDisabled={g <= 5}
                    incDisabled={g >= max}
                    onDec={() => changeFood({ [field]: Math.max(5, g - 5) })}
                    onInc={() => changeFood({ [field]: Math.min(max, g + 5) })}
                  />
                ) : (
                  <b className="font-mono text-xl leading-8 font-semibold tracking-[-.02em] tabular-nums">{figure}</b>
                )}
                <span className="text-[12.5px] leading-[17px] text-muted-foreground">{note}</span>
              </div>
            ))}
          </div>
        )}
        {macro && carbs !== null && carbs < 50 && (
          <p role="alert" className="m-0 border-t border-black/[.07] bg-[#fdf8e4] px-6 py-2.5 text-[13px] leading-[18px] text-[#5c4608]">
            {carbs < 0
              ? "Białko i tłuszcz mają razem więcej kcal niż cel dnia. Zmniejsz je albo podnieś kcal."
              : `Na węgle zostaje tylko ${carbs} g. Zmniejsz białko albo tłuszcz, jeśli to nie jest celowe.`}
          </p>
        )}
        <p className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[12.5px] leading-[17px] text-muted-foreground">
          Zmiany działają od dziś, minione dni zachowują swoje cele. To ogólne wskaźniki dla zdrowych osób, nie dieta od specjalisty.
        </p>
        </>
      )}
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
      <RowError>{goals.error || foodGoal.error}</RowError>
    </Section>
  );
}
