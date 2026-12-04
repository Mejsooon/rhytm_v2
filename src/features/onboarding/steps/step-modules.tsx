"use client";

// Krok 2: „Dodaj moduły” (NWOnboardingFlow): stałe moduły, kafelki do wyboru, sporty z celami i „Twój tydzień”.
import { Check } from "lucide-react";
import * as React from "react";

import { Button, FIELD } from "@/components/controls";
import { cn } from "@/lib/utils";
import {
  kmOk,
  MODULE_OPTIONS,
  OTHER_SPORTS,
  SPORT_OPTIONS,
  WEEK_USES,
  workoutsOk,
  type OnboardingDraft,
  type UseKey,
} from "../model";
import { StepHeader } from "./step-header";

const ZAWSZE = ["Dziś", "Kalendarz", "Sport", "Nawyki i sen", "Subskrypcje"];
// Najwięcej innych sportów (limit schematu kroku 2)
const MAKS_SPORTOW = 20;

const GRUPA = "mb-2 text-xs font-semibold tracking-[0.04em] text-[#8a8a93] uppercase";
// .uc z makiety; zaznaczona ciemna, na telefonie cel 44 px jak dotąd
const PIGULKA =
  "inline-flex h-8 cursor-pointer items-center rounded-full border border-black/[.12] bg-white px-3 text-[13px] whitespace-nowrap text-[#27272a] outline-none hover:bg-panel focus-visible:shadow-focus aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground max-[799px]:h-11 max-[799px]:px-3.5 max-[799px]:text-sm";

// „7,5” → 7.5; pusty albo zły → NaN
const liczba = (t: string) => (t.trim() === "" ? Number.NaN : Number(t.trim().replace(",", ".")));
const tekstLiczby = (n: number) => (Number.isFinite(n) ? String(n).replace(".", ",") : "");

function Cel({
  nazwa,
  jednostka,
  poczatek,
  zly,
  komunikat,
  onWpis,
}: {
  nazwa: string;
  jednostka: string;
  poczatek: string;
  zly: boolean;
  komunikat: string;
  onWpis: (t: string) => void;
}) {
  const [tekst, setTekst] = React.useState(poczatek);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2">
        <span>{nazwa}</span>
        <input
          value={tekst}
          inputMode="decimal"
          aria-label={`Cel tygodniowy: ${nazwa}`}
          aria-invalid={zly || undefined}
          onChange={(e) => {
            setTekst(e.target.value);
            onWpis(e.target.value);
          }}
          className={cn(FIELD, "w-14 text-center tabular-nums")}
        />
        <span className="text-xs text-muted-foreground">{jednostka}</span>
      </label>
      {zly && <span className="text-xs text-destructive-foreground">{komunikat}</span>}
    </div>
  );
}

