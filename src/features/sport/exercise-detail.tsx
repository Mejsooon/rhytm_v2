"use client";

// Szczegóły ćwiczenia (CMExerciseDetail): odczyt z ostatniego treningu, wykres miary i zakresu, historia, następny
// trening z celem, rekordy i wzór 1RM. Wszystkie rodzaje ćwiczeń mają ten sam układ z liczbami do swojego rodzaju.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";

import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { weekdayOf } from "@/features/calendar/view-range";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { renameExercise, setExerciseBodyweight } from "./actions";
import { ExerciseChart } from "./exercise-chart";
import { calcKind, exerciseReadouts, exerciseRecords, exerciseSessions, inRange, metrics, nextGoal, type ExerciseSession, type Range } from "./exercise-stats";
import { openGymLog } from "./gym-actions";
import { exerciseCatalog, ExerciseIcon } from "./gym-dialogs";
import type { ExerciseData } from "./load-sport";
import {
  EXERCISE_KINDS,
  effectiveKg,
  formatDuration,
  formatKg,
  formatSet,
  formatVolume,
  hhmm,
  isBodyweightKind,
  kindOf,
  plPlural,
  setLabels,
  type ExerciseKind,
} from "./model";
import { BLAD_ZAPISU, BTN, FERR, FLD, LBL, SportDialog, useSave } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";

