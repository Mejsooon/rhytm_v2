"use client";

// Okno „Edytuj wyjazd” (CMTripEdit): dane, termin ze zgodą na usunięcie punktów, nocleg, szablon, kolor, Kalendarz,
// Pieniądze i „Zabierz na wyjazd”, z podglądem terminu i budżetu po zapisie
import { useState, type ChangeEvent } from "react";
import { Minus, Plus } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { KeepPicker } from "./keep-picker";
import { bookingsOutside, dayText, lostPoints, MAX_NIGHTS, nights, parseDay, rangeLong, rangeText, skipPreview, TRIP_COLORS, tripBudget, tripDays, tripZl, type TripPage } from "./model";
import { TEMPLATES, type Template } from "./packing";
import { ZLY_BUDZET, type EditTripInput } from "./schemas";
import { Field, PODGLAD, Segment } from "./trip-ui";
import { applyTrip, type useTripSave } from "./use-trip-save";

export type EditTripDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; onClose: () => void };

const SZABLONY: [Template | "none", string][] = [...(Object.keys(TEMPLATES) as Template[]).map((k): [Template, string] => [k, TEMPLATES[k].label]), ["none", "Bez listy"]];
const TRZY = "mt-1.5 grid grid-cols-3 gap-3";
const KROK = "size-9 border-black/10 bg-white p-0 hover:bg-[#f4f4f5] aria-disabled:opacity-50";
const OSOB = 20;
const noce = (n: number) => plPlural(n, "noc", "noce", "nocy");

