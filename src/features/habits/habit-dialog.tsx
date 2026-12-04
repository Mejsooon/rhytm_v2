"use client";

// Okno nowego i edytowanego nawyku wg CHabitDialog.dc.html.
// Zapis nieoptymistyczny (wzór: BlockDialog): w trakcie zapisu okno jest zablokowane,
// błąd zostaje w oknie, sukces zamyka je, a dane odświeża rewalidacja strony.
import { useRef, useState } from "react";

import {
  Button,
  FormDialog,
  Segment,
  Stepper,
  Switch,
  TextField,
  TimePicker,
} from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { createHabit, updateHabit } from "./actions";
import { activeVersion, habitColor, habitInitials, type Habit, type ScheduleType } from "./model";
import { describeSchedule } from "./text";
import { showLimit } from "@/features/plan/limits";

const TRYBY: { value: ScheduleType; label: string }[] = [
  { value: "daily", label: "Codziennie" },
  { value: "weekdays", label: "Wybrane dni" },
  { value: "times_per_week", label: "X razy w tygodniu" },
];

// Numer dnia (1 = pn … 7 = nd) → skrót i pełna nazwa (do aria-label)
const SKROTY = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const PELNE = [
  "poniedziałek",
  "wtorek",
  "środa",
  "czwartek",
  "piątek",
  "sobota",
  "niedziela",
];

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

export function HabitDialog({
  open,
  onOpenChange,
  habit,
  weekStart,
  clock,
  today,
  naDzisTeraz = 0,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Podany nawyk = tryb edycji
  habit?: Habit;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  today: IsoDate;
  // Ile innych nawyków jest już pokazywanych na Dziś (limit 5)
  naDzisTeraz?: number;
}) {
  // Formularz montujemy dopiero przy otwarciu, więc każde otwarcie zaczyna od świeżych wartości
  if (!open) return null;
  return (
    <HabitForm
      onOpenChange={onOpenChange}
      habit={habit}
      weekStart={weekStart}
      clock={clock}
      today={today}
      naDzisTeraz={naDzisTeraz}
    />
  );
}

const LIMIT_DZIS = 5;

