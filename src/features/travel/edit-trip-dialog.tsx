"use client";

import { useState, type ChangeEvent } from "react";
import { Minus, Plus } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL_12, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { KeepPicker } from "./keep-picker";
import { bookingsOutside, dayText, lostPoints, MAX_NIGHTS, nights, parseDay, rangeLong, rangeText, skipPreview, TRIP_COLORS, tripBudget, tripDays, tripMoney, type TripPage } from "./model";
import { TEMPLATES, type Template } from "./packing";
import { BAD_BUDGET, type EditTripInput } from "./schemas";
import { DIALOG_LABEL, Field, PREVIEW, Segment } from "./trip-ui";
import { applyTrip, type useTripSave } from "./use-trip-save";

export type EditTripDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; onClose: () => void };

const TEMPLATE_OPTIONS: [Template | "none", string][] = [...(Object.keys(TEMPLATES) as Template[]).map((k): [Template, string] => [k, TEMPLATES[k].label]), ["none", "Bez listy"]];
const THREE_COLUMNS = "mt-1.5 grid grid-cols-3 gap-3";
const STEP = "size-9 border-black/10 bg-white p-0 hover:bg-[#f4f4f5] aria-disabled:opacity-50";
const MAX_PEOPLE = 20;
const nightsText = (n: number) => plPlural(n, "noc", "noce", "nocy");

