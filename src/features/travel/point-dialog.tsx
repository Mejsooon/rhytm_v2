"use client";

// Okno „Edytuj punkt planu” (CMTripPoint). Wybór miejsca (CMTripPlace) jest drugim krokiem tego samego okna.
import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatAmount } from "@/features/money/model";
import { FERR, FLD, LBL, INPUT, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { checkPoint, SUFIKS, type PointCheck, type PointDraft } from "./day-plan";
import { blockEnd, dayPoints, dayText, placeKey, timeText, tripDays, type TripPage } from "./model";
import { PlacePicker, placeText, type PickedPlace } from "./place-picker";
import type { useTripSave } from "./use-trip-save";

const BEZ_MIEJSCA: PickedPlace = { place: "", address: "", at: null, kind: "see", atStay: false };

export function PointDialog({
  page,
  save,
  pointId,
  place = false,
  onSaved,
  onClose,
}: {
  page: TripPage;
  save: ReturnType<typeof useTripSave>;
  pointId: string;
  // Od razu na wyborze miejsca („Dodaj miejsce” przy punkcie)
  place?: boolean;
  onSaved: (key: string, day: number) => void;
  onClose: () => void;
}) {
  const { data, clock, currency, timezone } = page;
  const { trip } = data;
  // Punkt z chwili otwarcia: odświeżenie danych nie rusza wpisanych pól
  const [p] = useState(() => data.points.find((x) => x.id === pointId)!);
  const [pola, setPola] = useState<PointDraft>(() => ({
    title: p.title,
    start: p.startMin === null ? "" : timeText(p.startMin),
    end: p.endMin === null ? "" : timeText(p.endMin),
    cost: p.cost ? formatAmount(p.cost, p.cost % 100 ? 2 : 0) : "",
  }));
  const [day, setDay] = useState(p.day);
  const [miejsce, setMiejsce] = useState<PickedPlace>({ place: p.place, address: p.address, at: p.at, kind: p.kind, atStay: p.atStay });
  const [wKalendarzu, setWKalendarzu] = useState(p.inCalendar);
  const [proba, setProba] = useState(false);
  const [pending, setPending] = useState(false);
  // Drugi krok: wybrane miejsce przed zatwierdzeniem i tekst na start wyszukiwarki
  const [wybor, setWybor] = useState<{ value: PickedPlace | null; query: string } | null>(() => (place ? { value: null, query: p.title } : null));

  const maMiejsce = miejsce.atStay || miejsce.at !== null;
  const w = checkPoint(pola);
  const blad: Extract<PointCheck, { ok: false }> | null = proba && !w.ok ? w : null;
  const dni = tripDays(trip);
  const dzien = dni.find((d) => d.day === day)?.date ?? trip.start;

  // Po powrocie z mapy fokus wraca do przycisku miejsca, a wybrany dzień jest widoczny na długiej liście
  const przyciskMiejsca = useRef<HTMLButtonElement>(null);
  const byloMiejsce = useRef(false);
  useEffect(() => {
    if (!wybor && byloMiejsce.current) przyciskMiejsca.current?.focus();
    byloMiejsce.current = wybor !== null;
  }, [wybor]);
  const listaDni = useRef<HTMLDivElement>(null);
  useEffect(() => listaDni.current?.querySelector("[data-state=on]")?.scrollIntoView({ block: "nearest" }), []);

  // Godziny bloku liczą się tak jak w Kalendarzu
  function opisBloku(): string {
    if (!trip.inCalendar) return "ten wyjazd nie trafia do Kalendarza";
    // Same godziny: pusta nazwa albo zły koszt nie zmieniają bloku
    const g = checkPoint({ ...pola, title: "x", cost: "" });
    if (!g.ok) return "popraw godziny";
    if (g.startMin === null) return "potrzebna godzina startu";
    const { startMin: start, endMin: end } = g;
    const koniec = blockEnd(start, end, dayPoints(data, day, timezone).filter((r) => r.point?.id !== p.id).map((r) => r.startMin));
    const bezDo = end !== null ? "" : koniec - start === 60 ? ", bez „do” trwa godzinę" : ", bez „do” trwa do następnego punktu";
    return `blok ${dzien.slice(8)}.${dzien.slice(5, 7)} ${timeText(start, clock)}–${timeText(koniec, clock)}${bezDo}`;
  }

  async function zapisz() {
    if (!w.ok) {
      setProba(true);
      return document.getElementById(`pe-${w.field}`)?.focus();
    }
    const { title, startMin, endMin, cost } = w;
    setPending(true);
    const ok = await save.savePoint(
      { id: p.id, day, startMin, endMin, title, cost, inCalendar: wKalendarzu && startMin !== null, ...miejsce },
      day === p.day ? `Zapisano „${title}”` : `Przeniesiono „${title}” na dzień ${day}`,
    );
    setPending(false);
    if (!ok) return;
    onSaved(placeKey(trip, { ...p, ...miejsce }), day);
    onClose();
  }

  const wroc = () => setWybor(null);
  function zatwierdz(m: PickedPlace | null) {
    if (!m) return;
    setMiejsce(m);
    wroc();
  }
  const pole = (k: keyof PointDraft) => ({
    id: `pe-${k}`,
    "aria-invalid": blad?.field === k,
    "aria-describedby": blad?.field === k ? "pe-blad" : undefined,
    autoComplete: "off",
    value: pola[k],
    onChange: (e: { target: { value: string } }) => setPola({ ...pola, [k]: e.target.value }),
  });

  if (wybor) {
    const t = wybor.value ? placeText(trip, wybor.value) : { title: "Nic nie wybrano", sub: "Wybierz z listy albo kliknij mapę." };
    return (
      <SportDialog
        key="okno"
        kk=":: punkt planu · miejsce"
        title="Wybierz miejsce"
        description=""
        className="w-[min(780px,calc(100vw-32px))]"
        pending={false}
        cancelLabel="Wróć"
        onClose={wroc}
        info={
          <span aria-live="polite" className="mr-auto flex min-w-0 flex-1 flex-col">
            <b className="truncate font-medium">{t.title}</b>
            <small className="truncate text-[12.5px] leading-[17px] text-muted-foreground">{t.sub}</small>
          </span>
        }
        actions={
          <Button aria-disabled={!wybor.value} className="h-9 px-4 shadow-none aria-disabled:opacity-50" onClick={() => zatwierdz(wybor.value)}>
            Wybierz miejsce
          </Button>
        }
      >
        <PlacePicker
          data={data}
          pointTitle={pola.title.trim()}
          query={wybor.query}
          value={wybor.value}
          onChange={(value) => setWybor((x) => x && { ...x, value })}
          onConfirm={zatwierdz}
        />
      </SportDialog>
    );
  }

  return (
    <SportDialog
      key="okno"
      kk={`:: podróże · ${trip.title} · plan`}
      title="Edytuj punkt planu"
      description=""
      pending={pending}
      onClose={onClose}
      info={
        <Button
          variant="ghost"
          disabled={pending}
          className="mr-auto h-9 px-4 text-[#b42318] hover:text-[#b42318]"
          onClick={() => {
            void save.deletePoint(p.id, `Usunięto „${p.title}”`);
            onClose();
          }}
        >
          Usuń punkt
        </Button>
      }
      actions={
        <Button disabled={pending} className="h-9 px-4 shadow-none" onClick={zapisz}>
          Zapisz zmiany
        </Button>
      }
    >
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) void zapisz();
        }}
      >
        <div className={FLD}>
          <label className={LBL} htmlFor="pe-title">
            Co robisz
          </label>
          <Input {...pole("title")} placeholder="np. Oceanarium" maxLength={120} className={cn(INPUT, "font-sans")} />
        </div>
        <div className={FLD}>
          <span className={LBL}>Dzień</span>
          <div ref={listaDni} className="max-h-[178px] overflow-y-auto">
            <ToggleGroup type="single" spacing={1} aria-label="Dzień" value={String(day)} onValueChange={(v) => v && setDay(Number(v))} className="w-full flex-wrap gap-1.5">
              {dni.map((d) => (
                <ToggleGroupItem
                  key={d.day}
                  value={String(d.day)}
                  className="h-auto min-w-[84px] flex-[1_1_84px] flex-col items-start gap-0 rounded-[6px] border border-black/10 bg-white px-2.5 py-1.5 text-[13px] leading-5 text-[#18181b] hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:ring-inset data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[inset_0_0_0_1px_#18181b]"
                >
                  <b className="font-medium">{`Dzień ${d.day}`}</b>
                  <small className="font-mono text-[11px] font-normal text-muted-foreground">{dayText(d.date)}</small>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className={FLD}>
            <label className={LBL} htmlFor="pe-start">
              Od
            </label>
            <Input {...pole("start")} placeholder="09:30" className={INPUT} />
          </div>
          <div className={FLD}>
            <label className={LBL} htmlFor="pe-end">
              Do
            </label>
            <Input {...pole("end")} placeholder="nieobowiązkowe" className={cn(INPUT, "placeholder:font-sans")} />
          </div>
          <div className={FLD}>
            <label className={LBL} htmlFor="pe-cost">
              Koszt
            </label>
            <span className="relative">
              <Input {...pole("cost")} inputMode="decimal" placeholder="0" className={cn(INPUT, "pr-9")} />
              <i className={SUFIKS}>{currency}</i>
            </span>
          </div>
        </div>
        {blad && (
          <p id="pe-blad" role="alert" className={FERR}>
            {blad.message}
          </p>
        )}
        <div className={FLD}>
          <span className={LBL}>Miejsce</span>
          <div className="flex items-center gap-2.5 rounded-[8px] border border-black/10 py-2 pr-2.5 pl-3">
            <MapPin aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-medium">{maMiejsce ? placeText(trip, miejsce).title : "Bez adresu"}</b>
              <small className="truncate text-[12.5px] leading-[17px] text-muted-foreground">
                {maMiejsce ? placeText(trip, miejsce).sub : trip.stayAt ? "na mapie stanie przy noclegu" : "bez miejsca nie będzie go na mapie"}
              </small>
            </span>
            <Button ref={przyciskMiejsca} type="button" variant="outline" className="h-[30px] border-black/10 bg-white px-3 text-[13px]" onClick={() => setWybor({ value: maMiejsce ? miejsce : null, query: maMiejsce ? "" : pola.title.trim() })}>
              {maMiejsce ? "Zmień" : "Dodaj miejsce"}
            </Button>
            {maMiejsce && (
              <Button type="button" variant="ghost" aria-label="Usuń miejsce" className="h-[30px] px-3 text-[13px]" onClick={() => setMiejsce(BEZ_MIEJSCA)}>
                Usuń
              </Button>
            )}
          </div>
        </div>
        <SwitchRow label="W Kalendarzu" hint={opisBloku()} checked={wKalendarzu && (!w.ok || w.startMin !== null)} disabled={w.ok && w.startMin === null} onChange={setWKalendarzu} />
        {/* Enter w polu zapisuje */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </SportDialog>
  );
}