const DNI = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];
const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] px-3 text-left text-[13px] font-medium whitespace-nowrap text-[#52525b]";
const ZAKRESY: { value: Range; label: string }[] = [
  { value: "3m", label: "3 mies." },
  { value: "6m", label: "6 mies." },
  { value: "all", label: "Wszystko" },
];
const GRUPA =
  "inline-flex overflow-hidden rounded-md border border-input bg-white shadow-xs [&>button]:h-8 [&>button]:cursor-pointer [&>button]:border-0 [&>button]:border-l [&>button]:border-input [&>button]:bg-white [&>button]:px-3 [&>button]:text-[13.5px] [&>button]:text-[#52525b] [&>button]:outline-none [&>button]:first:border-l-0 [&>button]:focus-visible:shadow-focus [&>button[aria-pressed=true]]:bg-black/[.06] [&>button[aria-pressed=true]]:font-medium [&>button[aria-pressed=true]]:text-[#18181b]";
const ZNACZEK = "inline-flex h-[18px] items-center rounded-[4px] bg-[#fbeed6] px-1.5 font-mono text-[10.5px] tracking-[.04em] text-[#8a5a0f]";

// „72,5 × 5” → „72,5×5”, „12 powt.” → „12” (zapis serii w wierszu historii i w dymku)
const zwiez = (t: string | null) => (t ?? "—").replace(" × ", "×").replace(/ powt\.$/, "");

export function ExerciseDetail({ data }: { data: ExerciseData }) {
  const router = useRouter();
  const { exercise, today, profile } = data;
  const [zakres, setZakres] = useState<Range>("3m");
  const [miara, setMiara] = useState("");
  const [rozwiniete, setRozwiniete] = useState<Record<string, boolean>>({});
  const [wszystkie, setWszystkie] = useState(false);
  const [startuje, setStartuje] = useState(false);
  const [okno, setOkno] = useState(false);
  const [nazwa, setNazwa] = useState(exercise.name);
  const [blad, setBlad] = useState<string | null>(null);
  const { pending, zapisz: wyslij } = useSave();

  // „Z masą ciała” optymistycznie: przełącznik zmienia się od razu, błąd go cofa.
  // Nowe dane z serwera (inna wartość flagi) stają się nowym stanem (wzór z use-gym-store).
  const rodzajSerwera = kindOf(exercise);
  const flaga = isBodyweightKind(rodzajSerwera);
  const [zMasaCiala, setZMasaCiala] = useState(flaga);
  const zapisujeMase = useRef(false);
  const [flagaSerwera, setFlagaSerwera] = useState(flaga);
  if (flagaSerwera !== flaga) {
    setFlagaSerwera(flaga);
    setZMasaCiala(flaga);
  }
  const rodzaj: ExerciseKind = zMasaCiala === flaga ? rodzajSerwera : zMasaCiala ? "wbw" : "wr";
  // Bez wagi w profilu masa ciała nie ma kilogramów: liczby idą po powtórzeniach
  const licz = calcKind(rodzaj, profile.weightKg);
  const zCiezarem = licz === "wr" || licz === "wbw";

  const sesje = exerciseSessions(data.history, exercise.id, licz, profile.weightKg);
  const wiersze = [...sesje].reverse();
  const rokDzis = today.slice(0, 4);
  const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const dzien = (d: string) => `${dm(d)}${d.slice(0, 4) === rokDzis ? "" : `.${d.slice(0, 4)}`}`;
  const miesiac = (d: string) =>
    new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).formatToParts(new Date(`${d}T00:00:00Z`)).find((p) => p.type === "month")?.value ?? "";

  // Wykres: miara i zakres; zakres bez danych tej miary wraca do całej historii z krótką uwagą
  const dostepne = metrics(licz);
  const m = dostepne.find((x) => x.key === miara) ?? dostepne[0];
  const punktyZ = (lista: ExerciseSession[]) =>
    lista.flatMap((s) => {
      const v = m.value(s);
      return v === null
        ? []
        : [{ id: s.id, label: dm(s.day), date: `${DNI[weekdayOf(s.day)]} ${dzien(s.day)}`, value: v, detail: s.working.map((x) => zwiez(formatSet(x, rodzaj))).join(" · ") }];
    });
  let punkty = punktyZ(inRange(sesje, today, zakres));
  let uwaga: string | null = null;
  if (punkty.length === 0 && zakres !== "all") {
    punkty = punktyZ(sesje);
    if (punkty.length > 0) uwaga = `Brak treningów w ostatnich ${zakres === "3m" ? "3 miesiącach" : "6 miesiącach"}, więc pokazuję całą historię.`;
  }
  const ostatni = punkty.at(-1);
  // Różnica w zapisie z ekranu: „+0,0” to brak zmiany, także w kolorze
  const surowa = ostatni && punkty.length > 1 ? ostatni.value - punkty[0].value : null;
  const roznica = surowa !== null && m.bare(Math.abs(surowa)) === m.bare(0) ? 0 : surowa;

  const odczyt = exerciseReadouts(sesje, licz, rodzaj);
  const rekordy = exerciseRecords(sesje, licz);
  const cel = nextGoal(sesje.at(-1), data.repsText, rodzaj);
  const meta = exerciseCatalog([exercise]).find((x) => x.id === exercise.id);
  const podtytul = [
    meta?.group,
    meta?.equipment.toLowerCase(),
    !zCiezarem && EXERCISE_KINDS[rodzaj].label.toLowerCase() !== meta?.equipment.toLowerCase() ? EXERCISE_KINDS[rodzaj].label.toLowerCase() : null,
    sesje.length ? `${plPlural(sesje.length, "trening", "treningi", "treningów")} od ${miesiac(sesje[0].day)}` : "brak treningów",
    data.templateName ? `w szablonie „${data.templateName}”` : null,
    rodzaj === "wbw" && profile.weightKg !== null ? `liczone z masą ciała (${formatKg(profile.weightKg)} kg)` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Kolumny historii i mini tabeli serii zależą od rodzaju
  const kolumnyHistorii: { h: string; f: (s: ExerciseSession) => string }[] = zCiezarem
    ? [
        { h: "Szac. 1RM", f: (s) => (s.rm === null ? "—" : dostepne[0].format(s.rm)) },
        { h: "Objętość", f: (s) => `${formatVolume(s.volume)} kg` },
      ]
    : licz === "bw"
      ? [
          { h: "Najwięcej powt.", f: (s) => (s.reps === null ? "—" : `${s.reps} powt.`) },
          { h: "Powt. razem", f: (s) => `${s.totalReps} powt.` },
        ]
      : licz === "dur"
        ? [
            { h: "Najdłużej", f: (s) => (s.longestS === null ? "—" : formatDuration(s.longestS)) },
            { h: "Łączny czas", f: (s) => (s.totalS ? formatDuration(s.totalS) : "—") },
          ]
        : [
            { h: "Dystans", f: (s) => dostepne[1].format(s.totalKm) },
            { h: "Łączny czas", f: (s) => (s.totalS ? formatDuration(s.totalS) : "—") },
          ];
  const kolumnySerii = zCiezarem ? ["Ciężar", "Powt.", "Objętość"] : licz === "bw" ? (rodzaj === "wbw" ? ["Dociążenie", "Powt."] : ["Powt."]) : licz === "dur" ? ["Czas"] : ["Dystans", "Czas"];
  const komorkiSerii = (x: ExerciseSession["shown"][number]) => {
    const kg = effectiveKg(x.weight_kg, isBodyweightKind(rodzaj), profile.weightKg);
    const ciezar = rodzaj === "wbw" ? `${formatKg(x.weight_kg, true)}${x.weight_kg ? " kg" : ""}` : x.weight_kg === null ? "—" : `${formatKg(x.weight_kg)} kg`;
    const powt = String(x.reps ?? "—");
    // Rozgrzewka nie wchodzi do objętości treningu
    if (zCiezarem) return [ciezar, powt, x.set_type === "W" || kg === null || x.reps === null ? "—" : `${formatVolume(kg * x.reps)} kg`];
    if (licz === "bw") return rodzaj === "wbw" ? [ciezar, powt] : [powt];
    const czas = x.duration_s === null ? "—" : formatDuration(x.duration_s);
    return licz === "dur" ? [czas] : [x.distance_km === null ? "—" : `${formatKg(x.distance_km)} km`, czas];
  };

  // Numeracja sekcji prawej kolumny idzie dalej po lewej (02 Wykres, 03 Historia)
  const nastepny = data.next;
  const prawe = [Boolean(nastepny), sesje.length > 0, zCiezarem && sesje.length > 0];
  const lewe = sesje.length > 0 ? 2 : 1;
  const numer = (i: number) => String(2 + lewe + prawe.slice(0, i).filter(Boolean).length).padStart(2, "0");

  async function zapiszTrening(wejscie: Parameters<typeof openGymLog>[0]) {
    if (startuje) return;
    setStartuje(true);
    const w = await openGymLog(wejscie).catch(() => null);
    if (w?.ok && w.id) {
      router.push(`/sport/trening/${w.id}`);
      return;
    }
    setStartuje(false);
    if (!showLimit(w)) toast.error(w && !w.ok ? w.message : BLAD_ZAPISU);
  }

  async function przelaczMaseCiala(nowa: boolean) {
    // Kolejne kliknięcia w trakcie zapisu ignorujemy, żeby cofnięcie po błędzie nie trafiło w zły stan
    if (zapisujeMase.current) return;
    zapisujeMase.current = true;
    setZMasaCiala(nowa);
    const w = await setExerciseBodyweight(exercise.id, nowa).catch(() => null);
    zapisujeMase.current = false;
    if (w?.ok) {
      router.refresh();
      return;
    }
    setZMasaCiala(!nowa);
    toast.error(BLAD_ZAPISU);
  }

  async function zapiszNazwe() {
    setBlad(null);
    const w = await wyslij(() => renameExercise(exercise.id, nazwa));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    setOkno(false);
    router.refresh();
  }

  return (
    <div data-testid="cwiczenie" className="flex min-w-0 flex-col">
      {/* .top: okruszki rhytm / Sport / Ćwiczenia / nazwa, dzwonek, „Z masą ciała” i „Zmień nazwę” */}
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/sport" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Sport
          </Link>
          <span aria-hidden="true">/</span>
          <span>Ćwiczenia</span>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">{exercise.name}</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          {(rodzaj === "wr" || rodzaj === "wbw") && (
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-black/10 bg-white px-3 text-sm font-medium shadow-xs hover:bg-[#f6f6f6]">
              <Switch checked={zMasaCiala} onCheckedChange={(v) => void przelaczMaseCiala(v)} aria-label="Z masą ciała" />
              Z masą ciała
            </label>
          )}
          <Button
            variant="outline"
            className={BTN}
            onClick={() => {
              setNazwa(exercise.name);
              setBlad(null);
              setOkno(true);
            }}
          >
            Zmień nazwę
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk inline-flex items-center gap-2">
              <ExerciseIcon name={exercise.name} group={meta?.group ?? "Inne"} className="size-[22px] rounded-[4px] text-[9.5px]" />
              {`:: 01 · Sport · ćwiczenie · ${meta?.group ?? "Inne"}`}
            </span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {exercise.name}
              <span aria-hidden="true" className="text-[#b4b4b0]">
                {" "}
                / historia i rekordy
              </span>
            </h1>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{podtytul}</p>
          </div>
          {sesje.length > 0 && (
            <Button className="px-4" disabled={startuje} onClick={() => void zapiszTrening({ date: today, ...(data.templateId && { templateId: data.templateId }) })}>
              Zapisz trening
            </Button>
          )}
        </div>

        {rodzaj === "wbw" && profile.weightKg === null && (
          <p className="m-0 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
            Żeby liczyć 1RM i objętość z masą ciała, uzupełnij wagę w{" "}
            <Link href="/ustawienia/ogolne" className="font-medium text-[#5c4605] underline underline-offset-2">
              profilu
            </Link>
            . Do tego czasu pokazujemy same powtórzenia.
          </p>
        )}

        {sesje.length > 0 && (
          <div className={WEJSCIE} style={{ animationDelay: "60ms" }}>
            <SportReadouts goals={[]} month={odczyt} label="Podsumowanie" />
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            {sesje.length === 0 ? (
              <section aria-labelledby="hi-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "120ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="hi-t" className="kk m-0 font-normal">
                    :: 02 · <b>Historia</b>
                  </h2>
                </div>
                <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                  <p className="m-0 text-sm text-[#52525b]">Nie ma jeszcze zapisanego treningu z tym ćwiczeniem. Po pierwszym pojawią się tu wykres, historia i rekordy.</p>
                  <Button className="px-4" disabled={startuje} onClick={() => void zapiszTrening({ date: today, ...(data.templateId && { templateId: data.templateId }) })}>
                    Zapisz trening
                  </Button>
                </div>
              </section>
            ) : (
              <>
                <section aria-labelledby="wy-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "120ms" }}>
                  <div className={NAGLOWEK}>
                    <span className="kk whitespace-nowrap">
                      :: 02 · <b>Wykres</b>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <div role="group" aria-label="Miara" className={GRUPA}>
                        {dostepne.map((x) => (
                          <button key={x.key} type="button" aria-pressed={x.key === m.key} onClick={() => setMiara(x.key)}>
                            {x.label}
                          </button>
                        ))}
                      </div>
                      <div role="group" aria-label="Zakres" className={GRUPA}>
                        {ZAKRESY.map((r) => (
                          <button key={r.value} type="button" aria-pressed={r.value === zakres} onClick={() => setZakres(r.value)}>
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {ostatni ? (
                    <>
                      <div className="flex flex-wrap items-baseline gap-3 px-6 pt-5">
                        <h2 id="wy-t" className="kk m-0 mr-1 font-normal">
                          {m.unit}
                        </h2>
                        <span className="flex items-baseline gap-1 whitespace-nowrap">
                          <b data-testid="liczba-wykresu" className="text-[36px] leading-10 font-semibold tracking-[-.03em] tabular-nums">
                            {m.bare(ostatni.value)}
                          </b>
                          {m.u && <small className="font-mono text-xs text-[#8a8a86]">{m.u}</small>}
                        </span>
                        {roznica !== null && (
                          <span data-testid="zmiana-wykresu" className={cn("font-mono text-[13px] tabular-nums", roznica > 0 ? "text-[#2f5239]" : "text-[#52525b]")}>
                            {roznica === 0 ? `bez zmian od ${punkty[0].label}` : `${roznica > 0 ? "+" : "−"}${m.bare(Math.abs(roznica))} od ${punkty[0].label}`}
                          </span>
                        )}
                      </div>
                      {uwaga && <p className="m-0 px-6 pt-1 text-xs leading-4 text-[#71717a]">{uwaga}</p>}
                      <ExerciseChart key={`${m.key}-${zakres}`} points={punkty} format={m.format} bare={m.bare} />
                    </>
                  ) : (
                    <div className="px-6 py-14 text-center">
                      <h2 id="wy-t" className="sr-only">
                        Wykres
                      </h2>
                      <p className="m-0 text-sm text-[#52525b]">Za mało danych, żeby narysować wykres tej miary.</p>
                    </div>
                  )}
                </section>

                <section aria-labelledby="hi-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "180ms" }}>
                  <div className={NAGLOWEK}>
                    <h2 id="hi-t" className="kk m-0 font-normal">
                      :: 03 · <b>Historia</b> · serie i {zCiezarem ? "objętość" : "wyniki"}
                    </h2>
                    <span className="kk">{plPlural(wiersze.length, "trening", "treningi", "treningów")}</span>
                  </div>
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={cn(TH, "pl-6")}>Data</th>
                        <th className={TH}>Serie</th>
                        {kolumnyHistorii.map((k) => (
                          <th key={k.h} className={cn(TH, "text-right")}>
                            {k.h}
                          </th>
                        ))}
                        <th className={cn(TH, "w-[44px] pr-4")}>
                          <span className="sr-only">Rozwiń</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(wszystkie ? wiersze : wiersze.slice(0, 5)).map((s, i) => {
                        const jest = rozwiniete[s.id] ?? i === 0;
                        const etykiety = setLabels(s.shown);
                        return [
                          <tr key={s.id} className="hover:bg-[#fafafa]">
                            <td className="h-10 border-t border-black/[.07] py-0 pr-3 pl-6 whitespace-nowrap">
                              <b className="font-mono text-[12.5px] font-medium">{dm(s.day)}</b> <span className="text-xs text-[#8a8a86] tabular-nums">{DNI[weekdayOf(s.day)]}</span>
                            </td>
                            <td className="h-10 border-t border-black/[.07] px-3 py-0 font-mono text-[12.5px] whitespace-nowrap text-[#3f3f46] tabular-nums [word-spacing:4px]">
                              {s.shown.map((x, j) => `${/^\d+$/.test(etykiety[j]) ? "" : `${etykiety[j]} `}${zwiez(formatSet(x, rodzaj))}`).join("  ")}
                            </td>
                            {kolumnyHistorii.map((k, j) => (
                              <td key={k.h} className="h-10 border-t border-black/[.07] px-3 py-0 text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums">
                                {j === 0 && s.record && <span className={cn(ZNACZEK, "mr-1.5")}>rekord</span>}
                                {k.f(s)}
                              </td>
                            ))}
                            <td className="h-10 border-t border-black/[.07] py-0 pr-4 text-right">
                              <button
                                type="button"
                                aria-label={`Pokaż serie ${dm(s.day)}`}
                                aria-expanded={jest}
                                onClick={() => setRozwiniete({ ...rozwiniete, [s.id]: !jest })}
                                className="inline-grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent text-[#8a8a86] outline-none hover:bg-black/[.05] hover:text-foreground focus-visible:shadow-focus"
                              >
                                <ChevronDown aria-hidden="true" size={16} className={cn("transition-transform motion-reduce:transition-none", jest && "rotate-180")} />
                              </button>
                            </td>
                          </tr>,
                          jest && (
                            <tr key={`${s.id}-serie`}>
                              <td colSpan={kolumnyHistorii.length + 3} className="bg-[#fcfcfb] pt-0 pr-4 pb-4 pl-6">
                                <div className="flex flex-col gap-2 rounded-[6px] border border-black/[.07] bg-white px-4 py-3">
                                  <table className="w-full border-collapse text-xs">
                                    <thead>
                                      <tr>
                                        {["Seria", ...kolumnySerii].map((n) => (
                                          <th key={n} scope="col" className="h-8 border-b border-black/[.07] pr-3 text-left font-medium text-[#52525b]">
                                            {n}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {s.shown.map((x, j) => (
                                        <tr key={x.id}>
                                          {[etykiety[j], ...komorkiSerii(x)].map((k, c) => (
                                            <td key={c} className="h-8 border-b border-black/[.04] pr-3 font-mono tabular-nums">
                                              {k}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  <p className="m-0 text-xs leading-5 text-[#8a8a86]">
                                    {s.note ?? "Bez notatki"} ·{" "}
                                    <Link href={`/sport/trening/${s.id}`} className="text-[#2f5239] underline underline-offset-2">
                                      pokaż trening
                                    </Link>
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ),
                        ];
                      })}
                    </tbody>
                  </table>
                  {wiersze.length > 5 && (
                    <div className="border-t border-black/[.07] px-6 py-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setWszystkie(!wszystkie);
                          setRozwiniete({});
                        }}
                      >
                        {wszystkie ? "Pokaż mniej" : `Pokaż wszystkie (${wiersze.length})`}
                      </Button>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          {prawe.some(Boolean) && (
            <aside className="flex min-w-0 flex-col gap-4">
              {nastepny && (
                <section aria-labelledby="nx-t" className={cn(KARTA, "border-[#e3c9b5]", WEJSCIE)} style={{ animationDelay: "100ms" }}>
                  <div className={NAGLOWEK}>
                    <h2 id="nx-t" className="kk m-0 font-normal">
                      :: {numer(0)} · <b>Następny trening</b>
                    </h2>
                    <span className="kk text-[#3f7350]">● {data.nextLive ? "trwa" : "zaplanowany"}</span>
                  </div>
                  <div className="px-6 py-4">
                    <b className="block text-[22px] leading-7 font-semibold tracking-[-.02em]">{nastepny.title}</b>
                    <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                      {`${new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${nastepny.date}T00:00:00Z`))} · ${formatClockTime(Math.floor(nastepny.startMin / 60), nastepny.startMin % 60, profile.clock)}`}
                    </span>
                    {cel && (
                      <div data-testid="cel" className="my-4 flex flex-col gap-1.5 rounded-[6px] border border-black/[.07] border-l-[3px] border-l-[#d0682a] bg-[#fdfaf7] p-4">
                        <span className="kk">Cel na ostatnią serię</span>
                        <b className="text-[28px] leading-8 font-semibold tracking-[-.03em] tabular-nums">{cel.goal}</b>
                        <span className="font-mono text-xs text-[#8a8a86] tabular-nums">{`ostatnio ${cel.last} · ${cel.change}`}</span>
                      </div>
                    )}
                    {nastepny.sessionId ? (
                      <Button asChild size="sm" className={cn("w-full justify-center", !cel && "mt-4")}>
                        <Link href={`/sport/trening/${nastepny.sessionId}`}>Zapisz trening</Link>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className={cn("w-full justify-center", !cel && "mt-4")}
                        disabled={startuje}
                        onClick={() =>
                          void zapiszTrening({
                            date: nastepny.date,
                            start: hhmm(nastepny.startMin),
                            ...(nastepny.templateId && { templateId: nastepny.templateId, occurrenceDate: nastepny.date }),
                          })
                        }
                      >
                        Zapisz trening
                      </Button>
                    )}
                  </div>
                </section>
              )}

              {prawe[1] && (
                <section aria-labelledby="pr-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "140ms" }}>
                  <div className={NAGLOWEK}>
                    <h2 id="pr-t" className="kk m-0 font-normal">
                      :: {numer(1)} · <b>Rekordy</b>
                    </h2>
                    <span className="kk">najlepsze wyniki</span>
                  </div>
                  {rekordy.length === 0 ? (
                    <p className="m-0 px-6 py-4 text-sm text-[#52525b]">Jeszcze brak.</p>
                  ) : (
                    <ul className="m-0 list-none px-6 pt-1 pb-2">
                      {rekordy.map((r) => (
                        <li key={r.label} className="flex h-[52px] items-center justify-between gap-3 border-t border-black/[.07] first:border-t-0">
                          <span className="min-w-0">
                            <span className="block text-xs leading-4 text-[#8a8a86]">{r.label}</span>
                            <b className="block font-mono font-medium tabular-nums">{r.value}</b>
                          </span>
                          <span className="flex items-center gap-2 font-mono text-[12.5px] whitespace-nowrap">
                            {r.fresh && <span className={ZNACZEK}>nowy</span>}
                            {dzien(r.day)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {prawe[2] && (
                <section aria-labelledby="rm-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "180ms" }}>
                  <div className={NAGLOWEK}>
                    <h2 id="rm-t" className="kk m-0 font-normal">
                      :: {numer(2)} · <b>Jak liczymy 1RM?</b>
                    </h2>
                  </div>
                  <p className="m-0 px-6 py-4 text-[13px] leading-5 text-[#52525b]">
                    Wzór Epleya: ciężar × (1 + powtórzenia / 30), z najlepszej serii treningu. Serie rozgrzewkowe pomijamy.
                    {rodzaj === "wbw" && " Ciężar to waga z profilu plus dociążenie."}
                  </p>
                </section>
              )}
            </aside>
          )}
        </div>
      </div>

      {okno && (
        <SportDialog
          title="Zmień nazwę"
          description="Nowa nazwa pojawi się w historii, szablonach i treningach."
          pending={pending}
          onClose={() => setOkno(false)}
          actions={
            <Button className="px-4" disabled={pending} onClick={() => void zapiszNazwe()}>
              Zapisz
            </Button>
          }
        >
          <label className={FLD}>
            <span className={LBL}>Nazwa ćwiczenia</span>
            <Input
              autoFocus
              className="h-9 rounded-[6px] border-black/10 px-2.5"
              maxLength={60}
              autoComplete="off"
              value={nazwa}
              aria-invalid={blad !== null}
              onChange={(e) => {
                setNazwa(e.target.value);
                setBlad(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void zapiszNazwe();
              }}
            />
          </label>
          {blad && (
            <p role="alert" className={FERR}>
              {blad}
            </p>
          )}
        </SportDialog>
      )}
    </div>
  );
}
