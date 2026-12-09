"use client";

// Ekran „Sport” na komputerze (CSport.dc.html): .topbar z akcjami, wiersz ‹ Dziś › z filtrem .seg,
// kalendarz miesiąca z „Σ tydz.”, legenda, kafelki z wykresem, karta rekordu i ostatnie treningi.
// Telefon: MSport (drzewo obok webu, przełącza je wyłącznie CSS 800 px) i arkusz biegu MRunNew.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { GymPlanDialog } from "./gym-plan-dialog";
import { createGymSession, skipTemplateOccurrence, type GymSessionInput } from "./actions";
import { RescheduleDialog } from "./reschedule-dialog";
import { restoreSession, skipSession, startSession } from "./session-actions";
import { SportAddMenu } from "./sport-add-menu";
import { SportWeb } from "./sport-web";
import { ActivityDialog } from "./activity-dialog";
import { SportEmpty } from "./sport-empty";
import { DeleteSessionDialog } from "./delete-session-dialog";
import { MRunNew } from "./mobile/m-run-new";
import { MSport } from "./mobile/m-sport";
import { MSportAdd } from "./mobile/m-sport-add";
import type { RunRequest } from "./item-popover";
import type { SportMonthData } from "./load-sport";
import { weekStats, type SportItem } from "./model";
import { weekStartOf } from "./overview-model";
import { dzienKropka } from "./sport-table-model";
import { BIEG, MonthCalendar, SILA } from "./month-calendar";
import { RunDialog } from "./run-dialog";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

