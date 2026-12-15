"use client";

// Plan godzin i stały blok projektu (CMProjects .stp, .bt, blV), wspólne dla okien „Dodaj” i „Edytuj projekt”
import { useEffect, useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_PELNE, DNI_SKROT } from "@/features/calendar/pl";
import type { BusySlot } from "@/features/learn/course-model";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { hhmm, parseHour } from "@/features/sport/model";
import { FERR, FLD, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { seriesLabel, seriesLength, seriesText, seriesValid, suggestSeries } from "./blocks-model";
import type { ProjectsData, SeriesPlan } from "./model";
import { loadProjectBusy } from "./project-actions";
import { BRAK_DNI, ZLA_GODZINA } from "./schemas";

const ID_DNI = "pj-bloki-dni";
const ID_GODZINY = "pj-bloki-godzina";
const KROK =
  "grid size-[30px] cursor-pointer place-items-center border-0 bg-white p-0 text-[15px] text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset disabled:cursor-default disabled:text-muted-foreground";

// Godzina jako tekst, bo w trakcie wpisywania bywa niepełna
const naPola = (p: SeriesPlan) => ({ days: p.days, time: hhmm(p.startMin) });

// saved: stały blok zapisany w projekcie, z długością z Kalendarza, jeśli tam jest; nie idzie już za planem godzin.
// projectId: okno edycji, bez kolizji z własnym blokiem.
export function useSeries({ saved, enabled, planHours, today, projectId }: { saved: (SeriesPlan & { durationMin?: number }) | null; enabled: boolean; planHours: number; today: IsoDate; projectId?: string }) {
  const [on, setOn] = useState(enabled);
  const [hours, setHours] = useState(planHours);
  const [pola, setPola] = useState(() => naPola(saved ?? suggestSeries(planHours, [], today)));
  // null = Kalendarz jeszcze nie odpowiedział albo się nie udało
  const [busy, setBusy] = useState<BusySlot[] | null>(null);
  const wybrane = useRef(saved !== null);
  const godziny = useRef(planHours);
  const pytanie = useRef(false);

  function wczytaj() {
    if (pytanie.current) return;
    pytanie.current = true;
    void loadProjectBusy(projectId)
      .catch(() => null)
      .then((w) => {
        // Po błędzie kolejne włączenie próbuje jeszcze raz
        if (!w?.ok) return void (pytanie.current = false);
        setBusy(w.busy);
        if (!wybrane.current) setPola(naPola(suggestSeries(godziny.current, w.busy, today)));
      });
  }
  useEffect(() => {
    if (enabled) wczytaj();
    // Tylko przy otwarciu okna z włączonym blokiem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startMin = parseHour(pola.time);
  const plan: SeriesPlan | null = startMin === null ? null : { days: pola.days, startMin };
  // Blok przesunięty w Kalendarzu blisko północy nie blokuje zapisu innych pól
  const bezZmian =
    saved !== null && plan !== null && seriesLabel(saved) === seriesLabel(plan) && seriesLength(planHours, saved.days.length) === seriesLength(hours, plan.days.length);
  return {
    on,
    hours,
    ...pola,
    plan,
    busy,
    // Nietknięty blok ma długość z Kalendarza, zmieniony dostanie ją z planu
    durationMin: bezZmian ? saved.durationMin : undefined,
    // do zapisu; przy błędach okno i tak nie zapisuje
    value: on ? plan : null,
    errors: { dni: on && pola.days.length === 0, godzina: on && !bezZmian && (plan === null || !seriesValid(plan, hours).time) },
    toggle(v: boolean) {
      setOn(v);
      if (v) wczytaj();
    },
    setHours(h: number) {
      godziny.current = h;
      setHours(h);
      if (!wybrane.current) setPola(naPola(suggestSeries(h, busy ?? [], today)));
    },
    set(v: Partial<typeof pola>) {
      wybrane.current = true;
      setPola({ ...pola, ...v });
    },
    focusError() {
      if (pola.days.length === 0) document.getElementById(ID_DNI)?.querySelector("button")?.focus();
      else document.getElementById(ID_GODZINY)?.focus();
    },
  };
}
export type Series = ReturnType<typeof useSeries>;

export function HoursStepper({ series }: { series: Series }) {
  return (
    <span role="group" aria-label="Godzin w tygodniu" className="inline-flex flex-none items-center self-start overflow-hidden rounded-md border border-black/10 bg-white shadow-xs">
      <button type="button" aria-label="Mniej godzin w tygodniu" disabled={series.hours <= 1} onClick={() => series.setHours(series.hours - 1)} className={KROK}>
        −
      </button>
      <span aria-live="polite" className="grid h-[30px] min-w-12 place-items-center border-x border-black/10 font-mono text-xs tabular-nums">
        {`${series.hours} h`}
      </span>
      <button type="button" aria-label="Więcej godzin w tygodniu" disabled={series.hours >= 40} onClick={() => series.setHours(series.hours + 1)} className={KROK}>
        +
      </button>
    </span>
  );
}

export function SeriesForm({
  series,
  tried,
  active,
  start,
  due,
  data,
}: {
  series: Series;
  // Błędy widać dopiero po próbie zapisu
  tried: boolean;
  // Stan „W toku”: bloki ruszają od razu
  active: boolean;
  start: IsoDate | null;
  due: IsoDate | null;
  data: ProjectsData;
}) {
  const opis = series.plan && seriesText(series.plan, series.hours, { active, from: start, due, today: data.today, nowMin: data.nowMin, busy: series.busy, durationMin: series.durationMin });
  const bezDni = tried && series.errors.dni;
  const zlaGodzina = tried && series.errors.godzina;

  return (
    <div className="flex flex-none flex-col gap-3 rounded-[8px] border border-black/[.07] p-3.5">
      <div className="flex flex-wrap gap-4">
        <div className={FLD}>
          <span className={ETYKIETA}>Dni</span>
          <ToggleGroup
            id={ID_DNI}
            type="multiple"
            aria-label="Dni tygodnia"
            aria-describedby={bezDni ? `${ID_DNI}-blad` : undefined}
            value={series.days.map(String)}
            onValueChange={(v) => series.set({ days: v.map(Number).sort((a, b) => a - b) })}
            spacing={1.5}
          >
            {(data.weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7]).map((d) => (
              <ToggleGroupItem key={d} value={String(d)} aria-label={DNI_PELNE[d].toLowerCase()} className={cn(CHIP_OKNA, "w-10 px-0")}>
                {DNI_SKROT[d][0].toUpperCase() + DNI_SKROT[d].slice(1)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className={FLD}>
          <label htmlFor={ID_GODZINY} className={ETYKIETA}>
            Godzina
          </label>
          <Input
            id={ID_GODZINY}
            aria-label="Godzina bloków"
            placeholder="gg:mm"
            maxLength={5}
            autoComplete="off"
            value={series.time}
            aria-invalid={zlaGodzina}
            aria-describedby={zlaGodzina ? `${ID_GODZINY}-blad` : undefined}
            onChange={(e) => series.set({ time: e.target.value })}
            className={cn(POLE, "w-[84px] font-sans")}
          />
        </div>
      </div>
      {bezDni && (
        <span id={`${ID_DNI}-blad`} role="alert" className={FERR}>
          {BRAK_DNI}
        </span>
      )}
      {zlaGodzina && (
        <span id={`${ID_GODZINY}-blad`} role="alert" className={FERR}>
          {ZLA_GODZINA}
        </span>
      )}
      {opis?.sum && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="m-0 text-[13px] leading-5 font-medium">{opis.sum}</p>
            <p className="m-0 text-xs leading-4 text-[#52525b]">{opis.when}</p>
          </div>
          {opis.warn && <p className="m-0 text-xs leading-[18px] text-[#7a5a06]">{opis.warn}</p>}
        </div>
      )}
    </div>
  );
}
