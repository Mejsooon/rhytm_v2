"use client";

// Termin bloków nauki (CMLearnCourses .bt, blV): dni, godzina, długość, podsumowanie i zajęte terminy.
// Używa go okno i panel kursu.
import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_PELNE, DNI_SKROT } from "@/features/calendar/pl";
import { hhmm, parseHour } from "@/features/sport/model";
import { FERR, FLD, POLE } from "@/features/sport/sport-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { firstPlanDay, planHits, planLabel, type BusySlot } from "./course-model";
import { CHIP_OKNA, ETYKIETA } from "./genres-dialog";
import type { BlockPlan, LearnData } from "./model";
import { BLOCK_MINUTES } from "./schemas";

// Godzina jako tekst, bo w trakcie wpisywania bywa niepełna
export type BlocksValue = { days: number[]; time: string; durationMin: number };
export const ID_DNI = "bloki-dni";
export const ID_GODZINY = "bloki-godzina";

export const blocksValue = (p: BlockPlan): BlocksValue => ({ days: p.days, time: hhmm(p.startMin), durationMin: p.durationMin });

const dobraGodzina = (v: BlocksValue) => {
  const start = parseHour(v.time);
  return start !== null && start + v.durationMin <= 1440;
};
// Termin do zapisu; null = brak dni, zła godzina albo blok przez północ
export const blocksPlan = (v: BlocksValue): BlockPlan | null =>
  v.days.length > 0 && dobraGodzina(v) ? { days: v.days, startMin: parseHour(v.time)!, durationMin: v.durationMin } : null;

const duza = (s: string) => s[0].toUpperCase() + s.slice(1);

export function BlocksForm({
  value,
  onChange,
  busy,
  tried,
  today,
  nowMin,
  clock,
  weekStart,
  starts,
}: {
  value: BlocksValue;
  onChange: (v: BlocksValue) => void;
  // null = Kalendarz jeszcze nie odpowiedział albo się nie udało: bez „wolny” i bez ostrzeżeń
  busy: BusySlot[] | null;
  // Błędy widać dopiero po próbie zapisu
  tried: boolean;
  today: IsoDate;
  nowMin: number;
  clock: LearnData["clock"];
  weekStart: LearnData["weekStart"];
  // later: kurs planowany, bloki powstaną przy starcie
  starts: "now" | "later";
}) {
  const plan = blocksPlan(value);
  const hits = plan && busy ? planHits(plan, busy, today) : [];
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const razem = value.days.length * value.durationMin;
  const tygodniowo = [razem >= 60 && `${Math.floor(razem / 60)} h`, razem % 60 > 0 && `${razem % 60} min`].filter(Boolean).join(" ");
  const bezDni = tried && value.days.length === 0;
  const zlaGodzina = tried && !dobraGodzina(value);

  return (
    <div className="flex flex-none flex-col gap-3 rounded-[8px] border border-black/[.07] p-3.5">
      <div className={FLD}>
        <span className={ETYKIETA}>Dni</span>
        <ToggleGroup
          id={ID_DNI}
          type="multiple"
          aria-label="Dni tygodnia"
          aria-describedby={bezDni ? `${ID_DNI}-blad` : undefined}
          value={value.days.map(String)}
          onValueChange={(v) => onChange({ ...value, days: v.map(Number).sort((a, b) => a - b) })}
          spacing={1.5}
        >
          {(weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7]).map((d) => (
            <ToggleGroupItem key={d} value={String(d)} aria-label={DNI_PELNE[d].toLowerCase()} className={cn(CHIP_OKNA, "w-10 px-0")}>
              {duza(DNI_SKROT[d])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {bezDni && (
          <span id={`${ID_DNI}-blad`} role="alert" className={FERR}>
            Wybierz przynajmniej jeden dzień.
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        <div className={FLD}>
          <label htmlFor={ID_GODZINY} className={ETYKIETA}>
            Godzina
          </label>
          <Input
            id={ID_GODZINY}
            placeholder="gg:mm"
            maxLength={5}
            autoComplete="off"
            value={value.time}
            aria-invalid={zlaGodzina}
            aria-describedby={zlaGodzina ? `${ID_GODZINY}-blad` : undefined}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            className={cn(POLE, "w-[84px] font-sans")}
          />
        </div>
        <div className={FLD}>
          <span className={ETYKIETA}>Długość</span>
          <ToggleGroup
            type="single"
            aria-label="Długość bloku"
            value={String(value.durationMin)}
            onValueChange={(v) => v && onChange({ ...value, durationMin: Number(v) })}
            spacing={1.5}
            className="flex-wrap"
          >
            {BLOCK_MINUTES.map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className={CHIP_OKNA}>
                {`${n} min`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      {zlaGodzina && (
        <span id={`${ID_GODZINY}-blad`} role="alert" className={FERR}>
          Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.
        </span>
      )}

      {plan && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <p className="m-0 text-[13px] leading-5 font-medium">
            {`${duza(planLabel(plan, clock))}–${godz(plan.startMin + plan.durationMin)} · ${tygodniowo} tygodniowo · ${
              starts === "now" ? `od ${formatDatePl(firstPlanDay(plan, today, nowMin)).slice(0, 5)}` : "od startu kursu"
            }`}
          </p>
          {hits.length > 0 && (
            <p className="m-0 text-xs leading-[18px] text-[#7a5a06]">
              {`${hits.map((h) => `${duza(DNI_SKROT[h.day])} ${godz(plan.startMin)} zajmuje „${h.title}”.`).join(" ")} Możesz zapisać mimo to.`}
            </p>
          )}
          {busy && hits.length === 0 && <p className="m-0 text-xs leading-4 text-[#52525b]">Ten termin jest wolny w najbliższych 2 tygodniach.</p>}
        </div>
      )}
    </div>
  );
}