export function StepModules({
  draft,
  onChange,
}: {
  draft: OnboardingDraft;
  onChange: (next: OnboardingDraft) => void;
}) {
  const [nowy, setNowy] = React.useState("");
  const { uses, otherSports } = draft;
  const przelacz = (k: UseKey) =>
    onChange({ ...draft, uses: uses.includes(k) ? uses.filter((u) => u !== k) : [...uses, k] });
  const wybraneModuly = MODULE_OPTIONS.filter(([k]) => uses.includes(k)).length;
  const inne = uses.includes("oth");
  const wybranySport = (nazwa: string) => otherSports.some((s) => s.name === nazwa);
  // Lista z makiety plus własne sporty spoza niej
  const listaInnych = [
    ...OTHER_SPORTS,
    ...otherSports.map((s) => s.name).filter((n) => !(OTHER_SPORTS as readonly string[]).includes(n)),
  ];
  const przelaczSport = (nazwa: string) =>
    onChange({
      ...draft,
      otherSports: wybranySport(nazwa)
        ? otherSports.filter((s) => s.name !== nazwa)
        : [...otherSports, { name: nazwa, goal: 2 }],
    });
  const ustawCel = (nazwa: string, goal: number) =>
    onChange({ ...draft, otherSports: otherSports.map((s) => (s.name === nazwa ? { ...s, goal } : s)) });

  function dodajSport(e: React.FormEvent) {
    e.preventDefault();
    const t = nowy.trim();
    if (!t) return;
    // Bez duplikatów bez względu na wielkość liter (schemat by je odrzucił); znana nazwa w zapisie z listy
    const znana = listaInnych.find((n) => n.toLowerCase() === t.toLowerCase());
    const nazwa = znana ?? t.charAt(0).toUpperCase() + t.slice(1);
    if (!wybranySport(nazwa) && otherSports.length < MAKS_SPORTOW) {
      onChange({ ...draft, otherSports: [...otherSports, { name: nazwa, goal: 2 }] });
    }
    setNowy("");
  }

  return (
    <>
      <StepHeader
        title="Dodaj moduły"
        subtitle={
          <>
            {/* Web: NWOnboardingFlow; telefon: MNOnboardingFlow (na telefonie nie ma paska bocznego) */}
            <span className="max-[799px]:hidden">
              Podstawy są zawsze w aplikacji. Moduły dodasz albo schowasz w każdej chwili, przyciskiem „+” w pasku bocznym.
            </span>
            <span className="min-[800px]:hidden">
              Podstawy są zawsze w aplikacji. Moduły dodasz albo schowasz w każdej chwili w zakładce „Więcej”.
            </span>
          </>
        }
      />

      <div>
        <div className={GRUPA}>Zawsze w aplikacji</div>
        <ul aria-label="Zawsze w aplikacji" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {ZAWSZE.map((m) => (
            <li
              key={m}
              className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-soft px-2.5 text-[13px] font-medium text-brand-foreground"
            >
              <Check aria-hidden="true" className="size-2.5" strokeWidth={3.5} />
              {m}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className={GRUPA}>
          Moduły do wyboru{" "}
          <span className="font-normal tracking-normal normal-case">
            {`· ${wybraneModuly ? `wybrane ${wybraneModuly}` : "żaden nie wybrany"}`}
          </span>
        </div>
        <div role="group" aria-label="Moduły" className="grid grid-cols-3 gap-1.5 max-[799px]:grid-cols-2 max-[799px]:gap-2">
          {MODULE_OPTIONS.map(([k, nazwa, kolor, litera]) => (
            <button
              key={k}
              type="button"
              aria-pressed={uses.includes(k)}
              onClick={() => przelacz(k)}
              className="group relative flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-black/10 bg-white px-2.5 py-[9px] text-left text-sm whitespace-nowrap text-foreground outline-none hover:bg-panel focus-visible:shadow-focus aria-pressed:border-brand aria-pressed:shadow-[inset_0_0_0_1px_#3f7350] max-[799px]:h-[52px] max-[799px]:rounded-[14px] max-[799px]:font-medium"
            >
              <span
                aria-hidden="true"
                className="grid size-6 flex-none place-items-center rounded-[8px] text-xs font-bold text-white"
                style={{ background: kolor }}
              >
                {litera}
              </span>
              <span className="min-w-0 truncate">{nazwa}</span>
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1.5 hidden size-[18px] place-items-center rounded-full bg-brand text-white shadow-[0_0_0_2px_#fff] group-aria-pressed:grid"
              >
                <Check className="size-2.5" strokeWidth={3.5} />
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-black/[.08] px-3.5 py-3">
        <span className="font-medium">Jakie sporty?</span>
        <div className="flex flex-wrap gap-1.5">
          {SPORT_OPTIONS.map(([k, etykieta]) => (
            <button key={k} type="button" aria-pressed={uses.includes(k)} onClick={() => przelacz(k)} className={PIGULKA}>
              {etykieta}
            </button>
          ))}
          {inne &&
            listaInnych.map((nazwa) => (
              <button
                key={nazwa}
                type="button"
                aria-pressed={wybranySport(nazwa)}
                onClick={() => przelaczSport(nazwa)}
                className={PIGULKA}
              >
                {nazwa}
              </button>
            ))}
        </div>
        {inne && (
          <form onSubmit={dodajSport} className="flex items-center gap-1.5">
            <input
              value={nowy}
              maxLength={40}
              aria-label="Dodaj własny sport"
              placeholder="Twój sport, np. wspinaczka"
              onChange={(e) => setNowy(e.target.value)}
              className={cn(FIELD, "min-w-0 flex-1")}
            />
            <Button type="submit" size="sm" disabled={!nowy.trim() || otherSports.length >= MAKS_SPORTOW}>
              Dodaj
            </Button>
          </form>
        )}
        {(uses.includes("run") || uses.includes("gym") || (inne && otherSports.length > 0)) && (
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-black/[.06] pt-2">
            {uses.includes("run") && (
              <Cel
                nazwa="Bieganie"
                jednostka="km / tydz."
                poczatek={tekstLiczby(draft.weeklyKm)}
                zly={!kmOk(draft.weeklyKm)}
                komunikat="Podaj liczbę 1–300."
                onWpis={(t) => onChange({ ...draft, weeklyKm: liczba(t) })}
              />
            )}
            {uses.includes("gym") && (
              <Cel
                nazwa="Siłownia"
                jednostka="treningi"
                poczatek={tekstLiczby(draft.weeklyWorkouts)}
                zly={!workoutsOk(draft.weeklyWorkouts)}
                komunikat="Podaj liczbę 1–14."
                onWpis={(t) => onChange({ ...draft, weeklyWorkouts: liczba(t) })}
              />
            )}
            {inne &&
              otherSports.map((s) => (
                <Cel
                  key={s.name}
                  nazwa={s.name}
                  jednostka="sesje"
                  poczatek={tekstLiczby(s.goal)}
                  zly={!workoutsOk(s.goal)}
                  komunikat="Podaj liczbę 1–14."
                  onWpis={(t) => ustawCel(s.name, liczba(t))}
                />
              ))}
          </div>
        )}
      </div>

      <div role="group" aria-label="Twój tydzień to głównie">
        <div className={GRUPA}>Twój tydzień to głównie</div>
        <div className="flex flex-wrap gap-1.5">
          {WEEK_USES.map(([k, etykieta]) => (
            <button key={k} type="button" aria-pressed={uses.includes(k)} onClick={() => przelacz(k)} className={PIGULKA}>
              {etykieta}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
