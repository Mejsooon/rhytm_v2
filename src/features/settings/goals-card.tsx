"use client";

import * as React from "react";

import {
  TimePicker,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Dropdown,
  Segment,
  StatusBadge,
  Stepper,
  TextField,
} from "@/components/controls";
import { saveFoodGoal } from "@/features/food/goal-actions";
import { autoMacro, GOALS, goalKcal, restCarbs, type GoalKind } from "@/features/food/goals";
import { goalsSchema, parseDecimal } from "@/features/profile/schemas";
import { cn } from "@/lib/utils";
import { saveGoals } from "./actions";
import { CardFooter } from "./card-footer";
import { useCardForm } from "./use-card-form";

export type GoalsValues = {
  sleep: number;
  bed?: string;
  // Dwa cele treningowe: przełączniki i obie liczby (tekst z pól)
  trOn: boolean;
  kmOn: boolean;
  tr: string;
  km: string;
  cur: "PLN" | "EUR" | "USD" | "GBP";
  week: "mon" | "sun";
  // Cel nauki w godzinach na tydzień
  learn: number;
  // Odżywianie: kcal bez treningów, cel, makro własne albo liczone z wagi i białko z tłuszczem (g) dla własnych
  kcal: number;
  goal: GoalKind;
  ownMacro: boolean;
  protein: number;
  fat: number;
};

const WALUTY = [
  { value: "PLN", label: "PLN", hint: "zł" },
  { value: "EUR", label: "EUR", hint: "€" },
  { value: "USD", label: "USD", hint: "$" },
  { value: "GBP", label: "GBP", hint: "£" },
] as const;

const TYDZIEN = [
  { value: "mon", label: "Poniedziałek" },
  { value: "sun", label: "Niedzielę" },
] as const;

// Cel snu 5:00–11:00 co 15 min
const MIN_SNU = 300;
const MAX_SNU = 660;