export function SportView({
  data,
  selectedKey,
  newGym,
  runId = null,
  newRun = null,
  runItem = null,
  all,
}: {
  data: SportMonthData;
  // ?wybrany={klucz} (z kalendarza głównego) — dymek tego treningu otwarty od razu
  selectedKey: string | null;
  // ?nowy=silownia&data&godzina — pusty trening do utworzenia od razu (null w polu = dziś / teraz)
  newGym: { date: IsoDate | null; start: string | null } | null;
  // ?bieg={id} — okno biegu do edycji / uzupełnienia (bieg z wczytanego miesiąca albo `runItem`)
  runId?: string | null;
  // ?nowy=bieg&data&godzina — okno nowego biegu (null w polu = dziś / teraz)
  newRun?: { date: IsoDate | null; start: string | null } | null;
  // Bieg z `?bieg=` spoza wczytanych danych (wczytany po stronie serwera)
  runItem?: SportItem | null;
  // Wszystkie sesje (przegląd); bez nich przegląd liczy z danych miesiąca
  all?: SportItem[];
}) {
  const router = useRouter();
  const { profile, month, today } = data;

  const [wybrany, setWybrany] = useState<string | null>(selectedKey);
  const [dodaj, setDodaj] = useState<IsoDate | null>(null);
  const [doUsuniecia, setDoUsuniecia] = useState<SportItem | null>(null);

  // Nowe dane z serwera (Next 16 Activity trzyma trasę w pamięci — stan ustawiany w renderze):
  // `wybrany` w adresie otwiera swój dymek (także przy ponownym wejściu z kalendarza), a inny miesiąc zamyka dymki.
  const [daneDla, setDaneDla] = useState(data);
  if (daneDla !== data) {
    setDaneDla(data);
    if (selectedKey) {
      setWybrany(selectedKey);
      setDodaj(null);
    } else if (daneDla.month !== data.month) {
      setWybrany(null);
      setDodaj(null);
    }
  }
  // Trening usunięty (albo spoza danych) nie ma dymka
  if (wybrany !== null && !data.items.some((i) => i.key === wybrany)) {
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
    if (wybrany === selectedKey || wyczyszczonyKlucz.current === selectedKey)
      return;
    wyczyszczonyKlucz.current = selectedKey;
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }, [selectedKey, wybrany, month, router]);

  // Okno biegu wynika z adresu; zamknięcie czyści adres (miesiąc zostaje) i chowa okno od razu
  const kluczBiegu = runId
    ? `b|${runId}`
    : newRun
      ? `n|${newRun.date ?? ""}|${newRun.start ?? ""}`
      : null;
  const [zamknietyBieg, setZamknietyBieg] = useState<string | null>(null);
  if (zamknietyBieg !== null && kluczBiegu !== zamknietyBieg) {
    setZamknietyBieg(null);
  }
  const edytowanyBieg = runId
    ? (data.items.find((i) => i.kind === "run" && i.sessionId === runId) ??
      (runItem?.sessionId === runId ? runItem : null))
    : null;
  // Wariant okna (arkusz telefonu czy okno web) wybiera matchMedia — w efekcie, po hydratacji, osobno
  // dla każdego adresu okna; do tego czasu okno jest zamknięte. Montowany jest tylko jeden wariant.
  const [wariantBiegu, setWariantBiegu] = useState<{
    klucz: string;
    tel: boolean;
  } | null>(null);
  useEffect(() => {
    if (kluczBiegu === null) return;
    const tel =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 799px)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- wariant okna jest reakcją na adres i szerokość ekranu
    setWariantBiegu({ klucz: kluczBiegu, tel });
  }, [kluczBiegu]);
  const oknoBiegu =
    kluczBiegu !== null &&
    kluczBiegu !== zamknietyBieg &&
    wariantBiegu?.klucz === kluczBiegu &&
    (newRun !== null || edytowanyBieg !== null);
  const biegNaTelefonie = oknoBiegu && wariantBiegu.tel;
  // Data i godzina okna biegu (RunDialog i MRunNew): edycja — z biegu, nowy — z adresu albo dziś / teraz
  const dataBiegu = edytowanyBieg
    ? edytowanyBieg.date
    : (newRun?.date ?? today);
  const startBiegu = edytowanyBieg
    ? `${String(Math.floor(edytowanyBieg.startMin / 60)).padStart(2, "0")}:${String(edytowanyBieg.startMin % 60).padStart(2, "0")}`
    : (newRun?.start ?? godzinaTeraz());
  function zamknijBieg() {
    setZamknietyBieg(kluczBiegu);
    // Telefon nie ma strzałek miesiąca, więc wraca na bieżący
    router.replace(`/sport?miesiac=${biegNaTelefonie ? today.slice(0, 7) : month}`, { scroll: false });
  }

  const zaznacz = useCallback((klucz: string | null) => {
    setWybrany(klucz);
    setDodaj(null);
  }, []);
  const dodajWDniu = useCallback((dzien: IsoDate | null) => {
    setDodaj(dzien);
    setWybrany(null);
  }, []);

  // Godzina „teraz” w strefie profilu, w dół do 15 min (nowy trening z przycisku)
  function godzinaTeraz() {
    const teraz = minutesNow(profile.timezone);
    const min = teraz - (teraz % 15);
    return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  }

  // Okno biegu (Task 5) czyta stan z adresu: ?bieg={id} albo ?nowy=bieg&data&godzina
  function otworzBieg(req: RunRequest) {
    setWybrany(null);
    setDodaj(null);
    const adres =
      "sessionId" in req
        ? `/sport?miesiac=${month}&bieg=${req.sessionId}`
        : `/sport?miesiac=${month}&nowy=bieg&data=${req.date}&godzina=${req.start}`;
    router.push(adres, { scroll: false });
  }

  // Trening siłowy (pusty albo z szablonu) → ekran treningu. Akcja jest idempotentna dla szablonu i dnia;
  // blokada chroni pusty trening przed podwójnym kliknięciem.
  // Okno planowania siłowni: nowy plan albo nowy termin zaplanowanego treningu
  const [planSilowni, setPlanSilowni] = useState<{
    date: IsoDate;
    start: string;
    templateId: string | null;
    item: SportItem | null;
  } | null>(null);
  function planuj(date: IsoDate, templateId: string | null = null, item: SportItem | null = null) {
    const szablon = data.templates.find((t) => t.id === templateId);
    setWybrany(null);
    setDodaj(null);
    setPlanSilowni({ date, start: szablon ? szablon.start_time.slice(0, 5) : godzinaTeraz(), templateId, item });
  }

  const tworzy = useRef(false);
  async function rozpocznijSilownie(input: GymSessionInput) {
    if (tworzy.current) return;
    tworzy.current = true;
    try {
      const wynik = await createGymSession(input);
      if (wynik.ok && wynik.id) {
        router.push(`/sport/trening/${wynik.id}`);
      } else {
        toast.error(wynik.ok ? BLAD_ZAPISU : wynik.message);
      }
    } catch {
      toast.error(BLAD_ZAPISU);
    } finally {
      tworzy.current = false;
    }
  }

  // `?wybrany=` na telefonie (MSport przekazuje trening raz): bieg → arkusz biegu (?bieg=), trening siłowy →
  // jego ekran, wystąpienie szablonu → rozpoczęcie w jego dniu. Każdy wariant zastępuje adres, więc `wybrany`
  // znika z niego, a wstecz nie wraca do adresu, który otworzyłby trening znowu. Blokujemy też czyszczenie
  // adresu przez efekt webu (inaczej ścigałby się z tym przejściem).
  function otworzWybranyNaTelefonie(item: SportItem) {
    wyczyszczonyKlucz.current = item.key;
    setWybrany(null);
    if (item.kind === "other") {
      router.replace(`/sport?miesiac=${today.slice(0, 7)}`, { scroll: false });
      setAktywnosc(item);
    } else if (item.kind === "run" && item.sessionId) {
      router.replace(`/sport?miesiac=${month}&bieg=${item.sessionId}`, {
        scroll: false,
      });
    } else if (item.sessionId) {
      router.replace(`/sport/trening/${item.sessionId}`);
    } else {
      router.replace(`/sport?miesiac=${today.slice(0, 7)}`, { scroll: false });
      void rozpocznijSilownie({
        date: item.date,
        start: `${String(Math.floor(item.startMin / 60)).padStart(2, "0")}:${String(item.startMin % 60).padStart(2, "0")}`,
        templateId: item.templateId ?? undefined,
      });
    }
  }

  // ?nowy=silownia: tworzymy pusty trening raz i zastępujemy adres ekranem treningu
  // (wstecz nie wraca do adresu, który tworzyłby kolejny trening). Ref zeruje się, gdy parametry
  // znikną z adresu — Next 16 Activity trzyma ekran w pamięci, a ten sam slot z kalendarza ma zadziałać znowu.
  const nowyData = newGym ? (newGym.date ?? today) : null;
  const nowyStart = newGym ? (newGym.start ?? "") : null;
  const obsluzonyNowy = useRef<string | null>(null);
  useEffect(() => {
    if (nowyData === null || nowyStart === null) {
      obsluzonyNowy.current = null;
      return;
    }
    const klucz = `${nowyData}|${nowyStart}`;
    if (obsluzonyNowy.current === klucz) return;
    obsluzonyNowy.current = klucz;
    let start = nowyStart;
    if (start === "") {
      const teraz = minutesNow(profile.timezone);
      const min = teraz - (teraz % 15);
      start = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    }
    void (async () => {
      let wynik;
      try {
        wynik = await createGymSession({ date: nowyData, start });
      } catch {
        wynik = null;
      }
      if (wynik?.ok && wynik.id) {
        router.replace(`/sport/trening/${wynik.id}`);
      } else {
        toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
        router.replace(`/sport?miesiac=${month}`);
      }
    })();
  }, [nowyData, nowyStart, profile.timezone, month, router]);

  // Arkusz „Dodaj aktywność” na telefonie: dzień, dla którego dodajemy; null = zamknięty
  const [dodawanie, setDodawanie] = useState<IsoDate | null>(null);

  // Okno innej aktywności: undefined = zamknięte, null = nowa (w dniu z kalendarza albo dziś)
  const [dzienAktywnosci, setDzienAktywnosci] = useState<IsoDate | null>(null);
  const [aktywnosc, setAktywnosc] = useState<SportItem | null | undefined>(undefined);
  const godzinaAktywnosci = (i: SportItem | null | undefined) =>
    i ? `${String(Math.floor(i.startMin / 60)).padStart(2, "0")}:${String(i.startMin % 60).padStart(2, "0")}` : null;

  // Przegląd: wszystkie sesje plus wystąpienia szablonów (te nie mają jeszcze sesji)
  const wszystkie = [
    ...(all ?? [...new Map([...data.items, ...data.recent].map((i) => [i.key, i])).values()].filter((i) => i.sessionId !== null)),
    ...data.items.filter((i) => i.sessionId === null),
  ];
  // ?wybrany= prowadzi do dymka w kalendarzu
  // Kafelki okna biegu: bieżący tydzień i średnie tempo ze zrobionych biegów
  const tydzienOd = weekStartOf(today, profile.weekStart);
  const staty = weekStats(wszystkie, tydzienOd);
  const zrobioneBiegi = wszystkie.filter((i) => i.kind === "run" && !i.planned && i.distanceKm && i.durationS);
  const sumaKm = zrobioneBiegi.reduce((a, i) => a + (i.distanceKm ?? 0), 0);
  const sredniaTempo = sumaKm > 0 ? zrobioneBiegi.reduce((a, i) => a + (i.durationS ?? 0), 0) / sumaKm : null;
  const [tryb, setTryb] = useState<"list" | "calendar">(selectedKey ? "calendar" : "list");
  const [doZmianyTerminu, setDoZmianyTerminu] = useState<SportItem | null>(null);

  // Nowe konto: nic nie zapisane i żadnego szablonu w planie
  const pusto = wszystkie.length === 0 && data.templates.length === 0;

  const godzinaZMinut = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  function otworzZPrzegladu(item: SportItem) {
    const start = `${String(Math.floor(item.startMin / 60)).padStart(2, "0")}:${String(item.startMin % 60).padStart(2, "0")}`;
    if (item.kind === "other") setAktywnosc(item);
    else if (item.kind === "run" && item.sessionId) otworzBieg({ sessionId: item.sessionId });
    else if (item.sessionId) router.push(`/sport/trening/${item.sessionId}`);
    else void rozpocznijSilownie({ date: item.date, start, templateId: item.templateId ?? undefined });
  }

  // „Rozpocznij”: siłownia otwiera dziennik, bieg i inny sport dostają status „W toku”
  async function rozpocznij(item: SportItem) {
    if (item.sessionId === null) {
      void rozpocznijSilownie({ date: item.date, start: godzinaZMinut(item.startMin), templateId: item.templateId ?? undefined });
      return;
    }
    const wynik = await startSession(item.sessionId).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
      return;
    }
    if (item.kind === "gym") router.push(`/sport/trening/${item.sessionId}`);
    else {
      toast.success(`Rozpoczęto „${item.title}”`);
      router.refresh();
    }
  }

  // „Pomiń”: sesja dostaje skipped_at, wystąpienie szablonu trafia do template_skips.
  // Web: toast z dniem i „Cofnij” (restoreSession przywraca plan); telefon bez zmian.
  async function pomin(item: SportItem, cofnij = false) {
    const wynik = await (item.sessionId !== null
      ? skipSession(item.sessionId)
      : skipTemplateOccurrence(item.templateId ?? "", item.date)
    ).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
      return;
    }
    if (!cofnij) {
      toast.success(`Pominięto „${item.title}”`);
      return;
    }
    toast.success(`Pominięto „${item.title}” · ${dzienKropka(item.date)}`, {
      id: `pominiecie-${item.key}`,
      action: {
        label: "Cofnij",
        onClick: () => {
          void restoreSession({ sessionId: item.sessionId, templateId: item.templateId, date: item.date })
            .catch(() => null)
            .then((w) => {
              if (w?.ok) router.refresh();
              else toast.error(w && !w.ok ? w.message : BLAD_ZAPISU);
            });
        },
      },
    });
  }

  // „Zmień termin”: siłownia ma własne okno, bieg i inny sport — krótkie okno terminu
  function zmienTermin(item: SportItem) {
    if (item.kind === "gym") planuj(item.date, item.templateId, item);
    else setDoZmianyTerminu(item);
  }

  // Sąsiednie miesiące dla ‹ ›
  const [rok, mies] = month.split("-").map(Number);
  const poprzedni =
    mies === 1
      ? `${rok - 1}-12`
      : `${rok}-${String(mies - 1).padStart(2, "0")}`;
  const nastepny =
    mies === 12
      ? `${rok + 1}-01`
      : `${rok}-${String(mies + 1).padStart(2, "0")}`;

  return (
    <>
      <div
        data-testid="m-sport"
        className="flex min-w-0 flex-col min-[800px]:hidden"
      >
        <MSport
          data={data}
          items={wszystkie}
          selectedKey={selectedKey}
          onAdd={(dzien) => setDodawanie(dzien ?? today)}
          onOpen={otworzZPrzegladu}
          onStart={(i) => void rozpocznij(i)}
          onSkip={(i) => void pomin(i)}
          onDelete={setDoUsuniecia}
          onReschedule={zmienTermin}
          onSelected={otworzWybranyNaTelefonie}
          onStartEmpty={() => void rozpocznijSilownie({ date: today, start: godzinaTeraz() })}
          onNewRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
          onNewActivity={() => {
            setDzienAktywnosci(null);
            setAktywnosc(null);
          }}
        />
      </div>
      <SportWeb
        items={wszystkie}
        dane={{ exercises: data.exercises, setsHistory: data.setsHistory, templates: data.templates, profile }}
        today={today}
        mode={tryb}
        onMode={(m) => {
          if (m === tryb) return;
          setTryb(m);
          setWybrany(null);
          setDodaj(null);
        }}
        addMenu={(klasa) => (
          <SportAddMenu
            triggerClassName={klasa}
            templates={data.templates}
            onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
            onEmptyGym={() => planuj(today)}
            onTemplate={(id) => planuj(today, id)}
            onActivity={() => setAktywnosc(null)}
            onPlan={() => planuj(today)}
          />
        )}
        // Trwający bieg → okno biegu w trybie uzupełnienia (do zadania 6: obecny RunDialog); reszta jak „Otwórz”
        onResult={(i) => (i.kind === "run" && i.sessionId ? otworzBieg({ sessionId: i.sessionId }) : otworzZPrzegladu(i))}
        onOpen={otworzZPrzegladu}
        onStart={(i) => void rozpocznij(i)}
        onSkip={(i) => void pomin(i, true)}
        onReschedule={zmienTermin}
        onDelete={setDoUsuniecia}
        empty={
          pusto ? (
            <SportEmpty
              onGym={() => void rozpocznijSilownie({ date: today, start: godzinaTeraz() })}
              onRun={() => otworzBieg({ date: today, start: godzinaTeraz() })}
              onActivity={() => setAktywnosc(null)}
            />
          ) : null
        }
        onOpenRecord={(r) => {
          const i = wszystkie.find((x) => x.key === r.itemKey);
          if (i) otworzZPrzegladu(i);
        }}
        calendar={(widoczne) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex">
                  <Button asChild icon className="rounded-r-none focus-visible:z-10">
                    <Link href={`/sport?miesiac=${poprzedni}`} aria-label="Poprzedni">
                      <ChevronLeft size={16} aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild className="-ml-px rounded-none focus-visible:z-10">
                    <Link href={`/sport?miesiac=${today.slice(0, 7)}`}>Dziś</Link>
                  </Button>
                  <Button asChild icon className="-ml-px rounded-l-none focus-visible:z-10">
                    <Link href={`/sport?miesiac=${nastepny}`} aria-label="Następny">
                      <ChevronRight size={16} aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
                <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{`${MIESIACE[mies - 1]} ${rok}`}</span>
              </div>
            </div>

            <MonthCalendar
              data={data}
              items={widoczne.filter((i) => data.items.some((x) => x.key === i.key))}
              selectedKey={wybrany}
              onOpenActivity={(item, dzien) => {
                setWybrany(null);
                setDodaj(null);
                setDzienAktywnosci(dzien);
                setAktywnosc(item);
              }}
              addDate={dodaj}
              onSelect={zaznacz}
              onAddDay={dodajWDniu}
              onOpenRun={otworzBieg}
              onStartGym={(input) => void rozpocznijSilownie(input)}
              onPlanGym={(date, templateId) => planuj(date, templateId)}
              onReschedule={zmienTermin}
              onDelete={setDoUsuniecia}
              suspended={doUsuniecia !== null}
            />

            {/* Legenda z makiety: kropki 8 px w kolorach danych (te same stałe co chipy kalendarza) */}
            <div className="-mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: BIEG }} />
                Bieg
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: SILA }} />
                Siłownia
              </span>
              {[...new Map(data.items.filter((i) => i.kind === "other").map((i) => [i.title, i.color])).entries()].map(([nazwa, kolor]) => (
                <span key={nazwa} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: kolor }} />
                  {nazwa}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="box-border h-2.5 w-3 rounded-[3px] border border-dashed border-muted-foreground" />
                Zaplanowany, bez danych
              </span>
            </div>
          </>
        )}
      />

      {dodawanie !== null && (
        <MSportAdd
          templates={data.templates}
          onClose={() => setDodawanie(null)}
          onRun={() => {
            setDodawanie(null);
            otworzBieg({ date: dodawanie, start: godzinaTeraz() });
          }}
          // Dziś trening startuje od razu (MNSportAdd → MNGym); inny dzień z kalendarza idzie do planu
          onGym={(templateId) => {
            setDodawanie(null);
            if (dodawanie === today) void rozpocznijSilownie({ date: today, start: godzinaTeraz(), templateId: templateId ?? undefined });
            else planuj(dodawanie, templateId);
          }}
          onPlan={() => {
            setDodawanie(null);
            planuj(dodawanie);
          }}
          onActivity={() => {
            setDodawanie(null);
            setDzienAktywnosci(dodawanie);
            setAktywnosc(null);
          }}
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
          onStartNow={(input) => void rozpocznijSilownie(input)}
          onDelete={setDoUsuniecia}
        />
      )}
      {oknoBiegu && !biegNaTelefonie && (
        <RunDialog
          key={kluczBiegu}
          item={edytowanyBieg}
          date={dataBiegu}
          start={startBiegu}
          profile={profile}
          week={{ from: tydzienOd, km: staty.km, goal: profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null }}
          avgPaceS={sredniaTempo}
          onClose={zamknijBieg}
        />
      )}
      {biegNaTelefonie && (
        <MRunNew
          key={kluczBiegu}
          item={edytowanyBieg}
          date={dataBiegu}
          start={startBiegu}
          today={today}
          profile={profile}
          week={{ from: tydzienOd, km: staty.km, goal: profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null }}
          onClose={zamknijBieg}
        />
      )}

      {aktywnosc !== undefined && (
        <ActivityDialog
          key={aktywnosc?.key ?? "nowa"}
          item={aktywnosc}
          date={aktywnosc?.date ?? dzienAktywnosci ?? today}
          start={godzinaAktywnosci(aktywnosc) ?? godzinaTeraz()}
          profile={profile}
          kinds={data.activityKinds ?? []}
          recent={[...new Set(data.recent.filter((i) => i.kind === "other").map((i) => i.title))].slice(0, 3)}
          onDelete={(item) => {
            setAktywnosc(undefined);
            setDoUsuniecia(item);
          }}
          onClose={() => {
            setAktywnosc(undefined);
            setDzienAktywnosci(null);
          }}
        />
      )}

      {doZmianyTerminu && (
        <RescheduleDialog
          item={doZmianyTerminu}
          today={today}
          clock={profile.clock}
          weekStart={profile.weekStart}
          onClose={() => setDoZmianyTerminu(null)}
        />
      )}

      {doUsuniecia && (
        <DeleteSessionDialog
          item={doUsuniecia}
          clock={profile.clock}
          onCancel={() => setDoUsuniecia(null)}
          onDeleted={() => {
            setDoUsuniecia(null);
            setWybrany(null);
          }}
        />
      )}
    </>
  );
}
