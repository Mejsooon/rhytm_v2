"use client";

// Klientowy korzeń kalendarza: nagłówek z warstwami i wybrany widok.
// Web: tydzień i dzień to siatka godzin, miesiąc to MonthGrid, ?widok=agenda to AgendaView (14 dni). Telefon (Task 11): MCalendarDay/Week/Month;
// oba układy są w DOM, przełącza je CSS (800 px). Bez jawnego `widok` w adresie telefon pokazuje dzień.
// Kalendarz wypełnia całe okno (web) i ekran nad dolnym paskiem (dzień na telefonie):
// strona się nie przewija, przewija się tylko siatka albo oś.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { setCategoryHidden } from "@/features/categories/actions";
import { updateField } from "@/features/pages/actions";
import type { NewCategory } from "@/features/categories/category-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { changeOccurrence } from "./actions";
import { AgendaView } from "./agenda-view";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";
import { BlockPopover } from "./block-popover";
import { CalendarHeader } from "./calendar-header";
import { toast } from "sonner";
import { DOMYSLNE_USTAWIENIA, type CalendarSettings } from "./settings";
import { saveCalendarSettings } from "./settings-actions";
import { DeleteBlockDialog } from "./delete-block-dialog";
import type { DragResult } from "./drag";
import {
  minutesNow,
  type CalendarData,
  type CategoryRow,
  type RenewalItem,
  type RenewalSource,
  type RenewalsData,
} from "./load-calendar";
import { MBlockDetail } from "./mobile/m-block-detail";
import { MBlockSheet } from "./mobile/m-block-sheet";
import { MCalendarDay } from "./mobile/m-calendar-day";
import { MCalendarMonth } from "./mobile/m-calendar-month";
import { MCalendarWeek } from "./mobile/m-calendar-week";
import { MCategorySheet } from "./mobile/m-category-sheet";
import { MNewEntry } from "./mobile/m-new-entry";
import { MRenewalSheet } from "./mobile/m-renewal-sheet";
import { MonthGrid } from "./month-grid";
import { NewEntryPopover } from "./new-entry-popover";
import { expandOccurrences, type Occurrence } from "./occurrences";
import { repeatsText } from "./recurrence-text";
import { NewCategoryDialog } from "./new-category-dialog";
import { RenewalPopover } from "./renewal-popover";
import { ScopeDialog } from "./scope-dialog";
import {
  planScopeChange,
  ZMIANA_DNIA_NIE_DLA_NASTEPNYCH,
  ZMIANA_DNIA_TYLKO_TYGODNIOWA,
  type BlockPatch,
  type Scope,
} from "./scope";
import { TimeGrid } from "./time-grid";
import { useCalendarStore, type CalendarChange } from "./use-calendar-store";
import { isHiddenByJob, useDeferredDelete } from "./use-deferred-delete";
import { addDays, viewRange, weekdayOf, type CalendarView } from "./view-range";

function godzina(minuty: number): string {
  const h = String(Math.floor(minuty / 60)).padStart(2, "0");
  const m = String(minuty % 60).padStart(2, "0");
  return `${h}:${m}`;
}

// Bez odnowień (stała, żeby tożsamość danych nie zmieniała się co render)
const BEZ_ODNOWIEN: RenewalsData = { items: [], sources: [] };

// Otwarte okno kalendarza; okna nie zmieniają adresu, więc widok i data zostają jak były
type Okno =
  // `tel`: otwarte na telefonie, więc zamiast dymku pokazuje się arkusz MNewEntry
  | { typ: "wpis"; date: IsoDate; startMin: number; tel?: boolean }
  // `tel`: otwarte na telefonie, więc zamiast BlockDialog pokazuje się arkusz MBlockSheet
  | {
      typ: "blok";
      mode: "create" | "edit";
      initial: BlockDialogInitial;
      tel?: boolean;
    }
  // `tel`: arkusz MCategorySheet zamiast okna web
  | { typ: "kategoria"; tel?: boolean }
  | { typ: "usun"; occurrence: Occurrence; tel?: boolean }
  // Przeciągnięty blok cykliczny czeka na wybór zakresu zmiany
  | { typ: "przeciagniecie"; occurrence: Occurrence; wynik: DragResult };

