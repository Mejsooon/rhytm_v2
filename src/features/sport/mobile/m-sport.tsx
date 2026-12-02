"use client";

// Ekran „Sport” na telefonie wg MNSport / MNSportEmpty / MNSportPole: nagłówek z liczbami miesiąca, kalendarz i „+”,
// czipy z licznikami, „Następny trening”, „Cel tygodnia”, rekordy miesiąca, listy „Zaplanowane” i bieżącego miesiąca.
// Wariant „Twój sport”: jeden włączony sport (nie bieg i nie siłownia) — tylko jego treningi, bez celu i rekordów.
// `?wybrany=` z kalendarza głównego: poniżej 800 px trening jest przekazywany raz do onSelected.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, CalendarDays, ChevronRight, Play, Plus } from "lucide-react";

import { Button } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import { formatKm, plPlural, type SportItem } from "../model";
import { sportRecords, weekStartOf, type Rekord } from "../overview-model";
import { monthTotals, nextTraining, ownSport, phoneSubline, sportStatus, weekGoalProgress } from "../sport-table-model";
import { MSportCalendar } from "./m-sport-calendar";
import { dlugosc, dzienKr, Litera, MSportRow, REKORD } from "./m-sport-list";
import { godzina } from "./m-sport-row";

type Filtr = "all" | "run" | "gym" | "other" | "plan" | "records";

const ETYKIETA_REKORDU = { run: "bieg", gym: "siła", other: "sport" } as const;
const SKROT_MIESIACA = (d: IsoDate) => MIESIACE[Number(d.slice(5, 7)) - 1].slice(0, 3);

// „16–22 lis”, a na przełomie miesiąca „30 lis–6 gru”
function tydzienTekst(od: IsoDate) {
  const doDnia = addDays(od, 6);
  const dzien = (d: IsoDate) => Number(d.slice(8, 10));
  return SKROT_MIESIACA(od) === SKROT_MIESIACA(doDnia)
    ? `${dzien(od)}–${dzien(doDnia)} ${SKROT_MIESIACA(od)}`
    : `${dzien(od)} ${SKROT_MIESIACA(od)}–${dzien(doDnia)} ${SKROT_MIESIACA(doDnia)}`;
}

const WIERSZ_PUSTY =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-black/[.06] bg-transparent px-3.5 py-3 text-left text-foreground outline-none last:border-b-0 focus-visible:shadow-focus-inset";

