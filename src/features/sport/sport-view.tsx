"use client";

// Ekran „Sport” (CMSport): pasek górny, nagłówek tygodnia, odczyt liczb, niedokończony wpis, „Cel tygodnia”
// i historia (tabela albo kalendarz miesiąca). Tu jest cały stan: zegar, okna, parametry adresu i zapisy;
// każda zmiana treningu pokazuje się od razu i ma toast z „Cofnij”.
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ClipboardList, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { MIESIACE, todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button as UiButton } from "@/components/ui/button";
import { minutesNow } from "@/features/calendar/load-calendar";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { openSearch } from "@/features/search/open-search";
import { cn } from "@/lib/utils";
import { deleteSession, skipTemplateOccurrence } from "./actions";
import { ActivityDialog } from "./activity-dialog";
import { cancelGymLog, openGymLog } from "./gym-actions";
import { GymPlanDialog } from "./gym-plan-dialog";
import type { RunRequest } from "./item-popover";
import type { SportData } from "./load-sport";
import { MissedDialog } from "./missed-dialog";
import { hhmm, plPlural, SKIP_REASONS, sportItemHref, sportStatus, weekStats, type SkipReason, type SportItem } from "./model";
import { BIEG, MonthCalendar, SILA } from "./month-calendar";
import { RescheduleDialog } from "./reschedule-dialog";
import { RunDialog } from "./run-dialog";
import {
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
import { SportEmpty } from "./sport-empty";
import { SportReadouts } from "./sport-readouts";
import { SportSide } from "./sport-side";
import { sportSubline } from "./sport-table-model";
import { SportTime } from "./sport-time";
import { SportWeb } from "./sport-web";
import { SportWeek, weekRange, type PlanPrefill } from "./sport-week";
import { monthReadouts } from "./stats-model";
import { dataKrotko, liczba, MIESIACE_W_PRZOD, moveDays, weekModel } from "./week-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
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
}: {
  data: SportData;
  // ?wybrany={klucz} (z kalendarza głównego) — dymek tego treningu otwarty od razu
  selectedKey: string | null;
  // ?nowy=silownia&data&godzina — wpis siłowni otwarty od razu (null w polu = dziś / właśnie skończony)
  newGym: { date: IsoDate | null; start: string | null } | null;
  // ?bieg={id} — okno biegu do edycji / uzupełnienia
  runId?: string | null;
  // ?nowy=bieg&data&godzina — okno nowego biegu (null w polu = dziś / teraz)
  newRun?: { date: IsoDate | null; start: string | null } | null;
  // ?usun={klucz} — „Usuń” z innego ekranu: tu trening znika, z „Cofnij” w toaście
  deleteKey?: string | null;
}) {
  const router = useRouter();
  const { profile, month, today } = data;
  const { timezone } = profile;

  // Zegar stanów: start z wartości serwera (ten sam HTML przy hydratacji), potem co pełną minutę; nowa wartość
  // z serwera go zastępuje. Po północy tylko odświeżenie, żeby wczorajszy plan nie stał się przyszłym.
  const [teraz, setTeraz] = useState(data.nowMin);
  const [terazDla, setTerazDla] = useState(data.nowMin);
  if (terazDla !== data.nowMin) {
    setTerazDla(data.nowMin);
    setTeraz(data.nowMin);
  }
  useEffect(() => {
    const tik = () => {
      if (todayIso(timezone) !== today) router.refresh();
      else setTeraz(minutesNow(timezone));
    };
    let interwal: number | undefined;
    const start = window.setTimeout(
      () => {
        tik();
        interwal = window.setInterval(tik, 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interwal);
    };
  }, [timezone, today, router]);
  const clock = useMemo(() => ({ today, nowMin: teraz }), [today, teraz]);

  // Zmiana widoczna od razu; po odpowiedzi serwera (także z błędem) zostają dane z serwera
  const [treningi, pokazZmiane] = useOptimistic(data.items, (lista, z: { key: string; zmiana: Partial<SportItem> }) =>
    lista.map((i) => (i.key === z.key ? { ...i, ...z.zmiana } : i)),
  );
  const [zapisuje, startZapis] = useTransition();

  // Usunięcie z „Cofnij”: trening znika od razu, serwer dostaje je po 6 s albo przy wyjściu z ekranu
  const odroczone = useDeferredDelete<Usuwane>({
    delayMs: 6000,
    commit: async ({ items, draftId }) => {
      const wyniki = draftId
        ? [await cancelGymLog(draftId)]
        : await Promise.all(items.map((i) => (i.sessionId ? deleteSession(i.sessionId) : skipTemplateOccurrence(i.templateId ?? "", dzienPlanu(i)))));
      router.refresh();
      return wyniki.find((w) => !w.ok) ?? { ok: true };
    },
  });
  const { flush } = odroczone;
  const items = useMemo(() => {
    const ukryte = new Set(odroczone.hidden.flatMap((j) => j.items.map((i) => i.key)));
    return treningi.filter((i) => !ukryte.has(i.key) && i.key !== deleteKey);
  }, [treningi, odroczone.hidden, deleteKey]);

  const dane = useMemo(
    () => ({ exercises: data.exercises, setsHistory: data.setsHistory, templates: data.templates, profile }),
    [data.exercises, data.setsHistory, data.templates, profile],
  );
  const tydzien = useMemo(() => weekModel(items, profile, clock), [items, profile, clock]);
  const liczbyMiesiaca = useMemo(() => monthReadouts(items, dane, clock), [items, dane, clock]);

  const [wybrany, setWybrany] = useState<string | null>(selectedKey);
  const [dodaj, setDodaj] = useState<IsoDate | null>(null);
  // ?wybrany= prowadzi do dymka w kalendarzu
  const [tryb, setTryb] = useState<"list" | "calendar">(selectedKey ? "calendar" : "list");

  // Nowe dane z serwera (Next 16 Activity trzyma trasę w pamięci — stan ustawiany w renderze):
  // `wybrany` w adresie otwiera swój dymek (także przy ponownym wejściu z kalendarza), a inny miesiąc zamyka dymki.
  const [daneDla, setDaneDla] = useState(data);
  if (daneDla !== data) {
    setDaneDla(data);
    if (selectedKey) {
      setWybrany(selectedKey);
      setDodaj(null);
      setTryb("calendar");
    } else if (daneDla.month !== data.month) {
      setWybrany(null);
      setDodaj(null);
    }
  }
  // Trening usunięty (albo spoza danych) nie ma dymka
  if (wybrany !== null && !items.some((i) => i.key === wybrany)) {
    setWybrany(null);
  }

  // Nieaktualny `?wybrany=` znika z adresu, gdy dymek jest już zamknięty (inaczej każde odświeżenie
  // danych z serwera otwierałoby go znowu). Klucz zamykany raz, żeby nie powtarzać nawigacji.
  const wyczyszczonyKlucz = useRef<string | null>(null);
  useEffect(() => {
    if (selectedKey === null) {
      wyczyszczonyKlucz.current = null;
      return;
    }
    if (wybrany === selectedKey || wyczyszczonyKlucz.current === selectedKey) return;
    wyczyszczonyKlucz.current = selectedKey;
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }, [selectedKey, wybrany, month, router]);

  const zaznacz = useCallback((klucz: string | null) => {
    setWybrany(klucz);
    setDodaj(null);
  }, []);
  const dodajWDniu = useCallback((dzien: IsoDate | null) => {
    setDodaj(dzien);
    setWybrany(null);
  }, []);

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
  const oknoBiegu = kluczBiegu !== null && kluczBiegu !== zamknietyBieg && (newRun !== null || edytowanyBieg !== null);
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
  function otworzBieg(req: RunRequest) {
    zaznacz(null);
    router.push(
      "sessionId" in req
        ? `/sport?miesiac=${month}&bieg=${req.sessionId}`
        : `/sport?miesiac=${month}&nowy=bieg&data=${req.date}&godzina=${req.start}`,
      { scroll: false },
    );
  }

  // Okno planowania siłowni: nowy plan albo zmiana zaplanowanego treningu
  const [planSilowni, setPlanSilowni] = useState<{ date: IsoDate; start: string; templateId: string | null; item: SportItem | null } | null>(null);
  function planuj(date: IsoDate, templateId: string | null = null, item: SportItem | null = null) {
    const szablon = data.templates.find((t) => t.id === templateId);
    zaznacz(null);
    setPlanSilowni({ date, start: szablon ? szablon.start_time.slice(0, 5) : godzinaTeraz(), templateId, item });
  }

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

  // ?nowy=silownia: otwieramy wpis raz i zastępujemy adres ekranem treningu (wstecz nie otworzy kolejnego).
  // Ref zeruje się, gdy parametry znikną z adresu — Next 16 Activity trzyma ekran w pamięci, a ten sam slot
  // z kalendarza ma zadziałać znowu.
  const nowyData = newGym ? (newGym.date ?? today) : null;
  const nowyStart = newGym?.start ?? undefined;
  const obsluzonyNowy = useRef<string | null>(null);
  useEffect(() => {
    if (nowyData === null) {
      obsluzonyNowy.current = null;
      return;
    }
    const klucz = `${nowyData}|${nowyStart}`;
    if (obsluzonyNowy.current === klucz) return;
    obsluzonyNowy.current = klucz;
    void (async () => {
      // Nieudane usunięcie pokazało już swój komunikat
      const wynik = (await flush()) ? await openGymLog({ date: nowyData, start: nowyStart }).catch(() => null) : undefined;
      if (wynik?.ok && wynik.id) {
        router.replace(`/sport/trening/${wynik.id}`);
        return;
      }
      if (wynik !== undefined) toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
      router.replace(`/sport?miesiac=${month}`);
    })();
  }, [nowyData, nowyStart, month, router, flush]);

  // Okno innej aktywności: undefined = zamknięte, null = nowa (w dniu z kalendarza albo dziś)
  const [dzienAktywnosci, setDzienAktywnosci] = useState<IsoDate | null>(null);
  const [aktywnosc, setAktywnosc] = useState<SportItem | null | undefined>(undefined);

  // Wynik treningu: siłownia idzie do wpisu, bieg i inny sport do swojego okna z danymi planu
  function wpiszWynik(i: SportItem) {
    if (i.kind === "run") {
      if (i.sessionId) otworzBieg({ sessionId: i.sessionId });
      return;
    }
    if (i.kind === "other") {
      setAktywnosc({ ...i, planned: false });
      return;
    }
    const { sessionId } = i;
    if (sessionId === null) {
      void przejdzDoWpisu(() =>
        openGymLog({ date: i.date, start: hhmm(i.startMin), templateId: i.templateId ?? undefined, occurrenceDate: dzienPlanu(i) }),
      );
    } else if (i.skippedAt && i.templateId && !data.setsHistory.some((s) => s.sessionId === sessionId)) {
      // Niezrobiony dzień szablonu zapisujemy bez serii; powrót do planu je odtwarza, a „Cofnij” oddaje pominięcie z powodem
      void przejdzDoWpisu(async () => {
        const w = await restoreToPlan(sessionId);
        if (w.ok) oglos(`Przywrócono „${i.title}”`, w);
        return w;
      });
    } else {
      router.push(`/sport/trening/${sessionId}`);
    }
  }

  // Klik w trening z historii. Miniony niewpisany dzień szablonu sam nie tworzy wpisu: pokazuje dymek w kalendarzu.
  function otworz(i: SportItem) {
    if (i.sessionId === null && sportStatus(i, clock) === "missed") router.push(sportItemHref(i), { scroll: false });
    else if (i.kind === "other") setAktywnosc(i);
    else wpiszWynik(i);
  }

  function zaplanuj(p: PlanPrefill) {
    // Bieg bez czasu zapisuje się jako plan, a „Inny sport” ma status „Zaplanowane” w swoim oknie
    if (p.kind === "run") otworzBieg({ date: p.date ?? today, start: godzinaTeraz() });
    else if (p.kind === "other") setAktywnosc(null);
    else planuj(p.date ?? today, p.templateId ?? p.item?.templateId ?? null, p.item ?? null);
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
  function oglos(tekst: string, w: { id: string; before: SessionBefore }) {
    toast(tekst, { action: { label: "Cofnij", onClick: () => void cofnij(w.id, w.before) } });
  }
  async function cofnij(id: string, before: SessionBefore) {
    const w = await undoSession(id, before).catch(() => null);
    if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
    router.refresh();
  }

  // Okno „niezrobiony?” (zostaw albo przenieś) i samo przeniesienie
  const [niezrobiony, setNiezrobiony] = useState<{ item: SportItem; onlyMove: boolean } | null>(null);
  // Kafelek, z którego otwarto okno: po zamknięciu dostaje fokus (gdy już go nie ma, dostaje go karta tygodnia)
  const kafelekOkna = useRef<string | null>(null);
  const karta = useRef<HTMLDivElement>(null);
  function zapytaj(item: SportItem, onlyMove: boolean) {
    kafelekOkna.current = item.key;
    setNiezrobiony({ item, onlyMove });
  }
  function oddajFokus(e: Event) {
    e.preventDefault();
    const cele = [...(karta.current?.querySelectorAll<HTMLElement>("[data-trening]") ?? [])];
    (cele.find((k) => k.dataset.trening === kafelekOkna.current) ?? karta.current?.querySelector<HTMLElement>("section"))?.focus();
  }
  const pominiety = (skipReason: SkipReason | null) => ({ skippedAt: new Date().toISOString(), skipReason });
  async function potwierdzNiezrobiony(i: SportItem, r: Parameters<Parameters<typeof MissedDialog>[0]["onConfirm"]>[0]) {
    const ok = await (r.kind === "leave"
      ? zmien(i, pominiety(r.reason), () => markMissed(cel(i), r.reason), `„${i.title}” niezrobiony${r.reason ? ` · ${SKIP_REASONS[r.reason].toLowerCase()}` : ""}`)
      : zmien(i, { date: r.date, skippedAt: null, skipReason: null }, () => moveSession(cel(i), r.date), `„${i.title}” przeniesiony na ${dataKrotko(r.date)}`));
    // Błąd zostawia okno otwarte
    if (!ok) return;
    // Wystąpienie szablonu wraca z serwera jako sesja z nowym kluczem, więc jego kafelek zaraz zniknie
    if (!i.sessionId) kafelekOkna.current = null;
    setNiezrobiony(null);
  }
  const pomin = (i: SportItem) =>
    void zmien(i, pominiety(null), () => markMissed(cel(i), null), `Pominięto „${i.title}” · ${dataKrotko(i.date)}`);
  function przywroc(i: SportItem) {
    const id = i.sessionId;
    if (id) void zmien(i, { skippedAt: null, skipReason: null }, () => restoreToPlan(id), `Przywrócono „${i.title}”`);
  }
  function wydluz(i: SportItem, km: number) {
    const id = i.sessionId;
    if (!id) return;
    const pokryte = tydzien.goals.every((g) => g.key === "km" || g.missing === 0);
    void zmien(i, { distanceKm: km }, () => extendRun(id, km), `„${i.title}” wydłużony do ${liczba(km)} km${pokryte ? " · plan pokrywa cel" : ""}`);
  }

  const [doZmianyTerminu, setDoZmianyTerminu] = useState<SportItem | null>(null);
  // „Zmień termin”: siłownia ma własne okno, bieg i inny sport — krótkie okno terminu
  function zmienTermin(item: SportItem) {
    if (item.kind === "gym") planuj(item.date, item.templateId, item);
    else setDoZmianyTerminu(item);
  }

  // Kafelki okna biegu: bieżący tydzień i średnie tempo ze zrobionych biegów
  const zrobioneBiegi = items.filter((i) => i.kind === "run" && !i.planned && i.distanceKm && i.durationS);
  const sumaKm = zrobioneBiegi.reduce((a, i) => a + (i.distanceKm ?? 0), 0);
  const sredniaTempo = sumaKm > 0 ? zrobioneBiegi.reduce((a, i) => a + (i.durationS ?? 0), 0) / sumaKm : null;

  // Nowe konto: nic nie zapisane i żadnego szablonu w planie
  const pusto = data.items.length === 0 && data.templates.length === 0;
  const szkic = data.draft && !odroczone.hidden.some((j) => j.draftId === data.draft?.id) ? data.draft : null;
  const historia = useRef<HTMLDivElement>(null);

  // Pigułka nagłówka: pierwszy cel, któremu brakuje planu
  const brak = tydzien.goals.find((g) => g.missing > 0);
  const brakuje = brak && `${liczba(brak.missing)} ${brak.key === "km" ? "km" : brak.key === "own" ? "sesji" : brak.missing === 1 ? "treningu" : "treningów"}`;

  // Sąsiednie miesiące dla ‹ ›
  const [rok, mies] = month.split("-").map(Number);
  const poprzedni = mies === 1 ? `${rok - 1}-12` : `${rok}-${String(mies - 1).padStart(2, "0")}`;
  const nastepny = mies === 12 ? `${rok + 1}-01` : `${rok}-${String(mies + 1).padStart(2, "0")}`;
  const najdalszy = rok * 12 + mies - (Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7))) >= MIESIACE_W_PRZOD;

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
            <SportAddMenu
              templates={data.templates}
              onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
              onEmptyGym={() => void przejdzDoWpisu(() => openGymLog({ date: today }))}
              onTemplate={(templateId) => void przejdzDoWpisu(() => openGymLog({ date: today, templateId }))}
              onActivity={() => setAktywnosc(null)}
              onPlan={() => zaplanuj({ kind: "gym" })}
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
                Sport<span className="text-[#b4b4b0]"> / {weekRange(tydzien.from, tydzien.to)}</span>
              </h2>
              <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{sportSubline(items, today, 0)}</p>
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
              <UiButton asChild variant="outline" className={BTN_S}>
                <Link href="/sport/bieg">Statystyki biegu</Link>
              </UiButton>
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
            onGym={() => void przejdzDoWpisu(() => openGymLog({ date: today }))}
            onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
            onActivity={() => setAktywnosc(null)}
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
                  <SportTime items={items} weekStart={profile.weekStart} clock={clock} />
                </div>
              </div>
              <SportSide
                items={items}
                dane={dane}
                clock={clock}
                busy={zapisuje}
                onResult={wpiszWynik}
                onMissed={(item) => zapytaj(item, false)}
                onSkip={pomin}
                onReschedule={zmienTermin}
              />
            </div>

            <div ref={historia} id="historia">
              <SportWeb
                items={items}
                dane={dane}
                clock={clock}
                mode={tryb}
                busy={zapisuje}
                onMode={(m) => {
                  if (m === tryb) return;
                  setTryb(m);
                  zaznacz(null);
                }}
                onOpen={otworz}
                onStart={wpiszWynik}
                onSkip={pomin}
                onReschedule={zmienTermin}
                onDelete={(i) => usun([i])}
                calendar={(widoczne) => (
                  <>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="inline-flex">
                        <Button asChild icon className="rounded-r-none focus-visible:z-10">
                          <Link href={`/sport?miesiac=${poprzedni}`} aria-label="Poprzedni">
                            <ChevronLeft size={16} aria-hidden="true" />
                          </Link>
                        </Button>
                        <Button asChild className="-ml-px rounded-none focus-visible:z-10">
                          <Link href={`/sport?miesiac=${today.slice(0, 7)}`}>Dziś</Link>
                        </Button>
                        {najdalszy ? (
                          <Button icon disabled aria-label="Następny" className="-ml-px rounded-l-none">
                            <ChevronRight size={16} aria-hidden="true" />
                          </Button>
                        ) : (
                          <Button asChild icon className="-ml-px rounded-l-none focus-visible:z-10">
                            <Link href={`/sport?miesiac=${nastepny}`} aria-label="Następny">
                              <ChevronRight size={16} aria-hidden="true" />
                            </Link>
                          </Button>
                        )}
                      </div>
                      <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{`${MIESIACE[mies - 1]} ${rok}`}</span>
                    </div>

                    <MonthCalendar
                      data={{ ...data, items, nowMin: teraz }}
                      items={widoczne}
                      selectedKey={wybrany}
                      busy={zapisuje}
                      onOpenActivity={(item, dzien) => {
                        zaznacz(null);
                        setDzienAktywnosci(dzien);
                        setAktywnosc(item);
                      }}
                      addDate={dodaj}
                      onSelect={zaznacz}
                      onAddDay={dodajWDniu}
                      onOpenRun={otworzBieg}
                      // „Rozpocznij” w dymku wystąpienia szablonu: wpis za ten dzień planu
                      onStartGym={() => {
                        const i = items.find((x) => x.key === wybrany);
                        if (i) wpiszWynik(i);
                      }}
                      onPlanGym={(date, templateId) => planuj(date, templateId)}
                      onReschedule={zmienTermin}
                      onDelete={(i) => usun([i])}
                    />

                    {/* Legenda: kropki 8 px w kolorach danych (te same stałe co chipy kalendarza) */}
                    <div className="-mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ background: BIEG }} />
                        Bieg
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ background: SILA }} />
                        Siłownia
                      </span>
                      {[...new Map(items.filter((i) => i.kind === "other" && i.date.slice(0, 7) === month).map((i) => [i.title, i.color])).entries()].map(
                        ([nazwa, kolor]) => (
                          <span key={nazwa} className="flex items-center gap-1.5">
                            <span className="size-2 rounded-full" style={{ background: kolor }} />
                            {nazwa}
                          </span>
                        ),
                      )}
                      <span className="flex items-center gap-1.5">
                        <span className="box-border h-2.5 w-3 rounded-[3px] border border-dashed border-muted-foreground" />
                        Zaplanowany, bez danych
                      </span>
                    </div>
                  </>
                )}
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
      {planSilowni && (
        <GymPlanDialog
          templates={data.templates}
          today={today}
          clock={profile.clock}
          weekStart={profile.weekStart}
          date={planSilowni.date}
          start={planSilowni.start}
          now={godzinaTeraz()}
          templateId={planSilowni.templateId}
          item={planSilowni.item}
          onClose={() => setPlanSilowni(null)}
          onStartNow={(input) => void przejdzDoWpisu(() => openGymLog(input))}
          onDelete={(i) => usun([i])}
        />
      )}
      {oknoBiegu && (
        <RunDialog
          key={kluczBiegu}
          item={edytowanyBieg}
          date={edytowanyBieg?.date ?? newRun?.date ?? today}
          start={edytowanyBieg ? hhmm(edytowanyBieg.startMin) : (newRun?.start ?? godzinaTeraz())}
          profile={profile}
          week={{ from: tydzien.from, km: weekStats(items, tydzien.from).km, goal: profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null }}
          avgPaceS={sredniaTempo}
          onClose={zamknijBieg}
        />
      )}
      {aktywnosc !== undefined && (
        <ActivityDialog
          key={aktywnosc?.key ?? "nowa"}
          item={aktywnosc}
          date={aktywnosc?.date ?? dzienAktywnosci ?? today}
          start={aktywnosc ? hhmm(aktywnosc.startMin) : godzinaTeraz()}
          profile={profile}
          kinds={data.activityKinds}
          onDelete={(i) => {
            setAktywnosc(undefined);
            usun([i]);
          }}
          onClose={() => {
            setAktywnosc(undefined);
            setDzienAktywnosci(null);
          }}
        />
      )}
      {doZmianyTerminu && (
        <RescheduleDialog item={doZmianyTerminu} today={today} clock={profile.clock} weekStart={profile.weekStart} onClose={() => setDoZmianyTerminu(null)} />
      )}
    </div>
  );
}
