"use client";

// Okno „Nowy wyjazd” (CMTravelAdd): dokąd, daty, osoby, budżet, lista, Kalendarz i Pieniądze, stałe zajęcia i podgląd wiersza
import { useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_SKROT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { createTrip, lookupCity, undoCreateTrip } from "./actions";
import { cityCode } from "./airports";
import type { FoundCity } from "./geo";
import { KeepPicker } from "./keep-picker";
import { kwota } from "./list-model";
import { distanceKm, HOME, MAX_NIGHTS, nights, rangeText, skipPreview, timeText, TRIP_COLORS, tripMode, tripZl, whenText, type TravelData } from "./model";
import { templateItems, TEMPLATES, type Template } from "./packing";
import { TILE } from "./trips-table";

const SZABLONY = [...(Object.keys(TEMPLATES) as Template[]).map((t) => ({ value: t as string, label: TEMPLATES[t].label })), { value: "none", label: "Bez listy" }];
// Skrót dnia w zdaniu: „sob. 24.04”
const DZIEN = { ...DNI_SKROT, 6: "sob", 7: "nd" } as Record<number, string>;
const dm = (d: IsoDate) => `${d.slice(8)}.${d.slice(5, 7)}`;
const KWADRAT = "size-9 rounded-[6px] border-black/10 bg-white";

export function TripFormDialog({ data, onClose }: { data: TravelData; onClose: () => void }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { pending, zapisz: wyslij } = useSave();
  const [cel, setCel] = useState("");
  const [kraj, setKraj] = useState("");
  const [od, setOd] = useState<IsoDate | null>(null);
  const [doo, setDoo] = useState<IsoDate | null>(null);
  const [osoby, setOsoby] = useState(2);
  const [budzet, setBudzet] = useState("");
  const [szablon, setSzablon] = useState<string>("city");
  const [kalendarz, setKalendarz] = useState(true);
  const [pieniadze, setPieniadze] = useState(true);
  const [keep, setKeep] = useState(data.lastKeep);
  // Wybory dla bloków jednorazowych po id; bez wyboru blok zostaje
  const [jednorazowe, setJednorazowe] = useState<Record<string, string>>({});
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  // Miejsce z mapy dla zapytania `q`; city undefined = jeszcze szukamy
  const [miejsce, setMiejsce] = useState<{ q: string; city?: FoundCity | null } | null>(null);
  const ostatnie = useRef("");

  const tytul = cel.trim();
  const pytanie = [tytul, kraj.trim()].filter(Boolean).join(", ");
  const znane = tytul && miejsce?.q === pytanie ? miejsce : null;
  const city = znane?.city ?? null;

  const ileNocy = od && doo ? nights({ start: od, end: doo }) : 0;
  const bladDat =
    od === null && doo === null
      ? "Wybierz obie daty."
      : od === null
        ? "Wybierz datę wyjazdu."
        : doo === null
          ? "Wybierz datę powrotu."
          : doo < od
            ? "Powrót nie może być wcześniej niż wyjazd."
            : ileNocy > MAX_NIGHTS
              ? `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.`
              : "";
  const termin = od && doo && !bladDat ? { start: od, end: doo } : null;
  const grosze = parseAmount(budzet);
  const dobryBudzet = grosze !== null && grosze >= 100 && grosze <= 10_000_000 ? grosze : null;
  const template = szablon === "none" ? null : (szablon as Template);
  const podglad = termin && skipPreview(data.schedule, { from: termin.start, to: termin.end, today: data.today, keep });
  const poPowrocie = termin && addDays(termin.end, 1);

  // Kolor najrzadziej użyty na liście, żeby wyjazdy różniły się na mapie i osi
  const uzycia = TRIP_COLORS.map((c) => data.trips.filter((t) => t.trip.color === c.value).length);
  const color = TRIP_COLORS[uzycia.indexOf(Math.min(...uzycia))].value;
  const daleko = city && distanceKm(HOME, city);
  const naMapie = !tytul
    ? "Wpisz cel, żeby zobaczyć go na mapie."
    : !znane
      ? "Miejsce na mapie sprawdzimy po wyjściu z pola."
      : znane.city === undefined
        ? "Szukamy miejsca na mapie…"
        : daleko === null
          ? "Miasta nie ma w bazie mapy: wyjazd będzie w tabeli, bez znacznika."
          : `Na mapie: znacznik ${cityCode(tytul)} · ${kwota(Math.round(daleko) * 100)} km od Warszawy · ${tripMode({ route: "", at: city }, [])}`;

  // Po wyjściu z pola; odpowiedź na starsze pytanie się nie liczy
  async function sprawdz() {
    if (tytul.length < 2 || ostatnie.current === pytanie) return;
    ostatnie.current = pytanie;
    setMiejsce({ q: pytanie });
    const znalezione = (await lookupCity(pytanie).catch(() => null)) ?? (pytanie === tytul ? null : await lookupCity(tytul).catch(() => null));
    if (ostatnie.current === pytanie) setMiejsce({ q: pytanie, city: znalezione });
  }

  async function zapisz() {
    setProba(true);
    if (!tytul) return document.getElementById("nw-cel")?.focus();
    if (!termin) return document.querySelector<HTMLElement>(`[aria-label^="${od === null ? "Data wyjazdu" : "Data powrotu"}"]`)?.focus();
    if (dobryBudzet === null) return document.getElementById("nw-budzet")?.focus();
    setBlad("");
    const w = await wyslij(() =>
      createTrip({
        title: tytul,
        country: kraj.trim(),
        ...termin,
        people: osoby,
        budget: dobryBudzet,
        template,
        color,
        inCalendar: kalendarz,
        inMoney: pieniadze,
        keep,
        oneOff: (podglad?.oneOff ?? []).flatMap((b) => {
          const action = jednorazowe[b.id];
          return action === "move" || action === "delete" ? [{ id: b.id, action }] : [];
        }),
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { id, undo } = "undo" in w ? w : {};
    const pominiete = podglad?.items.length ?? 0;
    undoToast(
      `Utworzono wyjazd „${tytul}”${kalendarz ? " · w Kalendarzu" : ""}${pieniadze ? " · w Pieniądzach" : ""}${pominiete ? ` · pominięte bloki: ${pominiete}` : ""}`,
      undo === undefined
        ? undefined
        : async () => {
            const c = await undoCreateTrip(undo);
            // Strona cofniętego wyjazdu już nie istnieje
            if (c.ok && window.location.pathname === `/podroze/${id}`) router.replace("/podroze");
            return c;
          },
    );
    onClose();
    if (id) router.push(`/podroze/${id}`);
  }

  const pole = { autoComplete: "off", className: cn(POLE, "font-sans") };
  const polaDat = { full: true, today: data.today, weekStart: data.weekStart, shortcuts: [], className: "w-full" };
  return (
    <SportDialog
      wide
      kk=":: podróże · nowy wyjazd"
      title="Nowy wyjazd"
      description="Daty trafią do Kalendarza, budżet do kategorii Podróże w Pieniądzach."
      pending={pending}
      onClose={onClose}
      info={
        blad && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {blad}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          Utwórz wyjazd
        </Button>
      }
    >
      {/* Enter w każdym polu jednoliniowym zapisuje */}
      <div
        role="presentation"
        className="flex flex-none flex-col gap-3.5"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz();
        }}
      >
        <div className="grid grid-cols-2 items-start gap-3">
          <div className={FLD}>
            <label htmlFor="nw-cel" className={ETYKIETA}>
              Dokąd
            </label>
            <Input
              id="nw-cel"
              {...pole}
              maxLength={60}
              placeholder="np. Kopenhaga"
              value={cel}
              aria-invalid={proba && !tytul}
              aria-describedby={proba && !tytul ? "nw-cel-blad" : undefined}
              onChange={(e) => setCel(e.target.value)}
              onBlur={() => void sprawdz()}
            />
            {proba && !tytul && (
              <span id="nw-cel-blad" role="alert" className={FERR}>
                Wpisz cel wyjazdu.
              </span>
            )}
          </div>
          <div className={FLD}>
            <label htmlFor="nw-kraj" className={ETYKIETA}>
              Kraj
            </label>
            <Input id="nw-kraj" {...pole} maxLength={60} placeholder={city?.country || "np. Dania"} value={kraj} onChange={(e) => setKraj(e.target.value)} onBlur={() => void sprawdz()} />
          </div>
        </div>

        <div className={FLD}>
          <div className="grid grid-cols-2 items-start gap-3">
            <div className={FLD}>
              <span className={ETYKIETA}>Wyjazd</span>
              <DateField {...polaDat} label="Data wyjazdu" value={od} onChange={setOd} invalid={proba && od === null} describedBy={proba && bladDat ? "nw-daty-blad" : undefined} />
            </div>
            <div className={FLD}>
              <span className={ETYKIETA}>Powrót</span>
              <DateField
                {...polaDat}
                label="Data powrotu"
                value={doo}
                onChange={setDoo}
                min={od ?? undefined}
                max={od ? addDays(od, MAX_NIGHTS) : undefined}
                invalid={proba && bladDat !== "" && (od !== null || doo === null)}
                describedBy={proba && bladDat ? "nw-daty-blad" : undefined}
              />
            </div>
          </div>
          {proba && bladDat && (
            <span id="nw-daty-blad" role="alert" className={FERR}>
              {bladDat}
            </span>
          )}
        </div>

        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
          <div className={FLD}>
            <span className={ETYKIETA}>Osoby</span>
            <span role="group" aria-label="Liczba osób" className="inline-flex items-center gap-1.5">
              <Button variant="outline" aria-label="Mniej osób" disabled={osoby <= 1} className={KWADRAT} onClick={() => setOsoby(osoby - 1)}>
                <Minus aria-hidden="true" className="size-3.5" />
              </Button>
              <b aria-live="polite" className="min-w-9 text-center font-mono text-sm font-medium tabular-nums">
                {osoby}
              </b>
              <Button variant="outline" aria-label="Więcej osób" disabled={osoby >= 20} className={KWADRAT} onClick={() => setOsoby(osoby + 1)}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </span>
          </div>
          <div className={FLD}>
            <label htmlFor="nw-budzet" className={ETYKIETA}>
              Budżet
            </label>
            <span className="relative block">
              <Input
                id="nw-budzet"
                inputMode="decimal"
                autoComplete="off"
                placeholder="np. 2500"
                value={budzet}
                aria-invalid={proba && dobryBudzet === null}
                aria-describedby={proba && dobryBudzet === null ? "nw-budzet-blad" : undefined}
                onChange={(e) => setBudzet(e.target.value)}
                className={cn(POLE, "w-full pr-9 font-sans")}
              />
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                {data.currency}
              </span>
            </span>
            {proba && dobryBudzet === null && (
              <span id="nw-budzet-blad" role="alert" className={FERR}>
                {`Wpisz kwotę od 1 do 100 000 ${data.currency}, np. 2500 albo 2 500,50.`}
              </span>
            )}
            {dobryBudzet !== null && termin && (
              <span className="text-xs leading-5 text-muted-foreground">{`≈ ${tripZl(Math.round(dobryBudzet / osoby / Math.max(1, ileNocy) / 100) * 100, data.currency)} na osobę za noc`}</span>
            )}
          </div>
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>Lista do spakowania</span>
          <ToggleGroup type="single" variant="outline" aria-label="Szablon pakowania" value={szablon} onValueChange={(v) => v && setSzablon(v)}>
            {SZABLONY.map((s) => (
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
          <SwitchRow label="Dodaj do Kalendarza" hint={`${termin ? `pasek ${dm(termin.start)}–${dm(termin.end)}` : "pasek na cały dzień"}, loty jako bloki`} checked={kalendarz} onChange={setKalendarz} />
          <SwitchRow label="Kategoria Podróże" hint={dobryBudzet === null ? "plan budżetu w Pieniądzach" : `plan ${tripZl(dobryBudzet, data.currency)} w Pieniądzach`} checked={pieniadze} onChange={setPieniadze} />
        </div>

        <KeepPicker preview={podglad} value={keep} onChange={setKeep} />

        {poPowrocie &&
          podglad?.oneOff.map((b) => (
            <div key={b.id} className="flex flex-col gap-2 rounded-[8px] border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.06)] p-3 leading-5">
              <span>
                <b className="font-medium">{`${b.title}, ${DZIEN[weekdayOf(b.date)]}. ${dm(b.date)} o ${timeText(b.startMin, data.clock)}`}</b>
                {" wypada w czasie wyjazdu. To blok jednorazowy."}
              </span>
              <ToggleGroup
                type="single"
                aria-label={`Co z blokiem ${b.title}`}
                value={jednorazowe[b.id] ?? "keep"}
                onValueChange={(v) => v && setJednorazowe({ ...jednorazowe, [b.id]: v })}
                spacing={1.5}
                className="flex-wrap"
              >
                {[
                  ["keep", "Zostaw"],
                  ["move", `Przenieś na ${dm(poPowrocie)}, ${timeText(b.startMin, data.clock)}`],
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
          <span className={ETYKIETA}>Podgląd wiersza w tabeli</span>
          <div
            style={{ "--tc": color } as CSSProperties}
            className="grid h-[52px] grid-cols-[minmax(0,1fr)_112px_52px_52px_96px_84px] items-center gap-2.5 rounded-[6px] border border-black/[.07] bg-white px-3 font-mono text-xs leading-5 whitespace-nowrap tabular-nums *:text-right"
          >
            <span className="flex min-w-0 items-center gap-2.5 text-left! font-sans">
              <span className={TILE}>{tytul ? cityCode(tytul) : "NOW"}</span>
              <span className="flex min-w-0 flex-col">
                <b className="truncate text-sm leading-5 font-medium">{tytul || "Cel wyjazdu"}</b>
                <small className="truncate text-xs leading-4 text-muted-foreground">{kraj.trim() || city?.country || "kraj"}</small>
              </span>
            </span>
            <span className="text-left!">{termin ? rangeText(termin.start, termin.end, true) : "dd.mm–dd.mm"}</span>
            <span>{termin ? ileNocy : "—"}</span>
            <span>{osoby}</span>
            <span>{dobryBudzet === null ? "—" : tripZl(dobryBudzet, data.currency)}</span>
            <span>{termin ? whenText(termin, data.today) : "—"}</span>
          </div>
          <span className="text-xs leading-5 text-muted-foreground">{naMapie}</span>
        </div>
      </div>
    </SportDialog>
  );
}