const CELE_ODZYWIANIA = (Object.keys(GOALS) as GoalKind[]).map((value) => ({ value, label: GOALS[value].label }));
const MIN_KCAL = 1200;
const MAX_KCAL = 5000;
const tysiace = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// Karta „Cele” (Settings.dc.html)
// weightKg: zapisana waga z Profilu, z niej liczą się automatyczne cele makro
export function GoalsCard({ saved, weightKg }: { saved: GoalsValues; weightKg: number | null }) {
  const form = useCardForm(saved);
  const { value } = form;
  const [saving, setSaving] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<
    Record<string, string>
  >({});

  const opisCeluId = React.useId();

  // Sprawdzamy tylko włączone cele; wyłączony zachowuje zapisaną liczbę (patrz przelacz)
  const wynikTr = goalsSchema.shape.weekly_workouts_goal.safeParse(value.tr);
  const wynikKm = goalsSchema.shape.weekly_km_goal.safeParse(value.km);
  let bladKlienta: string | undefined;
  if (!value.trOn && !value.kmOn) bladKlienta = "Włącz co najmniej jeden cel.";
  else if (value.trOn && !wynikTr.success)
    bladKlienta = `Treningi: ${wynikTr.error.issues[0]?.message}`;
  else if (value.kmOn && !wynikKm.success)
    bladKlienta = `Kilometry: ${wynikKm.error.issues[0]?.message}`;
  const bladCelu =
    bladKlienta ??
    serverErrors.training_goals ??
    serverErrors.weekly_workouts_goal ??
    serverErrors.weekly_km_goal;

  const sen = `${Math.floor(value.sleep / 60)}:${String(value.sleep % 60).padStart(2, "0")}`;

  // Makro: automatyczne z wagi, własne z pól; węgle to zawsze reszta kcal
  const auto = autoMacro(value.goal, weightKg);
  const makro = value.ownMacro ? { proteinG: value.protein, fatG: value.fat } : auto;
  const kcalDnia = goalKcal({ baseKcal: value.kcal, goal: value.goal });
  const wegle = makro && restCarbs(kcalDnia, makro.proteinG, makro.fatG);
  const procent = Math.round((GOALS[value.goal].factor - 1) * 100);
  const naKg = (g: number) => (weightKg ? `${(g / weightKg).toFixed(1).replace(".", ",")} g na kg` : "");

  // „Własne” zaczyna od policzonych liczb, a powrót do automatycznych oddaje zapisane
  function zmienMakro(own: boolean) {
    const start = own && !form.saved.ownMacro && auto ? auto : { proteinG: form.saved.protein, fatG: form.saved.fat };
    zmien({ ownMacro: own, protein: start.proteinG, fat: start.fatG });
  }

  function zmien(patch: Partial<GoalsValues>) {
    setServerErrors({});
    form.set(patch);
  }

  // Wyłączenie celu ze złą liczbą przywraca liczbę z zapisanej bazy formularza (nie zapisujemy śmieci)
  function przelacz(cel: "tr" | "km") {
    if (cel === "tr") {
      zmien({
        trOn: !value.trOn,
        tr: wynikTr.success ? value.tr : form.saved.tr,
      });
    } else {
      zmien({
        kmOn: !value.kmOn,
        km: wynikKm.success ? value.km : form.saved.km,
      });
    }
  }

  async function zapisz() {
    setSaving(true);
    try {
      // Cele odżywiania osobno i najpierw: gdy się nie zapiszą, reszta karty czeka na ponowienie
      if ((["kcal", "goal", "ownMacro", "protein", "fat"] as const).some((k) => value[k] !== form.saved[k])) {
        const w = await saveFoodGoal({ baseKcal: value.kcal, goal: value.goal, own: value.ownMacro, proteinG: value.protein, fatG: value.fat });
        if (!w.ok) {
          setServerErrors({ form: w.message });
          return;
        }
      }
      const odpowiedz = await saveGoals({
        sleep_goal_min: value.sleep,
        workouts_goal_on: value.trOn,
        km_goal_on: value.kmOn,
        weekly_workouts_goal: parseDecimal(value.tr),
        weekly_km_goal: parseDecimal(value.km),
        currency: value.cur,
        week_start: value.week,
        sleep_bedtime: value.bed,
        learn_goal_hours: value.learn,
      });
      if (odpowiedz.ok) {
        setServerErrors({});
        form.markSaved(value);
      } else {
        setServerErrors(odpowiedz.errors);
      }
    } catch {
      setServerErrors({ form: "Nie udało się zapisać. Spróbuj ponownie." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card data-testid="karta-cele">
      <CardHeader>
        <div>
          <CardTitle as="h2">Cele</CardTitle>
          <CardDescription>
            Pokazywane na ekranie Dziś, w Sporcie, Nauce, Odżywianiu i przy śnie.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Cel snu</span>
            <Stepper
              wide
              ariaLabel="Cel snu"
              value={sen}
              decDisabled={value.sleep <= MIN_SNU}
              incDisabled={value.sleep >= MAX_SNU}
              onDec={() =>
                zmien({ sleep: Math.max(MIN_SNU, value.sleep - 15) })
              }
              onInc={() =>
                zmien({ sleep: Math.min(MAX_SNU, value.sleep + 15) })
              }
            />
            {value.bed !== undefined && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium">Pora snu</span>
                <TimePicker clock="24" ariaLabel="Pora snu" value={value.bed} onChange={(bed) => zmien({ bed })} />
              </div>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Cele treningowe</span>
            {(
              [
                {
                  key: "tr",
                  label: "Treningi w tygodniu",
                  on: value.trOn,
                  val: value.tr,
                },
                {
                  key: "km",
                  label: "Kilometry biegu w tygodniu",
                  on: value.kmOn,
                  val: value.km,
                },
              ] as const
            ).map((cel) => (
              <div key={cel.key} className="flex min-h-8 items-center gap-2">
                <Checkbox
                  checked={cel.on}
                  ariaLabel={cel.label}
                  onChange={() => przelacz(cel.key)}
                />
                <span className="min-w-0 flex-1 text-[13px]">{cel.label}</span>
                {cel.on ? (
                  <div className="w-[72px] flex-none [&_label]:sr-only">
                    <TextField
                      label={cel.label}
                      type="text"
                      inputMode="numeric"
                      className={cn(
                        "text-right tabular-nums",
                        bladCelu && "border-destructive",
                      )}
                      value={cel.val}
                      aria-invalid={bladCelu ? true : undefined}
                      aria-describedby={
                        bladCelu ? `${opisCeluId}-blad` : undefined
                      }
                      onChange={(e) =>
                        zmien(
                          cel.key === "tr"
                            ? { tr: e.target.value }
                            : { km: e.target.value },
                        )
                      }
                    />
                  </div>
                ) : (
                  <StatusBadge tone="gray" className="w-[72px] flex-none">
                    wył.
                  </StatusBadge>
                )}
              </div>
            ))}
            {bladCelu && (
              <p
                id={`${opisCeluId}-blad`}
                className="m-0 text-xs text-destructive-foreground"
              >
                {bladCelu}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Cel nauki w tygodniu</span>
            <Stepper
              wide
              ariaLabel="Cel nauki w tygodniu"
              value={`${value.learn} h`}
              decDisabled={value.learn <= 1}
              incDisabled={value.learn >= 20}
              onDec={() => zmien({ learn: Math.max(1, value.learn - 1) })}
              onInc={() => zmien({ learn: Math.min(20, value.learn + 1) })}
            />
            <span className="text-xs text-muted-foreground">Wspólny dla Książek i Kursów</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Zapotrzebowanie podstawowe</span>
            <Stepper
              wide
              ariaLabel="Zapotrzebowanie podstawowe"
              value={`${tysiace(value.kcal)} kcal`}
              decDisabled={value.kcal <= MIN_KCAL}
              incDisabled={value.kcal >= MAX_KCAL}
              onDec={() => zmien({ kcal: Math.max(MIN_KCAL, value.kcal - 50) })}
              onInc={() => zmien({ kcal: Math.min(MAX_KCAL, value.kcal + 50) })}
            />
            <Segment fill ariaLabel="Cel odżywiania" value={value.goal} onChange={(goal) => zmien({ goal })} options={CELE_ODZYWIANIA} />
            <span className="text-xs text-muted-foreground">bez treningów, kcal z nich dochodzą same</span>
          </div>
          <div className="col-span-2 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] font-medium">Cele makro</span>
                <span className="text-xs text-muted-foreground">
                  {value.ownMacro
                    ? "Ustawiasz białko i tłuszcz, węgle to reszta kcal"
                    : makro
                      ? "Z wagi, kcal i celu, węgle to reszta kcal"
                      : "Podaj wagę w Profilu, a policzymy cele"}
                </span>
              </div>
              <Segment
                ariaLabel="Cele makro"
                value={value.ownMacro ? "own" : "auto"}
                onChange={(m) => zmienMakro(m === "own")}
                options={[
                  { value: "auto", label: "Licz automatycznie" },
                  { value: "own", label: "Własne" },
                ]}
              />
            </div>
            {makro && wegle !== null && (
              <div className="overflow-hidden rounded-lg border border-border">
                <div className="grid grid-cols-4 divide-x divide-border bg-[#fafafa]">
                  {(
                    [
                      { nazwa: "Kcal na dzień", liczba: tysiace(kcalDnia), opis: `${procent ? `${procent > 0 ? "+" : "−"}${Math.abs(procent)}% · ` : ""}bez treningu` },
                      { nazwa: "Białko", pole: "protein", max: 400, liczba: `${makro.proteinG} g`, g: makro.proteinG, opis: naKg(makro.proteinG) },
                      { nazwa: "Tłuszcz", pole: "fat", max: 250, liczba: `${makro.fatG} g`, g: makro.fatG, opis: naKg(makro.fatG) },
                      { nazwa: "Węgle", liczba: `${Math.max(0, wegle)} g`, opis: "plus 1 g na 4 kcal treningu" },
                    ] as { nazwa: string; pole?: "protein" | "fat"; max?: number; liczba: string; g?: number; opis: string }[]
                  ).map(({ nazwa, pole, max = 0, liczba, g = 0, opis }) => (
                    <div key={nazwa} className="flex min-w-0 flex-col gap-1.5 px-4 py-3.5">
                      <span className="kk">{nazwa}</span>
                      {pole && value.ownMacro ? (
                        <Stepper
                          wide
                          ariaLabel={nazwa}
                          value={liczba}
                          decDisabled={g <= 5}
                          incDisabled={g >= max}
                          onDec={() => zmien({ [pole]: Math.max(5, g - 5) })}
                          onInc={() => zmien({ [pole]: Math.min(max, g + 5) })}
                        />
                      ) : (
                        <b className="text-xl leading-8 font-semibold tracking-[-.02em] tabular-nums">{liczba}</b>
                      )}
                      <span className="text-xs text-muted-foreground">{opis}</span>
                    </div>
                  ))}
                </div>
                {wegle < 50 && (
                  <p role="alert" className="m-0 border-t border-border bg-[#fdf8e4] px-4 py-2.5 text-[13px] leading-[18px] text-[#5c4608]">
                    {wegle < 0
                      ? "Białko i tłuszcz mają razem więcej kcal niż cel dnia. Zmniejsz je albo podnieś kcal."
                      : `Na węgle zostaje tylko ${wegle} g. Zmniejsz białko albo tłuszcz, jeśli to nie jest celowe.`}
                  </p>
                )}
              </div>
            )}
            <p className="m-0 text-xs text-muted-foreground">
              Zmiany działają od dziś, minione dni zachowują swoje cele. To ogólne wskaźniki dla zdrowych osób, nie dieta od specjalisty.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Waluta stron</span>
            <Dropdown
              variant="select"
              ariaLabel="Waluta stron"
              value={value.cur}
              onChange={(cur) => zmien({ cur })}
              options={[...WALUTY]}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">
              Tydzień zaczyna się w
            </span>
            <Dropdown
              variant="select"
              ariaLabel="Początek tygodnia"
              value={value.week}
              onChange={(week) => zmien({ week })}
              options={[...TYDZIEN]}
            />
          </div>
        </div>
      </CardContent>
      <CardFooter
        message={form.message}
        texts={{
          idle: "Waluta dotyczy pól „Kwota cykliczna”.",
          dirty: "Masz niezapisane zmiany.",
          saved: "Zapisano. Cele na ekranie Dziś są zaktualizowane.",
        }}
        formError={serverErrors.form}
        dirty={form.dirty}
        canSave={form.dirty && !bladKlienta}
        saving={saving}
        onReset={() => {
          setServerErrors({});
          form.reset();
        }}
        onSave={zapisz}
      />
    </Card>
  );
}
