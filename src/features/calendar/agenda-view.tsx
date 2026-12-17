"use client";

// Agenda (web, ?widok=agenda) wg CMCalendar.dc.html (view="agenda"): karta z 7 dniami widocznego tygodnia.
// Dzień to wiersz siatki 120 px | reszta: z lewej nazwa dnia („Wtorek · dziś”) i data, z prawej wiersze
// z godziną, kropką kategorii, tytułem, postępem zadań i plakietką stanu. Odnowienia i daty ze Stron jako „cały dzień”.
import Link from "next/link";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/features/pages/fields";
import {
  SPORT_COLOR,
  SPORT_STATUS_LABEL,
  sportItemHref,
  sportStatus,
  type SportItem,
} from "@/features/sport/model";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import type { TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import { DNI_PELNE, MIESIACE_DOP } from "./pl";
import type { Occurrence } from "./occurrences";
import { KOLOR_WYJAZDU, type SkippedItem, type TripBlock } from "./trip-model";
import { weekdayOf } from "./view-range";

// Kolor bloku bez kategorii — ten sam co w time-grid i month-grid
const KOLOR_BRAK = "#a3a3a3";
// Plakietki stanu z makiety (STS): zrobione i trwa zielone, zaplanowane szare, trening pomarańczowy, odnowienie szare
const PLAKIETKA = {
  zielona: "bg-[#ecf5ee] text-[#2f5239]",
  czesciowa: "bg-[#fbf3e2] text-[#8a6a1f]",
  czerwona: "bg-[#fdecec] text-[#b42318]",
  zolta: "bg-[#fdf4d7] text-[#7a5a06]",
  szara: "bg-[#f4f4f5] text-[#52525b]",
  trening: "bg-[#fff1e8] text-[#9a3412]",
  odnowienie: "bg-[#f4f4f5] text-[#3f3f46]",
  wyjazd: "bg-[#e7f1f4] text-[#155e75]",
  pominiety: "bg-[#f4f4f5] text-muted-foreground",
};
const STAN: Record<OccStatus, { nazwa: string; klasa: string }> = {
  done: { nazwa: "Zrobione", klasa: PLAKIETKA.zielona },
  partial: { nazwa: "Częściowo", klasa: PLAKIETKA.czesciowa },
  missed: { nazwa: "Niezrobione", klasa: PLAKIETKA.czerwona },
  pending: { nazwa: "Do potwierdzenia", klasa: PLAKIETKA.zolta },
  running: { nazwa: "Trwa", klasa: PLAKIETKA.zielona },
  planned: { nazwa: "Zaplanowane", klasa: PLAKIETKA.szara },
};
// .ag-i: wiersz na całą szerokość, zaokrąglony, jaśniejszy pod kursorem
const WIERSZ =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-2.5 py-[7px] text-left text-sm text-foreground no-underline outline-none hover:bg-[#fafafa] aria-expanded:bg-[#f4f4f5] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring";

export function AgendaView({
  days,
  occurrences,
  sport,
  renewals,
  terms = [],
  categories,
  tasks,
  statuses,
  today,
  nowMinutes,
  clock,
  currency = "zł",
  selectedKey,
  openRenewalKey,
  onBlockClick,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
}: {
  // Dni agendy (7 dni widocznego tygodnia)
  days: IsoDate[];
  // Widoczne wystąpienia (bez ukrytych kategorii)
  occurrences: Occurrence[];
  sport: SportItem[];
  renewals: RenewalItem[];
  // Terminy kursów z Nauki (zawsze widoczne, przed odnowieniami)
  terms?: TermItem[];
  categories: CategoryRow[];
  tasks: TaskRow[];
  // Status wystąpienia po kluczu (z buildTodayBlocks)
  statuses: Map<string, TodayBlock>;
  today: IsoDate;
  // Minuty od północy dziś: od nich zależy status dzisiejszych treningów
  nowMinutes: number;
  clock: "24" | "12";
  // Symbol waluty z profilu przy kwotach odnowień
  currency?: string;
  // Wiersz z otwartym dymkiem
  selectedKey: string | null;
  openRenewalKey: string | null;
  onBlockClick: (key: string, anchor: HTMLElement) => void;
  onRenewalClick: (item: RenewalItem, anchor: HTMLElement) => void;
  onTermClick?: (item: TermItem, anchor: HTMLElement) => void;
  // Daty ze Stron: między terminami a odnowieniami; otwarta ma ten sam klucz co odnowienie
  pageDates?: PageDate[];
  onPageDateClick?: (item: PageDate, anchor: HTMLElement) => void;
  // Klik w trening otwiera jego dymek (rodzic); bez tego wiersz jest zwykłym linkiem na /sport
  openSportKey?: string | null;
  onSportClick?: (item: SportItem, e: React.MouseEvent) => void;
  // Wyjazdy: wiersz „cały dzień” w każdym dniu, „Zapłać”, wpisy z godziną i odsłonięte pominięte zajęcia
  tripBars?: TripEvent[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (item: { key: string }, anchor: HTMLElement) => void;
}) {
  const godzina = (min: number) =>
    formatClockTime(Math.floor(min / 60), min % 60, clock);
  const sekcje = days
    .map((dzien) => ({
      dzien,
      // Klucz paska z dniem: jeden wyjazd ma tu kilka wierszy, a otwarty jest jeden
      wyjazdy: [
        ...tripBars.filter((e) => e.date <= dzien && e.endDate >= dzien).map((e) => ({ key: `${e.key}|${dzien}`, title: e.title, stan: "Wyjazd" })),
        ...tripDues.filter((e) => e.date === dzien).map((e) => ({ key: e.key, title: e.title, stan: "Płatność" })),
      ],
      terminy: terms.filter((t) => t.date === dzien),
      daty: pageDates.filter((p) => p.date === dzien),
      odnowienia: renewals.filter((r) => r.date === dzien),
      // Bloki i treningi dnia, godzina rosnąco
      wpisy: [
        ...occurrences.filter((o) => o.date === dzien).map((o) => ({ typ: "blok" as const, o, startMin: o.startMin })),
        ...sport.filter((i) => i.date === dzien).map((i) => ({ typ: "sport" as const, i, startMin: i.startMin })),
        ...[...tripBlocks, ...skipped].filter((w) => w.date === dzien).map((w) => ({ typ: "wyjazd" as const, w, startMin: w.startMin })),
      ].sort((a, b) => a.startMin - b.startMin),
    }));
  const pusty = sekcje.every((s) => s.wyjazdy.length === 0 && s.terminy.length === 0 && s.daty.length === 0 && s.odnowienia.length === 0 && s.wpisy.length === 0);

  return (
    // Karta .cal.ag: ramka czarna 7%, promień 12 px, przewija się tylko wnętrze
    <div className="min-h-0 flex-1 overflow-y-auto rounded-[12px] border border-black/[.07] bg-card py-2 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
      {pusty && (
        <p className="m-0 px-5 py-10 text-center text-sm text-muted-foreground">
          Brak bloków w tym tygodniu. Kliknij „Dodaj blok”, żeby coś zaplanować.
        </p>
      )}
      {sekcje.map(({ dzien, wyjazdy, terminy, daty, odnowienia, wpisy }) => {
        const [r, m, d] = dzien.split("-").map(Number);
        const dzis = dzien === today;
        const dataSlownie = `${d} ${MIESIACE_DOP[m - 1]}`;
        return (
          <section
            key={dzien}
            data-testid={`agenda-${dzien}`}
            aria-current={dzis ? "date" : undefined}
            className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 border-b border-[#f4f4f5] px-5 py-3 last:border-b-0"
          >
            <div>
              <h3 className={`m-0 font-mono text-[11px] font-medium tracking-[.07em] uppercase ${dzis ? "text-[#2f5239]" : "text-muted-foreground"}`}>
                {`${DNI_PELNE[weekdayOf(dzien)]}${dzis ? " · dziś" : ""}`}
              </h3>
              <span className="text-xs text-[#52525b] tabular-nums">
                {`${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${r}`}
              </span>
            </div>
            <div>
              {wyjazdy.map((w) => (
                <button
                  key={w.key}
                  type="button"
                  data-trip-key={w.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === w.key}
                  onClick={(e) => onTripClick?.(w, e.currentTarget)}
                  className={WIERSZ}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: KOLOR_WYJAZDU }} />
                  <b className="min-w-0 flex-1 truncate font-medium">{w.title}</b>
                  <Badge className={`h-[22px] px-2 ${PLAKIETKA.wyjazd}`}>{w.stan}</Badge>
                </button>
              ))}
              {terminy.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  data-term-key={t.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === t.key}
                  onClick={(e) => onTermClick?.(t, e.currentTarget)}
                  className={WIERSZ}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">
                    {t.startMin === null ? "cały dzień" : godzina(t.startMin)}
                  </span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#7a5a06]" />
                  <b className={`min-w-0 flex-1 truncate font-medium ${t.done ? "line-through" : ""}`}>{t.name}</b>
                  <Badge className="h-[22px] bg-[#fdf6dc] px-2 text-[#7a5a06]">Termin kursu</Badge>
                </button>
              ))}
              {daty.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  data-page-key={p.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === p.key}
                  onClick={(e) => onPageDateClick?.(p, e.currentTarget)}
                  className={WIERSZ}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#2643a8]" />
                  <b className="min-w-0 flex-1 truncate font-medium">{p.title}</b>
                  <Badge className="h-[22px] bg-[#eef2fd] px-2 text-[#2643a8]">Data ze Stron</Badge>
                </button>
              ))}
              {odnowienia.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  data-renewal-key={o.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === o.key}
                  onClick={(e) => onRenewalClick(o, e.currentTarget)}
                  className={WIERSZ}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#71717a]" />
                  <b className="min-w-0 flex-1 truncate font-medium">
                    {o.title + (o.amount !== null ? ` · ${formatMoney(o.amount)} ${currency}` : "")}
                  </b>
                  <Badge className={`h-[22px] px-2 ${PLAKIETKA.odnowienie}`}>Odnowienie</Badge>
                </button>
              ))}
              {wpisy.map((wpis) => {
                if (wpis.typ === "wyjazd") {
                  const w = wpis.w;
                  const pominiety = "training" in w;
                  const godziny = pominiety ? `${godzina(w.startMin)}–${godzina(w.endMin)}` : w.time;
                  return (
                    <button
                      key={w.key}
                      type="button"
                      data-trip-key={w.key}
                      aria-haspopup="dialog"
                      aria-expanded={openRenewalKey === w.key}
                      aria-label={`${w.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny}, ${pominiety ? "Pominięty" : "Wyjazd"}`}
                      onClick={(e) => onTripClick?.(w, e.currentTarget)}
                      className={WIERSZ}
                    >
                      <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{godziny}</span>
                      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: pominiety ? (w.color ?? KOLOR_BRAK) : KOLOR_WYJAZDU }} />
                      <b className={`min-w-0 flex-1 truncate font-medium${pominiety ? " line-through" : ""}`}>{w.title}</b>
                      <Badge className={`h-[22px] px-2 ${pominiety ? PLAKIETKA.pominiety : PLAKIETKA.wyjazd}`}>{pominiety ? "Pominięty" : "Wyjazd"}</Badge>
                    </button>
                  );
                }
                if (wpis.typ === "sport") {
                  const i = wpis.i;
                  const statusTreningu = sportStatus(i, { today, nowMin: nowMinutes });
                  const godziny = `${godzina(i.startMin)}–${godzina(Math.min(i.startMin + i.durationMin, 1440))}`;
                  return (
                    <Link
                      key={i.key}
                      href={sportItemHref(i)}
                      data-sport-key={i.key}
                      aria-haspopup="dialog"
                      aria-expanded={openSportKey === i.key}
                      onClick={(e) => onSportClick?.(i, e)}
                      aria-label={`${i.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny}, ${SPORT_STATUS_LABEL[statusTreningu]}, trening`}
                      className={WIERSZ}
                    >
                      <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{godziny}</span>
                      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: SPORT_COLOR }} />
                      <b className="min-w-0 flex-1 truncate font-medium">{i.title}</b>
                      {statusTreningu === "missed" ? (
                        <Badge className={`h-[22px] px-2 ${PLAKIETKA.czerwona}`}>Niezrobione</Badge>
                      ) : (
                        <Badge className={`h-[22px] px-2 ${PLAKIETKA.trening}`}>Trening</Badge>
                      )}
                    </Link>
                  );
                }
                const o = wpis.o;
                const kolor = categories.find((k) => k.id === o.categoryId)?.color ?? KOLOR_BRAK;
                const godziny = `${godzina(o.startMin)}–${godzina(Math.min(o.startMin + o.durationMin, 1440))}`;
                // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
                const postep = occurrenceProgress(tasks, o.blockId, o.key.slice(o.blockId.length + 1));
                const blok = statuses.get(o.key);
                const stan = STAN[blok?.status ?? "planned"];
                // Wyświetlany postęp liczy zadania i nawyki bloku
                const zrobione = postep.done + (blok?.habitsDone ?? 0);
                const wszystkie = postep.total + (blok?.habitsTotal ?? 0);
                return (
                  <button
                    key={o.key}
                    type="button"
                    data-occurrence-key={o.key}
                    aria-expanded={selectedKey === o.key}
                    // Nazwa dostępna jak w miesiącu, z postępem zadań i nawyków
                    aria-label={`${o.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny}, ${stan.nazwa}${o.recurring ? ", cykliczny" : ""}${wszystkie > 0 ? `, ${blok?.habitsTotal ? "zadania i nawyki" : "zadania"} ${zrobione}/${wszystkie}` : ""}`}
                    onClick={(e) => onBlockClick(o.key, e.currentTarget)}
                    className={WIERSZ}
                  >
                    <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{godziny}</span>
                    <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: kolor }} />
                    <b className="min-w-0 flex-1 truncate font-medium">{o.title}</b>
                    {wszystkie > 0 && (
                      <span className="flex-none text-xs text-[#52525b] tabular-nums">{`${zrobione}/${wszystkie}`}</span>
                    )}
                    <Badge className={`h-[22px] px-2 ${stan.klasa}`}>{stan.nazwa}</Badge>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