export function EditTripDialog({ page, save, onClose }: EditTripDialogProps) {
  // Wyjazd z chwili otwarcia: w trakcie zapisu ekran ma już nowe dane
  const [d] = useState(page.data);
  const { trip } = d;
  const zl = (gr: number) => tripZl(gr, page.currency);
  const [f, setF] = useState({
    title: trip.title,
    country: trip.country,
    route: trip.route,
    from: formatDatePl(trip.start),
    to: formatDatePl(trip.end),
    people: trip.people,
    budget: tripZl(trip.budget, "").replace(/\s/g, ""),
    stay: trip.stay,
    stayAddress: trip.stayAddress,
    template: trip.template,
    color: (TRIP_COLORS.find((c) => c.value === trip.color) ?? TRIP_COLORS[0]).value,
    inCalendar: trip.inCalendar,
    inMoney: trip.inMoney,
    keep: trip.keep,
    dropPoints: false,
  });
  const zmien = (z: Partial<typeof f>) => setF((s) => ({ ...s, ...z }));
  const pole = (k: "title" | "country" | "route" | "from" | "to" | "budget" | "stay" | "stayAddress") => ({ value: f[k], onChange: (e: ChangeEvent<HTMLInputElement>) => zmien({ [k]: e.target.value }) });
  const [proba, setProba] = useState(false);
  const [pending, setPending] = useState(false);

  const title = f.title.trim();
  const od = parseDay(f.from);
  const doo = parseDay(f.to);
  const bladDat = !od || !doo ? "Daty w formacie dd.mm.rrrr, np. 12.02.2027." : doo < od ? "Powrót nie może być przed wyjazdem." : nights({ start: od, end: doo }) > MAX_NIGHTS ? `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.` : "";
  const termin = od && doo && !bladDat ? { start: od, end: doo } : null;
  const budget = parseAmount(f.budget) ?? 0;
  const zlyBudzet = budget < 100 || budget > 10_000_000;

  // Punkty z wyciętych dni (r. 1), w numerach i datach sprzed zmiany
  const stracone = termin ? lostPoints(d.points, nights(termin)) : [];
  const dni = [...new Set(stracone.map((p) => p.day))].sort((a, b) => a - b);
  const punkty = plPlural(stracone.length, "punkt", "punkty", "punktów");
  const jeden = tripDays(trip).find((x) => x.day === dni[0]);
  const ostrzezenie = dni.length === 1 ? `Dzień ${dni[0]}${jeden ? ` (${dayText(jeden.date)})` : ""} ma ${punkty} planu.` : `Dni ${dni[0]}–${dni.at(-1)} mają ${punkty} planu.`;

  // Rezerwacje zostają przy swoich datach, więc tylko ostrzegamy
  const pozaTerminem = termin ? bookingsOutside(d.bookings, termin).length : 0;

  const input: EditTripInput | null = termin && {
    title,
    country: f.country.trim(),
    route: f.route.trim().toUpperCase(),
    ...termin,
    people: f.people,
    budget,
    stay: f.stay.trim(),
    stayAddress: f.stayAddress.trim(),
    template: f.template,
    color: f.color,
    inCalendar: f.inCalendar,
    inMoney: f.inMoney,
    keep: f.keep,
    dropPoints: f.dropPoints && stracone.length > 0,
  };
  const po = tripBudget(input ? applyTrip(d, input) : { ...d, trip: { ...trip, people: f.people } });
  const ponad = po.total - budget;
  const zajecia = termin && skipPreview(page.schedule, { from: termin.start, to: termin.end, today: page.today, keep: f.keep, bookings: d.bookings, tripId: trip.id, restored: trip.restored });

  // Co przełącznik zrobi z tym, co już zapłacone (r. 17)
  const zaplacone = tripBudget(d).paid;
  const pieniadze =
    f.inMoney === trip.inMoney || zaplacone === 0
      ? "plan i wydatki wyjazdu"
      : f.inMoney
        ? `zapłacone ${zl(zaplacone)} dojdzie do Pieniędzy i sald kont`
        : `zapłacone ${zl(zaplacone)} zniknie z Pieniędzy i sald kont, tu zostanie`;

  async function zapisz() {
    if (pending) return;
    setProba(true);
    if (!input || !title || zlyBudzet || (stracone.length > 0 && !f.dropPoints)) {
      // Pierwsze błędne pole, już po narysowaniu błędów
      return requestAnimationFrame(() => document.querySelector<HTMLElement>("#ew-form [aria-invalid=true]")?.focus());
    }
    setPending(true);
    const tekst = `Zapisano wyjazd „${title}” · ${rangeText(input.start, input.end)} · ${noce(nights(input))}${stracone.length ? ` · usunięto ${punkty}` : ""}`;
    if (await save.updateTrip(input, tekst)) onClose();
    else setPending(false);
  }

  return (
    <SportDialog
      wide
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
          void zapisz();
        }}
      >
        <div className={TRZY}>
          <Field id="ew-n" label="Dokąd" maxLength={60} placeholder="np. Lizbona" aria-invalid={proba && !title} aria-describedby={proba && !title ? "ew-e-n" : undefined} {...pole("title")} />
          <Field id="ew-k" label="Kraj" maxLength={60} placeholder="np. Portugalia" {...pole("country")} />
          {/* Wielkie litery robi CSS, a przy zapisie toUpperCase: podmiana wartości w trakcie pisania gubiłaby kursor */}
          <Field id="ew-c" label="Trasa" maxLength={60} placeholder="WAW → LIS" spellCheck={false} className="uppercase" {...pole("route")} />
        </div>
        {proba && !title && (
          <span id="ew-e-n" role="alert" className={FERR}>
            Wpisz, dokąd jedziesz.
          </span>
        )}
        <div className={TRZY}>
          <Field id="ew-f" label="Od" aria-label="Data wyjazdu" placeholder="dd.mm.rrrr" aria-invalid={proba && !od} aria-describedby={proba && bladDat ? "ew-e-d" : undefined} {...pole("from")} />
          <Field
            id="ew-d"
            label="Do"
            aria-label="Data powrotu"
            placeholder="dd.mm.rrrr"
            aria-invalid={proba && (!doo || (!!od && !!bladDat))}
            aria-describedby={proba && bladDat ? "ew-e-d" : undefined}
            {...pole("to")}
          />
          <div className={FLD} role="group" aria-label="Osoby">
            <span className={ETYKIETA}>Osoby</span>
            <div className="grid grid-cols-[36px_minmax(0,1fr)_36px] items-center gap-1.5">
              <Button type="button" variant="outline" aria-label="Mniej osób" aria-disabled={f.people <= 1} className={KROK} onClick={() => zmien({ people: Math.max(1, f.people - 1) })}>
                <Minus aria-hidden="true" className="size-3.5" />
              </Button>
              <b aria-live="polite" className="text-center font-mono text-sm font-medium tabular-nums">
                {f.people}
              </b>
              <Button type="button" variant="outline" aria-label="Więcej osób" aria-disabled={f.people >= OSOB} className={KROK} onClick={() => zmien({ people: Math.min(OSOB, f.people + 1) })}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
        {proba && bladDat && (
          <span id="ew-e-d" role="alert" className={FERR}>
            {bladDat}
          </span>
        )}
        {stracone.length > 0 && (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 text-[#7c2d12]">
            <b className="font-medium">{ostrzezenie} Skrócenie wyjazdu {stracone.length === 1 ? "go" : "je"} usunie.</b>
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox
                checked={f.dropPoints}
                aria-invalid={proba && !f.dropPoints}
                aria-describedby={proba && !f.dropPoints ? "ew-e-c" : undefined}
                onCheckedChange={(v) => zmien({ dropPoints: v === true })}
                className="border-[#c2410c] bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
              />
              {dni.length === 1 ? `Usuń punkty z dnia ${dni[0]}` : `Usuń punkty z dni ${dni[0]}–${dni.at(-1)}`}
            </label>
            {proba && !f.dropPoints && (
              <span id="ew-e-c" className={FERR}>
                Zaznacz, żeby zapisać krótszy wyjazd.
              </span>
            )}
          </div>
        )}
        {pozaTerminem > 0 && (
          <p role="alert" className="m-0 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 font-medium text-[#7c2d12]">
            {`${plPlural(pozaTerminem, "rezerwacja ma datę", "rezerwacje mają daty", "rezerwacji ma daty")} poza nowym terminem. Popraw ${pozaTerminem === 1 ? "ją" : "je"} po zapisie.`}
          </p>
        )}
        <div className={TRZY}>
          <Field
            id="ew-b"
            label="Budżet"
            unit={page.currency}
            inputMode="decimal"
            placeholder="3000"
            aria-invalid={proba && zlyBudzet}
            aria-describedby={proba && zlyBudzet ? "ew-e-b" : undefined}
            {...pole("budget")}
          />
          <Field id="ew-s" label="Nocleg" maxLength={120} placeholder="np. Casa Alfama" {...pole("stay")} />
          <Field id="ew-a" label="Adres noclegu" maxLength={200} placeholder="ulica, dzielnica" {...pole("stayAddress")} />
        </div>
        {proba && zlyBudzet && (
          <span id="ew-e-b" role="alert" className={FERR}>
            {ZLY_BUDZET}
          </span>
        )}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
          <div className={FLD}>
            <span className={ETYKIETA}>Szablon pakowania</span>
            <Segment label="Szablon pakowania" value={f.template ?? "none"} options={SZABLONY} onChange={(v) => zmien({ template: v === "none" ? null : v })} />
          </div>
          <div className={FLD}>
            <span className={ETYKIETA}>Kolor wyjazdu</span>
            <ToggleGroup type="single" aria-label="Kolor wyjazdu" value={f.color} onValueChange={(v) => v && zmien({ color: v as typeof f.color })} spacing={2} className="h-9">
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
          <SwitchRow label="Dodaj do Kalendarza" hint="pasek na cały dzień, loty i wybrane punkty planu jako bloki" checked={f.inCalendar} onChange={(inCalendar) => zmien({ inCalendar })} />
          <SwitchRow label="Kategoria Podróże w Pieniądzach" hint={pieniadze} checked={f.inMoney} onChange={(inMoney) => zmien({ inMoney })} />
        </div>
        <KeepPicker preview={zajecia} value={f.keep} onChange={(keep) => zmien({ keep })} />
        <div className={PODGLAD} aria-live="polite">
          <span className="kk">Po zapisie</span>
          <b className="font-mono text-[13px] font-medium">{termin ? `${rangeLong(termin.start, termin.end)} · ${noce(nights(termin))} · ${plPlural(nights(termin) + 1, "dzień", "dni", "dni")}` : "termin do poprawy"}</b>
          <span className={cn("ml-auto min-w-0 truncate text-[12.5px]", !zlyBudzet && ponad > 0 ? "text-[#b42318]" : "text-[#52525b]")}>
            {zlyBudzet ? "budżet do poprawy" : `budżet ${tripZl(po.total, "").trim()} / ${zl(budget)} · ${ponad > 0 ? `ponad o ${zl(ponad)}` : `zostaje ${zl(-ponad)}`}`}
          </span>
        </div>
      </form>
    </SportDialog>
  );
}
