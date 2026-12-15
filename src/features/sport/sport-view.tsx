"use client";

// Ekran „Sport” (CMSport): pasek górny, nagłówek tygodnia, odczyt liczb, niedokończony wpis, „Cel tygodnia”
// i historia (tabela albo kalendarz miesiąca). Tu jest cały stan: zegar, okna, parametry adresu i zapisy;
// każda zmiana treningu pokazuje się od razu i ma toast z „Cofnij”.
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Dumbbell, Search } from "lucide-react";
import { toast } from "sonner";

import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button as UiButton } from "@/components/ui/button";
import { minutesNow } from "@/features/calendar/load-calendar";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { openSearch } from "@/features/search/open-search";
import { cn } from "@/lib/utils";
import { activityKinds } from "./activities";
import { ActivityDialog } from "./activity-dialog";
import { ActivitySteps } from "./activity-steps";
import { cancelGymLog, openGymLog } from "./gym-actions";
import type { SportData } from "./load-sport";
import { MissedDialog } from "./missed-dialog";
import { hhmm, parseHour, plPlural, SKIP_REASONS, sportItemHref, sportStatus, type RunKind, type SkipReason, type SportItem } from "./model";
import { runContext } from "./overview-model";
import { extendText } from "./extend-run";
import { PlanDialog } from "./plan-dialog";
import { PlanSteps } from "./plan-steps";
import { RunDialog } from "./run-dialog";
import { RunResultDialog } from "./run-result-dialog";
import { RunSteps } from "./run-steps";
import {
  deleteItems,
  extendRun,
  markMissed,
  moveSession,
  restoreToPlan,
  undoSession,
  type ChangeResult,
  type SessionBefore,
  type SportTarget,
} from "./session-actions";
import { SportAddMenu } from "./sport-add-menu";
import { BLAD_ZAPISU, useUndoToast } from "./sport-dialog";
import { SportEmpty } from "./sport-empty";
import { SportHistory } from "./sport-history";
import { SportOwn } from "./sport-own";
import { SportReadouts } from "./sport-readouts";
import { SportSide } from "./sport-side";
import { sportSubline } from "./sport-table-model";
import { SportTime } from "./sport-time";
import { SportWeek, weekRange, type PlanPrefill } from "./sport-week";
import { monthReadouts, ownReadouts, ownSummary } from "./stats-model";
import { useSportClock } from "./use-sport-clock";
import { dataKrotko, jestWlasny, liczba, moveDays, ownSport, ownSports, weekModel, type ExtendableRun } from "./week-model";

// .btn i .btn.s z makiety
const BTN = "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4";
const BTN_S = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

// Dzień planu wystąpienia szablonu z klucza t:{szablon}:{dzień}: `date` może być już po optymistycznym przeniesieniu
const dzienPlanu = (i: SportItem): IsoDate => i.key.slice(-10);
const cel = (i: SportItem): SportTarget => (i.sessionId ? { sessionId: i.sessionId } : { templateId: i.templateId ?? "", date: dzienPlanu(i) });

// Odroczone usunięcie: treningi albo niedokończony wpis siłowni
type Usuwane = { id: string; items: SportItem[]; draftId?: string };

