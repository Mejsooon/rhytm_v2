"use client";

// Plan dni wyjazdu (CMTrip, panel 03): oś z dniami, wiersze punktów i lotów oraz dodawanie punktu w dniu.
import { Fragment, useEffect, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import Link from "next/link";
import { Bed, Calendar, CarFront, ChevronDown, Footprints, Landmark, Pencil, Plane, Plus, Route, TrainFront, Utensils, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { parseAmount } from "@/features/money/model";
import { NAGLOWEK, PANEL } from "@/features/projects/portfolio-side";
import { FERR } from "@/features/sport/sport-dialog";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { calendarCount, DAY_COLORS, dayPoints, dayRoute, dayText, kmText, legText, parseTime, placeKey, pointNumbers, timeText, tripBudget, tripDays, tripZl, TRAVEL_NAME, type PlanRow, type PointKind, type RouteLeg, type TripPage } from "./model";
import { TRAVELS, type Travel } from "./routes";
import { useRowFocus } from "./use-row-focus";
import type { useTripSave } from "./use-trip-save";

export const KIND_ICON: Record<PointKind, LucideIcon> = { air: Plane, bed: Bed, see: Landmark, food: Utensils, transit: TrainFront };
const TRAVEL_ICON: Record<Travel, LucideIcon> = { walk: Footprints, car: CarFront, straight: Route };
export const SUFIKS = "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[11.5px] text-muted-foreground not-italic";
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];

// Pola tekstowe punktu, wspólne dla dodawania w dniu i okna edycji
export type PointDraft = { title: string; start: string; end: string; cost: string };
export const EMPTY_DRAFT: PointDraft = { title: "", start: "", end: "", cost: "" };
export type PointCheck =
  | { ok: true; title: string; startMin: number | null; endMin: number | null; cost: number }
  | { ok: false; field: keyof PointDraft; message: string };
// Północ na końcu dnia („24:00”) może wejść z przeciągnięcia w Kalendarzu
const koniec = (t: string) => (/^24([:.,\s]?00)?$/.test(t.trim()) ? 1440 : parseTime(t));
export function checkPoint(d: PointDraft): PointCheck {
  const blad = (field: keyof PointDraft, message: string): PointCheck => ({ ok: false, field, message });
  const title = d.title.trim();
  const startMin = parseTime(d.start);
  const endMin = koniec(d.end);
  const cost = d.cost.trim() ? parseAmount(d.cost) : 0;
  if (startMin === undefined) return blad("start", "Godzina 00:00–23:59, np. 930 albo 9:30.");
  if (endMin === undefined || (endMin !== null && (startMin === null || endMin <= startMin))) return blad("end", "„Do” musi być po godzinie startu, np. 11:30.");
  if (!title) return blad("title", "Wpisz, co planujesz.");
  if (cost === null || cost < 0) return blad("cost", "Koszt w złotych, np. 80 albo 12,50.");
  return { ok: true, title, startMin, endMin, cost };
}

// „3 punkty · lot”; lot z rezerwacji nie jest punktem planu
export function rowsText(rows: PlanRow[]): string {
  const punkty = rows.filter((r) => r.point).length;
  const loty = rows.length - punkty;
  return [punkty && plPlural(punkty, "punkt", "punkty", "punktów"), loty && (loty === 1 ? "lot" : plPlural(loty, "lot", "loty", "lotów"))].filter(Boolean).join(" · ");
}

const IKONA = "grid size-6 place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus";
const KAL =
  "grid size-6 place-items-center rounded-[4px] border border-black/10 bg-white p-0 text-muted-foreground outline-none hover:border-[#3f7350] hover:text-[#3f7350] focus-visible:shadow-focus aria-checked:border-[#3f7350] aria-checked:bg-[#3f7350] aria-checked:text-white";

// Otwarte dodawanie: dzień i wpisane pola. Zmiana dnia przenosi je, a po nieudanym zapisie wracają
export type Adding = { day: number; draft: PointDraft };

export function DayPlan({
  page,
  save,
  selected,
  hovered,
  onSelect,
  onHover,
  adding,
  onAdding,
  onPoint,
  onBooking,
}: {
  page: TripPage;
  save: ReturnType<typeof useTripSave>;
  // klucze miejsc z placeKey
  selected: string | null;
  hovered: string | null;
  onSelect: (key: string, day: number) => void;
  onHover: (key: string | null) => void;
  adding: Adding | null;
  onAdding: Dispatch<SetStateAction<Adding | null>>;
  // place: od razu na wyborze miejsca
  onPoint: (pointId: string, place?: boolean) => void;
  onBooking: (bookingId: string) => void;
}) {
  const { data, currency, clock, timezone } = page;
  const { trip } = data;
  const dni = tripDays(trip);
  const bloki = calendarCount(data, page);

  const fokusPoUsunieciu = useRowFocus();
  const otworz = (day: number) => onAdding((a) => ({ day, draft: a?.draft ?? EMPTY_DRAFT }));
  // Czy w chwili odpowiedzi serwera jest otwarty jakiś formularz
  const otwarty = useRef(false);
  useEffect(() => {
    otwarty.current = adding !== null && adding.day <= dni.length;
  });

  // Po zamknięciu dodawania fokus wraca do przycisku dnia
  function zamknij(day: number) {
    onAdding(null);
    setTimeout(() => document.getElementById(`dodaj-${day}`)?.focus({ preventScroll: true }));
  }
  function dodaj(day: number, draft: PointDraft, p: Extract<PointCheck, { ok: true }>) {
    const { title, startMin, endMin, cost } = p;
    const id = crypto.randomUUID();
    zamknij(day);
    onSelect(id, day);
    void save
      .savePoint(
        { id, day, startMin, endMin, title, cost, inCalendar: false, place: "", address: "", at: null, kind: "see", atStay: false },
        `Dodano „${title}” do dnia ${day}${cost ? ` · +${tripZl(cost, currency)} do budżetu` : ""}`,
      )
      .then((ok) => {
        if (ok) return;
        if (!otwarty.current) return onAdding({ day, draft });
        // Nowego formularza nie kasujemy, więc nieudany punkt zostaje w komunikacie
        const { start, end, cost } = draft;
        toast.error(`Nie zapisano punktu: Dzień ${day} · ${[[start, end].filter(Boolean).join("–"), title, cost && `${cost} ${currency}`].filter(Boolean).join(" · ")}`, { duration: 20000 });
      });
  }
  function kalendarz(r: PlanRow, date: string) {
    if (r.flight) return toast(r.flight.inCalendar ? "Ten lot jest w Kalendarzu z rezerwacji. Wyłączysz go tam." : "Tego lotu nie ma w Kalendarzu. Włączysz go w rezerwacji.");
    const p = r.point!;
    const kiedy = `${date.slice(8)}.${date.slice(5, 7)} ${timeText(r.startMin!, clock)}–${timeText(r.endMin!, clock)}`;
    void save.setPointCalendar(
      p.id,
      !p.inCalendar,
      p.inCalendar ? `Usunięto z Kalendarza: ${p.title} · ${kiedy}` : trip.inCalendar ? `W Kalendarzu: ${p.title} · ${kiedy}` : "Zapisano, ale ten wyjazd nie trafia do Kalendarza. Włączysz w oknie Edytuj wyjazd.",
    );
  }

  return (
    <section id="tp-plan" aria-labelledby="pd-t" className={cn(PANEL, "min-w-0 [animation-delay:120ms]")}>
      <div className={NAGLOWEK}>
        <span id="pd-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Plan dni</b>
          {` · ${plPlural(dni.length, "dzień", "dni", "dni")}`}
        </span>
        <span className="kk inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="size-2.5 rounded-[2px] bg-[#3f7350]" />w Kalendarzu
        </span>
      </div>

      <div className="flex flex-col pt-2 pb-3">
        {dni.map(({ day, date }, i) => {
          const wiersze = dayPoints(data, day, timezone);
          const numery = pointNumbers(data, day);
          const suma = wiersze.reduce((a, r) => a + (r.point?.cost ?? 0), 0);
          const { km, legs } = dayRoute(data, day);
          const otwarte = adding?.day === day;
          return (
            <div key={day} role="group" aria-label={`Dzień ${day}, ${dayText(date)}`} className="relative pr-6 pb-1.5 pl-[60px]" style={{ "--c": dayColor(day) } as CSSProperties}>
              {/* Oś dni */}
              {dni.length > 1 && <i aria-hidden="true" className={cn("absolute left-[35px] w-px bg-black/10", i === 0 ? "top-[22px] bottom-0" : i === dni.length - 1 ? "top-0 h-[22px]" : "inset-y-0")} />}
              <div className="flex h-11 items-center gap-2.5 whitespace-nowrap">
                <span aria-hidden="true" className="absolute top-[11px] left-6 grid size-[22px] place-items-center rounded-[4px] bg-[var(--c)] font-mono text-[11px] font-semibold text-white shadow-[0_0_0_3px_#fff]">
                  {day}
                </span>
                <b className="text-sm font-semibold">{`Dzień ${day}`}</b>
                <span className="font-mono text-xs text-muted-foreground">{dayText(date)}</span>
                <span className="ml-auto truncate font-mono text-[11.5px] text-muted-foreground">
                  {wiersze.length ? [rowsText(wiersze), suma ? tripZl(suma, currency) : "bez kosztów", km && `≈ ${kmText(km)}`].filter(Boolean).join(" · ") : "pusty"}
                </span>
                {wiersze.length > 0 && (
                  <Button id={`dodaj-${day}`} variant="ghost" aria-label={`Dodaj punkt: Dzień ${day}`} className="h-7 gap-1.5 px-2 text-[12.5px] has-[>svg]:px-2" onClick={() => otworz(day)}>
                    <Plus aria-hidden="true" className="size-[13px]" />
                    punkt
                  </Button>
                )}
              </div>

              {wiersze.map((r) => {
                const { point: p, flight: lot } = r;
                const klucz = p && placeKey(trip, p);
                const nocleg = klucz === "bed";
                const Ikona = lot ? Plane : nocleg ? Bed : KIND_ICON[p!.kind];
                const zaznaczony = klucz !== null && klucz === selected;
                const wKalendarzu = lot ? lot.inCalendar && trip.inCalendar : p!.inCalendar;
                const opisKal = lot ? (wKalendarzu ? "W Kalendarzu z rezerwacji lotu" : "Lot poza Kalendarzem") : `${wKalendarzu ? "W Kalendarzu: " : "Dodaj do Kalendarza: "}${r.title}`;
                const odcinek = p && legs.find((l) => l.pointId === p.id);
                return (
                  <Fragment key={r.key}>
                  {odcinek && <Leg leg={odcinek} title={r.title} wide={clock === "12"} onTravel={(travel) => void save.setTravel([p.id], travel, `${TRAVEL_NAME[travel]} do: ${r.title}`)} />}
                  <div
                    // Klik w dowolne miejsce wiersza zaznacza punkt; z klawiatury robi to przycisk z nazwą
                    onClick={klucz === null ? undefined : () => onSelect(klucz, day)}
                    onMouseEnter={klucz === null ? undefined : () => onHover(klucz)}
                    onMouseLeave={klucz === null ? undefined : () => onHover(null)}
                    className={cn(
                      "grid h-[42px] items-center gap-2.5 rounded-[6px] pr-1.5 pl-2.5 transition-colors hover:bg-[#fafaf8]",
                      clock === "12" ? "grid-cols-[66px_20px_minmax(0,1fr)_minmax(64px,auto)_24px_24px_24px]" : "grid-cols-[44px_20px_minmax(0,1fr)_minmax(64px,auto)_24px_24px_24px]",
                      klucz !== null && "cursor-pointer",
                      klucz !== null && (zaznaczony || klucz === hovered) && "bg-[#f3f6f8] shadow-[inset_3px_0_0_var(--c)] hover:bg-[#f3f6f8]",
                    )}
                  >
                    <span className="font-mono text-[12.5px] leading-4 whitespace-nowrap">
                      {r.startMin === null ? "—" : timeText(r.startMin, clock)}
                      {!r.guessedEnd && r.endMin !== null && (
                        <small className="block text-[11px] leading-3 text-muted-foreground">{`–${timeText(r.endMin, clock)}`}</small>
                      )}
                    </span>
                    <span className={cn("grid size-5 place-items-center rounded-[4px] font-mono text-[11px] leading-none font-semibold text-white", nocleg ? "bg-[#18181b]" : "bg-[var(--c)]")}>
                      {lot ? <Plane aria-hidden="true" className="size-3" /> : nocleg ? <Bed aria-hidden="true" className="size-3" strokeWidth={2.2} /> : numery.get(p!.id)}
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <Ikona aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
                      {p ? (
                        <button type="button" title={r.title} aria-pressed={zaznaczony} className="min-w-0 cursor-pointer truncate rounded-[3px] border-0 bg-transparent p-0 text-left font-medium outline-none focus-visible:shadow-focus">
                          {r.title}
                        </button>
                      ) : (
                        <b title={r.title} className="max-w-full min-w-0 shrink-0 truncate font-medium">
                          {r.title}
                        </b>
                      )}
                      {lot ? (
                        <small className="min-w-10 shrink-[10] truncate text-xs text-muted-foreground">{[lot.number, `${lot.from.city} → ${lot.to.city}`, lot.endDate > lot.date && "ląduje następnego dnia"].filter(Boolean).join(" · ")}</small>
                      ) : nocleg || p!.at ? (
                        <small className="min-w-10 shrink-[10] truncate text-xs text-muted-foreground">{nocleg ? trip.stay || "Nocleg" : p!.place}</small>
                      ) : (
                        <>
                          <small className="flex-none text-xs text-muted-foreground">bez adresu</small>
                          <button
                            type="button"
                            aria-label={`Dodaj miejsce: ${r.title}`}
                            className="cursor-pointer rounded-[3px] border-0 bg-transparent p-0 text-[12.5px] font-medium whitespace-nowrap text-[#2f5239] outline-none hover:underline focus-visible:shadow-focus"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPoint(p!.id, true);
                            }}
                          >
                            Dodaj miejsce
                          </button>
                        </>
                      )}
                    </span>
                    <span className="text-right font-mono text-[12.5px] whitespace-nowrap">{p?.cost ? tripZl(p.cost, currency) : ""}</span>
                    {r.startMin === null ? (
                      <span />
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wKalendarzu}
                        aria-label={opisKal}
                        title={opisKal}
                        className={cn(KAL, "cursor-pointer")}
                        onClick={(e) => {
                          e.stopPropagation();
                          kalendarz(r, date);
                        }}
                      >
                        <Calendar aria-hidden="true" className="size-3" strokeWidth={2.2} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={lot ? `Edytuj rezerwację: ${r.title}` : `Edytuj: ${r.title}`}
                      title="Edytuj"
                      className={cn(IKONA, "cursor-pointer hover:text-[#18181b]")}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (lot) onBooking(lot.bookingId);
                        else onPoint(p!.id);
                      }}
                    >
                      <Pencil aria-hidden="true" className="size-[13px]" />
                    </button>
                    {p && (
                      <button
                        type="button"
                        data-usun={day}
                        aria-label={`Usuń: ${r.title}`}
                        title="Usuń"
                        className={cn(IKONA, "cursor-pointer hover:text-[#b42318]")}
                        onClick={(e) => {
                          e.stopPropagation();
                          fokusPoUsunieciu(e.currentTarget, `#tp-plan [data-usun="${day}"]`, `dodaj-${day}`);
                          void save.deletePoint(p.id, `Usunięto „${p.title}”`);
                        }}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                      </button>
                    )}
                  </div>
                  </Fragment>
                );
              })}

              {!wiersze.length && !otwarte && (
                <div className="flex h-12 items-center justify-between gap-3 rounded-[6px] border border-dashed border-black/[.14] pr-2 pl-3.5 text-[13px] text-muted-foreground">
                  <span className="truncate">Pusty dzień · nic jeszcze nie zaplanowane</span>
                  <Button
                    id={`dodaj-${day}`}
                    variant="outline"
                    aria-label={`Dodaj plan dnia: Dzień ${day}`}
                    className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-[13px] text-[#18181b] hover:bg-[#f6f6f6] has-[>svg]:px-3"
                    onClick={() => otworz(day)}
                  >
                    <Plus aria-hidden="true" className="size-[13px]" />
                    Dodaj plan dnia
                  </Button>
                </div>
              )}
              {otwarte && <AddPoint day={day} draft={adding.draft} onDraft={(draft) => onAdding({ day, draft })} currency={currency} bed={trip.stayAt !== null} onAdd={(p) => dodaj(day, adding.draft, p)} onCancel={() => zamknij(day)} />}
            </div>
          );
        })}
      </div>

      <p className="m-0 flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
        <span>
          plan <b className="font-medium text-[#18181b]">{tripZl(tripBudget(data).plan, currency)}</b>
          {` · ${plPlural(bloki, "blok", "bloki", "bloków")} w Kalendarzu`}
        </span>
        <Link
          href={`/kalendarz?widok=tydzien&data=${trip.start}`}
          className="rounded-sm font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
        >
          Kalendarz →
        </Link>
      </p>
    </section>
  );
}

