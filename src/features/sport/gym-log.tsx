"use client";

// Wpis treningu siłowego po fakcie (CMGymLog): szablon, data, start i czas trwania, serie zapisywane na bieżąco,
// „Zapisz trening” z trudnością i notatką. Zakończony trening („Edytuj” z podsumowania) ma „Gotowe” zamiast „Anuluj”.
// Stan serii trzyma use-gym-store, okna są w gym-dialogs.
import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { saveSessionAsTemplate } from "./actions";
import { ExerciseDialog } from "./exercise-dialog";
import { cancelGymLog, saveGymLog, switchDraftTemplate, type GymSaveResult } from "./gym-actions";
import { ExerciseIcon, ExercisePickDialog, FinishDialog } from "./gym-dialogs";
import { ExerciseCard } from "./gym-exercise-card";
import { gymMet, metKcal } from "./kcal";
import { exerciseCatalog, type CatalogItem } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  BLAD_PRZYSZLOSCI,
  estimateMinutes,
  formatKg,
  formatSet,
  formatVolume,
  hhmm,
  historyOrder,
  isBodyweightKind,
  kindOf,
  parseHour,
  plPlural,
  PRZERWANA_ZMIANA,
  recordSetIds,
  sessionVolume,
  type GymSetRow,
  type HistorySession,
} from "./model";
import { BLAD_ZAPISU, BTN, FERR, LBL, POLE, SEG, SportDialog, useSave } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";
import { isTempId, useGymStore } from "./use-gym-store";
import { useSportClock } from "./use-sport-clock";
import { dataKrotko } from "./week-model";

const NIEZAPISANE = "Część wpisanych wartości się nie zapisała. Popraw zaznaczone pola i spróbuj ponownie.";
const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const BTN_CZERWONY = "bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]";
const DNI_DLUGIE = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];

// Historia z bieżącymi seriami treningu liczonego jak zakończony (rekordy widać na żywo)
export function historiaZTreningiem(data: WorkoutData, serie: GymSetRow[]): HistorySession[] {
  const { id, start_local } = data.session;
  return [
    ...data.history.filter((h) => h.sessionId !== id),
    { sessionId: id, startLocal: start_local, completed: true, sets: serie },
  ];
}

// „17.11.2026” → „2026-11-17”; zły zapis albo dzień spoza kalendarza → null
function czytajDate(tekst: string): string | null {
  const m = tekst.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(iso) ? iso : null;
}
// Czas trwania „1:05” (g:mm) albo same minuty „65”, najwyżej doba
function czytajCzasTrwania(tekst: string): number | null {
  const m = tekst.trim().match(/^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))$/);
  if (!m) return null;
  const min = m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
  return min >= 1 && min <= 1440 ? min : null;
}
const gmm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const dataPelna = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const dzienMiesiaca = (iso: string) => `${Number(iso.slice(8, 10))}.${iso.slice(5, 7)}`;

// Pola, które trafiają do bazy dopiero z „Zapisz trening” (serie zapisują się same)
type Szkic = {
  dataTxt: string;
  startTxt: string;
  // null = nikt nie zmienił, więc po zmianie szablonu idzie za czasem z bazy
  czasWpisany: string | null;
  trudnosc: number | null;
  notatka: string;
  szablon: boolean;
};

