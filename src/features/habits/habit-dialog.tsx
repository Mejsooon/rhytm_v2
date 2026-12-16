"use client";

// Okno nowego i edytowanego nawyku (CMHabits .dlg.wide, HD0). Zapis nieoptymistyczny: w trakcie zapisu okno jest
// zablokowane, błąd zostaje w oknie, a sukces zamyka je i pokazuje toast z „Cofnij”.
import { useState } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { showLimit } from "@/features/plan/limits";
import { hhmm, parseHour } from "@/features/sport/model";
import { BTN, ETYKIETA, FERR, FLD, KROK, POLE, SEGMENT, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { createHabit, discardHabit, setHabitArchived, undoHabitArchive, undoHabitEdit, updateHabit } from "./actions";
import type { BlockSeries } from "./block-items";
import { HABIT_ICONS, HABIT_PALETTE, HabitIcon } from "./habit-icon";
import {
  activeVersion,
  archivedSince,
  isMinutes,
  linkOn,
  TODAY_LIMIT,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type ScheduleType,
} from "./model";
import { describeSchedule, restoredNote, SKROTY_DNI } from "./text";

const TRYBY: [ScheduleType, string][] = [
  ["daily", "Codziennie"],
  ["weekdays", "Wybrane dni"],
  ["times_per_week", "X razy w tygodniu"],
];
// Indeks 0 = poniedziałek
const PELNE = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];

const KARTA =
  "h-auto flex-1 shrink flex-col items-start justify-start gap-px rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left text-sm leading-5 whitespace-normal text-[#18181b] hover:border-[#c4c4cc] hover:bg-white hover:text-[#18181b] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#f6faf7] data-[state=on]:text-[#18181b]";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Podany nawyk = tryb edycji
  habit?: Habit;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  today: IsoDate;
  // Trwające serie bloków do wyboru
  series: BlockSeries[];
  // Nawyki z archiwum: ta sama nazwa w nowym nawyku proponuje przywrócenie
  archived: { id: string; name: string; note: string }[];
  // Podpowiedź z pustego stanu wypełnia nowe okno
  preset?: {
    name: string;
    icon: HabitIconKey;
    color: HabitColorKey;
    goal?: { qty: number; unit: string };
    countsReading?: boolean;
    remindAt?: string;
  };
  // Ile innych nawyków jest już pokazywanych na Dziś (limit TODAY_LIMIT)
  naDzisTeraz: number;
};

export function HabitDialog({ open, ...props }: Props) {
  // Formularz montujemy dopiero przy otwarciu, więc każde otwarcie zaczyna od świeżych wartości
  return open ? <HabitForm {...props} /> : null;
}

