"use client";

// Okno „Nowy bieg” (CMRunDialog) i edycja biegu. Tempo, kcal i tydzień liczą się na żywo; bez czasu bieg zapisuje się
// jako plan. Wynik zaplanowanego biegu wpisuje się w RunResultDialog.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { saveRun, type RunInput } from "./actions";
import { runKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import {
  BLAD_PRZYSZLOSCI,
  formatDuration,
  formatPace,
  hhmm,
  parseHour,
  parseKm,
  RUN_KIND_LABEL,
  runFormInput,
  type IsoDate,
  type RunKind,
  type SportItem,
} from "./model";
import { undoRunResult } from "./run-result-dialog";
import { deleteItems, undoSession } from "./session-actions";
import {
  DateField,
  FERR,
  FLD,
  LBL,
  POLE,
  RpeScale,
  SportDialog,
  SwitchRow,
  trudnoscSlownie,
  useSave,
  useUndoToast,
} from "./sport-dialog";
import { Znaczek } from "./sport-readouts";
import { liczba } from "./week-model";

// Kolejność i etykiety chipów z makiety; tytuł sesji w bazie to pełna etykieta rodzaju
const RODZAJE: [RunKind, string][] = [
  ["easy", "Spokojny"],
  ["long", "Długi"],
  ["intervals", "Interwały"],
  ["tempo", "Tempo"],
  ["race", "Zawody"],
];

export function RunDialog({
  item,
  result = false,
  date,
  start,
  today,
  profile,
  week = null,
  avgPaceS = null,
  flush,
  onSaved,
  onClose,
}: {
  // Bieg do edycji; null = nowy bieg
  item: SportItem | null;
  // Wynik planu z przyszłą datą: czas jest wymagany, bo pusty przeniósłby plan na dziś
  result?: boolean;
  // Data i godzina startu (nowy bieg: z adresu; edycja: z biegu)
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // „Tydzień po zapisie”: początek tygodnia, dotychczasowe km i cel (null = bez celu km)
  week?: { from: IsoDate; km: number; goal: number | null } | null;
  // Średnie tempo (s/km) ostatnich biegów do znaczka przy tempie
  avgPaceS?: number | null;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // Po udanym zapisie (przed onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<RunKind>(item?.runKind ?? "easy");
  const [dzien, setDzien] = useState<IsoDate>(date);
  const [godzina, setGodzina] = useState(start);
  const [dystans, setDystans] = useState(item?.distanceKm != null ? String(item.distanceKm).replace(".", ",") : "");
  const [czas, setCzas] = useState(item?.durationS != null ? formatDuration(item.durationS) : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(item && !item.planned ? item.difficulty : (item?.difficulty ?? 5));
  const [notatka, setNotatka] = useState(item?.note ?? "");
  const [wKalendarzu, setWKalendarzu] = useState(item?.showInCalendar ?? true);
  // Brakujący dystans pokazujemy dopiero po próbie zapisu
  const [proba, setProba] = useState(false);
  const [zSerwera, setZSerwera] = useState<{ field?: keyof RunInput; message: string } | null>(null);
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const bezCzasu = czas.trim() === "" && !result;
  const km = parseKm(dystans);
  // Długość bloku planu zmienia się razem z dystansem (jak „Wydłuż”), więc tempo planu zostaje
  const dlugoscPlanu =
    item?.planned && item.endLocal !== null
      ? Math.max(1, Math.round(item.durationMin * (item.distanceKm && km ? km / item.distanceKm : 1)))
      : null;
  const formularz = runFormInput({
    id: item?.sessionId ?? null,
    kind,
    date: dzien,
    start: godzina,
    distanceText: dystans,
    durationText: czas,
    difficulty: bezCzasu ? (item?.difficulty ?? null) : trudnosc,
    note: notatka,
    showInCalendar: wKalendarzu,
    plannedMin: dlugoscPlanu,
    feeling: item?.feeling ?? null,
    savedKm: item?.distanceKm,
  });
  const bledy: Partial<Record<keyof RunInput, string>> = formularz.ok ? {} : { ...formularz.errors };
  if (!proba && dystans.trim() === "") delete bledy.distanceKm;
  if (proba && result && czas.trim() === "") bledy.durationS = "Wpisz czas biegu.";
  if (!bezCzasu && dzien > today) bledy.date = BLAD_PRZYSZLOSCI;
  if (zSerwera?.field) bledy[zSerwera.field] = zSerwera.message;
  // Błąd serwera bez własnego miejsca w oknie idzie do stopki
  const bladStopki =
    zSerwera && !(zSerwera.field && ["date", "start", "durationS", "distanceKm", "note", ...(bezCzasu ? [] : ["difficulty"])].includes(zSerwera.field))
      ? zSerwera.message
      : "";
  const bladPol = [bledy.date, bledy.start, bledy.durationS, bledy.distanceKm].filter(Boolean).join(" ");

  // Na żywo: tylko dla poprawnego dystansu i czasu
  const wynik = formularz.ok && formularz.input.durationS !== null && formularz.input.distanceKm !== null
    ? { km: formularz.input.distanceKm, s: formularz.input.durationS }
    : null;
  const tempoS = wynik && wynik.s / wynik.km;
  const roznica = tempoS !== null && avgPaceS !== null ? Math.round(tempoS - avgPaceS) : null;
  // Zrobiony bieg: zapisane kcal, a po zmianie dystansu wzór z wagą z dnia biegu (tak samo liczy zapis)
  const waga = (item && !item.planned ? item.weightKg : null) ?? profile.weightKg;
  const kcal = wynik && (item && !item.planned && wynik.km === item.distanceKm && item.kcal !== null ? item.kcal : runKcal(wynik.km, waga));

  // Tydzień po zapisie: bez edytowanego biegu, tylko gdy wybrany dzień jest w tym tygodniu
  const wTygodniu = (d: IsoDate) => week !== null && d >= week.from && d <= addDays(week.from, 6);
  const tydzienKm =
    week !== null && wTygodniu(dzien)
      ? week.km - (item && !item.planned && wTygodniu(item.date) ? (item.distanceKm ?? 0) : 0) + (wynik?.km ?? 0)
      : null;

  const startMin = parseHour(godzina);
  const dlugoscMin = wynik ? Math.round(wynik.s / 60) : bezCzasu ? dlugoscPlanu : null;
  const blok =
    startMin === null ? "" : ` · ${hhmm(startMin)}${dlugoscMin !== null ? `–${hhmm((startMin + dlugoscMin) % 1440)}` : ""}`;

  async function zapisz() {
    setProba(true);
    if (!formularz.ok || (!bezCzasu && dzien > today) || (result && !wynik)) return;
    setZSerwera(null);
    const w = await wyslij(() => saveRun(formularz.input));
    if (!w) return;
    if (!w.ok) return setZSerwera(w);
    const { id } = w;
    const ile = km !== null ? ` ${liczba(km)} km` : "";
    undoToast(
      wynik ? `Zapisano bieg${ile} · ${formatPace(wynik.s / wynik.km)} /km` : `Zaplanowano bieg${ile}`,
      item
        ? // Wynik wpisany w planie wraca do planu; zmienionego biegu nie cofamy, bo poprzednie wartości nadpisał zapis
          item.planned && wynik
          ? () => undoRunResult(item)
          : undefined
        : id
          ? () => (wynik ? deleteItems({ sessionIds: [id], occurrences: [] }) : undoSession(id, null))
          : undefined,
    );
    onSaved?.();
    onClose();
  }

  return (
    <SportDialog
      title={item ? "Edytuj bieg" : "Nowy bieg"}
      description="Wpisz bieg po fakcie. Tempo policzymy z dystansu i czasu, a kcal z dystansu i wagi."
      onClose={onClose}
      pending={pending}
      info={
        bladStopki ? (
          <p role="alert" className={cn(FERR, "mr-auto")}>
            {bladStopki}
          </p>
        ) : (
          bezCzasu && <span className="mr-auto text-xs text-muted-foreground">Bez czasu bieg zapisze się jako zaplanowany.</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {!bezCzasu ? "Zapisz bieg" : item ? "Zapisz zmiany" : "Zaplanuj bieg"}
        </Button>
      }
    >
      <span className={LBL}>Rodzaj biegu</span>
      <ToggleGroup
        type="single"
        aria-label="Rodzaj biegu"
        value={kind}
        onValueChange={(v) => v && setKind(v as RunKind)}
        spacing={1.5}
        className="flex-wrap"
      >
        {RODZAJE.map(([k, etykieta]) => (
          <ToggleGroupItem key={k} value={k} className={CHIP}>
            {etykieta}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="mt-1.5 grid grid-cols-[1.3fr_.8fr_1fr_1fr] gap-2.5">
        <div className={FLD}>
          <span className={LBL}>Data</span>
          <DateField
            value={dzien}
            invalid={Boolean(bledy.date)}
            onChange={(d) => {
              setDzien(d);
              setZSerwera(null);
            }}
            today={today}
            weekStart={profile.weekStart}
            shortcuts={[
              { label: "Dziś", date: today },
              { label: "Wczoraj", date: addDays(today, -1) },
            ]}
          />
        </div>
        <label className={FLD}>
          <span className={LBL}>Start</span>
          <Input
            className={POLE}
            placeholder="gg:mm"
            autoComplete="off"
            value={godzina}
            aria-invalid={Boolean(bledy.start)}
            onChange={(e) => {
              setGodzina(e.target.value);
              setZSerwera(null);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Dystans</span>
          <span className="relative block">
            <Input
              className={cn(POLE, "pr-9")}
              inputMode="decimal"
              autoComplete="off"
              value={dystans}
              aria-invalid={Boolean(bledy.distanceKm)}
              onChange={(e) => {
                setDystans(e.target.value);
                setZSerwera(null);
              }}
            />
            <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
              km
            </i>
          </span>
        </label>
        <label className={FLD}>
          <span className={LBL}>Czas</span>
          <Input
            className={POLE}
            placeholder="g:mm:ss"
            autoComplete="off"
            value={czas}
            aria-invalid={Boolean(bledy.durationS)}
            onChange={(e) => {
              setCzas(e.target.value);
              setZSerwera(null);
            }}
          />
        </label>
      </div>
      {bladPol && (
        <p role="alert" className={FERR}>
          {bladPol}
        </p>
      )}

      <TooltipProvider>
        <div className="mt-1.5 grid flex-none grid-cols-3 divide-x divide-[#f0f0f2] rounded-[12px] border border-[#f0f0f2] bg-[#fafafa] [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&>div]:px-3 [&>div]:py-2.5">
          <div>
            <span className="text-xs text-muted-foreground">Tempo</span>
            <span className="inline-flex items-center gap-2">
              <b data-testid="tempo" className="font-mono text-lg leading-6 font-semibold tabular-nums">
                {tempoS !== null ? `${formatPace(tempoS)} /km` : "—"}
              </b>
              {roznica !== null && avgPaceS !== null && (
                <Znaczek
                  side="top"
                  tri={{
                    dir: roznica < 0 ? "up" : roznica > 0 ? "dn" : "eq",
                    h: roznica < 0 ? `Szybciej o ${-roznica} s/km` : roznica > 0 ? `Wolniej o ${roznica} s/km` : "Tak jak średnio",
                    d: `${roznica === 0 ? "Twoje średnie tempo to" : "niż Twoje średnie tempo"} ${formatPace(avgPaceS)} /km z ostatnich biegów`,
                  }}
                />
              )}
            </span>
            {!wynik && <span className="text-xs text-muted-foreground">wpisz dystans i czas</span>}
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Kcal</span>
            <b data-testid="kcal" className="font-mono text-lg leading-6 font-semibold tabular-nums">
              {kcal !== null ? `≈ ${kcal}` : "—"}
            </b>
            <span className="text-xs text-muted-foreground">{waga !== null ? `ponad spoczynek, waga ${liczba(waga)} kg` : "brak wagi w profilu"}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Tydzień po zapisie</span>
            <b data-testid="tydzien" className="font-mono text-lg leading-6 font-semibold tabular-nums">
              {tydzienKm === null ? "—" : `${liczba(tydzienKm)}${week?.goal ? ` / ${liczba(week.goal)}` : ""} km`}
            </b>
            {tydzienKm !== null && week?.goal && (
              <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-[#e4e4e7]">
                <i className="block h-full rounded-full bg-[#c2410c]" style={{ width: `${Math.min(100, (tydzienKm / week.goal) * 100)}%` }} />
              </span>
            )}
          </div>
        </div>
      </TooltipProvider>

      {/* Planu bez czasu nie da się jeszcze ocenić */}
      {!bezCzasu && (
        <>
          <span className={cn(LBL, "mt-1")}>
            Trudność <span className="text-[#52525b]">· {trudnoscSlownie(trudnosc)}</span>
          </span>
          <RpeScale
            value={trudnosc}
            onChange={(n) => {
              setTrudnosc(n);
              setZSerwera(null);
            }}
          />
          {bledy.difficulty && <p role="alert" className={FERR}>{bledy.difficulty}</p>}
        </>
      )}

      <label className={FLD}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input
          className="h-9 rounded-[6px] border-black/10 px-2.5"
          placeholder="trasa, pogoda, samopoczucie"
          autoComplete="off"
          maxLength={1000}
          value={notatka}
          onChange={(e) => {
            setNotatka(e.target.value);
            setZSerwera(null);
          }}
        />
      </label>
      {bledy.note && <p role="alert" className={FERR}>{bledy.note}</p>}

      <SwitchRow
        label="Pokaż w kalendarzu jako blok"
        hint={wKalendarzu ? `blok „${RUN_KIND_LABEL[kind]}”${blok}` : "bieg zostanie tylko w Sporcie"}
        checked={wKalendarzu}
        onChange={setWKalendarzu}
      />
    </SportDialog>
  );
}