export function GymLog({
  data,
  initial = null,
  onDone,
  onCancelled,
}: {
  data: WorkoutData;
  // Data i start wpisane przed otwarciem, zamiast tych z planu
  initial?: { date: string; start: string } | null;
  // Trening zapisany albo „Gotowe”
  onDone: () => void;
  // Po „Anuluj”, tuż przed wyjściem na Sport
  onCancelled: () => void;
}) {
  const router = useRouter();
  const { session, profile } = data;
  const sklep = useGymStore(data);
  // Zegar potrzebny tylko do odświeżenia po północy, żeby nowy dzień nie był „przyszłością”
  const { today } = useSportClock({ today: data.today, nowMin: 0, timezone: profile.timezone });

  // Serwer mógł już zapisać trening, choć szablon się nie udał: wtedy nie ma czego odrzucać
  const [zapisany, setZapisany] = useState(false);
  const edycja = session.completed || zapisany;

  // Termin z sesji; plan na później otwarty do wpisania dostaje dzisiejszą datę
  const dzienSesji = session.start_local.slice(0, 10);
  const startSesji = session.start_local.slice(11, 16);
  const minutySesji = session.end_local
    ? Math.round((Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`)) / 60000)
    : estimateMinutes(data.templateItems);
  const [szkic, setSzkic] = useState<Szkic>(() => {
    const dzien0 = initial?.date ?? dzienSesji;
    return {
      dataTxt: dataPelna(dzien0 > data.today ? data.today : dzien0),
      startTxt: initial?.start ?? startSesji,
      czasWpisany: null,
      trudnosc: session.difficulty,
      notatka: session.note ?? "",
      szablon: false,
    };
  });
  const { dataTxt, startTxt, czasWpisany, trudnosc, notatka, szablon } = szkic;
  // Szkic przeżywa odświeżenie tej karty. Odcisk: nie wraca do treningu zapisanego w międzyczasie gdzie indziej
  // ani otwartego z innym terminem w adresie.
  const klucz = `rhytm:wpis-treningu:${session.id}`;
  const odcisk = JSON.stringify([initial, session.completed && [session.start_local, session.end_local, session.difficulty, session.note]]);
  const zmien = (patch: Partial<Szkic>) => {
    const nowy = { ...szkic, ...patch };
    setSzkic(nowy);
    try {
      sessionStorage.setItem(klucz, JSON.stringify({ odcisk, szkic: nowy }));
    } catch {
      // Brak miejsca albo zablokowane dane strony: szkic zostaje tylko na ekranie
    }
  };
  const zapomnijSzkic = () => {
    try {
      sessionStorage.removeItem(klucz);
    } catch {
      // Jak wyżej
    }
  };
  const przywrocSzkic = useEffectEvent(() => {
    try {
      const z = JSON.parse(sessionStorage.getItem(klucz) ?? "null") as { odcisk: string; szkic: Szkic } | null;
      if (z?.odcisk === odcisk) setSzkic(z.szkic);
    } catch {
      // Jak wyżej
    }
  });
  useEffect(() => {
    // Po hydratacji: serwer nie zna szkicu
    const t = setTimeout(przywrocSzkic);
    return () => clearTimeout(t);
  }, []);
  const czasTxt = czasWpisany ?? gmm(minutySesji);
  const dzien = czytajDate(dataTxt);
  const startMin = parseHour(startTxt);
  const minuty = czytajCzasTrwania(czasTxt);
  const termin = dzien && dzien <= today && startMin !== null && minuty !== null ? { date: dzien, start: hhmm(startMin), durationMin: minuty } : null;
  const bladTerminu = termin
    ? ""
    : dzien === null
      ? "Datę wpisz jako dd.mm.rrrr, np. 17.11.2026."
      : dzien > today
        ? BLAD_PRZYSZLOSCI
        : startMin === null
          ? "Start wpisz jako gg:mm, np. 16:00."
          : "Czas trwania wpisz jako g:mm, najwyżej 24 godziny.";

  const [okno, setOkno] = useState<"dodaj" | "zapisz" | "odrzuc" | null>(null);
  // Szablon wybrany przy wpisanych seriach czeka na potwierdzenie (templateId null = „Pusty”)
  const [zmiana, setZmiana] = useState<{ templateId: string | null } | null>(null);
  // Poprzednia zmiana szablonu padła w połowie: można wybrać ten sam jeszcze raz
  const [przerwana, setPrzerwana] = useState(false);
  const [zaznaczone, setZaznaczone] = useState<string[]>([]);
  // Okno ćwiczenia: edycja (`item`) albo nowe z nazwą i partią z okna wyboru
  const [formularz, setFormularz] = useState<{ item: CatalogItem } | { item: null; name: string; group: string } | null>(null);
  // Opuszczony ekran zostaje w <Activity> ze stanem, więc okna zamykamy sami
  useLayoutEffect(
    () => () => {
      setOkno(null);
      setFormularz(null);
    },
    [],
  );
  const [blad, setBlad] = useState("");
  const [czeka, setCzeka] = useState(false);
  const { pending, zapisz: wyslij } = useSave();
  const zajete = pending || czeka;

  const { exercises } = sklep;
  const serie = exercises.flatMap((e) => e.sets);
  const katalog = exerciseCatalog(data.exercises);
  const metaCwiczenia = (nazwa: string) => katalog.find((k) => k.name.toLowerCase() === nazwa.toLowerCase());
  const historia = historiaZTreningiem(data, serie);
  const rekordy = exercises.flatMap((e) => {
    const ids = recordSetIds(historia, e.id, e.bodyweight, profile.weightKg);
    const s = e.sets.find((x) => ids.has(x.id));
    return s ? [{ id: e.id, tekst: `${e.name} ${e.kind === "wr" ? `${formatKg(s.weight_kg)} kg × ${s.reps}` : formatSet(s, e.kind)}` }] : [];
  });
  const wpisaneCwiczenia = exercises.filter((e) => e.sets.every((s) => s.done)).length;
  // Ćwiczenia spoza szablonu, dołożone przez użytkownika
  const dodane = exercises.filter((e) => !data.templateItems.some((i) => i.exercise_id === e.id)).length;
  const puste = sklep.totalCount - sklep.doneCount;
  const powrot = `/sport?miesiac=${dzienSesji.slice(0, 7)}`;

  // Pięć poprzednich treningów o tej samej nazwie i ten (od najstarszego)
  const zMasaCiala = new Set(data.exercises.filter((e) => isBodyweightKind(kindOf(e))).map((e) => e.id));
  const poprzednie = data.history
    .filter(
      (h) =>
        h.completed &&
        h.title === session.title &&
        h.sessionId !== session.id &&
        historyOrder(h, { sessionId: session.id, startLocal: session.start_local }) < 0,
    )
    .sort(historyOrder)
    .slice(-5)
    .map((h) => ({ id: h.sessionId, dzien: dzienMiesiaca(h.startLocal), kg: sessionVolume(h.sets, zMasaCiala, profile.weightKg) }));
  const ostatni = poprzednie.at(-1) ?? null;
  const objetosc = sklep.volume;
  const procent = ostatni && ostatni.kg > 0 ? (objetosc / ostatni.kg) * 100 : null;
  const ten = dzien === null || dzien === today ? "dziś" : dzienMiesiaca(dzien);
  const slupki = [...poprzednie, { id: session.id, dzien: ten, kg: objetosc }];
  const maks = Math.max(1, ...slupki.map((s) => s.kg)) * 1.1;

  // Zrobiony trening trzyma zapisane kcal, dopóki nie zmieni się czas albo trudność (tak samo liczy zapis)
  const kcal =
    session.completed && session.kcal !== null && session.end_local !== null && minuty === minutySesji && trudnosc === session.difficulty
      ? session.kcal
      : metKcal(gymMet(trudnosc), minuty === null ? null : minuty * 60, profile.weightKg);
  const czasNapis = minuty === null ? "—" : gmm(minuty);
  const startNapis = startMin === null ? "—" : hhmm(startMin);
  const odczyt: Readout[] = [
    {
      k: "Objętość",
      v: formatVolume(objetosc),
      u: "kg",
      sub: ostatni ? `ostatni ${session.title}: ${formatVolume(ostatni.kg)} kg` : "pierwszy taki trening",
      ...(procent !== null && { bar: { done: Math.min(100, procent), planned: Math.max(0, 100 - procent) } }),
      // W trakcie wpisywania mniejsza objętość to nie spadek: procent zamiast znaczka
      ...(procent !== null && procent > 0 && procent < 100 && { note: `${Math.round(procent)}% ost.` }),
      ...(procent !== null &&
        procent >= 100 &&
        ostatni && {
          tri: {
            dir: Math.round(procent) > 100 ? "up" : "eq",
            h: Math.round(procent) > 100 ? `+${Math.round(procent - 100)}% więcej niż ostatni ${session.title}` : `Tyle samo co ostatni ${session.title}`,
            d: `Ostatni ${session.title}: ${formatVolume(ostatni.kg)} kg, ${ten}: ${formatVolume(objetosc)} kg.`,
          },
        }),
    },
    {
      k: "Serie wpisane",
      v: `${sklep.doneCount}/${sklep.totalCount}`,
      u: "",
      sub: sklep.totalCount === 0 ? "brak serii" : puste > 0 ? `puste: ${puste}` : "wszystkie wpisane",
      bar: { done: (sklep.doneCount / Math.max(1, sklep.totalCount)) * 100, planned: (puste / Math.max(1, sklep.totalCount)) * 100 },
    },
    { k: "Ćwiczenia", v: `${wpisaneCwiczenia}/${exercises.length}`, u: "", sub: "wpisane w całości" },
    { k: "Czas", v: czasNapis, u: "h", sub: `start ${startNapis}` },
  ];

  function otworzZapis() {
    if (!termin) {
      toast.error(bladTerminu);
      return;
    }
    setBlad("");
    setOkno("zapisz");
  }

  // Najpierw wszystkie serie, potem trening, na końcu nowy szablon. Ponowna próba powtarza całość bezpiecznie.
  async function zapisz() {
    if (!termin) return;
    setBlad("");
    const w = await wyslij(async (): Promise<GymSaveResult> => {
      if (!(await sklep.flush())) return { ok: false, message: NIEZAPISANE };
      const maSzablon = session.template_id !== null;
      const zapis = await saveGymLog(session.id, { ...termin, difficulty: trudnosc, note: notatka, updateTemplate: szablon && maSzablon });
      if (!zapis.ok || !szablon || maSzablon) return zapis;
      const nowy = await saveSessionAsTemplate(session.id, session.title).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
      if (nowy.ok) return zapis;
      showLimit(nowy);
      return { ok: false, saved: true, message: `Trening jest zapisany, ale szablon nie powstał. ${nowy.message}` };
    });
    if (!w) return;
    if (w.ok) {
      zapomnijSzkic();
      onDone();
      return;
    }
    if ("saved" in w && w.saved) setZapisany(true);
    setBlad(w.message);
  }

  // „Gotowe”: serie są już zapisane na bieżąco; nowy termin i puste serie domyka ten sam zapis co „Zapisz trening”
  async function gotowe() {
    if (!termin) {
      toast.error(bladTerminu);
      return;
    }
    const bezZmian = termin.date === dzienSesji && termin.start === startSesji && termin.durationMin === minutySesji && puste === 0 && serie.length > 0;
    const w = await wyslij(async (): Promise<{ ok: true } | GymSaveResult> => {
      if (!(await sklep.flush())) return { ok: false, message: NIEZAPISANE };
      return bezZmian ? { ok: true } : saveGymLog(session.id, { ...termin, difficulty: trudnosc, note: notatka, updateTemplate: false });
    });
    if (w?.ok) {
      zapomnijSzkic();
      onDone();
    } else if (w) toast.error(w.message);
  }

  async function anuluj() {
    setCzeka(true);
    const w = await sklep.replaceAll(() => cancelGymLog(session.id));
    if (w.ok) {
      zapomnijSzkic();
      onCancelled();
      // replace, bo „wstecz” do usuniętego szkicu dałoby stronę 404
      router.replace(powrot);
      return;
    }
    toast.error(w.message);
    setCzeka(false);
    setOkno(null);
  }

  async function zmienSzablon(templateId: string | null) {
    setCzeka(true);
    const w = await sklep.replaceAll(() => switchDraftTemplate(session.id, templateId));
    setCzeka(false);
    setZmiana(null);
    setPrzerwana(!w.ok && w.message === PRZERWANA_ZMIANA);
    if (!w.ok) toast.error(w.message);
  }
  function wybierzSzablon(wartosc: string) {
    // Klik w wybrany szablon oddaje pusty tekst
    if (wartosc === "" && !przerwana) return;
    const templateId = wartosc === "pusty" ? null : wartosc || session.template_id;
    if (sklep.filledCount > 0 || (dodane > 0 && !przerwana)) setZmiana({ templateId });
    else void zmienSzablon(templateId);
  }

  function poZapisieCwiczenia(zapisane: CatalogItem, przed: CatalogItem | null) {
    setFormularz(null);
    if (przed) {
      // Notatka z okna zastępuje tekst zmieniony wcześniej w polu pod nazwą
      if (przed.id) sklep.setNote(przed.id, zapisane.note);
      toast(`Zapisano „${zapisane.name}”`);
      return;
    }
    // Nowe ćwiczenie idzie do treningu razem z tym, co było zaznaczone na liście
    const nazwy = [...zaznaczone, zapisane.name];
    zamknijWybor();
    for (const n of nazwy) void sklep.addExercise(n);
    toast(`Dodano „${zapisane.name}” do treningu i do Ćwiczeń`);
  }

  function zamknijWybor() {
    setOkno(null);
    setZaznaczone([]);
  }

  const poleTerminu = (etykieta: string, podpowiedz: string, wartosc: string, zla: boolean, ustaw: (v: string) => void) => (
    <label className="flex w-[120px] flex-none flex-col gap-1.5">
      <span className={cn(LBL, "leading-[14px]")}>{etykieta}</span>
      <Input
        className={cn(POLE, "h-8 text-[13px] md:text-[13px]")}
        autoComplete="off"
        placeholder={podpowiedz}
        value={wartosc}
        aria-invalid={zla}
        aria-describedby={zla ? "blad-terminu" : undefined}
        onChange={(e) => ustaw(e.target.value)}
      />
    </label>
  );

  return (
    <div data-testid="gym" className="flex min-w-0 flex-col">
      <ModuleHeader
        title={session.title}
        webParent="Sport"
        webParentHref={powrot}
        webAction={
          <>
            <Button asChild variant="ghost" className="px-4">
              <Link href="/sport/szablony">Szablony</Link>
            </Button>
            {edycja ? (
              <Button className="px-4" disabled={zajete} onClick={() => void gotowe()}>
                Gotowe
              </Button>
            ) : (
              <>
                <Button variant="outline" className={BTN} disabled={zajete} onClick={() => (sklep.filledCount > 0 ? setOkno("odrzuc") : void anuluj())}>
                  Anuluj
                </Button>
                <Button className="gap-1.5 px-4 has-[>svg]:px-4" disabled={zajete || sklep.doneCount === 0} onClick={otworzZapis}>
                  <Check aria-hidden="true" className="size-[15px]" />
                  Zapisz trening
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk">{`:: 01 · Sport · trening siłowy · ${edycja ? "edycja" : "wpis"}`}</span>
            <h2 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {session.title}
              {dzien && <span className="text-[#8a8a86]">{` / ${dzienMiesiaca(dzien)}`}</span>}
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {[
                data.templateName ? `z szablonu ${data.templateName}` : "pusty trening",
                ...(dzien ? [`${DNI_DLUGIE[new Date(`${dzien}T00:00:00Z`).getUTCDay()]} ${dataPelna(dzien)}`] : []),
                plPlural(exercises.length, "ćwiczenie", "ćwiczenia", "ćwiczeń"),
              ].join(" · ")}
            </p>
          </div>
          {/* Tylko szkic może zmienić szablon; zaplanowany trening ma go z planu */}
          {session.draft && !edycja && data.templates.length > 0 && (
            <div className="flex max-w-full min-w-0 items-center gap-2">
              <span className="kk flex-none whitespace-nowrap">Zacznij od szablonu</span>
              <ToggleGroup
                type="single"
                aria-label="Szablon"
                value={session.template_id ?? "pusty"}
                onValueChange={wybierzSzablon}
                disabled={zajete}
                className="min-w-0 divide-x divide-black/10 overflow-x-auto rounded-[6px] border border-black/10 bg-white shadow-xs"
              >
                {[...data.templates, { id: "pusty", name: "Pusty" }].map((t) => (
                  <ToggleGroupItem key={t.id} value={t.id} className={cn(SEG, "max-w-[160px]")}>
                    <span className="truncate">{t.name}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}
        </div>

        <div className={WEJSCIE}>
          <SportReadouts goals={[]} month={odczyt} label="Odczyt treningu" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          {/* Wartość wpisana w trakcie zapisu albo zmiany szablonu przepadłaby, więc pola są wtedy zablokowane */}
          <fieldset disabled={zajete} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <section aria-label="Dane treningu" className={cn(KARTA, "flex flex-wrap items-end gap-4 px-6 py-4 [animation-delay:40ms]", WEJSCIE)}>
              <span className="kk mr-1 self-center">
                :: <b>Dane treningu</b>
              </span>
              {poleTerminu("Data", "dd.mm.rrrr", dataTxt, dzien === null || dzien > today, (v) => zmien({ dataTxt: v }))}
              {poleTerminu("Start", "gg:mm", startTxt, startMin === null, (v) => zmien({ startTxt: v }))}
              {poleTerminu("Czas trwania", "g:mm", czasTxt, minuty === null, (v) => zmien({ czasWpisany: v }))}
              {bladTerminu && (
                <p id="blad-terminu" role="alert" className={cn(FERR, "min-w-[160px] flex-1 self-center")}>
                  {bladTerminu}
                </p>
              )}
            </section>

            {exercises.length === 0 && (
              <section aria-label="Pusty trening" className={cn(KARTA, "flex flex-col items-center gap-2 p-7 text-center", WEJSCIE)}>
                <span aria-hidden="true" className="grid size-[42px] place-items-center rounded-[6px] bg-[#ecf5ee] text-[#2f5239]">
                  <Plus className="size-5" />
                </span>
                <b className="text-sm leading-5 font-semibold">Pusty trening</b>
                <span className="text-[13px] leading-[18px] text-[#52525b]">Dodaj pierwsze ćwiczenie, żeby zacząć zapisywać serie.</span>
                <Button className="h-8 px-3 text-[13.5px]" onClick={() => setOkno("dodaj")}>
                  Dodaj ćwiczenie
                </Button>
              </section>
            )}

            {exercises.map((e, i) => (
              <ExerciseCard
                key={e.id}
                data={data}
                store={sklep}
                exercise={e}
                index={i}
                meta={metaCwiczenia(e.name)}
                record={rekordy.some((r) => r.id === e.id)}
                onEdit={() => {
                  const item = katalog.find((k) => k.id === e.id);
                  if (item) setFormularz({ item: { ...item, note: sklep.noteOf(e.id) } });
                }}
                className={WEJSCIE}
              />
            ))}

            {exercises.length > 0 && (
              <button
                type="button"
                onClick={() => setOkno("dodaj")}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-dashed border-black/10 bg-white text-sm font-medium text-[#52525b] outline-none hover:border-[#3f7350] hover:bg-[#f6faf7] hover:text-[#2f5239] focus-visible:shadow-focus"
              >
                <Plus aria-hidden="true" className="size-4" />
                Dodaj ćwiczenie
              </button>
            )}
            <p className="m-0 text-[12.5px] leading-[18px] text-muted-foreground">
              „Poprzednio” to ta sama seria z ostatniego treningu — kliknij, żeby ją skopiować. Literka serii zmienia jej typ: R rozgrzewka, D drop set, F do
              upadku. Puste serie nie zostaną zapisane.
            </p>
          </fieldset>

          <aside aria-label="Panel treningu" className="flex min-w-0 flex-col gap-4">
            {exercises.length > 0 && (
              <section aria-label="Postęp ćwiczeń" className={cn(KARTA, "[animation-delay:100ms]", WEJSCIE)}>
                <div className={NAGLOWEK}>
                  <span className="kk">
                    <b>Ćwiczenia</b>
                  </span>
                  <span className="kk">{`${wpisaneCwiczenia} z ${exercises.length} wpisane`}</span>
                </div>
                <ul className="m-0 list-none px-6 py-1">
                  {exercises.map((e) => {
                    const wpisane = e.sets.filter((s) => s.done).length;
                    return (
                      <li key={e.id} className="flex h-12 items-center gap-4 border-t border-black/[.07] first:border-t-0">
                        <ExerciseIcon name={e.name} group={metaCwiczenia(e.name)?.group ?? "Inne"} />
                        <span className="min-w-0 flex-1">
                          <span className="mb-[5px] block truncate text-[13.5px] leading-5">{e.name}</span>
                          <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-black/[.06]">
                            <i
                              className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-500 motion-reduce:transition-none"
                              style={{ width: `${(wpisane / e.sets.length) * 100}%` }}
                            />
                          </span>
                        </span>
                        <span className="w-9 flex-none text-right font-mono text-[12.5px] tabular-nums">{`${wpisane}/${e.sets.length}`}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {ostatni && (
              <section aria-label="Objętość treningów" className={cn(KARTA, "[animation-delay:140ms]", WEJSCIE)}>
                <div className={NAGLOWEK}>
                  <span className="kk min-w-0 truncate">
                    <b>Objętość</b> · {session.title}
                  </span>
                  <span className="kk whitespace-nowrap">{`${slupki.length} ostatnich`}</span>
                </div>
                <div
                  role="img"
                  aria-label={`Objętość ostatnich treningów ${session.title}: ${slupki.map((s) => `${s.dzien} ${formatVolume(s.kg)} kg`).join(", ")}`}
                  className="grid h-40 items-end gap-2 px-6 pt-4 pb-2"
                  style={{ gridTemplateColumns: `repeat(${slupki.length}, minmax(0, 1fr))` }}
                >
                  {slupki.map((s) => (
                    <div key={s.id} className="flex h-full flex-col items-center justify-end gap-1 font-mono text-[11px] leading-5 whitespace-nowrap tabular-nums">
                      <span>{s.kg > 0 ? `${(s.kg / 1000).toFixed(1).replace(".", ",")} t` : "—"}</span>
                      <i
                        className={cn(
                          "block w-full max-w-[34px] rounded-[4px_4px_2px_2px] transition-[height] duration-500 motion-reduce:transition-none",
                          s.id === session.id ? "bg-[#3f7350]" : "bg-[#c9dccd]",
                        )}
                        style={{ height: `${Math.max(4, (s.kg / maks) * 100)}%` }}
                      />
                      <span className="text-[#52525b]">{s.dzien}</span>
                    </div>
                  ))}
                </div>
                <p className="m-0 px-6 pb-4 text-[12.5px] leading-[18px] text-muted-foreground">
                  {objetosc < ostatni.kg
                    ? `Do poprzedniego wyniku brakuje ${formatVolume(ostatni.kg - objetosc)} kg.`
                    : poprzednie.every((p) => objetosc >= p.kg)
                      ? `Najwyższa objętość z ostatnich ${slupki.length} treningów.`
                      : `O ${formatVolume(objetosc - ostatni.kg)} kg więcej niż ostatnio.`}
                </p>
              </section>
            )}

            {(ostatni || session.template_id || exercises.some((e) => !isTempId(e.id))) && (
              <section aria-label="Skróty" className={cn(KARTA, "[animation-delay:180ms]", WEJSCIE)}>
                <div className={NAGLOWEK}>
                  <span className="kk">
                    <b>Skróty</b>
                  </span>
                </div>
                <div className="flex flex-col px-6 py-1 [&>a]:flex [&>a]:h-10 [&>a]:items-center [&>a]:border-t [&>a]:border-black/[.07] [&>a]:text-[13.5px] [&>a]:text-foreground [&>a]:no-underline [&>a:first-child]:border-t-0 [&>a:hover]:text-[#2f5239]">
                  {ostatni && <Link href={`/sport/trening/${ostatni.id}`}>Podsumowanie ostatniego treningu →</Link>}
                  {exercises
                    .filter((e) => !isTempId(e.id))
                    .slice(0, 1)
                    .map((e) => (
                      <Link key={e.id} href={`/sport/cwiczenia/${e.id}`}>
                        <span className="truncate">{`${e.name} — rekordy →`}</span>
                      </Link>
                    ))}
                  {session.template_id && <Link href={`/sport/szablony/${session.template_id}`}>{`Edytuj szablon ${data.templateName ?? ""} →`}</Link>}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      {okno === "dodaj" && (
        <ExercisePickDialog
          catalog={katalog}
          inWorkout={exercises.map((e) => e.name)}
          selected={zaznaczone}
          onSelect={setZaznaczone}
          onClose={zamknijWybor}
          onAdd={(nazwy) => {
            zamknijWybor();
            for (const n of nazwy) void sklep.addExercise(n);
          }}
          onNew={(name, group) => setFormularz({ item: null, name, group })}
        />
      )}
      {formularz && (
        <ExerciseDialog
          {...formularz}
          used={[...serie, ...data.history.flatMap((h) => h.sets)].some((s) => s.exercise_id === formularz.item?.id && s.done)}
          catalog={katalog}
          saveLabel="Dodaj do treningu"
          // Zmiana pomiaru czyści niedokończone serie w bazie, więc spóźniony zapis nie może przyjść po niej
          flush={async () => {
            if (!formularz.item || (await sklep.flush())) return true;
            toast.error(NIEZAPISANE);
            return false;
          }}
          onSaved={poZapisieCwiczenia}
          onClose={() => setFormularz(null)}
        />
      )}
      {okno === "zapisz" && (
        <FinishDialog
          description={`${session.title} · ${dzien ? dataKrotko(dzien) : "—"} · ${startNapis} · ${czasNapis} h`}
          stats={[
            ["Objętość", `${formatVolume(objetosc)} kg`],
            ["Serie", `${sklep.doneCount}/${sklep.totalCount}`],
            ["Ćwiczenia", String(exercises.filter((e) => e.sets.some((s) => s.done)).length)],
            ["Czas", `${czasNapis} h`],
            ["Kcal", minuty === null ? "podaj czas" : kcal === null ? "—" : `≈ ${kcal}`],
          ]}
          records={rekordy.map((r) => r.tekst)}
          empty={puste}
          difficulty={trudnosc}
          onDifficulty={(v) => zmien({ trudnosc: v })}
          note={notatka}
          onNote={(v) => zmien({ notatka: v })}
          templateName={session.template_id === null ? null : (data.templateName ?? "")}
          template={szablon}
          onTemplate={(v) => zmien({ szablon: v })}
          newTemplateName={session.title}
          error={blad}
          pending={pending}
          onCancel={() => setOkno(null)}
          onFinish={() => void zapisz()}
        />
      )}
      {okno === "odrzuc" && (
        <SportDialog
          alert
          title="Odrzucić trening?"
          description={`Wpisane serie (${sklep.filledCount}) nie zostaną zapisane.${
            session.draft ? "" : session.template_id ? " Trening zostanie w planie." : " Trening zostanie w planie, ale usunięte ćwiczenia i serie nie wrócą."
          }`}
          cancelLabel="Wróć"
          pending={czeka}
          onClose={() => setOkno(null)}
          actions={
            <Button className={BTN_CZERWONY} disabled={czeka} onClick={() => void anuluj()}>
              Odrzuć trening
            </Button>
          }
        />
      )}
      {zmiana && (
        <SportDialog
          alert
          title="Zmienić szablon?"
          description={`${sklep.filledCount > 0 ? `Wpisane serie (${sklep.filledCount}) przepadną` : `Dodane ćwiczenia (${dodane}) znikną`}${
            zmiana.templateId === null ? " i zostanie pusty trening." : ", a ćwiczenia będą takie jak w wybranym szablonie."
          }`}
          cancelLabel="Wróć"
          pending={czeka}
          onClose={() => setZmiana(null)}
          actions={
            <Button className={BTN_CZERWONY} disabled={czeka} onClick={() => void zmienSzablon(zmiana.templateId)}>
              Zmień szablon
            </Button>
          }
        />
      )}
    </div>
  );
}
