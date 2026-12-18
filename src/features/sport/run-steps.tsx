"use client";

// Okno „Zapisz bieg” w trzech krokach (CMSport LG): jaki bieg → kiedy → jak było. Zapisuje tylko to, co już było;
// bieg bez czasu przechodzi do planowania. Edycja biegu zostaje w jednym oknie (RunDialog).
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { saveRun } from "./actions";
import { runKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import { DISTANCE_ERROR, formatDuration, formatPace, hhmm, isRunKm, parseDuration, parseHour, parseKm, type IsoDate, type RunKind, type SportItem } from "./model";
import { RODZAJE, TempoBadge } from "./run-dialog";
import { deleteItems } from "./session-actions";
import { FERR, FLD, LBL, POLE, useSave, useUndoToast } from "./sport-dialog";
import type { PlanPrefill } from "./sport-week";
import { DayPicker, HowFields, KAFELEK_W, POLE_JEDNOSTKA, StepDialog, WeekAfter, WYL } from "./steps";
import { shortDay, formatNumber } from "./week-model";

export function RunSteps({
  date,
  start,
  today,
  profile,
  items,
  week,
  avgPaceS,
  flush,
  onPlan,
  onSaved,
  onClose,
}: {
  // Dzień i godzina z przycisku albo z adresu, nie później niż dziś
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Kropki przy dniach, w których coś już zapisano
  items: SportItem[];
  // „Ten tydzień po zapisie”: początek tygodnia, dotychczasowe km i cel (null = bez celu km)
  week: { from: IsoDate; km: number; goal: number | null };
  // Średnie tempo (s/km) ostatnich biegów do znaczka przy tempie
  avgPaceS: number | null;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // „Zaplanuj ten bieg”: okno planowania z tym samym biegiem
  onPlan: (prefill: PlanPrefill) => void;
  // Po udanym zapisie (przed onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const [krok, setKrok] = useState(1);
  const [kind, setKind] = useState<RunKind>("easy");
  const [dystans, setDystans] = useState("");
  const [czas, setCzas] = useState("");
  const [dzien, setDzien] = useState<IsoDate>(date);
  const [godzina, setGodzina] = useState(start);
  const [trudnosc, setTrudnosc] = useState<number | null>(null);
  const [notatka, setNotatka] = useState("");
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, save: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const km = parseKm(dystans);
  const sekundy = parseDuration(czas);
  const zlyDystans = dystans.trim() !== "" && !isRunKm(km);
  const zlyCzas = czas.trim() !== "" && !sekundy;
  const wynik = isRunKm(km) && sekundy ? { km, s: sekundy, tempo: sekundy / km } : null;
  const kcal = wynik && runKcal(wynik.km, profile.weightKg);
  const startMin = parseHour(godzina);
  const wTygodniu = dzien >= week.from && dzien <= addDays(week.from, 6);

  async function zapisz() {
    setProba(true);
    if (!wynik || startMin === null || trudnosc === null) return;
    setBlad("");
    const w = await wyslij(() =>
      saveRun({
        kind,
        date: dzien,
        start: hhmm(startMin),
        distanceKm: wynik.km,
        durationS: wynik.s,
        difficulty: trudnosc,
        note: notatka,
        showInCalendar: true,
        plannedMin: null,
        feeling: null,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { id } = w;
    undoToast(`Zapisano bieg ${formatNumber(wynik.km)} km · ${formatPace(wynik.tempo)} /km`, id ? () => deleteItems({ sessionIds: [id], occurrences: [] }) : undefined);
    onSaved?.();
    onClose();
  }

  const dalej = krok === 1 ? wynik !== null : startMin !== null;
  return (
    <StepDialog
      kick="zapisz bieg"
      step={krok}
      of={3}
      title={krok === 1 ? "Jaki bieg?" : krok === 2 ? "Kiedy?" : "Jak było?"}
      crumbs={[
        `${RODZAJE.find(([k]) => k === kind)![1]}, ${km === null ? "—" : formatNumber(km)} km · ${sekundy ? formatDuration(sekundy) : "—"}`,
        `${shortDay(dzien)}, ${godzina}`,
      ].slice(0, krok - 1)}
      error={blad}
      pending={pending}
      onStep={(n) => {
        setKrok(n);
        setBlad("");
      }}
      onClose={onClose}
      actions={
        krok < 3 ? (
          <Button className={cn("px-4", WYL)} aria-disabled={!dalej} onClick={() => dalej && setKrok(krok + 1)}>
            Dalej
          </Button>
        ) : (
          <Button className={cn("px-4", WYL)} aria-disabled={trudnosc === null} disabled={pending} onClick={() => void zapisz()}>
            Zapisz bieg
          </Button>
        )
      }
    >
      {krok === 1 && (
        <>
          <ToggleGroup type="single" aria-label="Rodzaj biegu" value={kind} onValueChange={(v) => v && setKind(v as RunKind)} spacing={2} className="grid w-full flex-none grid-cols-5">
            {RODZAJE.map(([k, etykieta]) => (
              <ToggleGroupItem key={k} value={k} className={cn(KAFELEK_W, "justify-center px-1.5")}>
                <b>{etykieta}</b>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mt-2 grid flex-none grid-cols-2 gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Dystans</span>
              <span className="relative block">
                <Input className={cn(POLE, "pr-9")} inputMode="decimal" autoComplete="off" value={dystans} aria-invalid={zlyDystans} onChange={(e) => setDystans(e.target.value)} />
                <i aria-hidden="true" className={POLE_JEDNOSTKA}>
                  km
                </i>
              </span>
            </label>
            <label className={FLD}>
              <span className={LBL}>Czas</span>
              <Input className={POLE} placeholder="mm:ss" autoComplete="off" value={czas} aria-invalid={zlyCzas} onChange={(e) => setCzas(e.target.value)} />
            </label>
          </div>
          {(zlyDystans || zlyCzas) && (
            <p role="alert" className={FERR}>
              {zlyCzas ? "Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52." : DISTANCE_ERROR}
            </p>
          )}
          {czas.trim() === "" && (
            <span className="text-[13px] text-muted-foreground">
              Nie masz jeszcze czasu?{" "}
              <button
                type="button"
                className="cursor-pointer rounded-[4px] font-medium text-[#2f5239] outline-none hover:underline focus-visible:shadow-focus"
                onClick={() => onPlan({ kind: "run", distanceText: isRunKm(km) ? dystans.trim() : undefined, runKind: kind })}
              >
                Zaplanuj ten bieg
              </button>
            </span>
          )}
          <TooltipProvider>
            <div className="mt-1 flex flex-none gap-8 rounded-[8px] bg-[#fafaf8] px-3.5 py-3 [&_b]:font-mono [&_b]:text-lg [&_b]:leading-[26px] [&_b]:font-semibold [&_b]:tabular-nums [&_small]:text-[12.5px] [&_small]:text-muted-foreground [&>span]:flex [&>span]:flex-col">
              <span>
                <small>Tempo</small>
                <span className="inline-flex items-center gap-2">
                  <b data-testid="tempo">{wynik ? `${formatPace(wynik.tempo)} /km` : "—"}</b>
                  {wynik && <TempoBadge tempoS={wynik.tempo} avgPaceS={avgPaceS} />}
                </span>
              </span>
              <span>
                <small>Kcal</small>
                <b data-testid="kcal">{kcal !== null ? `≈ ${kcal}` : "—"}</b>
              </span>
            </div>
          </TooltipProvider>
        </>
      )}
      {krok === 2 && (
        <>
          <DayPicker value={dzien} onChange={setDzien} today={today} weekStart={profile.weekStart} past items={items.filter((i) => !i.planned)} />
          <div className="flex flex-none flex-wrap items-end gap-2.5">
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Start</span>
              <Input className={POLE} placeholder="gg:mm" autoComplete="off" value={godzina} aria-invalid={startMin === null} onChange={(e) => setGodzina(e.target.value)} />
            </label>
            {startMin !== null && wynik && (
              <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">
                {`do ${hhmm((startMin + Math.round(wynik.s / 60)) % 1440)} · ${formatDuration(wynik.s)}`}
              </span>
            )}
          </div>
          {startMin === null && (
            <p role="alert" className={FERR}>
              Godzina startu jako gg:mm, np. 07:30.
            </p>
          )}
        </>
      )}
      {krok === 3 && (
        <HowFields
          difficulty={trudnosc}
          onDifficulty={setTrudnosc}
          missing={proba}
          note={notatka}
          onNote={setNotatka}
          placeholder="trasa, pogoda, co poszło dobrze"
          footer={<WeekAfter km={wTygodniu ? week.km + (wynik?.km ?? 0) : null} goal={week.goal} kcal={kcal !== null ? `≈ ${kcal} kcal` : ""} />}
        />
      )}
    </StepDialog>
  );
}