export function SportView({
  data,
  selectedKey,
  newGym,
  runId = null,
  newRun = null,
  deleteKey = null,
  planBack = null,
}: {
  data: SportData;
  // ?wybrany={klucz} (z kalendarza głównego) — dymek tego treningu otwarty od razu
  selectedKey: string | null;
  // ?nowy=silownia&data&godzina — wpis siłowni otwarty od razu, w przyszłości okno planu (null w polu = dziś / właśnie skończony)
  newGym: { date: IsoDate | null; start: string | null } | null;
  // ?bieg={id} — okno biegu do edycji / uzupełnienia
  runId?: string | null;
  // ?nowy=bieg&data&godzina — okno nowego biegu (null w polu = dziś / teraz)
  newRun?: { date: IsoDate | null; start: string | null } | null;
  // ?usun={klucz} — „Usuń” z innego ekranu: tu trening znika, z „Cofnij” w toaście
  deleteKey?: string | null;
  // ?plan={dzień}&od&do&szablon&trening — powrót z edytora szablonu do okna planu z tym samym terminem;
  // ?plan={dzień}&rodzaj&km — „Zaplanuj ten bieg” z ekranu Dziś
  planBack?: { date: IsoDate; start?: string; end?: string; templateId?: string; itemKey: string | null; run?: { runKind: RunKind; distanceText?: string } } | null;
}) {
  const router = useRouter();
  const { profile, month, today } = data;
  const { timezone } = profile;

  const clock = useSportClock({ today, nowMin: data.nowMin, timezone });

  // Zmiana widoczna od razu; po odpowiedzi serwera (także z błędem) zostają dane z serwera
  const [treningi, pokazZmiane] = useOptimistic(data.items, (lista, z: { key: string; zmiana: Partial<SportItem> }) =>
    lista.map((i) => (i.key === z.key ? { ...i, ...z.zmiana } : i)),
  );
  const [zapisuje, startZapis] = useTransition();

  // Usunięcie z „Cofnij”: trening znika od razu, serwer dostaje je po 6 s albo przy wyjściu z ekranu
  const odroczone = useDeferredDelete<Usuwane>({
    delayMs: 6000,
    commit: async ({ items, draftId }) => {
      try {
        if (draftId) return await cancelGymLog(draftId);
        return await deleteItems({
          sessionIds: items.flatMap((i) => i.sessionId ?? []),
          occurrences: items.flatMap((i) => (i.sessionId ? [] : { templateId: i.templateId ?? "", date: dzienPlanu(i) })),
        });
      } finally {
        // Także po błędzie: część mogła się usunąć
        router.refresh();
      }
    },
  });
  const { flush } = odroczone;
  const ukryte = useMemo(
    () => new Set([...odroczone.hidden.flatMap((j) => j.items.map((i) => i.key)), ...(deleteKey ? [deleteKey] : [])]),
    [odroczone.hidden, deleteKey],
  );
  const items = useMemo(() => treningi.filter((i) => !ukryte.has(i.key)), [treningi, ukryte]);

  // Bez serii usuwanych treningów, żeby nie liczyły się w rekordach
  const dane = useMemo(
    () => ({
      exercises: data.exercises,
      setsHistory: data.setsHistory.filter((s) => !ukryte.has(`s:${s.sessionId}`)),
      templates: data.templates,
      profile,
    }),
    [data.exercises, data.setsHistory, data.templates, profile, ukryte],
  );
  // „Twój sport” (bez biegu i siłowni w ustawieniach): tydzień, prawa kolumna i liczby pokazują tylko ten sport;
  // historia ma zakładkę „Wszystkie”
  const wlasny = useMemo(() => ownSport(profile.tracked), [profile.tracked]);
  // Śledzonych sportów może być kilka: cel, liczby i karta dotyczą pierwszego, reszta widoków wszystkich
  const wlasne = useMemo(() => ownSports(profile.tracked), [profile.tracked]);
  const widoczne = useMemo(() => (wlasny ? items.filter((i) => jestWlasny(i, wlasne)) : items), [items, wlasny, wlasne]);
  const tydzien = useMemo(() => weekModel(widoczne, profile, clock), [widoczne, profile, clock]);
  const liczbyMiesiaca = useMemo(
    () => (wlasny ? ownReadouts(items, wlasny.name, clock) : monthReadouts(items, dane, clock)),
    [wlasny, items, dane, clock],
  );
  // Rekordy w prawej kolumnie: bez serii siłowni, gdy ta jest ukryta
  const daneWidoczne = useMemo(() => (wlasny ? { ...dane, setsHistory: [] } : dane), [wlasny, dane]);
  const podsumowanie = useMemo(() => (wlasny ? ownSummary(items, wlasny.name, clock) : null), [wlasny, items, clock]);
  const kolorWlasnego = wlasny ? activityKinds(data.activityKinds).find((k) => k.name.toLowerCase() === wlasny.name.toLowerCase())?.color : undefined;

  const [wybrany, setWybrany] = useState<string | null>(selectedKey);
  // ?wybrany= prowadzi do dymka w kalendarzu
  const [tryb, setTryb] = useState<"list" | "calendar">(selectedKey ? "calendar" : "list");

  // Nowe dane z serwera (Next 16 Activity trzyma trasę w pamięci — stan ustawiany w renderze):
  // `wybrany` w adresie otwiera swój dymek (także przy ponownym wejściu z kalendarza), a inny miesiąc zamyka dymki.
  const [daneDla, setDaneDla] = useState(data);
  if (daneDla !== data) {
    setDaneDla(data);
    if (selectedKey) {
      setWybrany(selectedKey);
      setTryb("calendar");
    } else if (daneDla.month !== data.month) {
      setWybrany(null);
    }
  }
  // Trening usunięty (albo spoza danych) nie ma dymka
  if (wybrany !== null && !items.some((i) => i.key === wybrany)) {
    setWybrany(null);
  }

  // `?wybrany=` znika z adresu od razu po przejęciu (inaczej każde odświeżenie otwierałoby dymek znowu), a nie przy
  // zamykaniu dymka: zamyka go też klik w link i czyszczenie przerwałoby tę nawigację. Trening z innego miesiąca
  // (stary albo skrócony link) najpierw przenosi do swojego miesiąca. Raz na klucz i miesiąc.
  const przejetyKlucz = useRef<string | null>(null);
  useEffect(() => {
    const przejmowany = selectedKey && `${selectedKey}|${month}`;
    if (przejetyKlucz.current === przejmowany) return;
    przejetyKlucz.current = przejmowany;
    if (selectedKey === null) return;
    const item = items.find((i) => i.key === selectedKey);
    const href = item && item.date.slice(0, 7) !== month ? sportItemHref(item) : `/sport?miesiac=${month}`;
    router.replace(href, { scroll: false });
  }, [selectedKey, items, month, router]);

  function usun(lista: SportItem[]) {
    const [i] = lista;
    odroczone.schedule(
      { id: lista.map((x) => x.key).join(), items: lista },
      lista.length === 1 ? `Usunięto „${i.title}” · ${dataKrotko(i.date)}` : `Usunięto ${plPlural(lista.length, "trening", "treningi", "treningów")}`,
    );
  }

  // ?usun=: jedno odroczone usunięcie i czysty adres. Po bieżącym kroku, bo w trybie deweloperskim React uruchamia
  // efekty dwa razy, a odmontowanie wykonuje odroczone usunięcia od razu. Treningu może już nie być (odświeżony adres).
  const obsluzoneUsun = useRef<string | null>(null);
  useEffect(() => {
    if (deleteKey === null) {
      obsluzoneUsun.current = null;
      return;
    }
    if (obsluzoneUsun.current === deleteKey) return;
    const t = window.setTimeout(() => {
      obsluzoneUsun.current = deleteKey;
      const item = data.items.find((i) => i.key === deleteKey);
      if (item) usun([item]);
      router.replace(`/sport?miesiac=${month}`, { scroll: false });
    });
    return () => window.clearTimeout(t);
    // usun woła tylko stabilne `schedule`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteKey, data.items, month, router]);

  // Okno biegu wynika z adresu; zamknięcie czyści adres (miesiąc zostaje) i chowa okno od razu
  const kluczBiegu = runId ? `b|${runId}` : newRun ? `n|${newRun.date ?? ""}|${newRun.start ?? ""}` : null;
  const [zamknietyBieg, setZamknietyBieg] = useState<string | null>(null);
  if (zamknietyBieg !== null && kluczBiegu !== zamknietyBieg) {
    setZamknietyBieg(null);
  }
  const edytowanyBieg = runId ? (items.find((i) => i.kind === "run" && i.sessionId === runId) ?? null) : null;
  // Termin, który dopiero będzie (np. z siatki Kalendarza): zamiast zapisu otwiera się planowanie
  const biegDoPlanu = newRun !== null && ((newRun.date ?? today) > today || ((newRun.date ?? today) === today && (parseHour(newRun.start ?? "") ?? 0) > clock.nowMin));
  const oknoBiegu = kluczBiegu !== null && kluczBiegu !== zamknietyBieg && ((newRun !== null && !biegDoPlanu) || edytowanyBieg !== null);
  // Plan, którego pora już przyszła, dostaje okno wyniku; przyszły plan i zrobiony bieg — edycję. Wybór raz na adres,
  // żeby upływ czasu ani świeże dane nie podmieniły otwartego okna.
  const [oknoAdresu, setOknoAdresu] = useState<{ klucz: string; wynik: boolean } | null>(null);
  if (kluczBiegu === null ? oknoAdresu !== null : oknoAdresu?.klucz !== kluczBiegu && oknoBiegu) {
    setOknoAdresu(
      kluczBiegu === null
        ? null
        : { klucz: kluczBiegu, wynik: edytowanyBieg !== null && edytowanyBieg.planned && sportStatus(edytowanyBieg, clock) !== "planned" },
    );
  }
  function zamknijBieg() {
    setZamknietyBieg(kluczBiegu);
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }

  // Godzina „teraz” w strefie profilu, w dół do 15 min (nowy trening z przycisku)
  function godzinaTeraz() {
    const min = minutesNow(timezone);
    return hhmm(min - (min % 15));
  }

  // Okno biegu czyta stan z adresu: ?bieg={id} albo ?nowy=bieg&data&godzina
  function otworzBieg(req: { sessionId: string } | { date: IsoDate; start: string }) {
    router.push(
      "sessionId" in req
        ? `/sport?miesiac=${month}&bieg=${req.sessionId}`
        : `/sport?miesiac=${month}&nowy=bieg&data=${req.date}&godzina=${req.start}`,
      { scroll: false },
    );
  }

  // Okno planu: nowy trening w krokach albo, z `item`, edycja zaplanowanego
  const [plan, zaplanuj] = useState<PlanPrefill | null>(null);

  // ?plan=: okno planu raz na wejście i czysty adres. Szablonu albo treningu może już nie być, wtedy zostaje sam termin.
  const obsluzonyPlan = useRef(false);
  useEffect(() => {
    if (planBack === null) {
      obsluzonyPlan.current = false;
      return;
    }
    if (obsluzonyPlan.current) return;
    obsluzonyPlan.current = true;
    const { itemKey, templateId, run, ...termin } = planBack;
    const item = data.items.find((i) => i.key === itemKey && i.planned);
    const znany = templateId === "pusty" ? null : data.templates.some((t) => t.id === templateId) ? templateId : undefined;
    zaplanuj(run ? { kind: "run", ...termin, ...run } : { kind: "gym", ...termin, templateId: znany, item });
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }, [planBack, data.items, data.templates, month, router]);

  const edytuj = (item: SportItem) => zaplanuj({ kind: item.kind, item });

  // „P” otwiera okno planu, ale nie podczas pisania ani przy otwartym oknie, dymku albo menu
  useEffect(() => {
    function klawisz(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "p" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      e.preventDefault();
      zaplanuj(wlasny ? { kind: "other" } : {});
    }
    window.addEventListener("keydown", klawisz);
    return () => window.removeEventListener("keydown", klawisz);
  }, [wlasny]);

  // Wpis siłowni → ekran treningu. Blokada chroni przed drugim wpisem po podwójnym kliknięciu.
  const otwiera = useRef(false);
  async function przejdzDoWpisu(akcja: () => Promise<{ ok: boolean; id?: string; message?: string }>) {
    if (otwiera.current) return;
    otwiera.current = true;
    // Najpierw odroczone usunięcia: odrzucony szkic tego treningu wróciłby jako ten wpis i zniknął przy zmianie ekranu
    if (!(await flush())) {
      otwiera.current = false;
      return;
    }
    const wynik = await akcja().catch(() => null);
    otwiera.current = false;
    if (wynik?.ok && wynik.id) router.push(`/sport/trening/${wynik.id}`);
    else toast.error(wynik?.message ?? BLAD_ZAPISU);
  }

  // ?nowy=silownia: otwieramy wpis raz i zastępujemy adres ekranem treningu (wstecz nie otworzy kolejnego),
  // a przyszły termin dostaje okno planu zamiast wpisu.
  // Ref zeruje się, gdy parametry znikną z adresu — Next 16 Activity trzyma ekran w pamięci, a ten sam slot
  // z kalendarza ma zadziałać znowu.
  // Nowy bieg z przyszłym terminem też idzie do planu; pozostałe otwiera okno zapisu wyżej.
  const nowyData = newGym ? (newGym.date ?? today) : biegDoPlanu ? (newRun?.date ?? today) : null;
  const nowyStart = (newGym ?? newRun)?.start ?? undefined;
  const nowyRodzaj = newGym ? ("gym" as const) : ("run" as const);
  const nowyPlan = nowyData !== null && (nowyData > today || (nowyData === today && (parseHour(nowyStart ?? "") ?? 0) > clock.nowMin));
  const obsluzonyNowy = useRef<string | null>(null);
  useEffect(() => {
    if (nowyData === null) {
      obsluzonyNowy.current = null;
      return;
    }
    const klucz = `${nowyRodzaj}|${nowyData}|${nowyStart}`;
    if (obsluzonyNowy.current === klucz) return;
    obsluzonyNowy.current = klucz;
    void (async () => {
      if (nowyPlan) {
        zaplanuj({ kind: nowyRodzaj, date: nowyData, start: nowyStart });
        router.replace(`/sport?miesiac=${month}`, { scroll: false });
        return;
      }
      // Nieudane usunięcie pokazało już swój komunikat
      const wynik = (await flush()) ? await openGymLog({ date: nowyData, start: nowyStart }).catch(() => null) : undefined;
      if (wynik?.ok && wynik.id) {
        router.replace(`/sport/trening/${wynik.id}`);
        return;
      }
      if (wynik !== undefined) toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
      router.replace(`/sport?miesiac=${month}`);
    })();
  }, [nowyData, nowyStart, nowyPlan, nowyRodzaj, month, router, flush]);

  // Okno innego sportu (item: null = nowy trening, `date` = jego dzień zamiast dziś) i okno wyniku biegu
  const [aktywnosc, setAktywnosc] = useState<{ item: SportItem | null; date?: IsoDate } | null>(null);
  const [wynikBiegu, setWynikBiegu] = useState<{ item: SportItem; mode: "save" | "done" } | null>(null);

  // „+” w dniu kalendarza: od jutra plan, do dziś zapis z tym dniem
  function dodajWDniu(kind: SportItem["kind"], date: IsoDate) {
    if (date > today) zaplanuj({ kind, date });
    else if (kind === "run") otworzBieg({ date, start: godzinaTeraz() });
    else if (kind === "other") setAktywnosc({ item: null, date });
    // Miniony dzień z godziną: bez niej tuż po północy wpis trafiłby na dzień wcześniej
    else void przejdzDoWpisu(() => openGymLog(date === today ? { date } : { date, start: godzinaTeraz() }));
  }

  // Wynik treningu: siłownia idzie do wpisu, bieg i inny sport do swojego okna z danymi planu
  function wpiszWynik(i: SportItem, mode: "save" | "done") {
    if (i.kind === "run") {
      setWynikBiegu({ item: i, mode });
      return;
    }
    if (i.kind === "other") {
      setAktywnosc({ item: i });
      return;
    }
    const { sessionId, templateId } = i;
    // Niezrobiony dzień szablonu zapisujemy bez serii, pod swoim dniem planu: openGymLog dokłada puste serie,
    // a trening przestaje być niezrobiony dopiero po „Zapisz trening”
    const bezSerii = i.skippedAt && templateId && i.templateDate && !data.setsHistory.some((s) => s.sessionId === sessionId);
    if (sessionId === null || bezSerii) {
      const occurrenceDate = i.templateDate ?? dzienPlanu(i);
      void przejdzDoWpisu(() => openGymLog({ date: i.date, start: hhmm(i.startMin), templateId: templateId ?? undefined, occurrenceDate }));
    } else {
      router.push(`/sport/trening/${sessionId}`);
    }
  }

  // „Otwórz” w historii. Siłownia bez wpisu i niezrobiona pokazuje dymek w kalendarzu: samo otwarcie nie tworzy wpisu
  // ani nie przywraca planu.
  function otworz(i: SportItem) {
    if (i.kind === "gym" && (i.sessionId === null || sportStatus(i, clock) === "missed")) {
      if (i.date.slice(0, 7) !== month) {
        router.push(sportItemHref(i), { scroll: false });
        return;
      }
      setTryb("calendar");
      setWybrany(i.key);
    } else if (i.kind === "other") {
      // Plan przed swoją porą to zmiana planu, po niej wynik
      if (sportStatus(i, clock) === "planned") edytuj(i);
      else setAktywnosc({ item: i });
    }
    else if (i.kind === "run" && i.sessionId) otworzBieg({ sessionId: i.sessionId });
    else wpiszWynik(i, "save");
  }

  // Zapis jednej zmiany naraz; true = zapisane. Ref blokuje drugi klik, zanim `zapisuje` wyłączy przyciski,
  // i puszcza dopiero razem z nim, czyli gdy są już świeże dane z serwera.
  const wToku = useRef(false);
  useEffect(() => {
    if (!zapisuje) wToku.current = false;
  }, [zapisuje]);
  function zmien(item: SportItem, zmiana: Partial<SportItem>, akcja: () => Promise<ChangeResult>, tekst: string): Promise<boolean> {
    if (wToku.current) return Promise.resolve(false);
    wToku.current = true;
    return new Promise((gotowe) =>
      startZapis(async () => {
        pokazZmiane({ key: item.key, zmiana });
        if (!(await flush())) {
          gotowe(false);
          return;
        }
        const w = await akcja().catch(() => null);
        if (w?.ok) oglos(tekst, w);
        else toast.error(w?.message ?? BLAD_ZAPISU);
        router.refresh();
        gotowe(Boolean(w?.ok));
      }),
    );
  }
  const undoToast = useUndoToast();
  function oglos(tekst: string, w: { id: string; before: SessionBefore }) {
    undoToast(tekst, () => undoSession(w.id, w.before));
  }

  // Okno „niezrobiony?” (zostaw albo przenieś) i samo przeniesienie
  const [niezrobiony, setNiezrobiony] = useState<{ item: SportItem; onlyMove: boolean } | null>(null);
  // Trening, z którego otwarto okno: po zamknięciu dostaje fokus (gdy już go nie ma, dostaje go karta tygodnia albo historia)
  const treningOkna = useRef<string | null>(null);
  const kartaOkna = useRef<HTMLDivElement | null>(null);
  const karta = useRef<HTMLDivElement>(null);
  const historia = useRef<HTMLDivElement>(null);
  function zapytaj(item: SportItem, onlyMove: boolean, skad = karta) {
    treningOkna.current = item.key;
    kartaOkna.current = skad.current;
    setNiezrobiony({ item, onlyMove });
  }
  function oddajFokus(e: Event) {
    e.preventDefault();
    const cele = [...(kartaOkna.current?.querySelectorAll<HTMLElement>("[data-trening]") ?? [])];
    (cele.find((k) => k.dataset.trening === treningOkna.current) ?? kartaOkna.current?.querySelector<HTMLElement>("section"))?.focus();
  }
  const pominiety = (skipReason: SkipReason | null) => ({ skippedAt: new Date().toISOString(), skipReason });
  async function potwierdzNiezrobiony(i: SportItem, r: Parameters<Parameters<typeof MissedDialog>[0]["onConfirm"]>[0]) {
    const ok = await (r.kind === "leave"
      ? zmien(i, pominiety(r.reason), () => markMissed(cel(i), r.reason), `„${i.title}” niezrobiony${r.reason ? ` · ${SKIP_REASONS[r.reason].toLowerCase()}` : ""}`)
      : zmien(i, { date: r.date, skippedAt: null, skipReason: null }, () => moveSession(cel(i), r.date), `„${i.title}” przeniesiony na ${dataKrotko(r.date)}`));
    // Błąd zostawia okno otwarte
    if (!ok) return;
    // Wystąpienie szablonu wraca z serwera jako sesja z nowym kluczem, więc jego kafelek zaraz zniknie
    if (!i.sessionId) treningOkna.current = null;
    setNiezrobiony(null);
  }
  const pomin = (i: SportItem) =>
    void zmien(i, pominiety(null), () => markMissed(cel(i), null), `Pominięto „${i.title}” · ${dataKrotko(i.date)}`);
  function przywroc(i: SportItem) {
    const id = i.sessionId;
    if (id) void zmien(i, { skippedAt: null, skipReason: null }, () => restoreToPlan(id), `Przywrócono „${i.title}”`);
  }
  function wydluz(i: ExtendableRun, km: number) {
    void zmien(i, { distanceKm: km }, () => extendRun(i.sessionId, km), extendText(i, km, tydzien.goals));
  }

  const wspolneBiegu = { today, profile, ...runContext(items, profile, today, edytowanyBieg?.key), flush };

  // Nowe konto: nic nie zapisane, żadnego niedokończonego wpisu i żadnego szablonu (sam szablon to zwykły ekran)
  const szkic = data.draft && !odroczone.hidden.some((j) => j.draftId === data.draft?.id) ? data.draft : null;
  const pusto = data.items.length === 0 && data.templates.length === 0 && data.draft === null;

  // Pigułka nagłówka: pierwszy cel, któremu brakuje planu
  const brak = tydzien.goals.find((g) => g.missing > 0);
  const brakuje = brak && `${liczba(brak.missing)} ${brak.key === "km" ? "km" : brak.key === "own" ? "sesji" : brak.missing === 1 ? "treningu" : "treningów"}`;

  return (
    <div data-testid="web-sport" className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Sport"
        webBefore={
          <UiButton variant="outline" className={cn(BTN, "gap-1.5 font-normal text-[#52525b] hover:text-[#52525b]")} onClick={() => openSearch("sport")}>
            <Search aria-hidden="true" className="size-[15px]" />
            Szukaj treningów
          </UiButton>
        }
        webAction={
          <>
            <UiButton asChild variant="outline" className={cn(BTN, "gap-1.5")}>
              <Link href="/sport/szablony">
                <ClipboardList aria-hidden="true" className="size-[15px]" />
                Szablony
              </Link>
            </UiButton>
            <UiButton asChild variant="outline" className={cn(BTN, "gap-1.5")}>
              <Link href="/sport/cwiczenia">
                <Dumbbell aria-hidden="true" className="size-[15px]" />
                Ćwiczenia
              </Link>
            </UiButton>
            <SportAddMenu
              templates={data.templates}
              onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
              onEmptyGym={() => void przejdzDoWpisu(() => openGymLog({ date: today }))}
              onTemplate={(templateId) => void przejdzDoWpisu(() => openGymLog({ date: today, templateId }))}
              onActivity={() => setAktywnosc({ item: null })}
              onPlan={() => zaplanuj({})}
            />
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-9 px-7 pt-6 pb-10">
        {!pusto && (
          <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
            <div>
              {/* Numer ISO ze środka tygodnia (tydzień od niedzieli zaczyna się w poprzednim) */}
              <span className="kk">{`:: 01 · Sport · ${MIESIACE[Number(today.slice(5, 7)) - 1]} ${today.slice(0, 4)} · tydz. ${isoWeekNumber(addDays(tydzien.from, 3))}`}</span>
              <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
                Sport<span className="text-[#8a8a86]"> / {weekRange(tydzien.from, tydzien.to)}</span>
              </h2>
              <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
                {wlasny && podsumowanie
                  ? `Twój sport: ${wlasne.join(", ")} · ${podsumowanie.month} · ${plPlural(
                      widoczne.filter((i) => sportStatus(i, clock) === "done" && i.date.slice(0, 7) === today.slice(0, 7)).length,
                      "sesja",
                      "sesje",
                      "sesji",
                    )}`
                  : sportSubline(items, today, 0)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {tydzien.goals.length > 0 && (
                <span
                  className={cn(
                    "inline-flex h-6 items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current",
                    brakuje ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
                  )}
                >
                  {brakuje ? `Planowi brakuje ${brakuje}` : "Plan tygodnia pokrywa cel"}
                </span>
              )}
              {!wlasny && (
                <UiButton asChild variant="outline" className={BTN_S}>
                  <Link href="/sport/bieg">Statystyki biegu</Link>
                </UiButton>
              )}
              <UiButton asChild variant="outline" className={BTN_S}>
                <Link href={`/kalendarz?widok=tydzien&data=${today}`}>Plan w Kalendarzu →</Link>
              </UiButton>
            </div>
          </div>
        )}

        {szkic && (
          <div className="flex items-center gap-2 rounded-[12px] border border-black/[.07] bg-white px-6 py-3 text-sm shadow-xs">
            <span className="min-w-0 flex-1 truncate">
              Niedokończony wpis: <b className="font-medium">{szkic.title}</b>
              {` · ${Number(szkic.date.slice(8))}.${szkic.date.slice(5, 7)}`}
            </span>
            <UiButton asChild variant="outline" className={BTN_S}>
              <Link href={`/sport/trening/${szkic.id}`}>Dokończ</Link>
            </UiButton>
            <UiButton
              variant="ghost"
              size="sm"
              className="text-[13.5px]"
              onClick={() => odroczone.schedule({ id: `szkic:${szkic.id}`, items: [], draftId: szkic.id }, `Odrzucono wpis „${szkic.title}”`)}
            >
              Odrzuć
            </UiButton>
          </div>
        )}

        {pusto ? (
          <SportEmpty
            profile={profile}
            onGym={() => void przejdzDoWpisu(() => openGymLog({ date: today }))}
            onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
            onActivity={() => setAktywnosc({ item: null })}
          />
        ) : (
          <>
            <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
              <SportReadouts goals={tydzien.goals} month={liczbyMiesiaca} />
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
              <div className="flex min-w-0 flex-col gap-4">
                <div ref={karta} className={cn("[animation-delay:80ms]", WEJSCIE)}>
                  <SportWeek
                    model={tydzien}
                    today={today}
                    dane={dane}
                    busy={zapisuje}
                    onMissed={(item) => zapytaj(item, false)}
                    onMove={(item) => zapytaj(item, true)}
                    onSkip={pomin}
                    onRestore={przywroc}
                    onResult={wpiszWynik}
                    onOpen={otworz}
                    onPlan={zaplanuj}
                    onExtend={wydluz}
                    onCalendar={() => {
                      setTryb("calendar");
                      const bezRuchu = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
                      historia.current?.scrollIntoView?.({ behavior: bezRuchu ? "auto" : "smooth" });
                    }}
                  />
                </div>
                <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
                  {wlasny && podsumowanie ? (
                    <SportOwn name={wlasny.name} color={kolorWlasnego} summary={podsumowanie} />
                  ) : (
                    <SportTime items={items} weekStart={profile.weekStart} clock={clock} />
                  )}
                </div>
              </div>
              <SportSide
                items={widoczne}
                queue={items}
                dane={daneWidoczne}
                clock={clock}
                busy={zapisuje}
                onResult={wpiszWynik}
                onMissed={(item) => zapytaj(item, false)}
                onSkip={pomin}
                onReschedule={edytuj}
              />
            </div>

            <div ref={historia} id="historia" className={cn("[animation-delay:160ms]", WEJSCIE)}>
              <SportHistory
                key={wlasny?.name ?? ""}
                items={items}
                dane={dane}
                clock={clock}
                month={month}
                mode={tryb}
                onMode={(m) => {
                  setTryb(m);
                  setWybrany(null);
                }}
                selectedKey={wybrany}
                onSelect={setWybrany}
                busy={zapisuje}
                onAdd={dodajWDniu}
                onOpen={otworz}
                onDelete={(lista) => {
                  usun(lista);
                  // Przycisk znika razem z wierszem albo dymkiem
                  historia.current?.querySelector<HTMLElement>("section")?.focus({ preventScroll: true });
                }}
                onResult={wpiszWynik}
                onReschedule={edytuj}
                onSkip={pomin}
                onMissed={(item) => zapytaj(item, false, historia)}
                onMove={(item) => zapytaj(item, true, historia)}
                onRestore={przywroc}
              />
            </div>
          </>
        )}
      </div>

      {niezrobiony && (
        <MissedDialog
          item={niezrobiony.item}
          status={sportStatus(niezrobiony.item, clock)}
          days={moveDays(items, niezrobiony.item, clock)}
          today={today}
          onlyMove={niezrobiony.onlyMove}
          onConfirm={(r) => potwierdzNiezrobiony(niezrobiony.item, r)}
          onClose={() => setNiezrobiony(null)}
          onCloseAutoFocus={oddajFokus}
        />
      )}
      {plan?.item && (
        <PlanDialog prefill={{ ...plan, item: plan.item }} data={data} flush={flush} onDelete={(i) => usun([i])} onClose={() => zaplanuj(null)} />
      )}
      {plan && !plan.item && (
        <PlanSteps
          prefill={plan}
          data={{ ...data, items, nowMin: clock.nowMin }}
          ownSport={wlasny?.name}
          flush={flush}
          onLogNow={(templateId) => void przejdzDoWpisu(() => openGymLog({ date: today, templateId: templateId ?? undefined }))}
          onClose={() => zaplanuj(null)}
        />
      )}
      {oknoBiegu &&
        (!edytowanyBieg ? (
          <RunSteps
            key={kluczBiegu}
            date={newRun?.date ?? today}
            start={newRun?.start ?? godzinaTeraz()}
            items={items}
            {...wspolneBiegu}
            onPlan={(prefill) => {
              zamknijBieg();
              zaplanuj(prefill);
            }}
            onClose={zamknijBieg}
          />
        ) : oknoAdresu?.wynik ? (
          <RunResultDialog key={kluczBiegu} item={edytowanyBieg} mode="save" data={{ ...data, items }} flush={flush} onClose={zamknijBieg} />
        ) : (
          <RunDialog
            key={kluczBiegu}
            item={edytowanyBieg}
            date={edytowanyBieg.date}
            start={hhmm(edytowanyBieg.startMin)}
            {...wspolneBiegu}
            onClose={zamknijBieg}
          />
        ))}
      {/* Wynik przed terminem to bieg zrobiony innego dnia: okno z datą, ustawione na dziś */}
      {wynikBiegu &&
        (wynikBiegu.item.date > today ? (
          <RunDialog item={wynikBiegu.item} result date={today} start={hhmm(wynikBiegu.item.startMin)} {...wspolneBiegu} onClose={() => setWynikBiegu(null)} />
        ) : (
          <RunResultDialog item={wynikBiegu.item} mode={wynikBiegu.mode} data={{ ...data, items }} flush={flush} onClose={() => setWynikBiegu(null)} />
        ))}
      {aktywnosc && !aktywnosc.item && (
        <ActivitySteps
          date={aktywnosc.date ?? today}
          start={godzinaTeraz()}
          today={today}
          profile={profile}
          kinds={data.activityKinds}
          items={items}
          flush={flush}
          onClose={() => setAktywnosc(null)}
        />
      )}
      {aktywnosc?.item && (
        <ActivityDialog
          item={aktywnosc.item}
          // Wynik przed terminem to trening zrobiony innego dnia
          date={aktywnosc.item.date > today ? today : aktywnosc.item.date}
          start={hhmm(aktywnosc.item.startMin)}
          today={today}
          profile={profile}
          kinds={data.activityKinds}
          flush={flush}
          onDelete={(i) => {
            setAktywnosc(null);
            usun([i]);
          }}
          onClose={() => setAktywnosc(null)}
        />
      )}
    </div>
  );
}
