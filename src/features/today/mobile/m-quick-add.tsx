"use client";

// Arkusz szybkiego dodawania na telefonie wg CMQuickAdd (pływający „+” w MToday): Blok, Bieg, Siłownia,
// Aktywność, Sen, Nawyk. Zapis tymi samymi akcjami co na webie, nie optymistycznie: pending, błąd zostaje
// w arkuszu, po sukcesie arkusz się zamyka, pokazuje toast „Dodano” i odświeża Dziś.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, PenLine } from "lucide-react";
import { toast } from "sonner";

import {
  Button,
  Chip,
  FormDialog,
  TextField,
} from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { createBlock } from "@/features/calendar/actions";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { createHabit, saveSleepLog } from "@/features/habits/actions";
import type { SleepLog } from "@/features/habits/sleep";
import { createGymSession, saveRun } from "@/features/sport/actions";
import type { ActivityKind } from "@/features/sport/activities";
import { saveActivity } from "@/features/sport/activity-actions";
import type { ActionResult } from "@/lib/action-result";
import { parseQuickRun, quickWhenOptions, type QuickKind } from "../model";
import { showLimit } from "@/features/plan/limits";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Napisy dosłownie ze skryptu makiety: nazwa, kropka, etykieta pola, podpowiedź, przycisk
const RODZAJE: { value: QuickKind; label: string; kolor: string | null; pole: string; placeholder: string; przycisk: string }[] = [
  { value: "block", label: "Blok", kolor: null, pole: "Blok w kalendarzu", placeholder: "Nazwa bloku, np. Nauka SQL", przycisk: "Dodaj blok" },
  { value: "run", label: "Bieg", kolor: "#f59e0b", pole: "Bieg", placeholder: "Np. 10 km spokojnie", przycisk: "Zaplanuj bieg" },
  { value: "gym", label: "Siłownia", kolor: "#525252", pole: "", placeholder: "", przycisk: "Zaplanuj trening" },
  { value: "other", label: "Aktywność", kolor: "#7c3aed", pole: "", placeholder: "", przycisk: "Zapisz aktywność" },
  { value: "sleep", label: "Sen", kolor: "#4f46e5", pole: "", placeholder: "", przycisk: "Zapisz sen" },
  { value: "habit", label: "Nawyk", kolor: "#15803d", pole: "Nawyk", placeholder: "Np. Woda 2 l", przycisk: "Dodaj nawyk" },
];

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
// „23:40” → minuty; zły zapis → null
const minuty = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const LINK = "m-row px-0";

