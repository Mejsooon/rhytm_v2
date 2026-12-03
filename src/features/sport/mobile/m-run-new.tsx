"use client";

// Arkusz biegu na telefonie wg MNRunNew (pełny ekran, ‹ / tytuł / Zapisz): segment rodzaju, kafle Dystans i Czas
// (wpisywane), „Tempo (liczone)”, data i godzina, „Pokaż w kalendarzu głównym”, wysiłek RPE 1–10 z opisem,
// notatka i „Po zapisie cel tygodnia”. Trasa i Buty z makiety odłożone (brak miejsca w bazie, decyzja Mejsona 2.12).
// Walidację i ładunek saveRun dzieli z RunDialog (web) przez runFormInput w model.ts.
// Zapis nieoptymistyczny: w trakcie ‹ i Esc są zablokowane.
import { useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { CalendarDays, ChevronLeft, Info } from "lucide-react";

import { DatePicker, Segment, Switch, TimePicker, type IsoDate } from "@/components/controls";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { saveRun, type RunInput } from "../actions";
import type { SportProfile } from "../load-sport";
import { formatDuration, formatKm, formatPace, paceSPerKm, runFormInput, parseDuration, parseKm, type RunKind, type SportItem } from "../model";
import { RODZAJE } from "../run-dialog";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// Wartości startowe nowego biegu (10,0 km, 52:00)
const DYSTANS_START = 10;
const CZAS_START = 3120;
// Kolejność segmentu z makiety; „Zawody” tylko przy edycji takiego biegu
const KOLEJNOSC: RunKind[] = ["easy", "long", "intervals", "tempo"];
// Opis wysiłku RPE (makieta: „7 = mocno, ale do utrzymania”)
const OPIS_RPE = ["", "bardzo lekko", "lekko", "lekko", "umiarkowanie", "umiarkowanie", "dość mocno", "mocno, ale do utrzymania", "ciężko", "bardzo ciężko", "maksymalnie"];

const KAFEL = "flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-white px-4 py-3.5";
const POLE_KAFLA =
  "box-border w-full min-w-0 border-0 bg-transparent p-0 text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums outline-none placeholder:text-faint-foreground";

type Bledy = Partial<Record<keyof RunInput, string>>;

export function MRunNew({
  item,
  date,
  start,
  today,
  profile,
  week = null,
  onClose,
}: {
  // Bieg do edycji; null = nowy bieg
  item: SportItem | null;
  // Data i godzina startu (nowy bieg: z adresu; edycja: z biegu)
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Bieżący tydzień: początek, wykonane km i cel (null = cel wyłączony)
  week?: { from: IsoDate; km: number; goal: number | null } | null;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<RunKind>(item?.runKind ?? "easy");
  const [dzien, setDzien] = useState<IsoDate | null>(date);
  const [godzina, setGodzina] = useState(start);
  const [dystans, setDystans] = useState(
    item === null
      ? formatKm(DYSTANS_START)
      : item.distanceKm !== null
        ? Number.isInteger(item.distanceKm)
          ? formatKm(item.distanceKm)
          : String(item.distanceKm).replace(".", ",")
        : "",
  );
  const [czas, setCzas] = useState(() => {
    if (item !== null) return item.durationS !== null ? formatDuration(item.durationS) : "";
    // Bieg później (inny dzień albo dziś po tej godzinie w strefie profilu) startuje bez czasu —
    // zapisze się jako plan, a nie jako wykonany bieg z wartościami startowymi
    const startMin = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
    const pozniej = date > today || (date === today && startMin > minutesNow(profile.timezone));
    return pozniej ? "" : formatDuration(CZAS_START);
  });
  const [wysilek, setWysilek] = useState<number | null>(item?.difficulty ?? null);
  const [notatka, setNotatka] = useState(item?.note ?? "");
  const [wKalendarzu, setWKalendarzu] = useState(item?.showInCalendar ?? true);
  const [bledy, setBledy] = useState<Bledy>({});
  const [blad, setBlad] = useState("");
  const [pending, setPending] = useState(false);
  // Blokada podwójnego zapisu (dwa szybkie stuknięcia, zanim stan pending się odświeży)
  const zapisuje = useRef(false);

  const km = parseKm(dystans);
  const sekundy = parseDuration(czas);
  const naZywo = km !== null && km > 0 && sekundy !== null && sekundy > 0;
  const tempo = naZywo ? `${formatPace(paceSPerKm(km, sekundy))} /km` : "—";

  // Tydzień po zapisie: bez własnego biegu (przy edycji), tylko gdy wybrany dzień jest w tym tygodniu; plan nie dolicza km
  const wTygodniu = week !== null && dzien !== null && dzien >= week.from && dzien <= addDays(week.from, 6);
  const wlasneKm =
    item !== null && !item.planned && week !== null && item.date >= week.from && item.date <= addDays(week.from, 6) ? (item.distanceKm ?? 0) : 0;
  const tydzienKm = wTygodniu && week !== null ? Math.round((week.km - wlasneKm + (naZywo ? km : 0)) * 10) / 10 : null;

  const rodzaje = [...KOLEJNOSC, ...(KOLEJNOSC.includes(kind) ? [] : [kind])].map((k) => ({
    value: k,
    label: RODZAJE.find((r) => r.kind === k)?.label ?? k,
  }));

  const tytul = item === null ? "Nowy bieg" : item.planned ? "Uzupełnij dane biegu" : "Edytuj bieg";

  async function zapisz() {
    if (zapisuje.current) return;
    // Zły zapis łapiemy przed serwerem (wspólne z RunDialog); zakresy (0 km, > 24 h) sprawdza saveRun
    // Nowy bieg z terminem później niż teraz (np. po zmianie dnia lub godziny) to plan: bez czasu startowego
    const pozniej =
      dzien !== null &&
      (dzien > today || (dzien === today && Number(godzina.slice(0, 2)) * 60 + Number(godzina.slice(3, 5)) > minutesNow(profile.timezone)));
    const formularz = runFormInput({
      id: item?.sessionId ?? null,
      kind,
      date: dzien,
      start: godzina,
      distanceText: dystans,
      durationText: item === null && pozniej ? "" : czas,
      difficulty: wysilek,
      note: notatka,
      showInCalendar: wKalendarzu,
    });
    if (!formularz.ok) {
      setBledy(formularz.errors);
      setBlad("");
      return;
    }

    zapisuje.current = true;
    setPending(true);
    setBledy({});
    setBlad("");
    try {
      const wynik = await saveRun(formularz.input);
      if (wynik.ok) {
        // Po sukcesie arkusz zostaje zablokowany aż do zamknięcia
        onClose();
        return;
      }
      if (wynik.field) setBledy({ [wynik.field]: wynik.message });
      else setBlad(wynik.message);
    } catch {
      setBlad(BLAD_ZAPISU);
    }
    zapisuje.current = false;
    setPending(false);
  }

  return (
    // W trakcie zapisu arkusz się nie zamyka (Esc)
    <Dialog.Root open onOpenChange={(otwarte) => !otwarte && !pending && onClose()}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-white text-sm text-foreground outline-none">
          <div className="grid flex-none grid-cols-[88px_1fr_88px] items-center px-2 py-1">
            <button
              type="button"
              aria-label="Anuluj"
              disabled={pending}
              onClick={onClose}
              className="grid size-11 cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 text-foreground outline-none focus-visible:shadow-focus disabled:opacity-50"
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <Dialog.Title className="m-0 text-center text-[17px] font-semibold">{tytul}</Dialog.Title>
            <button
              type="button"
              disabled={pending}
              onClick={() => void zapisz()}
              className="min-h-11 cursor-pointer justify-self-end border-0 bg-transparent px-2 text-[17px] font-semibold text-[#3f7350] outline-none focus-visible:shadow-focus disabled:opacity-50"
            >
              Zapisz
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-6">
            {blad && (
              <p role="alert" className="m-0 text-xs text-destructive-foreground">
                {blad}
              </p>
            )}

            <Segment ariaLabel="Rodzaj biegu" value={kind} onChange={setKind} options={rodzaje} />

            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-3">
                <label className={KAFEL}>
                  <span className="text-[13px] text-muted-foreground">Dystans</span>
                  <span className="flex items-baseline gap-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label="Dystans (km)"
                      placeholder="—"
                      value={dystans}
                      onChange={(e) => setDystans(e.target.value)}
                      className={POLE_KAFLA}
                    />
                    <span className="text-base text-soft-foreground">km</span>
                  </span>
                </label>
                <label className={KAFEL}>
                  <span className="text-[13px] text-muted-foreground">Czas</span>
                  <input
                    type="text"
                    autoComplete="off"
                    aria-label="Czas"
                    placeholder="—"
                    value={czas}
                    onChange={(e) => setCzas(e.target.value)}
                    className={POLE_KAFLA}
                  />
                </label>
              </div>
              {bledy.distanceKm && <p className="m-0 text-xs text-destructive-foreground">{bledy.distanceKm}</p>}
              {bledy.durationS && <p className="m-0 text-xs text-destructive-foreground">{bledy.durationS}</p>}
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#fde68a] bg-[#fefbeb] px-4 py-4">
              <span className="text-[15px] text-[#92400e]">Tempo (liczone)</span>
              <span data-testid="tempo" className="text-xl font-bold tabular-nums">
                {tempo}
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-white">
              <div className="flex flex-wrap items-center gap-3 border-b border-black/[.06] px-3.5 py-2.5">
                <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-lg bg-subtle text-soft-foreground">
                  <CalendarDays size={18} />
                </span>
                <span className="flex-1 text-[15px] font-medium">Data i godzina</span>
                <DatePicker value={dzien} onChange={setDzien} weekStart={profile.weekStart} ariaLabel="Data" />
                <TimePicker value={godzina} onChange={setGodzina} ariaLabel="Start" clock={profile.clock} />
              </div>
              <div className="flex min-h-14 items-center gap-3 px-3.5">
                <span className="flex-1 text-[15px]">Pokaż w kalendarzu głównym</span>
                <Switch checked={wKalendarzu} onChange={setWKalendarzu} ariaLabel="Pokaż w kalendarzu głównym" />
              </div>
            </div>
            {bledy.date && <p className="-mt-2 mb-0 text-xs text-destructive-foreground">{bledy.date}</p>}

            <div className="flex flex-col gap-2">
              <span className="text-[15px] font-medium">
                Wysiłek (RPE)
                {wysilek !== null && <span className="text-[13px] font-normal text-muted-foreground">{` · ${wysilek} = ${OPIS_RPE[wysilek]}`}</span>}
              </span>
              <div className="grid grid-cols-10 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={wysilek === n}
                    aria-label={`Wysiłek ${n} z 10`}
                    // Ponowne stuknięcie czyści (wysiłek jest opcjonalny)
                    onClick={() => setWysilek(wysilek === n ? null : n)}
                    className={cn(
                      "h-11 min-w-0 cursor-pointer rounded-xl border p-0 text-[15px] font-semibold tabular-nums outline-none focus-visible:shadow-focus",
                      wysilek === n ? "border-[#18181b] bg-[#18181b] text-white" : "border-border bg-white text-foreground",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {bledy.difficulty && <p className="m-0 text-xs text-destructive-foreground">{bledy.difficulty}</p>}
            </div>

            <label className="flex flex-col gap-1.5 text-[15px] font-medium">
              Notatka
              <textarea
                rows={3}
                placeholder="Jak poszło?"
                value={notatka}
                onChange={(e) => setNotatka(e.target.value)}
                className="box-border w-full resize-none rounded-2xl border border-field-border bg-white px-4 py-3 text-base leading-normal font-normal text-foreground outline-none placeholder:text-faint-foreground focus:border-ring focus:shadow-halo"
              />
            </label>
            {bledy.note && <p className="-mt-2 mb-0 text-xs text-destructive-foreground">{bledy.note}</p>}

            {tydzienKm !== null && week?.goal != null && (
              <p data-testid="tydzien" className="m-0 flex items-center gap-2.5 rounded-2xl border border-[#dbe7de] bg-[#f1f6f2] px-4 py-3.5 text-[15px] text-[#2f5239]">
                <Info size={18} aria-hidden="true" className="flex-none" />
                <span>
                  Po zapisie cel tygodnia: <b className="tabular-nums">{`${String(tydzienKm).replace(".", ",")} / ${week.goal} km`}</b>.
                </span>
              </p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