// Odcinek do punktu: jak, ile minut i kilometrów; klik zmienia sposób
function Leg({ leg, title, wide, onTravel }: { leg: RouteLeg; title: string; wide: boolean; onTravel: (t: Travel) => void }) {
  const Ikona = TRAVEL_ICON[leg.travel];
  return (
    <div className={cn("flex h-6 items-center", wide ? "pl-[81px]" : "pl-[59px]")}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Dojazd do: ${title}. ${legText(leg)}. Zmień sposób`}
          className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[4px] border-0 bg-transparent px-1.5 font-mono text-[11px] text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
        >
          <Ikona aria-hidden="true" className="size-3 flex-none" />
          {legText(leg)}
          <ChevronDown aria-hidden="true" className="size-3 flex-none" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-auto">
          <DropdownMenuRadioGroup value={leg.travel} onValueChange={(v) => onTravel(v as Travel)}>
            {TRAVELS.map((t) => (
              <DropdownMenuRadioItem key={t} value={t}>
                {TRAVEL_NAME[t]}
                {t === "straight" && <span className="text-muted-foreground">pociąg, metro, prom</span>}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function AddPoint({ day, draft, onDraft, currency, bed, onAdd, onCancel }: { day: number; draft: PointDraft; onDraft: (d: PointDraft) => void; currency: string; bed: boolean; onAdd: (p: Extract<PointCheck, { ok: true }>) => void; onCancel: () => void }) {
  const [blad, setBlad] = useState<Extract<PointCheck, { ok: false }> | null>(null);
  const forma = useRef<HTMLDivElement>(null);
  useEffect(() => {
    forma.current?.scrollIntoView({ block: "nearest" });
    forma.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  function zapisz() {
    const w = checkPoint(draft);
    if (w.ok) onAdd(w);
    else {
      setBlad(w);
      document.getElementById(`dp-${w.field}`)?.focus();
    }
  }
  const pole = (k: keyof PointDraft, label: string) => ({
    id: `dp-${k}`,
    "aria-label": `Dzień ${day}: ${label}`,
    "aria-invalid": blad?.field === k,
    "aria-describedby": blad?.field === k ? "dp-blad" : undefined,
    value: draft[k],
    onChange: (e: { target: { value: string } }) => onDraft({ ...draft, [k]: e.target.value }),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        zapisz();
      } else if (e.key === "Escape") onCancel();
    },
  });
  const POLE = "h-8 rounded-[6px] border-black/10 px-2.5 text-[13.5px]";
  return (
    <div ref={forma} className="scroll-my-20">
      <div className="mt-1.5 grid grid-cols-[72px_72px_minmax(0,1fr)_96px_auto_auto] items-center gap-2">
        <Input {...pole("start", "godzina")} inputMode="numeric" placeholder="09:30" autoComplete="off" className={cn(POLE, "font-mono")} />
        <Input {...pole("end", "do godziny")} inputMode="numeric" placeholder="do" autoComplete="off" className={cn(POLE, "font-mono")} />
        <Input {...pole("title", "nowy punkt planu")} placeholder="Co i gdzie, np. Oceanarium" maxLength={120} autoComplete="off" className={POLE} />
        <span className="relative">
          <Input {...pole("cost", `koszt w ${currency}`)} inputMode="decimal" placeholder="0" autoComplete="off" className={cn(POLE, "pr-8")} />
          <i className={SUFIKS}>{currency}</i>
        </span>
        <Button className="h-[30px] px-2.5 text-[13px] shadow-none" onClick={zapisz}>
          Dodaj
        </Button>
        <Button variant="ghost" className="h-[30px] px-2.5 text-[13px]" onClick={onCancel}>
          Anuluj
        </Button>
      </div>
      {blad && (
        <p id="dp-blad" role="alert" className={cn(FERR, "mt-1.5")}>
          {blad.message}
        </p>
      )}
      <span className="mt-1.5 mb-1 block font-mono text-[11px] leading-4 text-muted-foreground">{`930 → 09:30 · bez „do” blok w Kalendarzu trwa godzinę${bed ? " · punkt bez adresu stanie przy noclegu" : ""}`}</span>
    </div>
  );
}