export function EditTripDialog({ page, save, onClose }: EditTripDialogProps) {
  // The trip as of opening: during the save the screen already has the new data
  const [d] = useState(page.data);
  const { trip } = d;
  const money = (cents: number) => tripMoney(cents, page.currency);
  const [f, setF] = useState({
    title: trip.title,
    country: trip.country,
    route: trip.route,
    from: formatDatePl(trip.start),
    to: formatDatePl(trip.end),
    people: trip.people,
    budget: tripMoney(trip.budget, "").replace(/\s/g, ""),
    stay: trip.stay,
    stayAddress: trip.stayAddress,
    template: trip.template,
    color: (TRIP_COLORS.find((c) => c.value === trip.color) ?? TRIP_COLORS[0]).value,
    inCalendar: trip.inCalendar,
    inMoney: trip.inMoney,
    keep: trip.keep,
    dropPoints: false,
  });
  const update = (change: Partial<typeof f>) => setF((s) => ({ ...s, ...change }));
  const fieldProps = (k: "title" | "country" | "route" | "from" | "to" | "budget" | "stay" | "stayAddress") => ({ value: f[k], onChange: (e: ChangeEvent<HTMLInputElement>) => update({ [k]: e.target.value }) });
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);

  const title = f.title.trim();
  const start = parseDay(f.from);
  const end = parseDay(f.to);
  const dateError = !start || !end ? "Daty w formacie dd.mm.rrrr, np. 12.02.2027." : end < start ? "Powrót nie może być przed wyjazdem." : nights({ start: start, end }) > MAX_NIGHTS ? `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.` : "";
  const term = start && end && !dateError ? { start, end } : null;
  const budget = parseAmount(f.budget) ?? 0;
  const badBudget = budget < 100 || budget > 10_000_000;

  // Points of the cut days, with numbers and dates from before the change
  const lost = term ? lostPoints(d.points, nights(term)) : [];
  const lostDays = [...new Set(lost.map((p) => p.day))].sort((a, b) => a - b);
  const pointsText = plPlural(lost.length, "punkt", "punkty", "punktów");
  const firstLostDay = tripDays(trip).find((x) => x.day === lostDays[0]);
  const warning = lostDays.length === 1 ? `Dzień ${lostDays[0]}${firstLostDay ? ` (${dayText(firstLostDay.date)})` : ""} ma ${pointsText} planu.` : `Dni ${lostDays[0]}–${lostDays.at(-1)} mają ${pointsText} planu.`;

  // Bookings keep their dates, so we only warn
  const outsideCount = term ? bookingsOutside(d.bookings, term).length : 0;

  const input: EditTripInput | null = term && {
    title,
    country: f.country.trim(),
    route: f.route.trim().toUpperCase(),
    ...term,
    people: f.people,
    budget,
    stay: f.stay.trim(),
    stayAddress: f.stayAddress.trim(),
    template: f.template,
    color: f.color,
    inCalendar: f.inCalendar,
    inMoney: f.inMoney,
    keep: f.keep,
    dropPoints: f.dropPoints && lost.length > 0,
  };
  const after = tripBudget(input ? applyTrip(d, input) : { ...d, trip: { ...trip, people: f.people } });
  const overBudget = after.total - budget;
  const preview = term && skipPreview(page.schedule, { from: term.start, to: term.end, today: page.today, keep: f.keep, bookings: d.bookings, tripId: trip.id, restored: trip.restored });

  // What the switch does with money already paid
  const paid = tripBudget(d).paid;
  const moneyNote =
    f.inMoney === trip.inMoney || paid === 0
      ? "plan i wydatki wyjazdu"
      : f.inMoney
        ? `zapłacone ${money(paid)} dojdzie do Pieniędzy i sald kont`
        : `zapłacone ${money(paid)} zniknie z Pieniędzy i sald kont, tu zostanie`;

  async function submit() {
    if (pending) return;
    setTried(true);
    if (!input || !title || badBudget || (lost.length > 0 && !f.dropPoints)) {
      // The first invalid field, once the errors are drawn
      return requestAnimationFrame(() => document.querySelector<HTMLElement>("#ew-form [aria-invalid=true]")?.focus());
    }
    setPending(true);
    const message = `Zapisano wyjazd „${title}” · ${rangeText(input.start, input.end)} · ${nightsText(nights(input))}${lost.length ? ` · usunięto ${pointsText}` : ""}`;
    if (await save.updateTrip(input, message)) onClose();
    else setPending(false);
  }

  return (
    <SportDialog
      wide
      className={DIALOG_LABEL}
      kk=":: podróże · edycja wyjazdu"
      title="Edytuj wyjazd"
      description="Zmiana dat przelicza dni planu, odliczanie i bloki w Kalendarzu."
      pending={pending}
      onClose={onClose}
      actions={
        <Button type="submit" form="ew-form" className="px-4" disabled={pending}>
          Zapisz zmiany
        </Button>
      }
    >
      <form
        id="ew-form"
        noValidate
        className="flex flex-none flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className={THREE_COLUMNS}>
          <Field id="ew-n" label="Dokąd" maxLength={60} placeholder="np. Lizbona" aria-invalid={tried && !title} aria-describedby={tried && !title ? "ew-e-n" : undefined} {...fieldProps("title")} />
          <Field id="ew-k" label="Kraj" maxLength={60} placeholder="np. Portugalia" {...fieldProps("country")} />
          {/* CSS makes the capitals and the save uses toUpperCase: replacing the value while typing would lose the caret */}
          <Field id="ew-c" label="Trasa" maxLength={60} placeholder="WAW → LIS" spellCheck={false} className="uppercase" {...fieldProps("route")} />
        </div>
        {tried && !title && (
          <span id="ew-e-n" role="alert" className={FERR}>
            Wpisz, dokąd jedziesz.
          </span>
        )}
        <div className={THREE_COLUMNS}>
          <Field id="ew-f" label="Od" aria-label="Data wyjazdu" placeholder="dd.mm.rrrr" aria-invalid={tried && !start} aria-describedby={tried && dateError ? "ew-e-d" : undefined} {...fieldProps("from")} />
          <Field
            id="ew-d"
            label="Do"
            aria-label="Data powrotu"
            placeholder="dd.mm.rrrr"
            aria-invalid={tried && (!end || (!!start && !!dateError))}
            aria-describedby={tried && dateError ? "ew-e-d" : undefined}
            {...fieldProps("to")}
          />
          <div className={FLD} role="group" aria-label="Osoby">
            <span className={LBL_12}>Osoby</span>
            <div className="grid grid-cols-[36px_minmax(0,1fr)_36px] items-center gap-1.5">
              <Button type="button" variant="outline" aria-label="Mniej osób" aria-disabled={f.people <= 1} className={STEP} onClick={() => update({ people: Math.max(1, f.people - 1) })}>
                <Minus aria-hidden="true" className="size-3.5" />
              </Button>
              <b aria-live="polite" className="text-center font-mono text-sm font-medium tabular-nums">
                {f.people}
              </b>
              <Button type="button" variant="outline" aria-label="Więcej osób" aria-disabled={f.people >= MAX_PEOPLE} className={STEP} onClick={() => update({ people: Math.min(MAX_PEOPLE, f.people + 1) })}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
        {tried && dateError && (
          <span id="ew-e-d" role="alert" className={FERR}>
            {dateError}
          </span>
        )}
        {lost.length > 0 && (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 text-[#7c2d12]">
            <b className="font-medium">{warning} Skrócenie wyjazdu {lost.length === 1 ? "go" : "je"} usunie.</b>
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox
                checked={f.dropPoints}
                aria-invalid={tried && !f.dropPoints}
                aria-describedby={tried && !f.dropPoints ? "ew-e-c" : undefined}
                onCheckedChange={(v) => update({ dropPoints: v === true })}
                className="border-[#c2410c] bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
              />
              {lostDays.length === 1 ? `Usuń punkty z dnia ${lostDays[0]}` : `Usuń punkty z dni ${lostDays[0]}–${lostDays.at(-1)}`}
            </label>
            {tried && !f.dropPoints && (
              <span id="ew-e-c" className={FERR}>
                Zaznacz, żeby zapisać krótszy wyjazd.
              </span>
            )}
          </div>
        )}
        {outsideCount > 0 && (
          <p role="alert" className="m-0 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 font-medium text-[#7c2d12]">
            {`${plPlural(outsideCount, "rezerwacja ma datę", "rezerwacje mają daty", "rezerwacji ma daty")} poza nowym terminem. Popraw ${outsideCount === 1 ? "ją" : "je"} po zapisie.`}
          </p>
        )}
        <div className={THREE_COLUMNS}>
          <Field
            id="ew-b"
            label="Budżet"
            unit={page.currency}
            inputMode="decimal"
            placeholder="3000"
            aria-invalid={tried && badBudget}
            aria-describedby={tried && badBudget ? "ew-e-b" : undefined}
            {...fieldProps("budget")}
          />
          <Field id="ew-s" label="Nocleg" maxLength={120} placeholder="np. Casa Alfama" {...fieldProps("stay")} />
          <Field id="ew-a" label="Adres noclegu" maxLength={200} placeholder="ulica, dzielnica" {...fieldProps("stayAddress")} />
        </div>
        {tried && badBudget && (
          <span id="ew-e-b" role="alert" className={FERR}>
            {BAD_BUDGET}
          </span>
        )}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
          <div className={FLD}>
            <span className={LBL_12}>Szablon pakowania</span>
            <Segment label="Szablon pakowania" value={f.template ?? "none"} options={TEMPLATE_OPTIONS} onChange={(v) => update({ template: v === "none" ? null : v })} />
          </div>
          <div className={FLD}>
            <span className={LBL_12}>Kolor wyjazdu</span>
            <ToggleGroup type="single" aria-label="Kolor wyjazdu" value={f.color} onValueChange={(v) => v && update({ color: v as typeof f.color })} spacing={2} className="h-9">
              {TRIP_COLORS.map((c) => (
                <ToggleGroupItem
                  key={c.value}
                  value={c.value}
                  aria-label={c.label}
                  title={c.label}
                  style={{ background: c.value }}
                  className="size-7 min-w-0 rounded-[6px] p-0 shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)] focus-visible:shadow-focus data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
                />
              ))}
            </ToggleGroup>
          </div>
        </div>
        {f.template !== trip.template && d.items.length > 0 && (
          <span className="text-xs leading-4 text-[#52525b]">Z obecnej listy zostaną rzeczy własne i odhaczone, reszta zniknie.</span>
        )}
        <div className="grid grid-cols-2 gap-3 [&>label]:min-h-14 [&>label]:rounded-[6px] [&>label]:border-black/10 [&>label]:py-2">
          <SwitchRow label="Dodaj do Kalendarza" hint="pasek na cały dzień, loty i wybrane punkty planu jako bloki" checked={f.inCalendar} onChange={(inCalendar) => update({ inCalendar })} />
          <SwitchRow label="Kategoria Podróże w Pieniądzach" hint={moneyNote} checked={f.inMoney} onChange={(inMoney) => update({ inMoney })} />
        </div>
        <KeepPicker preview={preview} value={f.keep} onChange={(keep) => update({ keep })} />
        <div className={PREVIEW} aria-live="polite">
          <span className="kk-12">Po zapisie</span>
          <b className="font-mono text-[13px] font-medium">{term ? `${rangeLong(term.start, term.end)} · ${nightsText(nights(term))} · ${plPlural(nights(term) + 1, "dzień", "dni", "dni")}` : "termin do poprawy"}</b>
          <span className={cn("ml-auto min-w-0 truncate text-[12.5px]", !badBudget && overBudget > 0 ? "text-[#b42318]" : "text-[#52525b]")}>
            {badBudget ? "budżet do poprawy" : `budżet ${tripMoney(after.total, "").trim()} / ${money(budget)} · ${overBudget > 0 ? `ponad o ${money(overBudget)}` : `zostaje ${money(-overBudget)}`}`}
          </span>
        </div>
      </form>
    </SportDialog>
  );
}