export function MQuickAdd({
  today,
  nowMin,
  weekStart,
  categories,
  templates,
  kinds,
  sleepLogs,
  onFullActivity,
  onClose,
}: {
  // „Dziś” i „teraz” w strefie profilu (chipy „Kiedy” liczą się od nich)
  today: IsoDate;
  nowMin: number;
  weekStart: "mon" | "sun";
  categories: CategoryRow[];
  templates: { id: string; name: string }[];
  kinds: ActivityKind[];
  sleepLogs: SleepLog[];
  // „Inna aktywność albo własny typ”: rodzic otwiera pełne okno aktywności
  onFullActivity: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [rodzaj, setRodzaj] = useState<QuickKind>("block");
  const [tekst, setTekst] = useState("");
  // Wybrany chip po etykiecie: zmiana typu zostawia „Jutro”, a chipa, którego już nie ma, zastępuje pierwszy
  const [kiedy, setKiedy] = useState("Dziś");
  const [pending, setPending] = useState(false);
  const [blad, setBlad] = useState("");
  // Blokada podwójnego zapisu (dwa szybkie stuknięcia, zanim stan pending się odświeży)
  const zapisuje = useRef(false);

  // Wybrany szablon albo rodzaj aktywności (po nazwie); zmiana typu wraca do pierwszej opcji
  const [opcja, setOpcja] = useState("");
  // Dzisiejszy wpis (jak pełne okno snu), żeby zapis nie nadpisał prawdziwych godzin domyślnymi
  const dzisiejszySen = sleepLogs.find((l) => l.date === today);
  const [zasnalem, setZasnalem] = useState(dzisiejszySen?.sleptAt.slice(0, 5) ?? "23:40");
  const [wstalem, setWstalem] = useState(dzisiejszySen?.wokeAt.slice(0, 5) ?? "07:10");
  const opcjeTypu =
    rodzaj === "gym"
      ? [...templates.map((t) => ({ nazwa: t.name, kolor: null as string | null })), { nazwa: "Pusty", kolor: null }]
      : rodzaj === "other"
        ? kinds.map((k) => ({ nazwa: k.name, kolor: k.color as string | null }))
        : [];
  const wybranaOpcja = opcjeTypu.find((o) => o.nazwa === opcja)?.nazwa ?? opcjeTypu[0]?.nazwa ?? "";
  const sen = [minuty(zasnalem), minuty(wstalem)] as const;
  const dlugoscSnu = sen[0] !== null && sen[1] !== null ? (sen[1] - sen[0] + 1440) % 1440 : 0;
  const wczoraj = addDays(today, -1);
  const noc = `${Number(wczoraj.slice(8, 10))}/${today.slice(8, 10)}.${today.slice(5, 7)}`;

  const opis = RODZAJE.find((r) => r.value === rodzaj)!;
  const opcje = quickWhenOptions(rodzaj, today, nowMin, weekStart);
  const wybrana = opcje.find((o) => o.label === kiedy) ?? opcje[0] ?? null;
  const tytul = tekst.trim();
  const gotowe = rodzaj === "gym" || (rodzaj === "other" ? wybranaOpcja !== "" : rodzaj === "sleep" ? dlugoscSnu > 0 : tytul !== "");
  const mozeDodac = gotowe && !pending;

  // Godzina startu do akcji i adresów: „HH:MM” (24 h)
  const godzina =
    wybrana?.startMin != null
      ? `${String(Math.floor(wybrana.startMin / 60)).padStart(2, "0")}:${String(wybrana.startMin % 60).padStart(2, "0")}`
      : "";

  async function dodaj() {
    if (!mozeDodac || zapisuje.current) return;
    zapisuje.current = true;
    setPending(true);
    setBlad("");
    let wynik: ActionResult;
    try {
      if (rodzaj === "block") {
        // Pierwsza niesystemowa i nieukryta kategoria wg pozycji; bez takiej blok jest bez kategorii
        const kategoria =
          categories
            .filter((k) => !k.is_system && !k.hidden)
            .sort((a, b) => a.position - b.position)[0] ?? null;
        wynik = await createBlock({
          title: tytul,
          categoryId: kategoria?.id ?? null,
          date: wybrana!.date!,
          startMin: wybrana!.startMin!,
          durationMin: 60,
          recurrence: null,
          note: "",
          remind: true,
        });
      } else if (rodzaj === "run") {
        // Plan (bez czasu): dystans i rodzaj z tekstu
        const { distanceKm, kind } = parseQuickRun(tytul);
        wynik = await saveRun({
          kind,
          date: wybrana!.date!,
          start: godzina,
          distanceKm,
          durationS: null,
          difficulty: null,
          note: "",
          showInCalendar: true,
        });
      } else if (rodzaj === "gym") {
        wynik = await createGymSession({ date: wybrana!.date!, start: godzina, templateId: templates.find((t) => t.name === wybranaOpcja)?.id });
      } else if (rodzaj === "other") {
        const k = kinds.find((x) => x.name === wybranaOpcja)!;
        wynik = await saveActivity({ kind: k.name, color: k.color, hasDistance: k.hasDistance, done: false, date: wybrana!.date!, start: godzina, durationS: null, distanceKm: null, difficulty: null, note: "", showInCalendar: true });
      } else if (rodzaj === "sleep") {
        // Istniejący wpis z dziś zachowuje samopoczucie, tagi i notatkę
        const wpis = sleepLogs.find((l) => l.date === today);
        wynik = await saveSleepLog({ date: today, sleptAt: hhmm(sen[0]!), wokeAt: hhmm(sen[1]!), feeling: wpis?.feeling ?? null, tags: wpis?.tags ?? [], note: wpis?.note ?? null } as Parameters<typeof saveSleepLog>[0]);
      } else {
        wynik = await createHabit({
          name: tytul,
          schedule: { type: "daily", weekdays: [], timesPerWeek: null },
          remindAt: null,
          showOnToday: true,
        });
      }
    } catch {
      wynik = { ok: false, message: BLAD_ZAPISU };
    }
    zapisuje.current = false;
    setPending(false);
    if (!wynik.ok) {
      setBlad(wynik.message);
      showLimit(wynik);
      return;
    }
    onClose();
    toast.success("Dodano");
    // Akcje odświeżają swoje moduły, więc Dziś pobiera dane sam
    router.refresh();
  }

  // „Rozpocznij teraz”: sesja od bieżącej minuty (jak web) i od razu dziennik
  async function rozpocznij() {
    if (zapisuje.current) return;
    zapisuje.current = true;
    setPending(true);
    setBlad("");
    const wynik = await createGymSession({ date: today, start: hhmm(nowMin), templateId: templates.find((t) => t.name === wybranaOpcja)?.id }).catch(() => null);
    zapisuje.current = false;
    setPending(false);
    if (wynik?.ok && wynik.id) {
      onClose();
      router.push(`/sport/trening/${wynik.id}`);
    } else setBlad(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
  }

  // Pełne formularze: blok z tytułem z pola, bieg z datą i godziną
  const pelnyBlok =
    rodzaj === "block" && wybrana?.date
      ? `/kalendarz?nowy=blok&data=${wybrana.date}&godzina=${godzina}${tytul ? `&tytul=${encodeURIComponent(tytul)}` : ""}`
      : null;
  const pelnyBieg =
    rodzaj === "run" && wybrana?.date
      ? `/sport?nowy=bieg&data=${wybrana.date}&godzina=${godzina}`
      : null;

  return (
    // W trakcie zapisu arkusz się nie zamyka (nakładka, Esc)
    <FormDialog
      open
      onOpenChange={(otwarte) => !otwarte && !pending && onClose()}
      title="Szybko dodaj"
      phoneHeader="close"
      footer={
        <>
        <Button
          variant="primary"
          disabled={!mozeDodac}
          onClick={() => void dodaj()}
          className="w-full font-medium disabled:cursor-default disabled:opacity-50"
        >
          {opis.przycisk}
        </Button>
          {rodzaj === "gym" && (
            <Button className="h-11 w-full" disabled={pending} onClick={() => void rozpocznij()}>
              Rozpocznij teraz
            </Button>
          )}
        </>
      }
    >
      <div role="radiogroup" aria-label="Rodzaj" className="flex flex-none gap-2 overflow-x-auto px-0.5 py-1">
        {RODZAJE.map((x) => (
          <button
            key={x.value}
            type="button"
            role="radio"
            aria-checked={rodzaj === x.value}
            onClick={() => {
              setRodzaj(x.value);
              setOpcja("");
              setBlad("");
            }}
            className="flex h-11 flex-none cursor-pointer items-center gap-1.5 rounded-[10px] border border-border bg-white px-3.5 text-sm font-medium text-foreground outline-none focus-visible:shadow-focus aria-checked:bg-muted"
          >
            {x.kolor && <span aria-hidden="true" className="size-2 rounded-full" style={{ background: x.kolor }} />}
            {x.label}
          </button>
        ))}
      </div>

      {opis.pole && (
        <TextField
          label={<span className="text-xs text-muted-foreground">{opis.pole}</span>}
          type="text"
          value={tekst}
          maxLength={120}
          placeholder={opis.placeholder}
          onChange={(e) => setTekst(e.target.value)}
          onKeyDown={(e) => {
            // Enter dodaje (nie podczas składania znaków z klawiatury ekranowej)
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void dodaj();
            }
          }}
        />
      )}

      {opcjeTypu.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-muted-foreground">{rodzaj === "gym" ? "Szablon" : "Rodzaj aktywności"}</span>
          <div role="group" aria-label={rodzaj === "gym" ? "Szablon" : "Rodzaj aktywności"} className="flex flex-wrap gap-2">
            {opcjeTypu.map((o) => (
              <button
                key={o.nazwa}
                type="button"
                aria-pressed={o.nazwa === wybranaOpcja}
                onClick={() => setOpcja(o.nazwa)}
                className="flex h-11 cursor-pointer items-center gap-1.5 rounded-[10px] border border-border bg-white px-3.5 text-sm font-medium text-foreground outline-none focus-visible:shadow-focus aria-pressed:bg-muted"
              >
                {o.kolor && <span aria-hidden="true" className="size-2 rounded-full" style={{ background: o.kolor }} />}
                {o.nazwa}
              </button>
            ))}
          </div>
        </div>
      )}

      {rodzaj === "sleep" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Zasnąłem" inputMode="text" className="tabular-nums" value={zasnalem} onChange={(e) => setZasnalem(e.target.value)} />
            <TextField label="Wstałem" inputMode="text" className="tabular-nums" value={wstalem} onChange={(e) => setWstalem(e.target.value)} />
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {dlugoscSnu > 0 ? `Długość: ${Math.floor(dlugoscSnu / 60)} h ${String(dlugoscSnu % 60).padStart(2, "0")} min · noc ${noc}` : "Podaj godziny, np. 23:40 i 07:10."}
          </span>
        </div>
      )}

      {opcje.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Kiedy
          </span>
          <div
            role="group"
            aria-label="Kiedy"
            // Chipy 36 px; py-[5px] zostawia kontenerowi (overflow ucina pseudo-element) cel stuknięcia ≥ 44 px
            className="flex gap-2 overflow-x-auto px-0.5 py-[5px]"
          >
            {opcje.map((o) => (
              <div key={o.label} className="flex-none">
                <Chip
                  selected={o.label === wybrana?.label}
                  onClick={() => setKiedy(o.label)}
                >
                  {o.label}
                </Chip>
              </div>
            ))}
          </div>
        </div>
      )}

      {pelnyBlok && (
        <Link href={pelnyBlok} onClick={onClose} className="m-row px-0">
          <PenLine
            aria-hidden="true"
            className="size-4 flex-none text-muted-foreground"
          />
          <span className="flex-1">
            Pełny formularz bloku (kategoria, zadania, powtarzanie)
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 flex-none text-faint-foreground"
          />
        </Link>
      )}
      {pelnyBieg && (
        <Link href={pelnyBieg} onClick={onClose} className="m-row px-0">
          <PenLine
            aria-hidden="true"
            className="size-4 flex-none text-muted-foreground"
          />
          <span className="flex-1">Pełny formularz biegu (dystans, tempo)</span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 flex-none text-faint-foreground"
          />
        </Link>
      )}

      {rodzaj === "gym" && (
        <>
          <Link href="/sport/szablony" onClick={onClose} className={LINK}>
            <PenLine aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
            <span className="flex-1">Szablony treningów</span>
            <ChevronRight aria-hidden="true" className="size-4 flex-none text-faint-foreground" />
          </Link>
        </>
      )}
      {rodzaj === "other" && (
        <button
          type="button"
          className={`${LINK} w-full cursor-pointer border-x-0 bg-transparent text-left text-sm`}
          onClick={() => {
            onClose();
            onFullActivity();
          }}
        >
          <PenLine aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
          <span className="flex-1">Inna aktywność albo własny typ</span>
          <ChevronRight aria-hidden="true" className="size-4 flex-none text-faint-foreground" />
        </button>
      )}
      {(rodzaj === "sleep" || rodzaj === "habit") && (
        <Link href={rodzaj === "sleep" ? "/nawyki?tab=sen&nowy=sen" : "/nawyki?nowy=nawyk"} onClick={onClose} className={LINK}>
          <PenLine aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
          <span className="flex-1">{rodzaj === "sleep" ? "Pełny wpis snu" : "Pełny formularz nawyku"}</span>
          <ChevronRight aria-hidden="true" className="size-4 flex-none text-faint-foreground" />
        </Link>
      )}

      {blad && (
        <p role="alert" className="m-0 text-xs text-destructive-foreground">
          {blad}
        </p>
      )}
    </FormDialog>
  );
}
