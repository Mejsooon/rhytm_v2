"use client";

// Okno „Szybkie dodawanie” wg CMPanelQuick: jedno pole, karta „Rozpoznane”, przykłady.
// Enter zapisuje istniejącą akcją modułu, Esc zamyka. Otwiera je powłoka (QuickAddHost) nad każdym ekranem.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Kbd, StatusBadge } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { createBlock } from "@/features/calendar/actions";
import { DNI_SKROT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { createHabit, saveSleepLog } from "@/features/habits/actions";
import type { SleepLog } from "@/features/habits/sleep";
import { planGymSession, saveRun } from "@/features/sport/actions";
import type { ActivityKind } from "@/features/sport/activities";
import { saveActivity } from "@/features/sport/activity-actions";
import { openGymLog } from "@/features/sport/gym-actions";
import type { ActionResult } from "@/lib/action-result";
import { parseQuickAdd, type QuickAdd } from "./quick-add";
import { showLimit } from "@/features/plan/limits";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const PRZYKLADY = [
  "bieg 10 km jutro 18:00",
  "siłownia push pt 17:00",
  "tenis sob 10–12",
  "blok nauka matma jutro 8–10",
  "sen 23:40–7:10",
  "nawyk woda 2 l",
];

// Nazwa, litera i kolor ikony typu wg CMPanelQuick; opis mówi, gdzie naprawdę trafi wpis
const TYPY: Record<QuickAdd["type"], { nazwa: string; litera: string; kolor: string; opis: string }> = {
  run: { nazwa: "Bieg", litera: "B", kolor: "bg-[#fff1e8] text-[#9a3412]", opis: "Zapiszemy jako zaplanowany bieg w Sporcie i w kalendarzu. Czas i tempo uzupełnisz po treningu." },
  gym: { nazwa: "Trening siłowy", litera: "S", kolor: "bg-[#f4f4f5] text-[#3f3f46]", opis: "Zaplanujemy trening. Serie wpiszesz po nim." },
  other: { nazwa: "Aktywność", litera: "A", kolor: "bg-[#f4f4f5] text-[#3f3f46]", opis: "Zapiszemy jako trening w Sporcie, w jej kolorze." },
  sleep: { nazwa: "Sen", litera: "Z", kolor: "bg-[#eef2fd] text-[#2643a8]", opis: "Zapiszemy jako ostatnią noc w Nawykach i śnie." },
  habit: { nazwa: "Nawyk", litera: "N", kolor: "bg-[#ecf5ee] text-[#2f5239]", opis: "Dodamy nowy nawyk do odhaczania na ekranie Dziś." },
  block: { nazwa: "Blok", litera: "▦", kolor: "bg-[#ecf8f0] text-[#14532d]", opis: "Zapiszemy jako blok w kalendarzu. Kategorię i zadania dodasz w dymku bloku." },
};

const gg = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function QuickAddDialog({
  today,
  nowMin,
  templates,
  kinds,
  sleepLogs,
  onFullForm,
  onClose,
  initialText = "",
  loading: wczytuje = false,
}: {
  today: IsoDate;
  nowMin: number;
  templates: { id: string; name: string }[];
  kinds: ActivityKind[];
  // Wpis z dzisiejszej nocy: samopoczucie, tagi i notatka zostają po zmianie godzin
  sleepLogs: SleepLog[];
  onFullForm: (typ: QuickAdd["type"]) => void;
  onClose: () => void;
  // Tekst wpisany wcześniej w oknie szukania
  initialText?: string;
  // Dane okna (dziś, szablony, rodzaje) jeszcze nie doszły: pole działa, zapis i rozpoznanie czekają
  loading?: boolean;
}) {
  const router = useRouter();
  const [tekst, setTekst] = useState(initialText);
  const [pending, setPending] = useState(false);
  const [blad, setBlad] = useState("");
  // Blokada podwójnego zapisu (dwa Entery, zanim stan pending się odświeży)
  const zapisuje = useRef(false);

  const p = parseQuickAdd(tekst, today, templates, kinds);
  const typ = TYPY[p.type];
  // Domyślna godzina: dziś najbliższa pełna, w inne dni 9:00 (blok) albo 18:00 (trening)
  const start =
    p.startMin ??
    (p.date === today
      ? Math.min((Math.floor(nowMin / 60) + 1) * 60, 23 * 60)
      : p.type === "block"
        ? 9 * 60
        : 18 * 60);
  const dlugosc = p.endMin === null || p.startMin === null ? null : (p.endMin - p.startMin + 1440) % 1440;
  const czas = dlugosc === null ? "—" : `${Math.floor(dlugosc / 60)} h${dlugosc % 60 ? ` ${dlugosc % 60} min` : ""}`;

  // Siłownia później niż teraz to plan; bez godziny albo wcześniej trening już był, więc otwieramy jego wpis
  const planSilowni = p.date > today || (p.date === today && p.startMin !== null && p.startMin > nowMin);

  const nazwa = p.type === "other" ? p.activity!.name : typ.nazwa;
  // „dziś, wt 17.11”, „jutro, śr 18.11”, „sb 21.11”
  const dzien =
    p.type === "sleep"
      ? "ostatnia noc"
      : `${p.date === today ? "dziś, " : p.date === addDays(today, 1) ? "jutro, " : ""}${DNI_SKROT[weekdayOf(p.date)]} ${p.date.slice(8, 10)}.${p.date.slice(5, 7)}`;
  const godziny =
    p.type === "habit"
      ? "—"
      : p.type === "sleep"
        ? p.startMin !== null && p.endMin !== null
          ? `${gg(p.startMin)}–${gg(p.endMin)}`
          : "—"
        : p.endMin !== null && p.startMin !== null
          ? `${gg(p.startMin)}–${gg(p.endMin)}`
          : p.startMin !== null
            ? gg(p.startMin)
            : "—";
  const czwarta: [string, string] =
    p.type === "run"
      ? ["Dystans", p.distanceKm === null ? "—" : `${String(p.distanceKm).replace(".", ",")} km`]
      : p.type === "gym"
        ? ["Szablon", p.template?.name ?? "pusty"]
        : p.type === "habit"
          ? ["Powtarzanie", "codziennie"]
          : ["Czas trwania", czas];

  const puste = tekst.trim() === "";
  const etykietaGodzin = p.type === "sleep" ? "Od–do" : p.endMin !== null ? "Godziny" : "Godzina";
  // Czego nie rozpoznano z tekstu (nawyk nie ma godziny)
  const braki = [
    ...(godziny === "—" && p.type !== "habit" ? [etykietaGodzin] : []),
    ...(czwarta[1] === "—" ? [czwarta[0]] : []),
  ].map((e) => e.toLowerCase());

  async function zapisz() {
    if (puste || wczytuje || zapisuje.current) return;
    const brak =
      (p.type === "block" || p.type === "habit") && p.title === ""
        ? "Dopisz nazwę."
        : p.type === "sleep" && (p.startMin === null || p.endMin === null)
          ? "Podaj godziny snu, np. 23:40–7:10."
          : p.type === "block" && p.endMin !== null && p.startMin !== null && p.endMin <= p.startMin
            ? "Blok nie może przechodzić przez północ."
            : "";
    if (brak) {
      setBlad(brak);
      return;
    }
    zapisuje.current = true;
    setPending(true);
    setBlad("");
    let wynik: ActionResult & { hiddenFromToday?: boolean };
    try {
      if (p.type === "run") {
        wynik = await saveRun({ kind: p.runKind, date: p.date, start: gg(start), distanceKm: p.distanceKm, durationS: null, difficulty: null, note: "", showInCalendar: true, plannedMin: null, feeling: null });
      } else if (p.type === "gym") {
        if (!planSilowni) {
          const wpis = await openGymLog({ date: p.date, start: p.startMin === null ? undefined : gg(p.startMin), templateId: p.template?.id });
          if (wpis.ok && wpis.id) {
            // Może wrócić istniejący plan z inną godziną: wpis pokazuje tę wpisaną
            router.push(`/sport/trening/${wpis.id}${p.startMin === null ? "" : `?data=${p.date}&godzina=${gg(p.startMin)}`}`);
            onClose();
            return;
          }
          wynik = wpis;
        } else {
          const koniec = start + (dlugosc || 90);
          wynik = await planGymSession({
            templateId: p.template?.id,
            date: p.date,
            start: gg(start),
            end: gg(koniec % 1440),
            endDate: addDays(p.date, Math.floor(koniec / 1440)),
            showInCalendar: true,
          });
        }
      } else if (p.type === "other") {
        const k = p.activity!;
        wynik = await saveActivity({ kind: k.name, color: k.color, hasDistance: k.hasDistance, done: false, date: p.date, start: gg(start), durationS: dlugosc ? dlugosc * 60 : null, distanceKm: k.hasDistance ? p.distanceKm || null : null, difficulty: null, note: "", showInCalendar: true });
      } else if (p.type === "sleep") {
        const wpis = sleepLogs.find((l) => l.date === today);
        wynik = await saveSleepLog({ date: today, sleptAt: gg(p.startMin!), wokeAt: gg(p.endMin!), feeling: wpis?.feeling ?? null, tags: wpis?.tags ?? [], note: wpis?.note ?? null, wakeups: wpis?.wakeups });
      } else if (p.type === "habit") {
        wynik = await createHabit({ name: p.title, schedule: { type: "daily", weekdays: [], timesPerWeek: null }, remindAt: null, showOnToday: true }, { fitToday: true });
      } else {
        wynik = await createBlock({ title: p.title, categoryId: null, date: p.date, startMin: start, durationMin: dlugosc ?? Math.min(60, 1440 - start), recurrence: null, note: "", remind: true });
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
    toast.success(`Dodano: ${nazwa.toLowerCase()} · ${dzien}${godziny === "—" ? "" : `, ${godziny}`}`, {
      duration: 6000,
      description: wynik.hiddenFromToday ? "Bez ekranu Dziś: jest tam już 5 nawyków." : undefined,
    });
    router.refresh();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-[120px] w-[min(620px,calc(100%-32px))] translate-y-0 gap-0 overflow-hidden rounded-[10px] border-black/[.07] p-0 shadow-lg sm:max-w-[620px]"
      >
        <DialogTitle className="sr-only">Szybkie dodawanie</DialogTitle>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void zapisz();
          }}
        >
          <div className="flex items-center gap-2.5 border-b border-black/[.07] px-4 py-3.5">
            <Plus size={18} aria-hidden="true" className="flex-none text-[#52525b]" />
            <input
              autoFocus
              value={tekst}
              onChange={(e) => {
                setTekst(e.target.value);
                setBlad("");
              }}
              aria-label="Co chcesz dodać?"
              placeholder="Np. bieg 10 km jutro 7:00"
              maxLength={80}
              className="min-w-0 flex-1 border-0 bg-transparent text-base leading-6 outline-none"
            />
            <Kbd>esc</Kbd>
          </div>

          {!puste && wczytuje && (
            <p role="status" className="mx-4 mt-3.5 mb-0 text-[13px] leading-[18px] text-muted-foreground">
              Wczytuję…
            </p>
          )}
          {!puste && !wczytuje && (
            <div data-testid="rozumiem" role="status" aria-live="polite" className="mx-4 mt-3.5 rounded-lg border border-black/[.07] bg-black/[.02] px-3.5 py-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Rozpoznane</span>
                <StatusBadge tone="green">{nazwa}</StatusBadge>
              </div>
              <dl className="m-0 grid grid-cols-4 gap-3">
                {[
                  ["Typ", nazwa],
                  ["Dzień", dzien],
                  [etykietaGodzin, godziny],
                  czwarta,
                ].map(([etykieta, wartosc], i) => (
                  <div key={etykieta} className="min-w-0">
                    <dt className="font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">{etykieta}</dt>
                    <dd className={`m-0 mt-0.5 flex items-center gap-1.5 overflow-hidden font-semibold text-ellipsis whitespace-nowrap tabular-nums ${wartosc === "—" ? "text-muted-foreground" : ""}`}>
                      {i === 0 && (
                        <span aria-hidden="true" className={`grid size-[22px] flex-none place-items-center rounded-md text-[11px] font-bold ${typ.kolor}`}>
                          {typ.litera}
                        </span>
                      )}
                      {wartosc}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 mt-2.5 text-xs text-muted-foreground">
                {p.type === "gym" && !planSilowni
                  ? "Otworzymy wpis treningu, w którym dodasz ćwiczenia i serie."
                  : p.type === "other" && p.activity ? `Zapiszemy jako trening „${p.activity.name}” w Sporcie, w jej kolorze.` : typ.opis}
              </p>
              {braki.length > 0 && (
                <p className="m-0 mt-1.5 text-xs text-warning-foreground">
                  {`Nie rozpoznano: ${braki.join(", ")}. Dopisz w tekście albo uzupełnij w pełnym formularzu.`}
                </p>
              )}
            </div>
          )}
          {puste && (
            <p className="mx-4 mt-3.5 mb-0 text-[13px] leading-[18px] text-muted-foreground">
              Napisz, co chcesz dodać: bieg, trening, blok, sen albo nawyk. Dzień i godzinę rozpoznamy z tekstu.
            </p>
          )}
          {blad && (
            <p role="alert" className="mx-4 mt-2.5 mb-0 text-[13px] text-destructive-foreground">
              {blad}
            </p>
          )}
          <div className="px-4 pt-3.5">
            <span className="text-xs text-muted-foreground">Przykłady</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PRZYKLADY.map((x) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={x === tekst}
                  onClick={() => setTekst(x)}
                  className="h-7 cursor-pointer rounded-md border border-black/10 bg-white px-2.5 text-[12.5px] font-medium text-[#3f3f46] hover:bg-black/[.04] aria-pressed:bg-black/[.06] aria-pressed:text-foreground"
                >
                  {x}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5 flex items-center gap-2.5 border-t border-black/[.07] bg-black/[.02] px-3 py-2.5">
            <Button type="button" variant="ghost" size="sm" className="text-[13.5px] hover:bg-black/[.04]" disabled={wczytuje} onClick={() => onFullForm(p.type)}>
              Otwórz pełny formularz
            </Button>
            <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
              <Kbd>↵</Kbd> zapisz
            </span>
            <Button type="submit" size="sm" className="text-[13.5px]" disabled={puste || pending || wczytuje}>
              {puste || wczytuje ? "Dodaj" : `Dodaj: ${nazwa.toLowerCase()}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