function HabitForm({
  onOpenChange,
  habit,
  weekStart,
  clock,
  today,
  naDzisTeraz,
}: {
  onOpenChange: (open: boolean) => void;
  habit?: Habit;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  today: IsoDate;
  naDzisTeraz: number;
}) {
  // Edycja: wartości z wersji obowiązującej dziś (gdy wszystkie są z przyszłości — pierwsza)
  const wersja = habit
    ? (activeVersion(habit, today) ?? habit.schedules[0] ?? null)
    : null;

  const [name, setName] = useState(habit?.name ?? "");
  const [tryb, setTryb] = useState<ScheduleType>(wersja?.type ?? "daily");
  const [dni, setDni] = useState<number[]>(
    wersja?.type === "weekdays" ? wersja.weekdays : [],
  );
  const [razy, setRazy] = useState(wersja?.timesPerWeek ?? 3);
  const [przypomnienie, setPrzypomnienie] = useState(
    habit ? habit.remindAt !== null : false,
  );
  const [godzina, setGodzina] = useState(habit?.remindAt ?? "20:30");
  const [naDzis, setNaDzis] = useState(habit?.showOnToday ?? naDzisTeraz < LIMIT_DZIS);
  const [pelneDzis, setPelneDzis] = useState(false);
  const kolor = habitColor(name);
  const [cel, setCel] = useState<"zrobione" | "ilosc">(habit?.goalQty ? "ilosc" : "zrobione");
  const [ilosc, setIlosc] = useState(habit?.goalQty ? String(habit.goalQty).replace(".", ",") : "");
  const [jednostka, setJednostka] = useState(habit?.goalUnit ?? "");
  const [pending, setPending] = useState(false);
  const [blad, setBlad] = useState("");
  // Blokada podwójnego zapisu (dwa szybkie kliknięcia, zanim stan pending się odświeży)
  const zapisuje = useRef(false);

  // Przyciski dni od pierwszego dnia tygodnia z profilu
  const kolejnosc =
    weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6];

  const nazwa = name.trim();
  const liczba = Number(ilosc.replace(",", "."));
  const celPoprawny = cel === "zrobione" || (liczba > 0 && jednostka.trim() !== "");
  const mozeZapisac =
    nazwa !== "" && celPoprawny && !(tryb === "weekdays" && dni.length === 0) && !pending;

  // Zdanie pod harmonogramem (teksty z makiety)
  let podsumowanie = "Codziennie. Seria liczona w dniach.";
  if (tryb === "weekdays") {
    if (dni.length === 0) podsumowanie = "Wybierz przynajmniej jeden dzień.";
    else if (dni.length === 7)
      podsumowanie = "Wszystkie dni, czyli to samo co „Codziennie”.";
    else
      podsumowanie = `${describeSchedule({ validFrom: today, type: "weekdays", weekdays: dni, timesPerWeek: null })}. Pozostałe dni nie psują serii.`;
  } else if (tryb === "times_per_week") {
    podsumowanie = `${razy}× w tygodniu, dowolne dni. Seria liczona w tygodniach.`;
  }

  let podpisPrzypomnienia = "przypomnienia wyłączone";
  if (przypomnienie) {
    if (tryb === "weekdays") podpisPrzypomnienia = "tylko w dni z harmonogramu";
    else if (tryb === "daily") podpisPrzypomnienia = "codziennie";
    else podpisPrzypomnienia = "w dni bez odhaczenia";
  }

  // Zamknięcie (Esc, tło, ✕) jest blokowane na czas zapisu
  function zmienOtwarcie(otwarte: boolean) {
    if (!otwarte && pending) return;
    onOpenChange(otwarte);
  }

  async function zapisz() {
    if (!mozeZapisac || zapisuje.current) return;
    zapisuje.current = true;
    setPending(true);
    setBlad("");

    const dane = {
      name: nazwa,
      schedule: {
        type: tryb,
        weekdays: tryb === "weekdays" ? [...dni].sort((a, b) => a - b) : [],
        timesPerWeek: tryb === "times_per_week" ? razy : null,
      },
      remindAt: przypomnienie ? godzina : null,
      showOnToday: naDzis,
      // Przy nowym zwykłym nawyku nie wysyłamy celu; przy edycji null go czyści
      goal: cel === "ilosc" ? { qty: liczba, unit: jednostka.trim() } : habit?.goalQty ? null : undefined,
    };

    let wynik: ActionResult;
    try {
      wynik = habit
        ? await updateHabit(habit.id, dane)
        : await createHabit(dane);
    } catch {
      wynik = { ok: false, message: BLAD_ZAPISU };
    }
    if (!wynik.ok) {
      // Po błędzie odblokowujemy okno; po sukcesie zostaje zablokowane aż do zamknięcia (bez mignięcia przycisków)
      zapisuje.current = false;
      setPending(false);
      setBlad(wynik.message);
      showLimit(wynik);
      return;
    }
    onOpenChange(false);
  }

  return (
    <FormDialog
      open
      wide
      onOpenChange={zmienOtwarcie}
      title={habit ? "Edytuj nawyk" : "Nowy nawyk"}
      description="Pojawi się w tabeli nawyków i na ekranie Dziś."
      footer={
        <>
          {!blad && !habit && (
            <span className="mr-auto text-xs text-muted-foreground">Seria zaczyna się od pierwszego odhaczenia</span>
          )}
          {blad && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {blad}
            </p>
          )}
          <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>
            Anuluj
          </Button>
          <Button variant="primary" disabled={!mozeZapisac} onClick={zapisz}>
            {habit ? "Zapisz" : "Dodaj nawyk"}
          </Button>
        </>
      }
    >
      <TextField
        label="Nazwa"
        value={name}
        maxLength={80}
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        Cel na dzień
        <Segment
          ariaLabel="Typ celu"
          value={cel}
          onChange={setCel}
          options={[
            { value: "zrobione", label: "Zrobione / nie" },
            { value: "ilosc", label: "Ilość" },
          ]}
        />
        {cel === "ilosc" && (
          <div className="flex gap-2 font-normal [&_label>span]:sr-only">
            <TextField label="Ilość" inputMode="decimal" value={ilosc} maxLength={8} onChange={(e) => setIlosc(e.target.value)} />
            <TextField label="Jednostka" placeholder="np. l, min, str." value={jednostka} maxLength={12} onChange={(e) => setJednostka(e.target.value)} />
          </div>
        )}
        <span className="text-xs font-normal text-muted-foreground">
          {cel === "ilosc"
            ? `Odhaczysz częściowo, np. ${Math.max(1, Math.round(liczba / 2) || 1)} z ${ilosc || "?"} ${jednostka}. Dzień liczy się po osiągnięciu celu.`
            : "Jedno kliknięcie na liście odhacza dzień."}
        </span>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        Harmonogram
        <Segment
          ariaLabel="Harmonogram"
          value={tryb}
          onChange={setTryb}
          options={TRYBY}
        />
        {tryb === "weekdays" && (
          <div className="flex flex-wrap gap-1.5 font-normal max-[799px]:gap-1">
            {kolejnosc.map((numer) => {
              const wybrany = dni.includes(numer);
              return (
                <button
                  key={numer}
                  type="button"
                  aria-pressed={wybrany}
                  aria-label={PELNE[numer - 1]}
                  onClick={() =>
                    setDni((d) =>
                      d.includes(numer)
                        ? d.filter((n) => n !== numer)
                        : [...d, numer],
                    )
                  }
                  // 36 px, promień 10 px (jak dni w oknie bloku); wybrany jak przycisk główny,
                  // pozostałe jak .btn; na telefonie cel 44 px
                  className={cn(
                    "size-9 cursor-pointer rounded-md border bg-clip-padding text-[13px] font-medium outline-none focus-visible:shadow-focus max-[799px]:size-11",
                    wybrany
                      ? "border-primary bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.16),0_1px_2px_rgba(24,24,27,.24)]"
                      : "border-input bg-white text-soft-foreground shadow-xs",
                  )}
                >
                  {SKROTY[numer - 1]}
                </button>
              );
            })}
          </div>
        )}
        {tryb === "times_per_week" && (
          <div className="flex items-center gap-2 font-normal">
            <Stepper
              ariaLabel="razy w tygodniu"
              value={String(razy)}
              decDisabled={razy <= 1}
              incDisabled={razy >= 7}
              onDec={() => setRazy((n) => Math.max(1, n - 1))}
              onInc={() => setRazy((n) => Math.min(7, n + 1))}
            />
            <span className="text-xs text-muted-foreground">razy w tygodniu</span>
          </div>
        )}
        {/* Podpowiedź jak .hint z coss.css: 12 px, zwykła czcionka */}
        <span className="text-xs font-normal text-muted-foreground">
          {podsumowanie}
        </span>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        Przypomnienie
        <div className="flex flex-wrap items-center gap-2.5 font-normal">
          <Switch
            checked={przypomnienie}
            onChange={setPrzypomnienie}
            ariaLabel="Przypomnienie push"
          />
          <span className={przypomnienie ? "" : "text-faint-foreground"}>Push o</span>
          <TimePicker
            clock={clock}
            ariaLabel="Godzina przypomnienia"
            value={godzina}
            onChange={setGodzina}
            disabled={!przypomnienie}
          />
          <span className="text-xs text-muted-foreground">{podpisPrzypomnienia}</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 text-[13px]">
        <Switch
          checked={naDzis}
          onChange={(v) => {
            // Limit 5 na Dziś: przełącznik nie włącza się, a podpowiedź wyjaśnia dlaczego
            if (v && !naDzis && naDzisTeraz >= LIMIT_DZIS) {
              setPelneDzis(true);
              return;
            }
            setPelneDzis(false);
            setNaDzis(v);
          }}
          ariaLabel="Pokazuj na ekranie Dziś"
        />
        <span className="flex flex-col gap-0.5">
          <span>Pokazuj na ekranie Dziś</span>
          <span className={cn("text-xs text-muted-foreground", pelneDzis && "text-[#c2410c]")}>
            {pelneDzis
              ? `Na Dziś jest już ${LIMIT_DZIS} z ${LIMIT_DZIS} nawyków. Wyłącz któryś w Nawykach i sen, żeby dodać ten.`
              : `Najwyżej ${LIMIT_DZIS} nawyków · teraz ${naDzisTeraz + (naDzis ? 1 : 0)} z ${LIMIT_DZIS}`}
          </span>
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-black/[.08]">
        <div className="border-b border-black/[.06] bg-[#fafafa] px-3 py-2 text-xs font-medium text-muted-foreground">
          Podgląd w tabeli nawyków
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5 text-sm">
          <span aria-hidden="true" className="size-[22px] flex-none rounded-[7px] border-[1.5px] border-black/[.42]" />
          <span className="flex min-w-0 flex-1 items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className="grid size-7 flex-none place-items-center rounded-lg text-xs font-semibold"
              style={{ background: kolor.bg, color: kolor.fg }}
            >
              {habitInitials(name)}
            </span>
            <span className="truncate">{nazwa || "Nazwa nawyku"}</span>
          </span>
          <span
            className={cn(
              "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap",
              tryb === "daily" || (tryb === "weekdays" && dni.length === 7) ? "bg-subtle text-[#52525b]" : "bg-[#f1f6f2] text-[#2f5239]",
            )}
          >
            {tryb === "daily" || (tryb === "weekdays" && dni.length === 7)
              ? "Codziennie"
              : tryb === "weekdays"
                ? describeSchedule({ validFrom: today, type: "weekdays", weekdays: dni, timesPerWeek: null }).replaceAll(", ", " · ")
                : `${razy}× w tygodniu`}
          </span>
          <span aria-hidden="true" className="inline-flex gap-[3px]">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => {
              const planowany = tryb === "daily" || tryb === "times_per_week" || dni.includes(n);
              return (
                <i
                  key={n}
                  className="inline-block size-3 rounded-[3px]"
                  style={planowany ? { background: kolor.bg, boxShadow: `inset 0 0 0 1px ${kolor.dot}66` } : { boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)" }}
                />
              );
            })}
          </span>
          <span className="w-[74px] text-right text-xs text-muted-foreground tabular-nums">
            {przypomnienie ? `push ${godzina}` : "—"}
          </span>
        </div>
      </div>
    </FormDialog>
  );
}