export function CalendarView({
  view,
  date,
  today: dzisSerwera,
  nowMinutes: terazSerwera,
  data: daneSerwera,
  hasExplicitView = true,
  newBlock = null,
  renewals: odnowieniaSerwera = BEZ_ODNOWIEN,
  settings = DOMYSLNE_USTAWIENIA,
  agenda = false,
}: {
  view: CalendarView;
  // Czy adres ma `widok`; bez niego web pokazuje domyślny tydzień, a telefon dzień
  hasExplicitView?: boolean;
  date: IsoDate;
  today: IsoDate;
  // Aktualna godzina w strefie profilu, liczona na serwerze; użyją jej widoki z linią „teraz”
  nowMinutes: number;
  data: CalendarData;
  // ?nowy=blok&data&godzina&tytul — okno nowego bloku otwarte od razu (web okno, telefon arkusz)
  newBlock?: { date: IsoDate; startMin: number; title: string } | null;
  // Odnowienia subskrypcji z loadRenewals (te same dane dla webu i telefonu: dzień, tydzień, miesiąc)
  renewals?: RenewalsData;
  // Ustawienia i warstwy z profilu
  settings?: CalendarSettings;
  // ?widok=agenda na webie (zakładka „Agenda”); `view` daje wtedy zakres danych i krok strzałek
  agenda?: boolean;
}) {
  const router = useRouter();
  // Warstwy przełączają się od razu; nowe dane z serwera (Activity trzyma stan trasy) je zastępują
  const [warstwy, setWarstwy] = useState(settings);
  const [warstwyDla, setWarstwyDla] = useState(settings);
  if (warstwyDla !== settings) {
    setWarstwyDla(settings);
    setWarstwy(settings);
  }
  // `wartosc` podaje „Cofnij” po „Ukryj odnowienia” (domknięcie toastu widzi stare warstwy)
  async function przelaczWarstwe(
    pole: "showSport" | "showRenewals",
    wartosc = !warstwy[pole],
  ) {
    setWarstwy((w) => ({ ...w, [pole]: wartosc }));
    let udane = false;
    try {
      udane = (await saveCalendarSettings({ [pole]: wartosc })).ok;
    } catch {}
    if (!udane) {
      setWarstwy((w) => ({ ...w, [pole]: !wartosc }));
      toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    }
  }
  // Odnowienia siedzą w danych magazynu, żeby przełączanie źródła było optymistyczne jak kategorie
  const wejscie = useMemo(
    () => ({ ...daneSerwera, renewals: odnowieniaSerwera }),
    [daneSerwera, odnowieniaSerwera],
  );
  const { data, applyOptimistic } = useCalendarStore(wejscie);
  // Usunięcie bloku z „Cofnij” przez 5 s: blok znika od razu, akcja rusza po czasie
  const odroczone = useDeferredDelete({
    commit: (j) => changeOccurrence({ blockId: j.blockId, date: j.date, scope: j.scope, delete: true }),
  });
  const { weekStart } = data.profile;

  // Zegar: start z wartości serwera (bez rozjazdu hydracji), potem co minutę w strefie profilu.
  // Po północy „dziś” przechodzi na nowy dzień. Nowe wartości z serwera zastępują zegar.
  const [zegar, setZegar] = useState({
    today: dzisSerwera,
    nowMinutes: terazSerwera,
  });
  const [zegarDla, setZegarDla] = useState(`${dzisSerwera}|${terazSerwera}`);
  if (zegarDla !== `${dzisSerwera}|${terazSerwera}`) {
    setZegarDla(`${dzisSerwera}|${terazSerwera}`);
    setZegar({ today: dzisSerwera, nowMinutes: terazSerwera });
  }
  const strefa = data.profile.timezone;
  useEffect(() => {
    const id = window.setInterval(() => {
      setZegar({ today: todayIso(strefa), nowMinutes: minutesNow(strefa) });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [strefa]);
  const { today, nowMinutes } = zegar;
  // Agenda: 14 dni od wybranej daty; inne widoki wg view-range
  const zakres = useMemo(() => {
    if (!agenda) return viewRange(view, date, weekStart);
    const days = Array.from({ length: 14 }, (_, i) => addDays(date, i));
    return { from: date, to: days[13], days };
  }, [agenda, view, date, weekStart]);
  // Widok telefonu; dzień potrzebuje całego tygodnia (pasek z kropkami), więc dane obejmują tydzień
  const widokTel: CalendarView = hasExplicitView ? view : "dzien";
  const zakresTel = useMemo(
    () =>
      viewRange(widokTel === "dzien" ? "tydzien" : widokTel, date, weekStart),
    [widokTel, date, weekStart],
  );

  // Wybrany blok: klucz wystąpienia i element, przy którym otwiera się dymek
  const [wybrany, setWybrany] = useState<string | null>(null);
  // Na telefonie szczegóły bloku otwiera arkusz, nie dymek przy bloku
  const [wybranyTel, setWybranyTel] = useState<string | null>(null);
  // Telefon: klucz otwartego odnowienia (arkusz podglądu MRenewalSheet zamiast dymku)
  const [odnowienieTel, setOdnowienieTel] = useState<string | null>(null);
  // Otwarte odnowienie: klucz wystąpienia i kliknięty wpis (kotwica dymku)
  const [odnowienie, setOdnowienie] = useState<{
    key: string;
    anchor: HTMLElement;
  } | null>(null);
  // Okno nowego wpisu / bloku / kategorii / usuwania (naraz tylko jedno) i kotwica dymku „Nowy wpis”
  const [okno, setOkno] = useState<Okno | null>(null);
  const [kotwicaWpisu, setKotwicaWpisu] = useState<HTMLElement | null>(null);
  // Miejsce, w którym blok stoi po puszczeniu, zanim zapis się skończy (albo „Anuluj” go cofnie)
  const [podgladBloku, setPodgladBloku] = useState<
    ({ key: string } & DragResult) | null
  >(null);
  // Nowe dane serwera (np. po podziale serii) zastępują podgląd (stan ustawiany w renderze)
  const [daneDla, setDaneDla] = useState(daneSerwera);
  if (daneDla !== daneSerwera) {
    setDaneDla(daneSerwera);
    setPodgladBloku(null);
  }
  // Zmiana widoku albo dnia zamyka dymek (stan ustawiany w renderze, jak w store)
  const [widokDla, setWidokDla] = useState(`${view}|${date}|${agenda}`);
  if (widokDla !== `${view}|${date}|${agenda}`) {
    setWidokDla(`${view}|${date}|${agenda}`);
    setWybrany(null);
    setWybranyTel(null);
    setOdnowienie(null);
    setOdnowienieTel(null);
    setOkno((o) => (o?.typ === "wpis" ? null : o));
  }

  const wystapienia = useMemo(
    () =>
      expandOccurrences(data.blocks, data.exceptions, zakres.from, zakres.to),
    [data.blocks, data.exceptions, zakres.from, zakres.to],
  );

  // Ten sam zakres co web (np. tydzień z jawnym widokiem): bez drugiego rozwijania bloków
  const tenSamZakres =
    zakresTel.from === zakres.from && zakresTel.to === zakres.to;
  const wystapieniaTelOsobne = useMemo(
    () =>
      tenSamZakres
        ? []
        : expandOccurrences(
            data.blocks,
            data.exceptions,
            zakresTel.from,
            zakresTel.to,
          ),
    [tenSamZakres, data.blocks, data.exceptions, zakresTel.from, zakresTel.to],
  );
  const wystapieniaTel = tenSamZakres ? wystapienia : wystapieniaTelOsobne;

  const ukryte = new Set(
    data.categories.filter((k) => k.hidden).map((k) => k.id),
  );
  const widocznyBlok = (o: Occurrence) =>
    (!o.categoryId || !ukryte.has(o.categoryId)) &&
    !odroczone.hidden.some((j) => isHiddenByJob(o, j));
  const widoczne = wystapienia.filter(widocznyBlok);
  const widoczneTel = wystapieniaTel.filter(widocznyBlok);
  // Warstwa „Treningi” chowa tylko wpisy z modułu Sport, nie bloki
  const treningi = warstwy.showSport ? data.sport : [];

  // Odnowienia widocznych źródeł (ukrycie źródła chowa je bez ponownego wczytania)
  const zrodla = data.renewals?.sources ?? [];
  const pokazaneZrodla = new Set(
    zrodla.filter((z) => z.shown).map((z) => z.fieldId),
  );
  const odnowienia = (data.renewals?.items ?? []).filter(
    (i) => warstwy.showRenewals && pokazaneZrodla.has(i.fieldId),
  );
  const otwarteOdnowienie = odnowienie
    ? odnowienia.find((i) => i.key === odnowienie.key)
    : undefined;
  // Odnowienie zniknęło (ukryte źródło, nowe dane): dymek się zamyka i nie wraca po ponownym pokazaniu
  if (odnowienie && !otwarteOdnowienie) setOdnowienie(null);
  // To samo na telefonie: ukryte źródło albo nowe dane zamykają arkusz
  const otwarteOdnowienieTel = odnowienieTel
    ? odnowienia.find((i) => i.key === odnowienieTel)
    : undefined;
  if (odnowienieTel && !otwarteOdnowienieTel) setOdnowienieTel(null);

  // Klik w odnowienie: zamyka dymek bloku i „Nowy wpis”; ponowny klik w ten sam wpis zamyka dymek
  function kliknieteOdnowienie(item: RenewalItem, anchor: HTMLElement) {
    setWybrany(null);
    setOkno((o) => (o?.typ === "wpis" ? null : o));
    setOdnowienie((w) =>
      w?.key === item.key ? null : { key: item.key, anchor },
    );
  }

  // Ukrycie źródła odnowień od razu chowa wpisy; zapis show_in_calendar pola, błąd cofa i daje toast
  function przelaczZrodlo(zrodlo: RenewalSource) {
    const shown = !zrodlo.shown;
    const config = { ...zrodlo.config, show_in_calendar: shown };
    void applyOptimistic(
      (d) =>
        d.renewals
          ? {
              ...d,
              renewals: {
                ...d.renewals,
                sources: d.renewals.sources.map((z) =>
                  z.fieldId === zrodlo.fieldId ? { ...z, shown, config } : z,
                ),
              },
            }
          : d,
      () => updateField(zrodlo.fieldId, { config }),
    );
  }

  // Ukrycie od razu znika z widoku; błąd zapisu cofa zmianę i pokazuje toast (w store)
  function przelaczKategorie(kategoria: CategoryRow) {
    const hidden = !kategoria.hidden;
    void applyOptimistic(
      (d) => ({
        ...d,
        categories: d.categories.map((k) =>
          k.id === kategoria.id ? { ...k, hidden } : k,
        ),
      }),
      () => setCategoryHidden({ id: kategoria.id, hidden }),
    );
  }

  // Nowa kategoria od razu trafia do danych, żeby była od razu w menu „Kategorie”. To wiersz zastępczy
  // (user_id i position przybliżone): po zapisie akcja odświeża stronę i dane z serwera z tym samym
  // id zastępują go prawdziwym wierszem.
  function dodajKategorie(nowa: NewCategory) {
    void applyOptimistic(
      (d) =>
        d.categories.some((k) => k.id === nowa.id)
          ? d
          : {
              ...d,
              categories: [
                ...d.categories,
                {
                  id: nowa.id,
                  name: nowa.name,
                  color: nowa.color,
                  hidden: false,
                  is_system: false,
                  position:
                    Math.max(0, ...d.categories.map((k) => k.position)) + 1,
                  user_id: d.categories[0]?.user_id ?? "",
                  created_at: null,
                },
              ],
            },
      async () => ({ ok: true }),
    );
  }

  // Na siatce blok czekający na zakres albo zapis stoi już na nowym miejscu
  const naSiatce = podgladBloku
    ? widoczne.map((o) =>
        o.key === podgladBloku.key
          ? {
              ...o,
              date: podgladBloku.date,
              startMin: podgladBloku.startMin,
              durationMin: podgladBloku.durationMin,
            }
          : o,
      )
    : widoczne;

  // Start serii zawsze należy do serii, więc pierwsze wystąpienie ma datę startu bloku
  function pierwszeWystapienie(o: Occurrence): boolean {
    return (
      data.blocks.find((b) => b.id === o.blockId)?.start_local.slice(0, 10) ===
      o.key.slice(o.blockId.length + 1)
    );
  }

  // Zapis przesunięcia/rozciągnięcia: blok od razu stoi na nowym miejscu, błąd cofa i daje toast
  function zapiszPrzeciagniecie(
    o: Occurrence,
    zakres: Scope,
    wynik: DragResult,
  ) {
    // Przeciągnięcie nie ma własnego toastu: chowamy „Cofnij” po wcześniejszej edycji tego bloku
    // (id jak w BlockDialog), żeby nie nadpisało nowego położenia
    toast.dismiss(`edycja-bloku-${o.blockId}`);
    // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
    const dataOryginalna = o.key.slice(o.blockId.length + 1);
    const patch: BlockPatch = {};
    if (wynik.date !== o.date) patch.date = wynik.date;
    if (wynik.startMin !== o.startMin) patch.startMin = wynik.startMin;
    if (wynik.durationMin !== o.durationMin)
      patch.durationMin = wynik.durationMin;

    // Optymistyczna zmiana z tego samego planu, który wykona akcja; podział serii
    // zostaje do odświeżenia danych (do tego czasu blok trzyma podgląd)
    const blok = data.blocks.find((b) => b.id === o.blockId);
    const plan = blok
      ? planScopeChange({ block: blok, occurrence: o, scope: zakres, patch })
      : null;
    const zmiana: CalendarChange = (d) => {
      if (plan?.kind === "updateBlock") {
        const p = plan.patch;
        return {
          ...d,
          blocks: d.blocks.map((b) =>
            b.id !== o.blockId
              ? b
              : {
                  ...b,
                  start_local: `${p.date ?? b.start_local.slice(0, 10)}T${
                    p.startMin === undefined
                      ? b.start_local.slice(11, 19)
                      : `${godzina(p.startMin)}:00`
                  }`,
                  duration_min: p.durationMin ?? b.duration_min,
                  // Seria własna przesunięta na inny dzień ma obrócone dni tygodnia
                  recurrence:
                    p.recurrence === undefined ? b.recurrence : p.recurrence,
                },
          ),
        };
      }
      if (plan?.kind === "deleteException") {
        return {
          ...d,
          exceptions: d.exceptions.filter(
            (w) => !(w.block_id === o.blockId && w.occurrence_date === plan.date),
          ),
        };
      }
      if (plan?.kind === "upsertException") {
        return {
          ...d,
          exceptions: [
            ...d.exceptions.filter(
              (w) =>
                !(
                  w.block_id === plan.row.block_id &&
                  w.occurrence_date === plan.row.occurrence_date
                ),
            ),
            plan.row,
          ],
        };
      }
      return d;
    };

    void applyOptimistic(zmiana, () =>
      changeOccurrence({
        blockId: o.blockId,
        date: dataOryginalna,
        scope: zakres,
        patch,
      }),
    ).then((udane) => {
      // Podział serii nie ma zmiany optymistycznej: podgląd zostaje do nowych danych serwera
      if (!udane || plan?.kind !== "split") setPodgladBloku(null);
    });
  }

  // Puszczony blok: bez zmiany nic się nie dzieje, jednorazowy zapisuje się od razu,
  // cykliczny najpierw pyta o zakres (podgląd zostaje na nowym miejscu)
  function przeciagnietyBlok(o: Occurrence, wynik: DragResult) {
    setWybrany(null);
    if (
      wynik.date === o.date &&
      wynik.startMin === o.startMin &&
      wynik.durationMin === o.durationMin
    )
      return;
    if (!o.recurring) {
      // Otwarty dymek „Nowy wpis” zamyka się razem z ruchem
      setOkno((w) => (w?.typ === "wpis" ? null : w));
      zapiszPrzeciagniecie(o, "all", wynik);
      return;
    }
    setPodgladBloku({ key: o.key, ...wynik });
    setOkno({ typ: "przeciagniecie", occurrence: o, wynik });
  }

  // Przeciągnięty zakres na pustej siatce otwiera okno nowego bloku z tym zakresem
  function przeciagnietyZakres(zakres: DragResult) {
    setWybrany(null);
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: zakres.date,
        startMin: zakres.startMin,
        durationMin: zakres.durationMin,
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  const wybraneWystapienie = wybrany
    ? widoczne.find((o) => o.key === wybrany)
    : undefined;
  // Wystąpienie zniknęło (ukryta kategoria, usunięty blok): wybór się czyści,
  // więc dymek nie wraca po ponownym pokazaniu kategorii
  if (wybrany && !wybraneWystapienie) setWybrany(null);
  const wybraneTel = wybranyTel
    ? widoczneTel.find((o) => o.key === wybranyTel)
    : undefined;
  if (wybranyTel && !wybraneTel) setWybranyTel(null);

  // Edycja i usuwanie bloku: wspólne dla dymku (web) i arkusza (telefon)
  function edytuj(o: Occurrence, tel = false) {
    setWybrany(null);
    setWybranyTel(null);
    setOkno({
      typ: "blok",
      mode: "edit",
      tel,
      initial: {
        title: o.title,
        categoryId: o.categoryId,
        date: o.date,
        startMin: o.startMin,
        durationMin: o.durationMin,
        recurrence: o.recurrence,
        note: o.note ?? "",
        remind: o.remind,
        blockId: o.blockId,
        // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
        occurrenceDate: o.key.slice(o.blockId.length + 1),
        firstOccurrence: pierwszeWystapienie(o),
      },
    });
  }

  // `tel`: usuwanie z arkusza szczegółów na telefonie (okno zakresu jako arkusz CMScopeSheet)
  function usunBlok(o: Occurrence, tel = false) {
    setWybrany(null);
    setWybranyTel(null);
    setOkno({ typ: "usun", occurrence: o, tel });
  }

  // „+”, „Nowy wpis” w nagłówku tygodnia, „Brak bloków — dodaj” w miesiącu i stuknięcie pustej osi na telefonie: arkusz „Nowy wpis”
  // z tym dniem i godziną (Blok · Bieg · Trening siłowy)
  function dodajNaTelefonie(dzien: IsoDate, startMin: number) {
    setWybranyTel(null);
    setOkno({ typ: "wpis", date: dzien, startMin, tel: true });
  }

  // ?nowy=blok: okno nowego bloku otwiera się raz na dany adres (Next 16 Activity trzyma trasę
  // w pamięci, więc ref zeruje się dopiero, gdy parametry znikną z adresu). Wariant (arkusz telefonu
  // czy okno web) wybiera matchMedia w efekcie, po hydratacji — jak okno biegu w Sporcie.
  const nowyData = newBlock?.date ?? null;
  const nowyStart = newBlock?.startMin ?? null;
  const nowyTytul = newBlock?.title ?? null;
  const obsluzonyNowyBlok = useRef<string | null>(null);
  useEffect(() => {
    if (nowyData === null || nowyStart === null || nowyTytul === null) {
      obsluzonyNowyBlok.current = null;
      return;
    }
    const klucz = `${nowyData}|${nowyStart}|${nowyTytul}`;
    if (obsluzonyNowyBlok.current === klucz) return;
    obsluzonyNowyBlok.current = klucz;
    const tel =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 799px)").matches;
    setWybrany(null);
    setWybranyTel(null);
    setOkno({
      typ: "blok",
      mode: "create",
      tel,
      initial: {
        title: nowyTytul,
        categoryId: null,
        date: nowyData,
        startMin: nowyStart,
        // Blok nie przechodzi przez północ
        durationMin: Math.min(warstwy.blockMin, 1440 - nowyStart),
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }, [nowyData, nowyStart, nowyTytul, warstwy.blockMin]);

  // Zamknięcie okna bloku (zapis albo anulowanie). Gdy adres ma ?nowy=blok, znikają z niego
  // nowy, godzina i tytul; widok i data zostają (kalendarz zostaje na dniu nowego bloku).
  function zamknijOknoBloku() {
    setOkno(null);
    if (newBlock === null) return;
    const parametry = new URLSearchParams(window.location.search);
    parametry.delete("nowy");
    parametry.delete("godzina");
    parametry.delete("tytul");
    const reszta = parametry.toString();
    router.replace(`/kalendarz${reszta ? `?${reszta}` : ""}`, {
      scroll: false,
    });
  }

  // Dymki w dwóch dolnych wierszach siatki miesiąca wyrównują się do dołu komórki i rosną w górę
  const wyrownanie = (dzien: IsoDate) =>
    view === "miesiac" && zakres.days.indexOf(dzien) >= 28 ? "end" : "start";

  const siatka = (
    <TimeGrid
      days={zakres.days}
      occurrences={naSiatce}
      sport={treningi}
      categories={data.categories}
      tasks={data.tasks}
      clock={data.profile.clock}
      today={today}
      nowMinutes={nowMinutes}
      variant={view === "dzien" ? "day" : "week"}
      blockMin={warstwy.blockMin}
      timeZone={data.profile.timezone}
      selectedKey={wybrany}
      // Ponowny klik w ten sam blok zamyka dymek; blok zamyka dymek odnowienia
      onBlockClick={(key) => {
        setOdnowienie(null);
        setWybrany((w) => (w === key ? null : key));
      }}
      renewals={odnowienia}
      openRenewalKey={odnowienie?.key ?? null}
      onRenewalClick={kliknieteOdnowienie}
      activeSlot={okno?.typ === "wpis" ? okno : null}
      onSlotAnchor={setKotwicaWpisu}
      onRangeDrag={przeciagnietyZakres}
      onBlockDrag={przeciagnietyBlok}
      // Klik w ten sam slot zamyka dymek, w inny przenosi go
      onSlotClick={(dzien, startMin) => {
        setWybrany(null);
        setOdnowienie(null);
        setOkno((o) =>
          o?.typ === "wpis" && o.date === dzien && o.startMin === startMin
            ? null
            : { typ: "wpis", date: dzien, startMin },
        );
      }}
    />
  );

  // Usunięcie z „Cofnij”: blok znika od razu, akcja rusza po 5 s (dymek, arkusz szczegółów i arkusz edycji)
  function planujUsuniecie(o: Occurrence, zakres: Scope) {
    const oryginalna = o.key.slice(o.blockId.length + 1) as IsoDate;
    const dzien = `${oryginalna.slice(8, 10)}.${oryginalna.slice(5, 7)}`;
    odroczone.schedule(
      { id: `${o.key}:${zakres}:${Date.now()}`, blockId: o.blockId, date: oryginalna, scope: zakres },
      zakres === "all" && !o.recurrence
        ? `Usunięto „${o.title}”`
        : zakres === "all"
          ? `Usunięto wszystkie „${o.title}”`
          : zakres === "following"
            ? `Usunięto „${o.title}” od ${dzien}`
            : `Usunięto „${o.title}” z ${dzien}`,
    );
  }

  // Dziś (w widoku dnia: wybrany dzień) i najbliższa pełna godzina, 60 min; po 23:00 zostaje 23:00
  function nowyBlokDzis() {
    setWybrany(null);
    const start = Math.min((Math.floor(nowMinutes / 60) + 1) * 60, 23 * 60);
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: view === "dzien" ? date : today,
        startMin: start,
        durationMin: Math.min(warstwy.blockMin, 1440 - start),
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  return (
    <>
      <div
        className={`flex min-h-0 flex-col min-[800px]:h-dvh min-[800px]:bg-white ${
          widokTel === "dzien"
            ? "max-[799px]:h-[calc(100dvh-var(--tabbar-h))]"
            : ""
        }`}
      >
        <CalendarHeader
          view={view}
          mobileView={widokTel}
          date={date}
          today={today}
          weekStart={weekStart}
          agenda={agenda}
          categories={data.categories}
          onToggleCategory={przelaczKategorie}
          onAddCategory={() => setOkno({ typ: "kategoria" })}
          showSport={warstwy.showSport}
          showRenewals={warstwy.showRenewals}
          onToggleSport={() => void przelaczWarstwe("showSport")}
          onToggleRenewals={() => void przelaczWarstwe("showRenewals")}
          onAddCategoryPhone={() => setOkno({ typ: "kategoria", tel: true })}
          renewalSources={zrodla}
          onToggleRenewalSource={przelaczZrodlo}
          // Telefon: „Nowy wpis” (+) w nagłówku tygodnia otwiera „Nowy wpis” na dziś i najbliższą pełną godzinę
          onNewBlockPhone={() =>
            dodajNaTelefonie(
              today,
              Math.min((Math.floor(nowMinutes / 60) + 1) * 60, 23 * 60),
            )
          }
          onNewBlock={nowyBlokDzis}
        />
        {/* Web (.page): siatka wypełnia resztę okna, pod nią podpowiedź z makiety */}
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-7 pb-8 max-[799px]:hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {agenda && (
          <AgendaView
            days={zakres.days}
            occurrences={widoczne}
            sport={treningi}
            renewals={odnowienia}
            categories={data.categories}
            tasks={data.tasks}
            today={today}
            nowMinutes={nowMinutes}
            clock={data.profile.clock}
            selectedKey={wybrany}
            openRenewalKey={odnowienie?.key ?? null}
            // Ten sam dymek co w tygodniu; ponowny klik w ten sam wiersz zamyka dymek
            onBlockClick={(key) => {
              setOdnowienie(null);
              setWybrany((w) => (w === key ? null : key));
            }}
            onRenewalClick={kliknieteOdnowienie}
          />
        )}
        {!agenda && view !== "miesiac" && (
          // Karta siatki (.cal): zaokrąglona ramka, przewija się tylko jej wnętrze
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-[#ececef] bg-card shadow-[0_1px_2px_rgba(16,24,40,.04)]">
            {siatka}
          </div>
        )}
        {!agenda && view === "miesiac" && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <MonthGrid
                days={zakres.days}
                month0={Number(date.slice(5, 7)) - 1}
                occurrences={widoczne}
                sport={treningi}
                categories={data.categories}
                tasks={data.tasks}
                today={today}
                nowMinutes={nowMinutes}
                clock={data.profile.clock}
                activeEntryKey={wybrany}
                activeDay={okno?.typ === "wpis" ? okno.date : null}
                // Ponowny klik w ten sam wpis zamyka dymek; wpis zamyka też „Nowy wpis”
                weekNumbers={warstwy.weekNumbers}
                onEntryClick={(key) => {
                  setOdnowienie(null);
                  setOkno((o) => (o?.typ === "wpis" ? null : o));
                  setWybrany((w) => (w === key ? null : key));
                }}
                // „+N więcej” przechodzi do dnia, więc otwarte dymki znikają
                onMoreClick={() => {
                  setWybrany(null);
                  setOdnowienie(null);
                  setOkno((o) => (o?.typ === "wpis" ? null : o));
                }}
                renewals={odnowienia}
                openRenewalKey={odnowienie?.key ?? null}
                onRenewalClick={kliknieteOdnowienie}
                // Klik w komórkę: „Nowy wpis” z tym dniem i 09:00; ponowny klik zamyka
                onDayClick={(dzien, kotwica) => {
                  setWybrany(null);
                  setOdnowienie(null);
                  setKotwicaWpisu(kotwica);
                  setOkno((o) =>
                    o?.typ === "wpis" && o.date === dzien
                      ? null
                      : { typ: "wpis", date: dzien, startMin: 540 },
                  );
                }}
              />
            </div>
          </>
        )}
        </div>
        {/* Podpowiedź z makiety (tylko przy siatce) i informacja o ukrytych kategoriach (web nie ma ich filtrów) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {!agenda && (
            <p className="m-0">
              Przeciągnij blok, żeby zmienić dzień lub godzinę (blok cykliczny zapyta o zakres). Kliknij puste pole, żeby dodać blok.
            </p>
          )}
          {ukryte.size > 0 && (
            <p className="m-0">
              {`Ukryte kategorie: ${ukryte.size} · `}
              <Link href="/ustawienia/kalendarz" className="font-medium text-foreground underline underline-offset-2">
                Pokaż w ustawieniach
              </Link>
            </p>
          )}
        </div>
        </div>
        {/* Telefon: dzień wypełnia ekran (przewija się oś), tydzień i miesiąc przewijają stronę */}
        <div className="flex min-h-0 flex-1 flex-col min-[800px]:hidden">
          {widokTel === "dzien" && (
            <MCalendarDay
              date={date}
              today={today}
              weekStart={weekStart}
              nowMinutes={nowMinutes}
              occurrences={widoczneTel}
              sport={treningi}
              categories={data.categories}
              clock={data.profile.clock}
              tasks={data.tasks}
              renewals={odnowienia}
              onAdd={dodajNaTelefonie}
              onBlockClick={setWybranyTel}
              onRenewalClick={setOdnowienieTel}
            />
          )}
          {widokTel === "tydzien" && (
            <div className="px-4">
              <MCalendarWeek
                days={zakresTel.days}
                date={date}
                today={today}
                nowMinutes={nowMinutes}
                occurrences={widoczneTel}
                sport={treningi}
                categories={data.categories}
                clock={data.profile.clock}
                renewals={odnowienia}
                onAdd={dodajNaTelefonie}
                onBlockClick={setWybranyTel}
                onRenewalClick={setOdnowienieTel}
              />
            </div>
          )}
          {widokTel === "miesiac" && (
            <div>
              <MCalendarMonth
                days={zakresTel.days}
                date={date}
                today={today}
                occurrences={widoczneTel}
                sport={treningi}
                categories={data.categories}
                clock={data.profile.clock}
                renewals={odnowienia}
                onAdd={dodajNaTelefonie}
                onBlockClick={setWybranyTel}
                onRenewalClick={setOdnowienieTel}
              />
            </div>
          )}
        </div>
      </div>
      {wybrany && wybraneWystapienie && (
        <BlockPopover
          occurrence={wybraneWystapienie}
          tasks={data.tasks}
          category={data.categories.find(
            (k) => k.id === wybraneWystapienie.categoryId,
          )}
          clock={data.profile.clock}
          today={today}
          nowMinutes={nowMinutes}
          align={wyrownanie(wybraneWystapienie.date)}
          // Wiersze agendy są na całą szerokość karty: dymek pod wierszem
          side={agenda ? "bottom" : "right"}
          applyOptimistic={applyOptimistic}
          onEdit={() => edytuj(wybraneWystapienie)}
          // Web: blok jednorazowy znika od razu (toast z „Cofnij”), cykliczny pyta o zakres
          onDelete={() => {
            if (wybraneWystapienie.recurrence) usunBlok(wybraneWystapienie);
            else {
              setWybrany(null);
              planujUsuniecie(wybraneWystapienie, "all");
              // Blok, na który wróciłby fokus, zniknął: fokus na „Cofnij” w najnowszym toaście
              // (sonner montuje go po chwili, najnowszy ma data-index 0)
              window.setTimeout(() =>
                document
                  .querySelector<HTMLElement>(
                    '[data-sonner-toast][data-index="0"] [data-button]',
                  )
                  ?.focus(),
              );
            }
          }}
          onClose={() => setWybrany(null)}
        />
      )}
      {odnowienie && otwarteOdnowienie && (
        <RenewalPopover
          item={otwarteOdnowienie}
          anchor={odnowienie.anchor}
          today={today}
          // Tydzień i dzień: pod wpisem (makieta); miesiąc: obok wpisu, jak dymek bloku
          side={view === "miesiac" ? "right" : "bottom"}
          align={
            view === "miesiac" ? wyrownanie(otwarteOdnowienie.date) : "center"
          }
          onClose={() => setOdnowienie(null)}
          onHide={() => {
            setOdnowienie(null);
            void przelaczWarstwe("showRenewals", false);
            toast("Ukryto warstwę „Odnowienia”", {
              action: {
                label: "Cofnij",
                onClick: () => void przelaczWarstwe("showRenewals", true),
              },
            });
          }}
        />
      )}
      {otwarteOdnowienieTel && (
        // Telefon: podgląd odnowienia w dolnym arkuszu (CMRenewalSheet), nie w dymku przy wpisie
        <MRenewalSheet
          item={otwarteOdnowienieTel}
          today={today}
          onClose={() => setOdnowienieTel(null)}
        />
      )}
      {wybraneTel && (
        // Telefon: szczegóły bloku w dolnym arkuszu, nie w dymku przy bloku
        <MBlockDetail
          occurrence={wybraneTel}
          tasks={data.tasks}
          category={data.categories.find((k) => k.id === wybraneTel.categoryId)}
          clock={data.profile.clock}
          applyOptimistic={applyOptimistic}
          onEdit={() => edytuj(wybraneTel, true)}
          onDelete={() => usunBlok(wybraneTel, true)}
          onClose={() => setWybranyTel(null)}
        />
      )}
      {okno?.typ === "wpis" && okno.tel && (
        <MNewEntry
          date={okno.date}
          startMin={okno.startMin}
          clock={data.profile.clock}
          onBlock={() =>
            setOkno({
              typ: "blok",
              mode: "create",
              tel: true,
              initial: {
                title: "",
                categoryId: null,
                date: okno.date,
                startMin: okno.startMin,
                // Blok nie przechodzi przez północ
                durationMin: Math.min(warstwy.blockMin, 1440 - okno.startMin),
                recurrence: null,
                note: "",
                remind: true,
              },
            })
          }
          onClose={() => setOkno(null)}
        />
      )}
      {okno?.typ === "wpis" && !okno.tel && (
        <NewEntryPopover
          anchor={kotwicaWpisu}
          date={okno.date}
          startMin={okno.startMin}
          clock={data.profile.clock}
          align={wyrownanie(okno.date)}
          onBlock={() =>
            setOkno({
              typ: "blok",
              mode: "create",
              initial: {
                title: "",
                categoryId: null,
                date: okno.date,
                startMin: okno.startMin,
                // Blok nie przechodzi przez północ
                durationMin: Math.min(warstwy.blockMin, 1440 - okno.startMin),
                recurrence: null,
                note: "",
                remind: true,
              },
            })
          }
          onClose={() => setOkno(null)}
        />
      )}
      {okno?.typ === "blok" && okno.tel && (
        <MBlockSheet
          key={`${okno.initial.blockId ?? "nowy"}:${okno.initial.occurrenceDate ?? okno.initial.date}`}
          mode={okno.mode}
          initial={okno.initial}
          categories={data.categories}
          clock={data.profile.clock}
          weekStart={weekStart}
          today={today}
          tasks={data.tasks}
          applyOptimistic={applyOptimistic}
          onDone={zamknijOknoBloku}
          onScheduleDelete={planujUsuniecie}
        />
      )}
      {okno?.typ === "blok" && !okno.tel && (
        <BlockDialog
          mode={okno.mode}
          initial={okno.initial}
          categories={data.categories}
          clock={data.profile.clock}
          weekStart={weekStart}
          today={today}
          onCategoryCreated={dodajKategorie}
          onSaved={zamknijOknoBloku}
          onCancel={zamknijOknoBloku}
          // „Cofnij” w toaście: siatka od razu pobiera świeże dane
          onUndone={() => router.refresh()}
        />
      )}
      {okno?.typ === "kategoria" && okno.tel && (
        <MCategorySheet
          usedColors={data.categories.map((k) => k.color)}
          onSaved={(nowa) => {
            dodajKategorie(nowa);
            setOkno(null);
          }}
          onCancel={() => setOkno(null)}
        />
      )}
      {okno?.typ === "kategoria" && !okno.tel && (
        <NewCategoryDialog
          usedColors={data.categories.map((k) => k.color)}
          names={data.categories.map((k) => k.name)}
          onSaved={(nowa) => {
            dodajKategorie(nowa);
            setOkno(null);
          }}
          onCancel={() => setOkno(null)}
        />
      )}
      {okno?.typ === "przeciagniecie" && (
        <ScopeDialog
          intent="move"
          // Opis jak w makiecie: „„X” powtarza się co tydzień · nowa godzina: 11:00–13:30.”
          subtitle={`${[
            `„${okno.occurrence.title}” powtarza się ${okno.occurrence.recurrence ? repeatsText(okno.occurrence.recurrence) : "co tydzień"}`,
            okno.wynik.date !== okno.occurrence.date
              ? `nowy dzień: ${["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."][weekdayOf(okno.wynik.date) - 1]}`
              : null,
            `nowa godzina: ${formatClockTime(Math.floor(okno.wynik.startMin / 60), okno.wynik.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((okno.wynik.startMin + okno.wynik.durationMin) / 60), (okno.wynik.startMin + okno.wynik.durationMin) % 60, data.profile.clock)}`,
          ]
            .filter(Boolean)
            .join(" · ")}.`}
          date={okno.occurrence.key.slice(okno.occurrence.blockId.length + 1)}
          timeLabel={`${formatClockTime(Math.floor(okno.occurrence.startMin / 60), okno.occurrence.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((okno.occurrence.startMin + okno.occurrence.durationMin) / 60), (okno.occurrence.startMin + okno.occurrence.durationMin) % 60, data.profile.clock)}`}
          // Inny dzień: seria codzienna i dni robocze tylko „Tylko to”; inne serie „To i następne”
          // tylko na pierwszym wystąpieniu (zasady jak w planScopeChange)
          disableFollowing={
            okno.wynik.date === okno.occurrence.date
              ? undefined
              : okno.occurrence.recurrence?.freq === "daily" ||
                  okno.occurrence.recurrence?.freq === "weekdays"
                ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
                : !pierwszeWystapienie(okno.occurrence)
                  ? ZMIANA_DNIA_NIE_DLA_NASTEPNYCH
                  : undefined
          }
          disableAll={
            okno.wynik.date !== okno.occurrence.date &&
            (okno.occurrence.recurrence?.freq === "daily" ||
              okno.occurrence.recurrence?.freq === "weekdays")
              ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
              : undefined
          }
          onPick={(zakres) => {
            setOkno(null);
            zapiszPrzeciagniecie(okno.occurrence, zakres, okno.wynik);
          }}
          onCancel={() => {
            setOkno(null);
            setPodgladBloku(null);
          }}
        />
      )}
      {okno?.typ === "usun" && (
        <DeleteBlockDialog
          tel={okno.tel}
          occurrence={okno.occurrence}
          clock={data.profile.clock}
          onDeleted={() => setOkno(null)}
          onCancel={() => setOkno(null)}
          onSchedule={(zakres) => planujUsuniecie(okno.occurrence, zakres)}
        />
      )}
    </>
  );
}
