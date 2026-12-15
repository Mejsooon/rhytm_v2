"use client";

// Podsumowanie zakończonego treningu siłowego (CMGymSummary): odczyt, ćwiczenia z chipami serii, objętość wg ćwiczenia,
// rekordy z przyrostem, notatka, „W kalendarzu” i „Następny”. Wszystkie liczby z danych; bez poprzedniego
// treningu (ten sam szablon, a bez szablonu ta sama nazwa) nie ma porównania.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { showLimit } from "@/features/plan/limits";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { copyWorkout, deleteTemplate, saveSessionAsTemplate } from "./actions";
import { exerciseSessions, nextGoal } from "./exercise-stats";
import { openGymLog } from "./gym-actions";
import { ExerciseIcon } from "./gym-dialogs";
import { historiaZTreningiem } from "./gym-log";
import { gymMet, metKcal } from "./kcal";
import { exerciseCatalog } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  effectiveKg,
  epley1rm,
  formatDuration,
  formatKg,
  formatKm,
  formatMinutes,
  formatRest,
  formatSet,
  formatVolume,
  historyOrder,
  isBodyweightKind,
  kindOf,
  plPlural,
  previousSets,
  recordSetIds,
  sessionVolume,
  setLabels,
  type IsoDate,
} from "./model";
import { undoSession } from "./session-actions";
import { BLAD_ZAPISU, BTN, DateField, SportDialog, trudnoscSlownie, useUndoToast } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";
import { dataKrotko } from "./week-model";