function HabitForm({ onOpenChange, habit, weekStart, clock, today, series, archived, preset, naDzisTeraz }: Omit<Props, "open">) {
  // Edycja: wartości z wersji obowiązującej dziś (gdy wszystkie są z przyszłości — pierwsza)
  const wersja = habit ? (activeVersion(habit, today) ?? habit.schedules[0] ?? null) : null;
  const powiazanie = habit ? linkOn(habit, today) : null;
  // Seria spoza listy już się skończyła: nawyk jest wtedy osobno na liście
  const blokTeraz = series.find((s) => s.id === powiazanie?.blockId)?.id ?? null;

  const [name, setName] = useState(habit?.name ?? preset?.name ?? "");
  const [ikona, setIkona] = useState<HabitIconKey>(habit?.icon ?? preset?.icon ?? "act");
  const [kolor, setKolor] = useState<HabitColorKey>(habit?.color ?? preset?.color ?? "szalwia");
  const celStart = habit ? habit.goalQty : preset?.goal?.qty;
  const [cel, setCel] = useState(celStart ? "ilosc" : "zrobione");
  const [ilosc, setIlosc] = useState(celStart ? String(celStart).replace(".", ",") : "20");
  const [jednostka, setJednostka] = useState(habit?.goalUnit ?? preset?.goal?.unit ?? "min");
  const [czytanie, setCzytanie] = useState(habit?.countsReading ?? preset?.countsReading ?? false);
  const [tryb, setTryb] = useState<ScheduleType>(wersja?.type ?? "daily");
  const [dni, setDni] = useState<number[]>(wersja?.type === "weekdays" ? wersja.weekdays : [1, 2, 3, 4, 5]);
  const [razy, setRazy] = useState(wersja?.timesPerWeek ?? 3);
  const [wBloku, setWBloku] = useState(blokTeraz !== null);
  const [blok, setBlok] = useState(blokTeraz ?? series[0]?.id ?? null);
  const [przypomnienie, setPrzypomnienie] = useState(habit ? habit.remindAt !== null : true);
  const [godzina, setGodzina] = useState(habit?.remindAt ?? preset?.remindAt ?? "08:00");
  const [naDzis, setNaDzis] = useState(habit?.showOnToday ?? naDzisTeraz < TODAY_LIMIT);
  // Puste pola świecą na czerwono dopiero po próbie zapisu
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const nazwa = name.trim();
  const liczba = Number(ilosc.replace(",", "."));
  const zlaIlosc = cel === "ilosc" && !(liczba > 0);
  const zlaJednostka = cel === "ilosc" && jednostka.trim() === "";
  const wMinutach = cel === "ilosc" && isMinutes(jednostka);
  const bezDni = tryb === "weekdays" && dni.length === 0;
  const minuty = parseHour(godzina);
  const zlaGodzina = przypomnienie && minuty === null;
  const godzinaTekst = minuty === null ? "" : formatClockTime(Math.floor(minuty / 60), minuty % 60, clock);

  const planowany = (d: IsoDate) => tryb !== "weekdays" || dni.includes(weekdayOf(d));
  const opisDni = describeSchedule({ validFrom: today, type: "weekdays", weekdays: dni, timesPerWeek: null });
  const harmonogram =
    tryb === "times_per_week"
      ? `${razy}× w tygodniu`
      : tryb === "daily" || dni.length === 7
        ? "Codziennie"
        : bezDni
          ? "wybierz dni"
          : opisDni.replaceAll(", ", " · ");
  // Dni od pierwszego dnia tygodnia z profilu
  const tydzien = weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7];

  const wybranaSeria = wBloku ? series.find((s) => s.id === blok) : undefined;
  const blokNieObejmuje = wybranaSeria && tydzien.some((n) => (tryb !== "weekdays" || dni.includes(n)) && !wybranaSeria.weekdays.includes(n));
  // Limit dotyczy tylko włączenia: nawyk już pokazywany na Dziś niczego nie traci
  const pelneDzis = !naDzis && !habit?.showOnToday && naDzisTeraz >= TODAY_LIMIT;
  const zArchiwum = habit ? undefined : archived.find((a) => a.name.trim().toLowerCase() === nazwa.toLowerCase());

  // Zapis pomija harmonogram nawyku z archiwum (inaczej by go po cichu przywrócił); blok zapisuje się normalnie
  const wArchiwum = habit !== undefined && archivedSince(habit, today) !== null;
  const pierwszyRaz = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).find(planowany);
  const stopka = bezDni
    ? "Brakuje dni harmonogramu"
    : wArchiwum
      ? "Nawyk jest w archiwum"
      : planowany(today)
        ? `Dziś (${PELNE[weekdayOf(today) - 1]}) już w planie`
        : `Pierwszy raz: ${pierwszyRaz ? PELNE[weekdayOf(pierwszyRaz) - 1] : ""}`;

  async function zapisz() {
    setProba(true);
    const brakuje = !nazwa ? "nawyk-nazwa" : zlaIlosc ? "nawyk-ilosc" : zlaJednostka ? "nawyk-jednostka" : zlaGodzina ? "nawyk-godzina" : null;
    if (brakuje) return document.getElementById(brakuje)?.focus();
    if (bezDni) return;
    setBlad("");
    const wybranyBlok = wBloku ? blok : null;
    const dane = {
      name: nazwa,
      schedule: {
        type: tryb,
        weekdays: tryb === "weekdays" ? dni : [],
        timesPerWeek: tryb === "times_per_week" ? razy : null,
      },
      remindAt: przypomnienie && minuty !== null ? hhmm(minuty) : null,
      showOnToday: naDzis,
      // Przy nowym zwykłym nawyku nie wysyłamy celu; przy edycji null go czyści
      goal: cel === "ilosc" ? { qty: liczba, unit: jednostka.trim() } : habit?.goalQty ? null : undefined,
      // Przy innej jednostce niż minuty przełącznika nie ma, więc nie zapisujemy go jako włączony
      countsReading: wMinutach && czytanie,
      icon: ikona,
      color: kolor,
      // Niezmieniony blok zostaje nietknięty, razem z powiązaniami od przyszłej daty
      blockId: wybranyBlok === blokTeraz ? undefined : wybranyBlok,
    };
    if (habit) {
      const w = await wyslij(() => updateHabit(habit.id, dane));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const { undo } = w;
      undoToast(`Zapisano zmiany w „${nazwa}”`, undo && (() => undoHabitEdit(habit.id, undo)));
    } else {
      const w = await wyslij(() => createHabit(dane));
      if (!w) return;
      if (!w.ok) {
        showLimit(w);
        return setBlad(w.message);
      }
      const { id } = w;
      undoToast(`Dodano „${nazwa}”${planowany(today) ? ", jest już na dziś" : ""}`, id ? () => discardHabit(id) : undefined);
    }
    onOpenChange(false);
  }

  async function przywroc(a: { id: string; name: string }) {
    setBlad("");
    const w = await wyslij(() => setHabitArchived(a.id, false, { fitToday: true }));
    if (!w) return;
    if (!w.ok) {
      showLimit(w);
      return setBlad(w.message);
    }
    const { undo, hiddenFromToday } = w;
    undoToast(
      `Przywrócono „${a.name}” z historią${restoredNote(hiddenFromToday)}`,
      undo && (() => undoHabitArchive(a.id, undo)),
    );
    onOpenChange(false);
  }

  return (
    <SportDialog
      wide
      title={habit ? "Edytuj nawyk" : "Nowy nawyk"}
      description={habit ? "Zmiana harmonogramu i celu nie przelicza przeszłych dni." : "Pojawi się w tabeli nawyków i na ekranie Dziś."}
      pending={pending}
      onClose={() => onOpenChange(false)}
      info={
        blad ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[360px]")}>
            {blad}
          </p>
        ) : (
          <span className="mr-auto text-xs text-[#52525b]">{stopka}</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {habit ? "Zapisz zmiany" : "Dodaj nawyk"}
        </Button>
      }
    >
      <div className="flex flex-none items-start gap-3.5">
        <span className="mt-1">
          <HabitIcon icon={ikona} color={kolor} size="lg" />
        </span>
        <label className={cn(FLD, "flex-1")}>
          <span className={ETYKIETA}>Nazwa</span>
          <Input
            id="nawyk-nazwa"
            className={cn(POLE, "font-sans")}
            placeholder="np. Woda 2 l, Czytanie 20 min"
            autoComplete="off"
            maxLength={80}
            value={name}
            aria-invalid={proba && !nazwa}
            onChange={(e) => setName(e.target.value)}
          />
          {proba && !nazwa && (
            <span role="alert" className={FERR}>
              Wpisz nazwę nawyku.
            </span>
          )}
        </label>
      </div>

      {zArchiwum && (
        <div
          role="status"
          className="flex flex-none items-center gap-2 rounded-[10px] border border-[#d3ddfa] bg-[#eef2fd] py-2 pr-2 pl-3 text-[13px] leading-[18px] text-[#1d3b8f] motion-safe:animate-[rh-mnin_.2s_ease-out_both]"
        >
          <RotateCcw aria-hidden="true" className="size-[15px] flex-none" />
          <span className="min-w-0 flex-1">{`„${zArchiwum.name}” jest w archiwum: ${zArchiwum.note}. Przywrócony liczy serię dalej.`}</span>
          <Button
            variant="outline"
            className={cn(BTN, "h-8 px-3 text-[13.5px] text-[#18181b]")}
            disabled={pending}
            onClick={() => void przywroc(zArchiwum)}
          >
            Przywróć z historią
          </Button>
        </div>
      )}

      <div className="grid flex-none grid-cols-2 gap-4">
        <div className={FLD}>
          <span className={ETYKIETA}>Ikona</span>
          <ToggleGroup
            type="single"
            aria-label="Ikona"
            value={ikona}
            onValueChange={(v) => v && setIkona(v as HabitIconKey)}
            spacing={1.5}
            className="grid grid-cols-[repeat(5,34px)]"
          >
            {HABIT_ICONS.map((i) => (
              <ToggleGroupItem
                key={i.key}
                value={i.key}
                aria-label={i.label}
                className="size-[34px] min-w-0 rounded-[9px] border border-[#e4e4e7] bg-white p-0 text-[#3f3f46] hover:bg-[#f4f4f5] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={i.d} />
                </svg>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className={FLD}>
          <span className={ETYKIETA}>Kolor</span>
          <ToggleGroup
            type="single"
            aria-label="Kolor"
            value={kolor}
            onValueChange={(v) => v && setKolor(v as HabitColorKey)}
            spacing={2.5}
            className="pt-1.5"
          >
            {HABIT_PALETTE.map((k) => (
              <ToggleGroupItem
                key={k.key}
                value={k.key}
                aria-label={k.label}
                className="size-6 min-w-0 rounded-[6px] p-0 transition-[box-shadow,transform] duration-150 hover:scale-[1.08] data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
                // Kolor inline przebija tło stanu „on” z ToggleGroup
                style={{ background: k.dot }}
              />
            ))}
          </ToggleGroup>
        </div>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Cel na dzień</span>
        <div className="flex items-center gap-2.5">
          <ToggleGroup type="single" variant="outline" aria-label="Cel na dzień" value={cel} onValueChange={(v) => v && setCel(v)}>
            <ToggleGroupItem value="zrobione" className={SEGMENT}>
              Zrobione / nie
            </ToggleGroupItem>
            <ToggleGroupItem value="ilosc" className={SEGMENT}>
              Ilość
            </ToggleGroupItem>
          </ToggleGroup>
          {cel === "ilosc" && (
            <span className="grid grid-cols-[80px_90px] gap-1.5">
              <Input
                id="nawyk-ilosc"
                aria-label="Ilość"
                className={cn(POLE, "font-sans")}
                inputMode="decimal"
                autoComplete="off"
                maxLength={8}
                value={ilosc}
                aria-invalid={proba && zlaIlosc}
                onChange={(e) => setIlosc(e.target.value)}
              />
              <Input
                id="nawyk-jednostka"
                aria-label="Jednostka"
                className={cn(POLE, "font-sans")}
                autoComplete="off"
                maxLength={12}
                value={jednostka}
                aria-invalid={proba && zlaJednostka}
                onChange={(e) => setJednostka(e.target.value)}
              />
            </span>
          )}
        </div>
        <span className="text-xs leading-4 text-[#52525b]">
          {cel !== "ilosc"
            ? "Jedno kliknięcie w tabeli odhacza dzień."
            : `Możesz odhaczać częściowo${zlaIlosc ? "" : `, np. ${String(liczba / 2).replace(".", ",")} z ${ilosc} ${jednostka}`}. Dzień liczy się po osiągnięciu celu.`}
        </span>
        {proba && (zlaIlosc || zlaJednostka) && (
          <span role="alert" className={FERR}>
            Wpisz liczbę większą od zera i jednostkę.
          </span>
        )}
        {wMinutach && (
          <SwitchRow label="Licz jako czytanie" hint="Minuty dodają się do czasu w Nauce" checked={czytanie} onChange={setCzytanie} />
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Harmonogram</span>
        <ToggleGroup type="single" variant="outline" aria-label="Harmonogram" disabled={wArchiwum} value={tryb} onValueChange={(v) => v && setTryb(v as ScheduleType)}>
          {TRYBY.map(([k, etykieta]) => (
            <ToggleGroupItem key={k} value={k} className={SEGMENT}>
              {etykieta}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {tryb === "weekdays" && (
          <ToggleGroup
            type="multiple"
            aria-label="Dni tygodnia"
            disabled={wArchiwum}
            value={dni.map(String)}
            onValueChange={(v) => setDni(v.map(Number).sort((a, b) => a - b))}
            spacing={0.75}
            className="grid w-full grid-cols-7 rounded-[10px] bg-[#f0f0f2] p-[3px]"
          >
            {tydzien.map((n) => (
              <ToggleGroupItem
                key={n}
                value={String(n)}
                aria-label={PELNE[n - 1]}
                className="h-9 w-full rounded-[8px] px-0 text-[13px] text-[#52525b] hover:bg-white/60 hover:text-[#52525b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.12)]"
              >
                {SKROTY_DNI[n - 1]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {tryb === "times_per_week" && (
          <div className="flex items-center gap-2.5">
            <Button variant="outline" aria-label="Mniej" className={KROK} disabled={wArchiwum || razy <= 1} onClick={() => setRazy(razy - 1)}>
              −
            </Button>
            <b aria-live="polite" className="min-w-[18px] text-center font-mono text-base font-semibold tabular-nums">
              {razy}
            </b>
            <Button variant="outline" aria-label="Więcej" className={KROK} disabled={wArchiwum || razy >= 6} onClick={() => setRazy(razy + 1)}>
              +
            </Button>
            <span className="text-[13px] leading-[18px] text-[#52525b]">razy w tygodniu, w dowolne dni</span>
          </div>
        )}
        <span
          // Nowy element, bo czytnik ogłasza alert tylko przy wstawieniu
          key={proba && bezDni ? "blad" : "opis"}
          role={proba && bezDni ? "alert" : undefined}
          className={proba && bezDni ? FERR : "text-xs leading-4 text-[#52525b]"}
        >
          {wArchiwum
            ? "Harmonogram zmienisz po przywróceniu nawyku."
            : bezDni
              ? "Zaznacz co najmniej jeden dzień."
              : tryb === "times_per_week"
                ? `Seria liczy pełne tygodnie z ${razy} ${razy === 1 ? "odhaczeniem" : "odhaczeniami"}.`
                : tryb === "daily"
                  ? "Seria liczy kolejne dni."
                  : `Seria liczy tylko zaznaczone dni (${dni.length} w tygodniu); pozostałe jej nie psują.`}
        </span>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>W planie dnia</span>
        <ToggleGroup
          type="single"
          aria-label="W planie dnia"
          value={wBloku ? "blok" : "lista"}
          onValueChange={(v) => v && setWBloku(v === "blok")}
          spacing={2}
          className="w-full items-stretch"
        >
          <ToggleGroupItem value="lista" className={KARTA}>
            <b className="text-base leading-5 font-medium">Osobno na liście</b>
            <span className="text-xs leading-4 font-normal text-muted-foreground">odhaczasz o dowolnej porze</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="blok" disabled={series.length === 0} className={KARTA}>
            <b className="text-base leading-5 font-medium">Zadanie w bloku</b>
            <span className="text-xs leading-4 font-normal text-muted-foreground">pojawi się w bloku w Kalendarzu</span>
          </ToggleGroupItem>
        </ToggleGroup>
        {wBloku && (
          <ToggleGroup type="single" aria-label="Blok" value={blok ?? ""} onValueChange={(v) => v && setBlok(v)} spacing={1.5} className="w-full flex-wrap">
            {series.map((s) => (
              <ToggleGroupItem key={s.id} value={s.id} className={cn(CHIP, "max-w-full gap-1.5")}>
                <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: s.color ?? "#a1a1aa" }} />
                <span className="truncate">{s.title}</span>
                <span className="font-mono tabular-nums opacity-70">{formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, clock)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {powiazanie && !blokTeraz && !wBloku && (
          <span className="text-xs leading-4 text-[#52525b]">Blok, w którym był ten nawyk, już się skończył.</span>
        )}
        {blokNieObejmuje && <span className="text-xs leading-4 text-[#52525b]">W pozostałe dni nawyk jest tylko na liście.</span>}
        {series.length === 0 && (
          <span className="text-xs leading-4 text-[#52525b]">
            Nie masz powtarzalnych bloków.{" "}
            <Link href="/kalendarz" className="font-medium text-[#2f5239] underline underline-offset-2">
              Dodaj blok w Kalendarzu
            </Link>
          </span>
        )}
      </div>

      <div className="flex flex-none items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <SwitchRow
            label="Przypomnienie"
            hint={
              !przypomnienie
                ? "bez powiadomień"
                : zlaGodzina
                  ? "Wpisz godzinę jako GG:MM"
                  : `push o ${godzinaTekst}${tryb === "weekdays" ? `, tylko w ${bezDni ? "—" : opisDni}` : ""}`
            }
            checked={przypomnienie}
            onChange={setPrzypomnienie}
          />
        </div>
        {przypomnienie && (
          <Input
            id="nawyk-godzina"
            aria-label="Godzina przypomnienia"
            className={cn(POLE, "w-[84px] flex-none font-sans")}
            placeholder="gg:mm"
            autoComplete="off"
            value={godzina}
            aria-invalid={zlaGodzina}
            onChange={(e) => setGodzina(e.target.value)}
          />
        )}
      </div>
      <SwitchRow
        label="Pokazuj na ekranie Dziś"
        hint={
          pelneDzis
            ? `Na Dziś jest już ${TODAY_LIMIT} z ${TODAY_LIMIT} nawyków. Wyłącz któryś w Nawykach i sen, żeby dodać ten.`
            : naDzis
              ? "na liście „Nawyki” w dni z harmonogramu"
              : "tylko tutaj, w tabeli nawyków"
        }
        checked={naDzis}
        disabled={pelneDzis}
        onChange={setNaDzis}
      />

      <div
        role="group"
        aria-label="Podgląd w tabeli nawyków"
        className="grid flex-none grid-cols-[minmax(0,auto)_minmax(108px,1fr)] items-center gap-x-3.5 gap-y-1.5 rounded-[12px] border border-dashed border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-xs leading-4 text-[#52525b]"
      >
        <span className="col-span-full">Podgląd w tabeli</span>
        <span className="flex min-w-0 items-center gap-2.5">
          <HabitIcon icon={ikona} color={kolor} />
          <span className="min-w-0">
            <b className="block truncate text-[13px] leading-[18px] font-medium text-[#18181b]">{nazwa || "Nazwa nawyku"}</b>
            <span className="block truncate">{`${harmonogram}${przypomnienie && godzinaTekst ? ` · przypomnienie ${godzinaTekst}` : ""}`}</span>
          </span>
        </span>
        <span aria-hidden="true" className="inline-flex gap-1">
          {tydzien.map((n) => (
            <i
              key={n}
              className={cn(
                "size-3 rounded-[4px]",
                tryb !== "weekdays" || dni.includes(n)
                  ? "bg-[#e3ede5] shadow-[inset_0_0_0_1px_rgba(47,82,57,.18)]"
                  : "shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]",
              )}
            />
          ))}
        </span>
        {!habit && <span className="col-span-full">seria od pierwszego odhaczenia</span>}
      </div>
    </SportDialog>
  );
}