export function MSport({
  data,
  items,
  selectedKey = null,
  onAdd,
  onOpen,
  onStart,
  onSkip,
  onDelete,
  onReschedule,
  onSelected,
  onStartEmpty,
  onNewRun,
  onNewActivity,
}: {
  data: SportMonthData;
  // Wszystkie sesje i zaplanowane wystąpienia szablonów
  items: SportItem[];
  // ?wybrany={klucz} z kalendarza głównego
  selectedKey?: string | null;
  // „+”: dzień z kalendarza albo null (dziś)
  onAdd: (date: IsoDate | null) => void;
  // Edycja, uzupełnienie albo otwarcie treningu
  onOpen: (item: SportItem) => void;
  onStart: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onDelete: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
  onSelected: (item: SportItem) => void;
  // Wiersze pustego stanu
  onStartEmpty: () => void;
  onNewRun: () => void;
  onNewActivity: () => void;
}) {
  const { today, profile } = data;
  const [kalendarz, setKalendarz] = useState(false);
  const [filtr, setFiltr] = useState<Filtr>("all");
  // Wiersz z odsłoniętymi akcjami
  const [akcje, setAkcje] = useState<string | null>(null);

  // `?wybrany=` obsłużony raz; ref zeruje się, gdy klucz zniknie z adresu (Next 16 Activity trzyma
  // ekran w pamięci, więc ten sam klucz przy kolejnym wejściu z kalendarza ma zadziałać znowu).
  const obsluzonyKlucz = useRef<string | null>(null);
  useEffect(() => {
    if (selectedKey === null) {
      obsluzonyKlucz.current = null;
      return;
    }
    if (obsluzonyKlucz.current === selectedKey) return;
    const telefon = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches;
    if (!telefon) return;
    const item = items.find((i) => i.key === selectedKey);
    // Klucza spoza danych nie ma czym otworzyć — adres czyści SportView
    if (!item) return;
    obsluzonyKlucz.current = selectedKey;
    onSelected(item);
  }, [selectedKey, items, onSelected]);

  const naglowek = (tytul: string, podtytul: string) => (
    <header className="flex items-start gap-2 px-4 pt-2 pb-3">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 text-[32px] leading-tight font-bold tracking-[-0.02em]">{tytul}</h1>
        <p className="m-0 mt-0.5 truncate text-[15px] text-muted-foreground tabular-nums">{podtytul}</p>
      </div>
      <Button variant="ghost" icon aria-label="Kalendarz treningów" className="mt-1 size-11" onClick={() => setKalendarz(true)}>
        <CalendarDays size={21} aria-hidden="true" />
      </Button>
      <Button variant="primary" icon aria-label="Dodaj trening" className="mt-1 size-11 rounded-xl" onClick={() => onAdd(null)}>
        <Plus size={22} aria-hidden="true" />
      </Button>
    </header>
  );

  // Nowe konto: nic nie zapisane i żadnego szablonu w planie
  if (items.length === 0 && data.templates.length === 0 && !kalendarz) {
    return (
      <div className="flex flex-col">
        {naglowek("Sport", "Jeszcze bez treningów")}
        <div className="flex flex-col items-center gap-2.5 px-5 pt-[30px] pb-9 text-center">
          <span aria-hidden="true" className="grid size-[72px] place-items-center rounded-[22px] bg-[#f1f6f2] text-[#3f7350]">
            <Activity size={32} />
          </span>
          <h2 className="m-0 text-lg font-semibold">Pierwszy trening?</h2>
          <p className="m-0 max-w-[270px] text-sm text-muted-foreground">Dodaj bieg, siłownię albo inny sport. Cel tygodnia ustawisz od razu.</p>
        </div>
        <div className="mx-4 overflow-hidden rounded-2xl border border-border bg-white">
          {(
            [
              ["B", "#fef6e0", "#92400e", "Bieg", "Dystans, czas, tempo", onNewRun],
              ["S", "#f4f4f5", "#3f3f46", "Siłownia", "Pusty trening albo szablon", onStartEmpty],
              ["I", "#fef3c7", "#713f12", "Inny sport", "Tenis, rower, joga, pole dance…", onNewActivity],
            ] as const
          ).map(([litera, tlo, tekst, nazwa, opis, akcja]) => (
            <button key={nazwa} type="button" className={WIERSZ_PUSTY} onClick={akcja}>
              <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-lg text-sm font-semibold" style={{ background: tlo, color: tekst }}>
                {litera}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block font-medium">{nazwa}</b>
                <span className="text-[13px] text-muted-foreground">{opis}</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" className="text-[#a1a1aa]" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  // „Twój sport”: tylko treningi tego sportu
  const wlasny = ownSport(profile.tracked);
  const baza = wlasny === null ? items : items.filter((i) => i.kind === "other" && i.title.trim().toLowerCase() === wlasny);

  if (kalendarz) {
    return <MSportCalendar data={data} items={baza} onOpen={onOpen} onAdd={onAdd} onBack={() => setKalendarz(false)} />;
  }

  const tydzienOd = weekStartOf(today, profile.weekStart);
  const tydzienDo = addDays(tydzienOd, 6);
  const miesiac = today.slice(0, 7);
  const nazwaMiesiaca = MIESIACE[Number(miesiac.slice(5, 7)) - 1];

  const rekordy = sportRecords(baza, data);
  const rekordowe = new Set(rekordy.flatMap((r) => (r.itemKey ? [r.itemKey] : [])));
  const rekordyMiesiaca = rekordy.filter((r) => r.date.slice(0, 7) === miesiac).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);

  const pasuje = (i: SportItem, f: Filtr) =>
    f === "all" ? true : f === "plan" ? sportStatus(i, today) === "planned" : f === "records" ? rekordowe.has(i.key) : i.kind === f;
  const widoczne = baza.filter((i) => pasuje(i, filtr));
  const nadchodzace = widoczne
    .filter((i) => sportStatus(i, today) === "planned")
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  const minione = widoczne
    .filter((i) => sportStatus(i, today) !== "planned" && i.date.slice(0, 7) === miesiac)
    .sort((a, b) => (a.date !== b.date ? (a.date > b.date ? -1 : 1) : b.startMin - a.startMin));

  const czipy: { id: Filtr; nazwa: string }[] =
    wlasny !== null
      ? [{ id: "all", nazwa: `${wlasny.charAt(0).toUpperCase()}${wlasny.slice(1)}` }]
      : [
          { id: "all", nazwa: "Wszystkie" },
          { id: "run", nazwa: "Bieg" },
          { id: "gym", nazwa: "Siłownia" },
          { id: "other", nazwa: "Inny sport" },
          { id: "plan", nazwa: "Zaplanowane" },
        ];

  const nastepny = nextTraining(baza, today);
  let metaNastepnego = "";
  if (nastepny) {
    let rodzaj = dlugosc(nastepny.durationMin);
    if (nastepny.kind === "gym") {
      const szablon = data.templates.find((t) => t.id === nastepny.templateId);
      const serie = data.setsHistory.find((x) => x.sessionId === nastepny.sessionId)?.sets.length ?? szablon?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0;
      rodzaj = serie > 0 ? `Siłownia, ${plPlural(serie, "seria", "serie", "serii")}` : "Siłownia";
    } else if (nastepny.kind === "run" && nastepny.distanceKm !== null) rodzaj = `${formatKm(nastepny.distanceKm)} km`;
    metaNastepnego = `${nastepny.date === today ? "dziś" : dzienKr(nastepny.date)} · ${godzina(nastepny.startMin)} · ${rodzaj}`;
  }

  const cele = wlasny === null ? weekGoalProgress(items, profile, tydzienOd) : [];
  const sumy = monthTotals(baza, today);
  const godziny = Math.round(sumy.durationS / 360) / 10;
  const naglowekMiesiaca =
    wlasny === null
      ? `${formatKm(sumy.km)} km · ${plPlural(sumy.done, "trening", "treningi", "treningów")}`
      : `${plPlural(sumy.done, "sesja", "sesje", "sesji")} · ${godziny.toLocaleString("pl-PL")} h`;
  const sesjeTygodnia = baza.filter((i) => i.date >= tydzienOd && i.date <= tydzienDo && sportStatus(i, today) !== "skipped").length;

  function otworzRekord(r: Rekord) {
    const item = items.find((i) => i.key === r.itemKey);
    if (item) onOpen(item);
  }

  const wiersze = (lista: SportItem[]) =>
    lista.map((i) => (
      <MSportRow
        key={i.key}
        item={i}
        data={data}
        record={rekordowe.has(i.key)}
        open={akcje === i.key}
        onToggle={(o) => setAkcje(o ? i.key : null)}
        onOpen={onOpen}
        onReschedule={(x) => {
          setAkcje(null);
          onReschedule(x);
        }}
        onSkip={(x) => {
          setAkcje(null);
          onSkip(x);
        }}
        onDelete={(x) => {
          setAkcje(null);
          onDelete(x);
        }}
      />
    ));

  return (
    <div className="flex flex-col">
      {wlasny === null
        ? naglowek("Sport", phoneSubline(items, today))
        : naglowek(czipy[0].nazwa, `Twój sport · ${plPlural(sesjeTygodnia, "sesja", "sesje", "sesji")} w tym tyg.`)}

      <div role="group" aria-label="Rodzaj treningu" className="flex gap-2 overflow-x-auto px-4 pb-4">
        {czipy.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filtr === c.id}
            onClick={() => setFiltr(c.id)}
            className={cn(
              "inline-flex h-11 flex-none cursor-pointer items-center gap-2 rounded-full border px-4 text-[15px] font-medium outline-none focus-visible:shadow-focus",
              filtr === c.id ? "border-[#18181b] bg-[#18181b] text-white" : "border-border bg-white text-foreground",
            )}
          >
            {c.nazwa}
            <span className={cn("tabular-nums", filtr === c.id ? "text-white/60" : "text-muted-foreground")}>{baza.filter((i) => pasuje(i, c.id)).length}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        {nastepny && (
          <section aria-label="Następny trening" className="flex flex-col gap-3 rounded-2xl bg-[#18181b] p-4 text-white">
            <span className="text-xs font-semibold tracking-[.05em] text-[#a1a1aa] uppercase">Następny trening</span>
            <div className="flex items-center gap-3">
              <Litera item={nastepny} />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-lg font-semibold">{nastepny.title}</b>
                <span className="text-[13px] text-[#a1a1aa] tabular-nums">{metaNastepnego}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onStart(nastepny)}
              className="flex h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border-0 bg-[#fde68a] text-base font-semibold text-[#422006] outline-none focus-visible:shadow-focus"
            >
              <Play size={16} aria-hidden="true" />
              Rozpocznij
            </button>
            <div className="-mt-1 flex gap-2">
              {(
                [
                  ["Zmień termin", onReschedule],
                  ["Pomiń", onSkip],
                ] as const
              ).map(([nazwa, akcja]) => (
                <button
                  key={nazwa}
                  type="button"
                  onClick={() => akcja(nastepny)}
                  className="h-11 flex-1 cursor-pointer rounded-xl border-0 bg-white/[.12] text-[15px] font-semibold text-white outline-none focus-visible:shadow-focus"
                >
                  {nazwa}
                </button>
              ))}
            </div>
          </section>
        )}

        {cele.length > 0 && (
          <section aria-label="Cel tygodnia" className="flex flex-col gap-3 rounded-2xl border border-border bg-white p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="m-0 text-[17px] font-semibold">Cel tygodnia</h2>
              <span className="text-xs text-muted-foreground tabular-nums">{tydzienTekst(tydzienOd)}</span>
            </div>
            {cele.map((g) => {
              const nazwa = g.label === "Kilometry" ? "Bieg" : g.label;
              const procent = Math.min(100, (g.done / g.goal) * 100);
              return (
                <div key={g.label} className="flex flex-col gap-[5px]">
                  <span className="flex justify-between text-sm">
                    <span>{nazwa}</span>
                    <b className="font-semibold tabular-nums">{`${String(g.done).replace(".", ",")} / ${g.goal}${g.label === "Kilometry" ? " km" : ""}`}</b>
                  </span>
                  <span role="progressbar" aria-label={nazwa} aria-valuenow={g.done} aria-valuemin={0} aria-valuemax={g.goal} className="block h-1.5 overflow-hidden rounded-full bg-subtle">
                    <i className="block h-full rounded-full not-italic" style={{ width: `${procent}%`, background: procent >= 100 ? "#3f7350" : "#6b9a78" }} />
                  </span>
                  <span className="text-xs text-muted-foreground">{g.remainingText}</span>
                </div>
              );
            })}
          </section>
        )}

        {wlasny === null && rekordyMiesiaca.length > 0 && (
          <section aria-label={`Rekordy ${MIESIACE_DOP[Number(miesiac.slice(5, 7)) - 1]}`} className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="m-0 text-[17px] font-semibold">{`Rekordy ${MIESIACE_DOP[Number(miesiac.slice(5, 7)) - 1]}`}</h2>
              <button
                type="button"
                onClick={() => setFiltr("records")}
                className="min-h-11 cursor-pointer border-0 bg-transparent px-1 text-sm font-medium text-[#3f7350] outline-none focus-visible:shadow-focus"
              >
                Wszystkie
              </button>
            </div>
            <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4">
              {rekordyMiesiaca.map((r) => {
                const tresc = (
                  <>
                    <span className={REKORD}>{ETYKIETA_REKORDU[r.kind]}</span>
                    <b className="font-semibold">{`${r.label} · ${r.value}`}</b>
                    <span className="text-xs text-muted-foreground tabular-nums">{dzienKr(r.date)}</span>
                  </>
                );
                const klasa =
                  "flex w-[200px] flex-none cursor-pointer flex-col items-start gap-1.5 rounded-2xl border border-border bg-white px-3.5 py-3 text-left text-sm text-foreground no-underline outline-none focus-visible:shadow-focus";
                // Rekord siłowy prowadzi do ćwiczenia, pozostałe do treningu, w którym padł
                return r.kind === "gym" ? (
                  <Link key={r.key} href={`/sport/cwiczenia/${r.key}`} className={klasa}>
                    {tresc}
                  </Link>
                ) : (
                  <button key={r.key} type="button" onClick={() => otworzRekord(r)} className={klasa}>
                    {tresc}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {nadchodzace.length > 0 && (
          <section aria-label="Zaplanowane" className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between px-0.5 pt-1">
              <h2 className="m-0 text-[17px] font-semibold">Zaplanowane</h2>
              <span className="text-xs text-muted-foreground">przesuń w lewo lub ⋯</span>
            </div>
            <div className="overflow-hidden rounded-2xl border border-border bg-white">{wiersze(nadchodzace)}</div>
          </section>
        )}

        {minione.length > 0 && (
          <section aria-label={`${nazwaMiesiaca.charAt(0).toUpperCase()}${nazwaMiesiaca.slice(1)}`} className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between px-0.5 pt-1">
              <h2 className="m-0 text-[17px] font-semibold">{`${nazwaMiesiaca.charAt(0).toUpperCase()}${nazwaMiesiaca.slice(1)}`}</h2>
              <span className="text-xs text-muted-foreground tabular-nums">{naglowekMiesiaca}</span>
            </div>
            <div className="overflow-hidden rounded-2xl border border-border bg-white">{wiersze(minione)}</div>
          </section>
        )}

        {nadchodzace.length === 0 && minione.length === 0 && (
          <p className="m-0 py-6 text-center text-sm text-muted-foreground">Brak treningów w tym widoku.</p>
        )}
      </div>
    </div>
  );
}
