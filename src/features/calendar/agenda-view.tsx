"use client";

// Agenda (web, ?widok=agenda) wg CMCalendar.dc.html (view="agenda"): karta z listą dni, które mają wpisy.
// Dzień to wiersz siatki 120 px | reszta: z lewej nazwa dnia („Wtorek · dziś”) i data, z prawej wiersze
// z godziną, kropką kategorii, tytułem, postępem zadań i plakietką stanu. Odnowienia jako „cały dzień”.
import Link from "next/link";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/features/pages/fields";
import {
  SPORT_COLOR,
  sportItemHref,
  type SportItem,
} from "@/features/sport/model";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { DNI_PELNE, MIESIACE_DOP } from "./mobile/pl";
import type { Occurrence } from "./occurrences";
import { weekdayOf } from "./view-range";

// Kolor bloku bez kategorii — ten sam co w time-grid i month-grid
const KOLOR_BRAK = "#a3a3a3";
// Plakietki stanu z makiety (STS): zrobione i trwa zielone, zaplanowane szare, trening pomarańczowy, odnowienie fioletowe
const PLAKIETKA = {
  zielona: "bg-[#ecf5ee] text-[#2f5239]",
  szara: "bg-[#f4f4f5] text-[#52525b]",
  trening: "bg-[#fff1e8] text-[#9a3412]",
  odnowienie: "bg-[#f3effe] text-[#5b21b6]",
};
// .ag-i: wiersz na całą szerokość, zaokrąglony, jaśniejszy pod kursorem
const WIERSZ =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-2.5 py-[7px] text-left text-sm text-foreground no-underline outline-none hover:bg-[#fafafa] aria-expanded:bg-[#f4f4f5] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring";

export function AgendaView({
  days,
  occurrences,
  sport,
  renewals,
  categories,
  tasks,
  today,
  nowMinutes,
  clock,
  selectedKey,
  openRenewalKey,
  onBlockClick,
  onRenewalClick,
}: {
  // Dni agendy (14 od wybranej daty)
  days: IsoDate[];
  // Widoczne wystąpienia (bez ukrytych kategorii)
  occurrences: Occurrence[];
  sport: SportItem[];
  renewals: RenewalItem[];
  categories: CategoryRow[];
  tasks: TaskRow[];
  today: IsoDate;
  nowMinutes: number;
  clock: "24" | "12";
  // Wiersz z otwartym dymkiem
  selectedKey: string | null;
  openRenewalKey: string | null;
  onBlockClick: (key: string, anchor: HTMLElement) => void;
  onRenewalClick: (item: RenewalItem, anchor: HTMLElement) => void;
}) {
  const godzina = (min: number) =>
    formatClockTime(Math.floor(min / 60), min % 60, clock);
  const sekcje = days
    .map((dzien) => ({
      dzien,
      odnowienia: renewals.filter((r) => r.date === dzien),
      // Bloki i treningi dnia, godzina rosnąco
      wpisy: [
        ...occurrences.filter((o) => o.date === dzien).map((o) => ({ typ: "blok" as const, o, startMin: o.startMin })),
        ...sport.filter((i) => i.date === dzien).map((i) => ({ typ: "sport" as const, i, startMin: i.startMin })),
      ].sort((a, b) => a.startMin - b.startMin),
    }))
    .filter((s) => s.odnowienia.length > 0 || s.wpisy.length > 0);

  return (
    // Karta .cal.ag: ramka #ececef, promień 14 px, przewija się tylko wnętrze
    <div className="min-h-0 flex-1 overflow-y-auto rounded-[14px] border border-[#ececef] bg-card py-2 shadow-[0_1px_2px_rgba(16,24,40,.04)]">
      {sekcje.length === 0 && (
        <p className="m-0 px-5 py-10 text-center text-sm text-muted-foreground">
          Brak bloków w tych 14 dniach. Kliknij „Nowy blok”, żeby coś zaplanować.
        </p>
      )}
      {sekcje.map(({ dzien, odnowienia, wpisy }) => {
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
              <h3 className={`m-0 text-[13px] font-semibold ${dzis ? "text-[#2f5239]" : ""}`}>
                {`${DNI_PELNE[weekdayOf(dzien)]}${dzis ? " · dziś" : ""}`}
              </h3>
              <span className="text-xs text-[#52525b] tabular-nums">
                {`${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${r}`}
              </span>
            </div>
            <div>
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
                  <span className="w-24 flex-none text-[13px] text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#7c3aed]" />
                  <b className="min-w-0 flex-1 truncate font-medium">
                    {o.title + (o.amount !== null ? ` · ${formatMoney(o.amount)} zł` : "")}
                  </b>
                  <Badge className={`h-[22px] px-2 ${PLAKIETKA.odnowienie}`}>Odnowienie</Badge>
                </button>
              ))}
              {wpisy.map((wpis) => {
                if (wpis.typ === "sport") {
                  const i = wpis.i;
                  const godziny = `${godzina(i.startMin)}–${godzina(Math.min(i.startMin + i.durationMin, 1440))}`;
                  return (
                    <Link
                      key={i.key}
                      href={sportItemHref(i)}
                      aria-label={`${i.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny}, ${i.planned ? "Zaplanowane" : "Zrobione"}, trening`}
                      className={WIERSZ}
                    >
                      <span className="w-24 flex-none text-[13px] text-[#52525b] tabular-nums">{godziny}</span>
                      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: SPORT_COLOR }} />
                      <b className="min-w-0 flex-1 truncate font-medium">{i.title}</b>
                      <Badge className={`h-[22px] px-2 ${PLAKIETKA.trening}`}>Trening</Badge>
                    </Link>
                  );
                }
                const o = wpis.o;
                const kolor = categories.find((k) => k.id === o.categoryId)?.color ?? KOLOR_BRAK;
                const godziny = `${godzina(o.startMin)}–${godzina(Math.min(o.startMin + o.durationMin, 1440))}`;
                // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
                const postep = occurrenceProgress(tasks, o.blockId, o.key.slice(o.blockId.length + 1));
                const zrobiony = postep.total > 0 && postep.done === postep.total;
                const trwa = dzis && o.startMin <= nowMinutes && nowMinutes < o.startMin + o.durationMin;
                const stan = trwa ? "Trwa" : zrobiony ? "Zrobione" : "Zaplanowane";
                return (
                  <button
                    key={o.key}
                    type="button"
                    data-occurrence-key={o.key}
                    aria-expanded={selectedKey === o.key}
                    // Nazwa dostępna jak w miesiącu, z postępem zadań
                    aria-label={`${o.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny}, ${stan}${o.recurring ? ", cykliczny" : ""}${postep.total > 0 ? `, zadania ${postep.done}/${postep.total}` : ""}`}
                    onClick={(e) => onBlockClick(o.key, e.currentTarget)}
                    className={WIERSZ}
                  >
                    <span className="w-24 flex-none text-[13px] text-[#52525b] tabular-nums">{godziny}</span>
                    <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: kolor }} />
                    <b className="min-w-0 flex-1 truncate font-medium">{o.title}</b>
                    {postep.total > 0 && (
                      <span className="flex-none text-xs text-[#52525b] tabular-nums">{`${postep.done}/${postep.total}`}</span>
                    )}
                    <Badge className={`h-[22px] px-2 ${trwa || zrobiony ? PLAKIETKA.zielona : PLAKIETKA.szara}`}>{stan}</Badge>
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
