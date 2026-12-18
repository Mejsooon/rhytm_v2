"use client";

import { useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { LABEL } from "@/features/learn/genres-dialog";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, INPUT, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { createTrip, lookupCity, undoCreateTrip } from "./actions";
import { cityCode } from "./airports";
import type { FoundCity } from "./geo";
import { KeepPicker } from "./keep-picker";
import { amountText } from "./list-model";
import { distanceKm, HOME, MAX_NIGHTS, nights, rangeText, skipPreview, timeText, TRIP_COLORS, tripMode, tripMoney, whenText, type TravelData } from "./model";
import { templateItems, TEMPLATES, type Template } from "./packing";
import { TILE } from "./trips-table";

const TEMPLATE_OPTIONS = [...(Object.keys(TEMPLATES) as Template[]).map((t) => ({ value: t as string, label: TEMPLATES[t].label })), { value: "none", label: "Bez listy" }];
// For a sentence: "sob. 24.04"
const DAY_SHORT = { ...WEEKDAYS_SHORT, 6: "sob", 7: "nd" } as Record<number, string>;
const dm = (d: IsoDate) => `${d.slice(8)}.${d.slice(5, 7)}`;
const SQUARE_BUTTON = "size-9 rounded-[6px] border-black/10 bg-white";

export function TripFormDialog({ data, onClose }: { data: TravelData; onClose: () => void }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { pending, save: send } = useSave();
  const [destination, setDestination] = useState("");
  const [country, setCountry] = useState("");
  const [start, setStart] = useState<IsoDate | null>(null);
  const [end, setEnd] = useState<IsoDate | null>(null);
  const [people, setPeople] = useState(2);
  const [budget, setBudget] = useState("");
  const [templateValue, setTemplateValue] = useState<string>("city");
  const [inCalendar, setInCalendar] = useState(true);
  const [inMoney, setInMoney] = useState(true);
  const [keep, setKeep] = useState(data.lastKeep);
  // By block id; without a choice the block stays
  const [oneOffActions, setOneOffActions] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // The place for the query `q`; city undefined = still searching
  const [place, setPlace] = useState<{ q: string; city?: FoundCity | null } | null>(null);
  const lastQuery = useRef("");

  const title = destination.trim();
  const query = [title, country.trim()].filter(Boolean).join(", ");
  const knownPlace = title && place?.q === query ? place : null;
  const city = knownPlace?.city ?? null;

  const nightCount = start && end ? nights({ start: start, end }) : 0;
  const dateError =
    start === null && end === null
      ? "Wybierz obie daty."
      : start === null
        ? "Wybierz datę wyjazdu."
        : end === null
          ? "Wybierz datę powrotu."
          : end < start
            ? "Powrót nie może być wcześniej niż wyjazd."
            : nightCount > MAX_NIGHTS
              ? `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.`
              : "";
  const term = start && end && !dateError ? { start, end } : null;
  const cents = parseAmount(budget);
  const validBudget = cents !== null && cents >= 100 && cents <= 10_000_000 ? cents : null;
  const template = templateValue === "none" ? null : (templateValue as Template);
  const preview = term && skipPreview(data.schedule, { from: term.start, to: term.end, today: data.today, keep });
  const dayAfter = term && addDays(term.end, 1);

  // The least used color of the list, so trips differ on the map and the axis
  const colorUses = TRIP_COLORS.map((c) => data.trips.filter((t) => t.trip.color === c.value).length);
  const color = TRIP_COLORS[colorUses.indexOf(Math.min(...colorUses))].value;
  const distance = city && distanceKm(HOME, city);
  const mapNote = !title
    ? "Wpisz cel, żeby zobaczyć go na mapie."
    : !knownPlace
      ? "Miejsce na mapie sprawdzimy po wyjściu z pola."
      : knownPlace.city === undefined
        ? "Szukamy miejsca na mapie…"
        : distance === null
          ? "Miasta nie ma w bazie mapy: wyjazd będzie w tabeli, bez znacznika."
          : `Na mapie: znacznik ${cityCode(title)} · ${amountText(Math.round(distance) * 100)} km od Warszawy · ${tripMode({ route: "", at: city }, [])}`;

  // Called when the field loses focus; an answer to an older query does not count
  async function lookUp() {
    if (title.length < 2 || lastQuery.current === query) return;
    lastQuery.current = query;
    setPlace({ q: query });
    const found = (await lookupCity(query).catch(() => null)) ?? (query === title ? null : await lookupCity(title).catch(() => null));
    if (lastQuery.current === query) setPlace({ q: query, city: found });
  }

  async function submit() {
    setTried(true);
    if (!title) return document.getElementById("nw-destination")?.focus();
    if (!term) return document.querySelector<HTMLElement>(`[aria-label^="${start === null ? "Data wyjazdu" : "Data powrotu"}"]`)?.focus();
    if (validBudget === null) return document.getElementById("nw-budget")?.focus();
    setError("");
    const result = await send(() =>
      createTrip({
        title,
        country: country.trim(),
        ...term,
        people,
        budget: validBudget,
        template,
        color,
        inCalendar,
        inMoney,
        keep,
        oneOff: (preview?.oneOff ?? []).flatMap((b) => {
          const action = oneOffActions[b.id];
          return action === "move" || action === "delete" ? [{ id: b.id, action }] : [];
        }),
      }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { id, undo } = "undo" in result ? result : {};
    const skippedCount = preview?.items.length ?? 0;
    undoToast(
      `Utworzono wyjazd „${title}”${inCalendar ? " · w Kalendarzu" : ""}${inMoney ? " · w Pieniądzach" : ""}${skippedCount ? ` · pominięte bloki: ${skippedCount}` : ""}`,
      undo === undefined
        ? undefined
        : async () => {
            const c = await undoCreateTrip(undo);
            // The page of an undone trip no longer exists
            if (c.ok && window.location.pathname === `/podroze/${id}`) router.replace("/podroze");
            return c;
          },
    );
    onClose();
    if (id) router.push(`/podroze/${id}`);
  }

  const inputProps = { autoComplete: "off", className: cn(INPUT, "font-sans") };
  const dateFieldProps = { full: true, today: data.today, weekStart: data.weekStart, shortcuts: [], className: "w-full" };
  return (
    <SportDialog
      wide
      kk=":: podróże · nowy wyjazd"
      title="Nowy wyjazd"
      description="Daty trafią do Kalendarza, budżet do kategorii Podróże w Pieniądzach."
      pending={pending}
      onClose={onClose}
      info={
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {error}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void submit()}>
          Utwórz wyjazd
        </Button>
      }
    >
      <div
        role="presentation"
        className="flex flex-none flex-col gap-3.5"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void submit();
        }}
      >
        <div className="grid grid-cols-2 items-start gap-3">
          <div className={FLD}>
            <label htmlFor="nw-destination" className={LABEL}>
              Dokąd
            </label>
            <Input
              id="nw-destination"
              {...inputProps}
              maxLength={60}
              placeholder="np. Kopenhaga"
              value={destination}
              aria-invalid={tried && !title}
              aria-describedby={tried && !title ? "nw-destination-error" : undefined}
              onChange={(e) => setDestination(e.target.value)}
              onBlur={() => void lookUp()}
            />
            {tried && !title && (
              <span id="nw-destination-error" role="alert" className={FERR}>
                Wpisz cel wyjazdu.
              </span>
            )}
          </div>
          <div className={FLD}>
            <label htmlFor="nw-country" className={LABEL}>
              Kraj
            </label>
            <Input id="nw-country" {...inputProps} maxLength={60} placeholder={city?.country || "np. Dania"} value={country} onChange={(e) => setCountry(e.target.value)} onBlur={() => void lookUp()} />
          </div>
        </div>

        <div className={FLD}>
          <div className="grid grid-cols-2 items-start gap-3">
            <div className={FLD}>
              <span className={LABEL}>Wyjazd</span>
              <DateField {...dateFieldProps} label="Data wyjazdu" value={start} onChange={setStart} invalid={tried && start === null} describedBy={tried && dateError ? "nw-dates-error" : undefined} />
            </div>
            <div className={FLD}>
              <span className={LABEL}>Powrót</span>
              <DateField
                {...dateFieldProps}
                label="Data powrotu"
                value={end}
                onChange={setEnd}
                min={start ?? undefined}
                max={start ? addDays(start, MAX_NIGHTS) : undefined}
                invalid={tried && dateError !== "" && (start !== null || end === null)}
                describedBy={tried && dateError ? "nw-dates-error" : undefined}
              />
            </div>
          </div>
          {tried && dateError && (
            <span id="nw-dates-error" role="alert" className={FERR}>
              {dateError}
            </span>
          )}
        </div>

        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
          <div className={FLD}>
            <span className={LABEL}>Osoby</span>
            <span role="group" aria-label="Liczba osób" className="inline-flex items-center gap-1.5">
              <Button variant="outline" aria-label="Mniej osób" disabled={people <= 1} className={SQUARE_BUTTON} onClick={() => setPeople(people - 1)}>
                <Minus aria-hidden="true" className="size-3.5" />
              </Button>
              <b aria-live="polite" className="min-w-9 text-center font-mono text-sm font-medium tabular-nums">
                {people}
              </b>
              <Button variant="outline" aria-label="Więcej osób" disabled={people >= 20} className={SQUARE_BUTTON} onClick={() => setPeople(people + 1)}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </span>
          </div>
          <div className={FLD}>
            <label htmlFor="nw-budget" className={LABEL}>
              Budżet
            </label>
            <span className="relative block">
              <Input
                id="nw-budget"
                inputMode="decimal"
                autoComplete="off"
                placeholder="np. 2500"
                value={budget}
                aria-invalid={tried && validBudget === null}
                aria-describedby={tried && validBudget === null ? "nw-budget-error" : undefined}
                onChange={(e) => setBudget(e.target.value)}
                className={cn(INPUT, "w-full pr-9 font-sans")}
              />
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                {data.currency}
              </span>
            </span>
            {tried && validBudget === null && (
              <span id="nw-budget-error" role="alert" className={FERR}>
                {`Wpisz kwotę od 1 do 100 000 ${data.currency}, np. 2500 albo 2 500,50.`}
              </span>
            )}
            {validBudget !== null && term && (
              <span className="text-xs leading-5 text-muted-foreground">{`≈ ${tripMoney(Math.round(validBudget / people / Math.max(1, nightCount) / 100) * 100, data.currency)} na osobę za noc`}</span>
            )}
          </div>
        </div>

        <div className={FLD}>
          <span className={LABEL}>Lista do spakowania</span>
          <ToggleGroup type="single" variant="outline" aria-label="Szablon pakowania" value={templateValue} onValueChange={(v) => v && setTemplateValue(v)}>
            {TEMPLATE_OPTIONS.map((s) => (
              <ToggleGroupItem key={s.value} value={s.value} className={SEG}>
                {s.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="text-xs leading-5 text-muted-foreground">
            {template ? `${plPlural(templateItems(template).length, "rzecz", "rzeczy", "rzeczy")} z szablonu, odhaczasz na stronie wyjazdu.` : "Listę możesz dodać później na stronie wyjazdu."}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 [&>label]:rounded-[6px] [&>label]:border-black/10">
          <SwitchRow label="Dodaj do Kalendarza" hint={`${term ? `pasek ${dm(term.start)}–${dm(term.end)}` : "pasek na cały dzień"}, loty jako bloki`} checked={inCalendar} onChange={setInCalendar} />
          <SwitchRow label="Kategoria Podróże" hint={validBudget === null ? "plan budżetu w Pieniądzach" : `plan ${tripMoney(validBudget, data.currency)} w Pieniądzach`} checked={inMoney} onChange={setInMoney} />
        </div>

        <KeepPicker preview={preview} value={keep} onChange={setKeep} />

        {dayAfter &&
          preview?.oneOff.map((b) => (
            <div key={b.id} className="flex flex-col gap-2 rounded-[8px] border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.06)] p-3 leading-5">
              <span>
                <b className="font-medium">{`${b.title}, ${DAY_SHORT[weekdayOf(b.date)]}. ${dm(b.date)} o ${timeText(b.startMin, data.clock)}`}</b>
                {" wypada w czasie wyjazdu. To blok jednorazowy."}
              </span>
              <ToggleGroup
                type="single"
                aria-label={`Co z blokiem ${b.title}`}
                value={oneOffActions[b.id] ?? "keep"}
                onValueChange={(v) => v && setOneOffActions({ ...oneOffActions, [b.id]: v })}
                spacing={1.5}
                className="flex-wrap"
              >
                {[
                  ["keep", "Zostaw"],
                  ["move", `Przenieś na ${dm(dayAfter)}, ${timeText(b.startMin, data.clock)}`],
                  ["delete", "Usuń"],
                ].map(([v, t]) => (
                  <ToggleGroupItem key={v} value={v} className={cn(CHIP, "font-medium")}>
                    {t}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          ))}

        <div aria-live="polite" className="flex flex-col gap-2 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3.5 py-3">
          <span className={LABEL}>Podgląd wiersza w tabeli</span>
          <div
            style={{ "--tc": color } as CSSProperties}
            className="grid h-[52px] grid-cols-[minmax(0,1fr)_112px_52px_52px_96px_84px] items-center gap-2.5 rounded-[6px] border border-black/[.07] bg-white px-3 font-mono text-xs leading-5 whitespace-nowrap tabular-nums *:text-right"
          >
            <span className="flex min-w-0 items-center gap-2.5 text-left! font-sans">
              <span className={TILE}>{title ? cityCode(title) : "NOW"}</span>
              <span className="flex min-w-0 flex-col">
                <b className="truncate text-sm leading-5 font-medium">{title || "Cel wyjazdu"}</b>
                <small className="truncate text-xs leading-4 text-muted-foreground">{country.trim() || city?.country || "kraj"}</small>
              </span>
            </span>
            <span className="text-left!">{term ? rangeText(term.start, term.end, true) : "dd.mm–dd.mm"}</span>
            <span>{term ? nightCount : "—"}</span>
            <span>{people}</span>
            <span>{validBudget === null ? "—" : tripMoney(validBudget, data.currency)}</span>
            <span>{term ? whenText(term, data.today) : "—"}</span>
          </div>
          <span className="text-xs leading-5 text-muted-foreground">{mapNote}</span>
        </div>
      </div>
    </SportDialog>
  );
}