const DNI_DLUGIE = ["", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-9 border-b border-black/[.07] px-3 text-left font-mono text-[11px] font-normal tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase";
const POZYCJA_MENU = "gap-2.5 rounded-lg px-2 py-1.5 text-foreground focus:bg-[#f4f4f5]";
const CHIP = "inline-flex h-6 items-center gap-[5px] rounded-[4px] border px-1.5 font-mono text-xs tracking-[-.02em] whitespace-nowrap tabular-nums";
const CHIP_TYP = {
  N: "border-black/[.07] bg-[#fafafa]",
  F: "border-black/[.07] bg-[#fafafa]",
  W: "border-dashed border-black/15 bg-white text-muted-foreground",
  D: "border-[#f0d6a6] bg-[#fbf0dc] text-[#7a4f0c] [&>small]:text-[#8a5608]",
  pr: "border-[#c9dccd] bg-[#e8f1ea] text-[#2f5239] [&>small]:text-[#3f7350]",
} as const;

// 3,6000000001 → 3,6 (różnica kilogramów z liczb zmiennoprzecinkowych)
const zaokr = (x: number) => Math.round(x * 100) / 100;

export function GymSummary({ data, onEdit }: { data: WorkoutData; onEdit: () => void }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { session, profile, today } = data;
  const [okno, setOkno] = useState(false);
  const [dzienKopii, setDzienKopii] = useState<IsoDate>(addDays(today, 1));
  const [czeka, setCzeka] = useState(false);
  const [rozwiniete, setRozwiniete] = useState<string[]>([]);

  const dzien = session.start_local.slice(0, 10);
  const [rok, mm, dd] = dzien.split("-");
  const minuty = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const zegar = (iso: string) => formatClockTime(Math.floor(minuty(iso) / 60), minuty(iso) % 60, profile.clock);
  const czasMin = session.end_local ? Math.round((Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`)) / 60000) : null;
  const godziny = session.end_local ? `${zegar(session.start_local)}–${zegar(session.end_local)}` : zegar(session.start_local);
  const nazwa = data.templateName ?? session.title;
  const powrot = `/sport?miesiac=${dzien.slice(0, 7)}`;

  const katalog = exerciseCatalog(data.exercises);
  const historia = historiaZTreningiem(data, data.sets);
  const zMasaCiala = new Set(data.exercises.filter((e) => isBodyweightKind(kindOf(e))).map((e) => e.id));
  const objetosc = (serie: WorkoutData["sets"]) => sessionVolume(serie, zMasaCiala, profile.weightKg);
  const zrobione = data.sets.filter((s) => s.done);
  const biezaca = { sessionId: session.id, startLocal: session.start_local };

  // Ostatni wcześniejszy zakończony trening z tego samego szablonu (bez szablonu: o tej samej nazwie)
  const poprzedni = data.history
    .filter(
      (h) =>
        h.completed &&
        h.sessionId !== session.id &&
        historyOrder(h, biezaca) < 0 &&
        (session.template_id ? h.templateId === session.template_id : h.title === session.title),
    )
    .sort(historyOrder)
    .at(-1);
  const objetoscPoprzedniego = poprzedni ? objetosc(poprzedni.sets.filter((s) => s.done)) : 0;

  const cwiczenia = [...new Set(zrobione.map((s) => s.exercise_id))].map((id) => {
    const e = data.exercises.find((x) => x.id === id);
    const kind = e ? kindOf(e) : ("wr" as const);
    const bw = isBodyweightKind(kind);
    const wszystkie = data.sets.filter((s) => s.exercise_id === id);
    const etykiety = setLabels(wszystkie);
    const serie = wszystkie.flatMap((s, i) => (s.done ? [{ s, etykieta: etykiety[i] }] : []));
    const pozycja = data.templateItems.find((i) => i.exercise_id === id);
    const robocze = serie.map((x) => x.s).filter((s) => s.set_type !== "W" && s.set_type !== "D");

    // Rekord: cięższa seria niż we wszystkich wcześniejszych treningach; masa ciała: więcej powtórzeń
    const wczesniejsze = historia
      .filter((h) => h.completed && historyOrder(h, biezaca) < 0)
      .flatMap((h) => h.sets)
      .filter((s) => s.exercise_id === id && s.done && s.set_type !== "W" && s.set_type !== "D");
    let rekord: (typeof robocze)[number] | null = null;
    let przyrost = "";
    if (kind === "wr" || kind === "wbw") {
      const ids = recordSetIds(historia, id, bw, profile.weightKg);
      rekord = robocze.find((s) => ids.has(s.id)) ?? null;
      const przedtem = Math.max(...wczesniejsze.map((s) => effectiveKg(s.weight_kg, bw, profile.weightKg) ?? -Infinity));
      const kg = rekord ? effectiveKg(rekord.weight_kg, bw, profile.weightKg) : null;
      if (rekord && kg !== null && Number.isFinite(przedtem)) przyrost = `+${formatKg(zaokr(kg - przedtem))} kg`;
    } else if (kind === "bw") {
      const przedtem = Math.max(0, ...wczesniejsze.map((s) => s.reps ?? 0));
      const naj = robocze.reduce<(typeof robocze)[number] | null>((a, s) => ((s.reps ?? 0) > (a?.reps ?? 0) ? s : a), null);
      if (naj && przedtem > 0 && (naj.reps ?? 0) > przedtem) {
        rekord = naj;
        przyrost = `+${naj.reps! - przedtem} powt.`;
      }
    }
    const rm = kind === "wr" ? Math.max(0, ...robocze.map((s) => (s.weight_kg !== null && s.reps ? epley1rm(s.weight_kg, s.reps) : 0))) : 0;
    const opis = !rekord
      ? ""
      : kind === "wr"
        ? `${formatKg(rekord.weight_kg)} kg × ${rekord.reps} · szac. 1RM ${formatKg(epley1rm(rekord.weight_kg ?? 0, rekord.reps ?? 0))} kg`
        : kind === "bw"
          ? `mc × ${rekord.reps} · najwięcej powtórzeń`
          : (formatSet(rekord, kind) ?? "");

    // Szczegół rozwiniętego wiersza: tylko to, co wynika z danych
    const powtorzenia = serie.reduce((a, x) => a + (x.s.set_type === "W" ? 0 : (x.s.reps ?? 0)), 0);
    const przed = previousSets(historia, session.id, id).filter((s) => s.set_type !== "W");
    const roznica = powtorzenia - przed.reduce((a, s) => a + (s.reps ?? 0), 0);
    const czasSerii = serie.reduce((a, x) => a + (x.s.duration_s ?? 0), 0);
    const dystans = serie.reduce((a, x) => a + (x.s.distance_km ?? 0), 0);
    const szczegol = [
      rm > 0 && `szac. 1RM ${formatKg(rm)} kg`,
      kind === "bw" && plPlural(powtorzenia, "powtórzenie", "powtórzenia", "powtórzeń"),
      kind === "bw" && przed.length > 0 && roznica !== 0 && `o ${Math.abs(roznica)} ${roznica > 0 ? "więcej" : "mniej"} niż poprzednio`,
      kind === "dur" && `łącznie ${formatDuration(czasSerii)}`,
      kind === "dist" && `łącznie ${formatKm(dystans)} km`,
      pozycja && `przerwy ${formatRest(pozycja.rest_s)}`,
    ].filter(Boolean);

    const kg = objetosc(serie.map((x) => x.s));
    const wPoprzednim = poprzedni ? objetosc(poprzedni.sets.filter((s) => s.exercise_id === id && s.done)) : 0;
    return {
      id,
      name: e?.name ?? "Usunięte ćwiczenie",
      kind,
      serie,
      plan: pozycja ? `plan ${pozycja.sets_count} × ${pozycja.reps_text}` : null,
      rekord,
      opis,
      przyrost,
      szczegol: szczegol.join(" · "),
      kg,
      wPoprzednim,
      objetosc:
        kind === "dur" ? formatDuration(czasSerii) : kind === "dist" ? `${formatKm(dystans)} km` : kg > 0 ? `${formatVolume(kg)} kg` : bw ? "masa ciała" : "—",
      grupa: katalog.find((k) => k.name.toLowerCase() === (e?.name ?? "Usunięte ćwiczenie").toLowerCase())?.group ?? "Inne",
    };
  });
  const rekordy = cwiczenia.filter((c) => c.rekord);
  const slupki = cwiczenia.filter((c) => c.kg > 0 || c.wPoprzednim > 0);
  const maks = Math.max(1, ...slupki.flatMap((c) => [c.kg, c.wPoprzednim]));
  const rozgrzewkowe = zrobione.filter((s) => s.set_type === "W").length;
  const dropy = zrobione.filter((s) => s.set_type === "D").length;

  // Odczyt: bez poprzedniego treningu Objętość nie ma znaczka
  const razem = objetosc(zrobione);
  const roznica = razem - objetoscPoprzedniego;
  const procent = objetoscPoprzedniego > 0 ? Math.round((roznica / objetoscPoprzedniego) * 100) : 0;
  const kcal = session.kcal ?? metKcal(gymMet(session.difficulty), czasMin === null ? null : czasMin * 60, profile.weightKg);
  const odczyt: Readout[] = [
    {
      k: "Czas",
      v: czasMin === null ? "—" : formatMinutes(czasMin).replace(/ min$/, ""),
      u: czasMin === null ? "" : "min",
      sub: godziny,
    },
    {
      k: "Objętość",
      v: formatVolume(razem),
      u: "kg",
      // Poprzedni bez objętości (same serie bez ciężaru) nie daje porównania
      sub: !poprzedni ? "pierwszy taki trening" : objetoscPoprzedniego > 0 ? `poprzedni ${nazwa}: ${formatVolume(objetoscPoprzedniego)} kg` : "",
      ...(poprzedni &&
        objetoscPoprzedniego > 0 && {
          tri: {
            dir: procent > 0 ? ("up" as const) : procent < 0 ? ("dn" as const) : ("eq" as const),
            h: procent > 0 ? `+${procent}% więcej niż poprzedni ${nazwa}` : procent < 0 ? `${-procent}% mniej niż poprzedni ${nazwa}` : `Tyle samo co poprzedni ${nazwa}`,
            d: `Poprzedni ${nazwa}: ${formatVolume(objetoscPoprzedniego)} kg, ten trening: ${formatVolume(razem)} kg.`,
          },
        }),
    },
    {
      k: "Serie",
      v: String(zrobione.length),
      u: "",
      sub: [rozgrzewkowe > 0 && plPlural(rozgrzewkowe, "rozgrzewkowa", "rozgrzewkowe", "rozgrzewkowych"), dropy > 0 && plPlural(dropy, "drop set", "drop sety", "drop setów")]
        .filter(Boolean)
        .join(", "),
    },
    {
      k: "Trudność",
      v: session.difficulty === null ? "—" : String(session.difficulty),
      u: session.difficulty === null ? "" : "/ 10",
      sub: session.difficulty === null ? "" : trudnoscSlownie(session.difficulty),
      ...(session.difficulty !== null && { bar: { done: session.difficulty * 10, planned: 0 } }),
    },
    {
      k: "Kcal",
      v: kcal === null ? "—" : `≈ ${kcal}`,
      u: "",
      sub: kcal !== null ? "ponad spoczynek" : czasMin === null ? "uzupełnij czas" : "brak wagi w profilu",
    },
    {
      k: "Rekordy",
      v: rekordy.length > 0 ? String(rekordy.length) : "—",
      u: rekordy.length > 0 ? "nowe" : "",
      sub: rekordy.map((c) => c.name).join(" · "),
    },
  ];

  // „Następny”: cel z ostatniej serii pierwszego ćwiczenia szablonu; bez danych karty nie ma
  const pierwsze = data.templateItems[0];
  const pierwszeCwiczenie = pierwsze ? data.exercises.find((e) => e.id === pierwsze.exercise_id) : undefined;
  const cel =
    data.next && pierwsze && pierwszeCwiczenie
      ? nextGoal(exerciseSessions(data.history, pierwsze.exercise_id, kindOf(pierwszeCwiczenie), profile.weightKg).at(-1), pierwsze.reps_text, kindOf(pierwszeCwiczenie))
      : null;

  // Numeracja prawej kolumny idzie dalej po lewej (02 Ćwiczenia, 03 Objętość)
  const prawe = [rekordy.length > 0, Boolean(session.note), session.show_in_calendar, Boolean(data.next && cel)];
  const numer = (i: number) => String(2 + (slupki.length > 0 ? 2 : 1) + prawe.slice(0, i).filter(Boolean).length).padStart(2, "0");

  async function zapiszSzablon() {
    const nazwaSzablonu = `${session.title} (${Number(dd)}.${mm})`;
    const w = await saveSessionAsTemplate(session.id, nazwaSzablonu).catch(() => null);
    if (!w?.ok) {
      if (!showLimit(w)) toast.error(w && !w.ok ? w.message : BLAD_ZAPISU);
      return;
    }
    const id = w.id;
    undoToast(`Zapisano szablon „${nazwaSzablonu}”`, id ? () => deleteTemplate(id) : undefined);
  }

  async function skopiuj() {
    setCzeka(true);
    const w = await copyWorkout(session.id, dzienKopii).catch(() => null);
    setCzeka(false);
    if (!w?.ok || !w.id) {
      if (!showLimit(w)) toast.error(w && !w.ok ? w.message : BLAD_ZAPISU);
      return;
    }
    const id = w.id;
    setOkno(false);
    undoToast(`Zaplanowano „${session.title}” · ${dataKrotko(dzienKopii)}`, () => undoSession(id, null));
  }

  async function kolejny() {
    setCzeka(true);
    const w = await openGymLog({ date: today, ...(session.template_id && { templateId: session.template_id }) }).catch(() => null);
    if (w?.ok && w.id) {
      router.push(`/sport/trening/${w.id}`);
      return;
    }
    setCzeka(false);
    if (!showLimit(w)) toast.error(w && !w.ok ? w.message : BLAD_ZAPISU);
  }

  return (
    <div data-testid="gym" className="flex min-w-0 flex-col">
      <ModuleHeader
        title={`${session.title} · ${dataKrotko(dzien)}`}
        webParent="Sport"
        webParentHref={powrot}
        webAction={
          <>
            {/* modal={false}: pozycje otwierają okno albo odchodzą z ekranu, a menu modalne blokowałoby kliknięcia pod nimi */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Więcej" className="border-black/10 bg-white">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="w-[230px] rounded-lg border-black/[.07] p-1.5 shadow-lg">
                <DropdownMenuItem className={POZYCJA_MENU} onSelect={() => void zapiszSzablon()}>
                  <span className="flex flex-col">
                    <b className="text-[13px] leading-5 font-medium">Zapisz jako szablon</b>
                    <small className="text-xs leading-4 text-muted-foreground">ćwiczenia i liczba serii</small>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem className={POZYCJA_MENU} onSelect={() => setOkno(true)}>
                  <b className="text-[13px] leading-5 font-medium">Duplikuj na inny dzień</b>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                <DropdownMenuItem className={cn(POZYCJA_MENU, "text-[#b42318] focus:bg-[#fdecec] focus:text-[#b42318]")} onSelect={() => router.push(`${powrot}&usun=s:${session.id}`)}>
                  <b className="text-[13px] leading-5 font-medium">Usuń trening</b>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" className={BTN} onClick={onEdit}>
              Edytuj
            </Button>
            <Button className="px-4" disabled={czeka} onClick={() => void kolejny()}>
              Zapisz kolejny trening
            </Button>
          </>
        }
      />

      <div data-testid="gym-summary" className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk">{`:: 01 · Sport · podsumowanie · ${dataKrotko(dzien)}`}</span>
            <h2 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {session.title}
              <span className="text-[#8a8a86]"> / zakończony</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {[`${DNI_DLUGIE[weekdayOf(dzien)]} ${dd}.${mm}.${rok}`, godziny, data.templateName && `z szablonu ${data.templateName}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <span className="inline-flex h-6 items-center gap-1.5 rounded-[4px] bg-[#ecf5ee] px-2.5 text-xs font-medium whitespace-nowrap text-[#2f5239]">
            <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
            zakończony
          </span>
        </div>

        <div className={WEJSCIE} style={{ animationDelay: "60ms" }}>
          <SportReadouts goals={[]} month={odczyt} label="Odczyt treningu" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="cw-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "120ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="cw-t" className="kk m-0 font-normal">
                  :: 02 · <b>Ćwiczenia</b> · {plPlural(cwiczenia.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")} · {plPlural(zrobione.length, "seria", "serie", "serii")}
                </h2>
                <span className="kk inline-flex gap-3">
                  {rekordy.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] border border-[#9fc0a8] bg-[#e8f1ea]" />
                      rekord
                    </span>
                  )}
                  {dropy > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] border border-[#e8c58a] bg-[#fbf0dc]" />
                      drop set
                    </span>
                  )}
                </span>
              </div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={cn(TH, "pl-6")}>Ćwiczenie</th>
                    <th className={TH}>Serie</th>
                    <th className={cn(TH, "text-right")}>Objętość</th>
                    <th className={cn(TH, "w-[52px]")}>
                      <span className="sr-only">Szczegóły</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cwiczenia.map((c) => {
                    const otwarte = rozwiniete.includes(c.id);
                    return [
                      <tr key={c.id} className="border-b border-black/[.07] last:border-b-0 hover:bg-black/[.015]">
                        <td className="h-14 py-2.5 pr-2 pl-6">
                          <div className="flex items-center gap-3">
                            <ExerciseIcon name={c.name} group={c.grupa} />
                            <span className="flex min-w-0 flex-col">
                              <span className="flex items-center gap-2">
                                <Link href={`/sport/cwiczenia/${c.id}`} className="rounded-sm font-medium whitespace-nowrap text-foreground no-underline outline-none hover:underline focus-visible:shadow-focus">
                                  {c.name}
                                </Link>
                                {c.rekord && <span className="inline-flex h-[18px] items-center rounded-[4px] bg-[#e8f1ea] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#2f5239]">rekord</span>}
                              </span>
                              {c.plan && <small className="font-mono text-[11.5px] leading-4 whitespace-nowrap text-muted-foreground">{c.plan}</small>}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {c.serie.map(({ s, etykieta }) => (
                              <span
                                key={s.id}
                                className={cn(CHIP, c.rekord?.id === s.id ? CHIP_TYP.pr : (CHIP_TYP[s.set_type as keyof typeof CHIP_TYP] ?? CHIP_TYP.N))}
                              >
                                <small className="text-[11px] text-muted-foreground">{etykieta}</small>
                                {(c.kind === "bw" || (c.kind === "wbw" && !s.weight_kg)) && s.reps !== null ? `mc × ${s.reps}` : (formatSet(s, c.kind) ?? "—")}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[12.5px] whitespace-nowrap">{c.objetosc}</td>
                        <td className="py-2.5 pr-4 pl-3 text-right">
                          <button
                            type="button"
                            aria-expanded={otwarte}
                            onClick={() => setRozwiniete(otwarte ? rozwiniete.filter((x) => x !== c.id) : [...rozwiniete, c.id])}
                            className="inline-grid size-[30px] cursor-pointer place-items-center rounded-[6px] text-muted-foreground outline-none hover:bg-black/[.05] hover:text-foreground focus-visible:shadow-focus"
                          >
                            <span className="sr-only">{`Szczegóły: ${c.name}`}</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", otwarte && "rotate-180")}>
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </button>
                        </td>
                      </tr>,
                      otwarte && (
                        <tr key={`${c.id}-szczegol`} className="border-b border-black/[.07] last:border-b-0">
                          <td colSpan={4} className="bg-[#fafafa] py-2.5 pr-4 pl-[66px] font-mono text-xs text-[#52525b]">
                            {c.szczegol && `${c.szczegol} · `}
                            <Link href={`/sport/cwiczenia/${c.id}`} className="text-[#2f5239] underline underline-offset-2">
                              historia i rekordy →
                            </Link>
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </tbody>
              </table>
            </section>

            {slupki.length > 0 && (
              <section aria-labelledby="vc-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "160ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="vc-t" className="kk m-0 font-normal">
                    :: 03 · <b>Objętość wg ćwiczenia</b> · kg
                  </h2>
                  <span className="kk inline-flex gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
                      {dzien === today ? "dziś" : "ten trening"}
                    </span>
                    {poprzedni && slupki.some((c) => c.wPoprzednim > 0) && (
                      <span className="inline-flex items-center gap-1.5">
                        <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#c9dccd]" />
                        {`poprzedni ${nazwa} (${Number(poprzedni.startLocal.slice(8, 10))}.${poprzedni.startLocal.slice(5, 7)})`}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex flex-col gap-4 px-6 py-5">
                  {slupki.map((c) => (
                    <div key={c.id} className="grid grid-cols-[180px_minmax(0,1fr)_72px] items-center gap-4">
                      <span className="truncate text-sm">{c.name}</span>
                      <div role="img" aria-label={`${c.name}: ${formatVolume(c.kg)} kg${c.wPoprzednim > 0 ? `, poprzednio ${formatVolume(c.wPoprzednim)} kg` : ""}`} className="flex flex-col gap-[3px] py-0.5">
                        <i className="block h-[9px] rounded-[2px] bg-[#3f7350]" style={{ width: `${(c.kg / maks) * 100}%` }} />
                        {c.wPoprzednim > 0 && <i className="block h-[9px] rounded-[2px] bg-[#c9dccd]" style={{ width: `${(c.wPoprzednim / maks) * 100}%` }} />}
                      </div>
                      <b className="text-right font-mono text-[12.5px] font-medium">{`${Math.round(c.kg)} kg`}</b>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            {prawe[0] && (
              <section aria-labelledby="pr-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "140ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="pr-t" className="kk m-0 font-normal">
                    :: {numer(0)} · <b>Rekordy</b> · ten trening
                  </h2>
                  <span className="inline-grid h-5 min-w-[22px] place-items-center rounded-[4px] bg-[#e8f1ea] px-1.5 font-mono text-[11.5px] text-[#2f5239]">{rekordy.length}</span>
                </div>
                <ul className="m-0 list-none px-6 pt-1 pb-2">
                  {rekordy.map((c) => (
                    <li key={c.id} className="flex h-[52px] items-center justify-between gap-3 border-t border-black/[.07] first:border-t-0">
                      <span className="min-w-0">
                        <b className="block truncate font-medium">{c.name}</b>
                        <small className="block truncate font-mono text-[11.5px] leading-4 text-muted-foreground">{c.opis}</small>
                      </span>
                      <span className="font-mono text-[12.5px] whitespace-nowrap text-[#2f5239]">{c.przyrost}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {prawe[1] && (
              <section aria-labelledby="nt-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "180ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="nt-t" className="kk m-0 font-normal">
                    :: {numer(1)} · <b>Notatka</b>
                  </h2>
                  {session.difficulty !== null && <span className="kk">{`trudność ${session.difficulty}/10`}</span>}
                </div>
                <p className="m-0 px-6 py-4 text-[13px] leading-[18px] break-words">{session.note}</p>
              </section>
            )}

            {prawe[2] && (
              <section aria-labelledby="kc-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "220ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="kc-t" className="kk m-0 font-normal">
                    :: {numer(2)} · <b>W kalendarzu</b>
                  </h2>
                  <Link href={`/kalendarz?widok=dzien&data=${dzien}`} className="kk rounded-sm text-[#2f5239] underline underline-offset-[3px] outline-none focus-visible:shadow-focus">
                    Otwórz →
                  </Link>
                </div>
                <div className="px-6 py-4">
                  <div className="flex justify-between gap-3 rounded-[6px] bg-[#fff1e8] px-2.5 py-2 text-[13px] text-[#9a3412] shadow-[inset_3px_0_0_#d0682a]">
                    <b className="font-semibold">{session.title}</b>
                    <span className="font-mono text-xs tabular-nums">{godziny}</span>
                  </div>
                  <p className="kk m-0 mt-2">{`${dataKrotko(dzien)} · kategoria Sport`}</p>
                  <p className="m-0 mt-2 text-xs leading-4 text-[#52525b]">W Kalendarzu trening jest tylko do odczytu. Zmiany robisz tutaj.</p>
                </div>
              </section>
            )}

            {prawe[3] && data.next && cel && (
              <section aria-labelledby="nx-t" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "260ms" }}>
                <div className={NAGLOWEK}>
                  <h2 id="nx-t" className="kk m-0 font-normal">
                    :: {numer(3)} · <b>Następny {nazwa}</b>
                  </h2>
                  <span className="kk">{dataKrotko(data.next.date)}</span>
                </div>
                <div className="flex flex-col gap-1.5 px-6 py-4">
                  <span className="kk">Cel · ostatnia seria</span>
                  <span className="flex items-baseline gap-1 whitespace-nowrap">
                    <b className="text-[26px] leading-[30px] font-semibold tracking-[-.03em] tabular-nums">{cel.goal}</b>
                    <small className="font-mono text-xs text-muted-foreground">{cel.change}</small>
                  </span>
                  <span className="text-xs leading-4 text-[#52525b]">{pierwszeCwiczenie?.name}</span>
                  <Button asChild variant="outline" size="sm" className="mt-2 w-fit border-black/10 bg-white">
                    <Link href="/sport">Zobacz plan tygodnia</Link>
                  </Button>
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      {okno && (
        <SportDialog
          title="Duplikuj na inny dzień"
          description="Ćwiczenia i serie trafią do planu wybranego dnia, bez wartości."
          pending={czeka}
          onClose={() => setOkno(false)}
          actions={
            <Button className="px-4" disabled={czeka} onClick={() => void skopiuj()}>
              Duplikuj
            </Button>
          }
        >
          <div className="w-fit">
            <DateField
              value={dzienKopii}
              onChange={setDzienKopii}
              today={today}
              weekStart={profile.weekStart}
              min={today}
              shortcuts={[
                { label: "Dziś", date: today },
                { label: "Jutro", date: addDays(today, 1) },
              ]}
            />
          </div>
        </SportDialog>
      )}
    </div>
  );
}
