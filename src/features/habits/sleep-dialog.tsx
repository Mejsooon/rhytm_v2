"use client";

// Okno wpisu snu (CMHabits .dlg, SD). Zapis nieoptymistyczny: w trakcie zapisu okno jest zablokowane,
// błąd zostaje w oknie, a sukces zamyka je i pokazuje toast z „Cofnij”.
import { useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { hhmm, parseHour } from "@/features/sport/model";
import { ETYKIETA, FERR, FLD, KROK, POLE, SEGMENT, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { dataKrotko } from "@/features/sport/week-model";
import { CHIP } from "@/features/today/move-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { deleteSleepLog, saveSleepLog } from "./actions";
import { SLEEP_TAGS, TAG_LABELS } from "./schemas";
import { nightTitle, sleepMinutes, type SleepLog } from "./sleep";
import { formatDuration } from "./text";

export const SAMOPOCZUCIE = ["Fatalnie", "Słabo", "OK", "Dobrze", "Świetnie"];
// „wt. 17.11”; poniedziałek w makiecie Nawyków to „pn.”, w Sporcie „pon.”
const nocKrotko = (d: IsoDate) => dataKrotko(d).replace("pon.", "pn.");
type Wpis = Omit<SleepLog, "date">;
// wakeups null = stary wpis bez liczby pobudek: widać 0, ale zapis jej nie zmyśla
const NOWY_WPIS: Wpis = { sleptAt: "23:30", wokeAt: "07:00", feeling: null, tags: [], note: null, wakeups: 0 };
const OBWOD = 2 * Math.PI * 46;
const KWADRANS = "h-[34px] rounded-[8px] border-[#e4e4e7] px-0 text-xs font-normal text-[#52525b] shadow-none hover:bg-[#f4f4f5]";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Dzień pobudki; starszy niż trzy ostatnie noce dostaje czwarty przycisk
  date: IsoDate;
  // Wszystkie znane wpisy: okno startuje z wpisem z tego dnia (jeśli jest), a po zmianie nocy ładuje jej wpis
  logs: SleepLog[];
  goalMin: number;
  clock: "24" | "12";
  today: IsoDate;
};

export function SleepDialog({ open, ...props }: Props) {
  // Formularz montujemy dopiero przy otwarciu, więc każde otwarcie zaczyna od świeżych wartości
  return open ? <SleepForm {...props} /> : null;
}

function SleepForm({ onOpenChange, date: dataStartowa, logs, goalMin, clock, today }: Omit<Props, "open">) {
  const [date, setDate] = useState(dataStartowa);
  const zapisany = logs.find((l) => l.date === date);
  // Niezapisane zmiany osobno dla każdej nocy, dopóki okno jest otwarte
  const [szkice, setSzkice] = useState<Partial<Record<IsoDate, Wpis>>>({});
  const wpis: Wpis = szkice[date] ?? zapisany ?? NOWY_WPIS;
  const { sleptAt, wokeAt, feeling, tags, wakeups, note } = wpis;
  const zmien = (z: Partial<Wpis>) => setSzkice((s) => ({ ...s, [date]: { ...wpis, ...z } }));
  // Błąd godzin jest ogłaszany dopiero po próbie zapisu, nie w trakcie pisania
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  // Każda noc pokazuje swój szkic albo zapisany wpis. Między nocami bez wpisu wpisane wartości przechodzą dalej
  // (poprawka źle wybranej nocy), o ile nowa noc nie ma własnego szkicu.
  function zmienDate(nowa: IsoDate) {
    const szkic = szkice[date];
    if (szkic && !zapisany && !szkice[nowa] && !logs.some((l) => l.date === nowa)) setSzkice({ ...szkice, [nowa]: szkic });
    setDate(nowa);
    setBlad("");
    setProba(false);
  }

  const noce = [today, addDays(today, -1), addDays(today, -2)];
  if (!noce.includes(dataStartowa)) noce.push(dataStartowa);

  const zasniecie = parseHour(sleptAt);
  const pobudka = parseHour(wokeAt);
  const minuty = zasniecie !== null && pobudka !== null ? sleepMinutes(hhmm(zasniecie), hhmm(pobudka)) : null;
  const brakuje = goalMin - (minuty ?? 0);
  const bladGodzin =
    zasniecie === null || pobudka === null
      ? "Wpisz godziny w formacie GG:MM, np. 23:30."
      : minuty === null
        ? "Godziny zaśnięcia i pobudki muszą się różnić."
        : "";

  // Ostatnie 7 nocy do dziś, a dla starszej nocy do niej; ta noc bierze wartość z okna
  const koniec = noce.indexOf(date) < 3 ? today : date;
  const siedem = [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const d = addDays(koniec, -n);
    const l = logs.find((x) => x.date === d);
    return { d, m: d === date ? minuty : l ? sleepMinutes(l.sleptAt, l.wokeAt) : null };
  });

  const pola = [
    { etykieta: "Zaśnięcie", tekst: sleptAt, min: zasniecie, ustaw: (t: string) => zmien({ sleptAt: t }) },
    { etykieta: "Pobudka", tekst: wokeAt, min: pobudka, ustaw: (t: string) => zmien({ wokeAt: t }) },
  ];

  async function zapisz() {
    setProba(true);
    if (zasniecie === null || pobudka === null || minuty === null)
      return document.getElementById(zasniecie === null ? "sen-Zaśnięcie" : "sen-Pobudka")?.focus();
    setBlad("");
    const w = await wyslij(() =>
      saveSleepLog({
        date,
        sleptAt: hhmm(zasniecie),
        wokeAt: hhmm(pobudka),
        feeling,
        tags,
        note: note?.trim() ? note : null,
        wakeups,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    undoToast(`Zapisano sen: ${formatDuration(minuty)} h, ${nocKrotko(date)}`, () => (zapisany ? saveSleepLog(zapisany) : deleteSleepLog(date)));
    onOpenChange(false);
  }

  return (
    <SportDialog
      title={zapisany ? "Edytuj wpis snu" : "Wpis snu"}
      description={`${nightTitle(date)}${zapisany ? " · zapisane wcześniej" : ""}`}
      pending={pending}
      onClose={() => onOpenChange(false)}
      info={
        blad ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[240px]")}>
            {blad}
          </p>
        ) : (
          <span className="mr-auto text-xs text-[#52525b]">Zapis trafi do wykresu snu</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {zapisany ? "Zapisz zmiany" : "Zapisz sen"}
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Noc</span>
        <ToggleGroup type="single" variant="outline" aria-label="Dzień pobudki" value={date} onValueChange={(v) => v && zmienDate(v)}>
          {noce.map((d) => (
            <ToggleGroupItem key={d} value={d} className={SEGMENT}>
              {`${d === today ? "dziś, " : ""}${nocKrotko(d)}`}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="grid flex-none grid-cols-[minmax(0,1fr)_112px] items-center gap-5">
        <div className="flex flex-col gap-3">
          {pola.map((p) => (
            <div key={p.etykieta} className={FLD}>
              <span className={ETYKIETA}>
                {p.etykieta}
                {clock === "12" && p.min !== null && (
                  <span className="ml-2 tracking-normal text-[#52525b]">{formatClockTime(Math.floor(p.min / 60), p.min % 60, clock)}</span>
                )}
              </span>
              <span className="grid grid-cols-[48px_minmax(0,1fr)_48px] items-center gap-1.5">
                <Button
                  variant="outline"
                  className={KWADRANS}
                  aria-label={`${p.etykieta}: 15 minut wcześniej`}
                  disabled={p.min === null}
                  onClick={() => p.min !== null && p.ustaw(hhmm((p.min + 1425) % 1440))}
                >
                  −15
                </Button>
                <Input
                  id={`sen-${p.etykieta}`}
                  aria-label={p.etykieta}
                  className={cn(POLE, "text-center font-sans text-[15px] font-semibold")}
                  placeholder="gg:mm"
                  autoComplete="off"
                  value={p.tekst}
                  aria-invalid={p.min === null}
                  onChange={(e) => {
                    setProba(false);
                    p.ustaw(e.target.value);
                  }}
                />
                <Button
                  variant="outline"
                  className={KWADRANS}
                  aria-label={`${p.etykieta}: 15 minut później`}
                  disabled={p.min === null}
                  onClick={() => p.min !== null && p.ustaw(hhmm((p.min + 15) % 1440))}
                >
                  +15
                </Button>
              </span>
            </div>
          ))}
          {bladGodzin && (
            // Nowy element po próbie, bo czytnik ogłasza alert tylko przy wstawieniu
            <span key={proba ? "alert" : "opis"} role={proba ? "alert" : undefined} className={FERR}>
              {bladGodzin}
            </span>
          )}
        </div>
        <div className="relative size-28">
          <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
            <circle cx="56" cy="56" r="46" fill="none" stroke="#eef2ef" strokeWidth="10" />
            {minuty !== null && (
              <circle
                className="transition-[stroke-dasharray,stroke] duration-[800ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
                cx="56"
                cy="56"
                r="46"
                fill="none"
                stroke={brakuje <= 0 ? "#3f7350" : brakuje <= 60 ? "#6b9a78" : "#d0a93c"}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${Math.min(1, minuty / goalMin) * OBWOD} ${OBWOD}`}
                transform="rotate(-90 56 56)"
              />
            )}
          </svg>
          <div role="group" aria-label="Czas snu" className="absolute inset-0 grid place-content-center text-center">
            <b className="font-mono text-[22px] leading-[26px] font-semibold tabular-nums">{minuty === null ? "—" : formatDuration(minuty)}</b>
            <span className="text-[11px] leading-[14px] text-muted-foreground">{`z ${formatDuration(goalMin)}`}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-none items-end justify-between gap-4 rounded-[12px] border border-[#f0f0f2] bg-[#fafafa] px-3.5 py-3">
        <div
          role="img"
          aria-label={`Ostatnie 7 nocy: ${siedem.map((n) => `${nocKrotko(n.d)} ${n.m === null ? "brak wpisu" : `${formatDuration(n.m)} h`}`).join(", ")}`}
          className="grid h-16 max-w-[300px] flex-1 grid-cols-7 items-end gap-2"
        >
          {siedem.map((n) => (
            <span key={n.d} className="flex h-full flex-col items-center justify-end gap-[3px]">
              <i
                className="block w-full rounded-t-[4px] rounded-b-[2px] transition-[height] duration-[400ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
                style={{
                  height: n.m === null ? 2 : `${Math.min(100, Math.round((n.m / 600) * 100))}%`,
                  background: n.m === null ? "#e4e4e7" : n.d === date ? "#2f5239" : n.m < goalMin - 30 ? "#ecdcab" : "#c9dccd",
                }}
              />
              <span className="text-[11px] leading-3 text-muted-foreground">{Number(n.d.slice(8))}</span>
            </span>
          ))}
        </div>
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-[6px] px-[9px] text-xs font-medium whitespace-nowrap",
            minuty === null ? "bg-[#f4f4f5] text-[#52525b]" : brakuje > 0 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
          )}
        >
          {minuty === null
            ? "uzupełnij godziny"
            : brakuje > 0
              ? `${formatDuration(brakuje)} h do celu`
              : `cel ${goalMin % 60 === 0 ? goalMin / 60 : formatDuration(goalMin)} h osiągnięty`}
        </span>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Samopoczucie po pobudce</span>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Samopoczucie"
          // Drugi klik zdejmuje wybór: samopoczucie jest opcjonalne
          value={feeling === null ? "" : String(feeling)}
          onValueChange={(v) => zmien({ feeling: v ? Number(v) : null })}
          className="grid w-full grid-cols-5"
        >
          {SAMOPOCZUCIE.map((etykieta, i) => (
            <ToggleGroupItem key={etykieta} value={String(i + 1)} className={cn(SEGMENT, "h-[46px] w-full flex-col gap-0 text-xs leading-[14px]")}>
              <b className="font-mono text-sm leading-4 font-semibold tabular-nums">{i + 1}</b> {etykieta}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="grid flex-none grid-cols-[1fr_150px] gap-4">
        <div className={FLD}>
          <span className={ETYKIETA}>
            Co mogło wpłynąć <span className="text-[#52525b]">kilka naraz</span>
          </span>
          <ToggleGroup type="multiple" aria-label="Co mogło wpłynąć" value={tags} onValueChange={(v) => zmien({ tags: v })} spacing={1.5} className="flex-wrap">
            {SLEEP_TAGS.map((t) => (
              <ToggleGroupItem key={t} value={t} className={CHIP}>
                {TAG_LABELS[t]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className={FLD}>
          <span className={ETYKIETA}>Pobudki w nocy</span>
          <div role="group" aria-label="Pobudki w nocy" className="flex items-center gap-2.5">
            <Button variant="outline" aria-label="Mniej" className={KROK} onClick={() => zmien({ wakeups: Math.max(0, (wakeups ?? 0) - 1) })}>
              −
            </Button>
            <b aria-live="polite" className="min-w-[18px] text-center font-mono text-base font-semibold tabular-nums">
              {wakeups ?? 0}
            </b>
            <Button variant="outline" aria-label="Więcej" className={KROK} onClick={() => zmien({ wakeups: Math.min(9, (wakeups ?? 0) + 1) })}>
              +
            </Button>
          </div>
        </div>
      </div>

      <label className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input
          className={cn(POLE, "font-sans")}
          placeholder="np. sąsiedzi, późna kawa, sen o egzaminie"
          autoComplete="off"
          maxLength={1000}
          value={note ?? ""}
          onChange={(e) => zmien({ note: e.target.value })}
        />
      </label>
    </SportDialog>
  );
}
