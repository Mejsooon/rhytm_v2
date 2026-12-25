import { autoMacro, goalKcal, GOALS, type GoalKind, restCarbs } from "@/features/food/goals";

import { clockOf, hoursText, thousands } from "./model";
import { Page, useSettings } from "./provider";
import { Group, SegmentRow, SettingRow, StepRow } from "./rows";
import { OneTime, useSheet } from "./sheets";

const KINDS = (Object.keys(GOALS) as GoalKind[]).map((value) => ({ value, label: GOALS[value].label }));
const DAY_NOTE: Record<GoalKind, string> = { cut: "15% mniej niż podstawa", keep: "tyle co podstawa", bulk: "10% więcej niż podstawa" };
const grams = (g: number) => `${g} g`;

export function GoalsScreen() {
  const { data, set } = useSettings();
  const { show, close, sheet } = useSheet();
  const { goals, food, weightKg } = data;
  const learn = (
    <StepRow title="Nauka" detail="książki i kursy razem" value={`${goals.learn} h`} canLess={goals.learn > 1} canMore={goals.learn < 40} onLess={() => set("goals", { learn: goals.learn - 1 })} onMore={() => set("goals", { learn: goals.learn + 1 })} />
  );
  const lead = "Zmiany działają od dziś, minione dni zachowują swoje cele.";
  if (!data.hasHealth)
    return (
      <Page title="Cele" lead={lead}>
        <Group title="Tydzień">{learn}</Group>
      </Page>
    );

  // Goes to the server as a whole
  const setFood = (patch: Partial<typeof food>) => set("food", { ...food, ...patch });
  const auto = autoMacro(food.goal, weightKg);
  const macro = food.ownMacro ? { proteinG: food.protein, fatG: food.fat } : auto;
  const kcal = goalKcal({ baseKcal: food.kcal, goal: food.goal });
  const carbs = macro && restCarbs(kcal, macro.proteinG, macro.fatG);
  const perKg = (g: number) => (weightKg ? `${String(Math.round((g / weightKg) * 10) / 10).replace(".", ",")} g na kg wagi` : undefined);
  const macroRow = (title: string, key: "protein" | "fat", value: number, most: number) =>
    food.ownMacro ? (
      <StepRow key={key} title={title} detail={perKg(value)} value={grams(value)} canLess={value > 0} canMore={value < most} onLess={() => setFood({ [key]: Math.max(0, value - 5) })} onMore={() => setFood({ [key]: Math.min(most, value + 5) })} />
    ) : (
      <SettingRow key={key} title={title} detail={perKg(value)} value={grams(value)} />
    );
  const macroNote =
    carbs === null
      ? undefined
      : carbs < 0
        ? "Białko i tłuszcz mają więcej kcal niż cel dnia. Zmniejsz je albo podnieś kcal."
        : carbs < 50
          ? "Na węgle zostaje bardzo mało. Zmniejsz białko albo tłuszcz, jeśli to nie jest celowe."
          : "To ogólne wskaźniki dla zdrowych osób, nie dieta od specjalisty.";
  const pickBedtime = () =>
    show({
      title: "Pora snu",
      subtitle: "O tej godzinie przypomnimy o wyciszeniu się, jeśli włączysz to w Powiadomieniach.",
      body: (
        <OneTime
          value={goals.bed}
          onSave={(bed) => {
            set("goals", { bed });
            close();
          }}
        />
      ),
    });

  return (
    <>
      <Page title="Cele" lead={lead}>
        <Group title="Sen">
          <StepRow title="Długość" about="długość snu" value={hoursText(goals.sleep)} canLess={goals.sleep > 300} canMore={goals.sleep < 660} onLess={() => set("goals", { sleep: goals.sleep - 15 })} onMore={() => set("goals", { sleep: goals.sleep + 15 })} />
          <SettingRow title="Pora snu" value={clockOf(goals.bed, data.clock)} onPress={pickBedtime} />
        </Group>
        <Group title="Tydzień">
          <StepRow
            title="Treningi"
            detail="wszystkie z „Twój sport”"
            value={goals.workoutsOn ? String(goals.workouts) : "bez celu"}
            canLess={goals.workoutsOn && goals.workouts > 1}
            canMore={!goals.workoutsOn || goals.workouts < 14}
            onLess={() => set("goals", { workouts: goals.workouts - 1 })}
            onMore={() => set("goals", goals.workoutsOn ? { workouts: goals.workouts + 1 } : { workoutsOn: true })}
          />
          {learn}
        </Group>
        <Group title="Jedzenie">
          <StepRow title="Podstawa" detail="kcal bez treningów" value={thousands(food.kcal)} canLess={food.kcal > 1200} canMore={food.kcal < 5000} onLess={() => setFood({ kcal: Math.max(1200, food.kcal - 50) })} onMore={() => setFood({ kcal: Math.min(5000, food.kcal + 50) })} />
          <SegmentRow title="Cel" label="Cel jedzenia" options={KINDS} value={food.goal} onChange={(goal) => setFood({ goal })} />
          <SettingRow title="Kcal na dzień" detail={DAY_NOTE[food.goal]} value={thousands(kcal)} />
        </Group>
        <Group title="Makro" note={macroNote}>
          <SegmentRow
            label="Jak liczyć makro"
            options={[
              { value: "auto", label: "Z wagi" },
              { value: "own", label: "Własne" },
            ]}
            value={food.ownMacro ? "own" : "auto"}
            // Own numbers start from the counted ones, and going back keeps them for later
            onChange={(kind) => setFood(kind === "own" && !food.ownMacro && auto ? { ownMacro: true, protein: auto.proteinG, fat: auto.fatG } : { ownMacro: kind === "own" })}
          />
          {macro ? macroRow("Białko", "protein", macro.proteinG, 600) : <SettingRow title="Podaj wagę w Profilu, a policzymy cele" />}
          {macro && macroRow("Tłuszcz", "fat", macro.fatG, 400)}
          {carbs !== null && <SettingRow title="Węgle" detail="reszta kcal, więcej w dni treningu" value={grams(Math.max(0, carbs))} isWrong={carbs < 50} />}
        </Group>
      </Page>
      {sheet}
    </>
  );
}
