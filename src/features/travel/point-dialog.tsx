"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatAmount } from "@/features/money/model";
import { FERR, FLD, LBL_12, INPUT, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { checkPoint, SUFFIX, type PointCheck, type PointDraft } from "./day-plan";
import { blockEnd, dayPoints, dayText, placeKey, timeText, tripDays, type TripPage } from "./model";
import { PlacePicker, placeText, type PickedPlace } from "./place-picker";
import { DIALOG_LABEL } from "./trip-ui";
import type { useTripSave } from "./use-trip-save";

const NO_PLACE: PickedPlace = { place: "", address: "", at: null, kind: "see", atStay: false };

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
  // Straight to the choice of a place
  place?: boolean;
  onSaved: (key: string, day: number) => void;
  onClose: () => void;
}) {
  const { data, clock, currency, timezone } = page;
  const { trip } = data;
  // The point as of opening: a data refresh does not touch the typed fields
  const [p] = useState(() => data.points.find((x) => x.id === pointId)!);
  const [fields, setFields] = useState<PointDraft>(() => ({
    title: p.title,
    start: p.startMin === null ? "" : timeText(p.startMin),
    end: p.endMin === null ? "" : timeText(p.endMin),
    cost: p.cost ? formatAmount(p.cost, p.cost % 100 ? 2 : 0) : "",
  }));
  const [day, setDay] = useState(p.day);
  const [chosen, setChosen] = useState<PickedPlace>({ place: p.place, address: p.address, at: p.at, kind: p.kind, atStay: p.atStay });
  const [inCalendar, setInCalendar] = useState(p.inCalendar);
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  // The second step: the place chosen before confirming, and the text the search starts with
  const [placeStep, setPlaceStep] = useState<{ value: PickedPlace | null; query: string } | null>(() => (place ? { value: null, query: p.title } : null));

  const hasPlace = chosen.atStay || chosen.at !== null;
  const checked = checkPoint(fields);
  const error: Extract<PointCheck, { ok: false }> | null = tried && !checked.ok ? checked : null;
  const days = tripDays(trip);
  const date = days.find((d) => d.day === day)?.date ?? trip.start;

  // After the map the focus returns to the place button, and the chosen day is visible in a long list
  const placeButton = useRef<HTMLButtonElement>(null);
  const wasPickingPlace = useRef(false);
  useEffect(() => {
    if (!placeStep && wasPickingPlace.current) placeButton.current?.focus();
    wasPickingPlace.current = placeStep !== null;
  }, [placeStep]);
  const dayList = useRef<HTMLDivElement>(null);
  useEffect(() => dayList.current?.querySelector("[data-state=on]")?.scrollIntoView({ block: "nearest" }), []);

  // The block times are counted as in the calendar
  function blockNote(): string {
    if (!trip.inCalendar) return "ten wyjazd nie trafia do Kalendarza";
    // Only the times: an empty name or a bad cost does not change the block
    const times = checkPoint({ ...fields, title: "x", cost: "" });
    if (!times.ok) return "popraw godziny";
    if (times.startMin === null) return "potrzebna godzina startu";
    const { startMin: start, endMin: end } = times;
    const blockEndMin = blockEnd(start, end, dayPoints(data, day, timezone).filter((r) => r.point?.id !== p.id).map((r) => r.startMin));
    const noEndNote = end !== null ? "" : blockEndMin - start === 60 ? ", bez „do” trwa godzinę" : ", bez „do” trwa do następnego punktu";
    return `blok ${date.slice(8)}.${date.slice(5, 7)} ${timeText(start, clock)}–${timeText(blockEndMin, clock)}${noEndNote}`;
  }

  async function submit() {
    if (!checked.ok) {
      setTried(true);
      return document.getElementById(`pe-${checked.field}`)?.focus();
    }
    const { title, startMin, endMin, cost } = checked;
    setPending(true);
    const ok = await save.savePoint(
      { id: p.id, day, startMin, endMin, title, cost, inCalendar: inCalendar && startMin !== null, ...chosen },
      day === p.day ? `Zapisano „${title}”` : `Przeniesiono „${title}” na dzień ${day}`,
    );
    setPending(false);
    if (!ok) return;
    onSaved(placeKey(trip, { ...p, ...chosen }), day);
    onClose();
  }

  const back = () => setPlaceStep(null);
  function confirm(m: PickedPlace | null) {
    if (!m) return;
    setChosen(m);
    back();
  }
  const fieldProps = (k: keyof PointDraft) => ({
    id: `pe-${k}`,
    "aria-invalid": error?.field === k,
    "aria-describedby": error?.field === k ? "pe-error" : undefined,
    autoComplete: "off",
    value: fields[k],
    onChange: (e: { target: { value: string } }) => setFields({ ...fields, [k]: e.target.value }),
  });

  if (placeStep) {
    const t = placeStep.value ? placeText(trip, placeStep.value) : { title: "Nic nie wybrano", sub: "Wybierz z listy albo kliknij mapę." };
    return (
      <SportDialog
        key="dialog"
        kk=":: punkt planu · miejsce"
        title="Wybierz miejsce"
        description=""
        className={cn("w-[min(780px,calc(100vw-32px))]", DIALOG_LABEL)}
        pending={false}
        cancelLabel="Wróć"
        onClose={back}
        info={
          <span aria-live="polite" className="mr-auto flex min-w-0 flex-1 flex-col">
            <b className="truncate font-medium">{t.title}</b>
            <small className="truncate text-[12.5px] leading-[17px] text-muted-foreground">{t.sub}</small>
          </span>
        }
        actions={
          <Button aria-disabled={!placeStep.value} className="h-9 px-4 shadow-none aria-disabled:opacity-50" onClick={() => confirm(placeStep.value)}>
            Wybierz miejsce
          </Button>
        }
      >
        <PlacePicker
          data={data}
          pointTitle={fields.title.trim()}
          query={placeStep.query}
          value={placeStep.value}
          onChange={(value) => setPlaceStep((x) => x && { ...x, value })}
          onConfirm={confirm}
        />
      </SportDialog>
    );
  }

  return (
    <SportDialog
      key="dialog"
      kk={`:: podróże · ${trip.title} · plan`}
      className={DIALOG_LABEL}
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
        <Button disabled={pending} className="h-9 px-4 shadow-none" onClick={submit}>
          Zapisz zmiany
        </Button>
      }
    >
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) void submit();
        }}
      >
        <div className={FLD}>
          <label className={LBL_12} htmlFor="pe-title">
            Co robisz
          </label>
          <Input {...fieldProps("title")} placeholder="np. Oceanarium" maxLength={120} className={cn(INPUT, "font-sans")} />
        </div>
        <div className={FLD}>
          <span className={LBL_12}>Dzień</span>
          <div ref={dayList} className="max-h-[178px] overflow-y-auto">
            <ToggleGroup type="single" spacing={1} aria-label="Dzień" value={String(day)} onValueChange={(v) => v && setDay(Number(v))} className="w-full flex-wrap gap-1.5">
              {days.map((d) => (
                <ToggleGroupItem
                  key={d.day}
                  value={String(d.day)}
                  className="h-auto min-w-[84px] flex-[1_1_84px] flex-col items-start gap-0 rounded-[6px] border border-black/10 bg-white px-2.5 py-1.5 text-[13px] leading-5 text-[#18181b] hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:ring-inset data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[inset_0_0_0_1px_#18181b]"
                >
                  <b className="font-medium">{`Dzień ${d.day}`}</b>
                  <small className="font-mono text-xs font-normal text-muted-foreground">{dayText(d.date)}</small>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className={FLD}>
            <label className={LBL_12} htmlFor="pe-start">
              Od
            </label>
            <Input {...fieldProps("start")} placeholder="09:30" className={INPUT} />
          </div>
          <div className={FLD}>
            <label className={LBL_12} htmlFor="pe-end">
              Do
            </label>
            <Input {...fieldProps("end")} placeholder="nieobowiązkowe" className={cn(INPUT, "placeholder:font-sans")} />
          </div>
          <div className={FLD}>
            <label className={LBL_12} htmlFor="pe-cost">
              Koszt
            </label>
            <span className="relative">
              <Input {...fieldProps("cost")} inputMode="decimal" placeholder="0" className={cn(INPUT, "pr-9")} />
              <i className={SUFFIX}>{currency}</i>
            </span>
          </div>
        </div>
        {error && (
          <p id="pe-error" role="alert" className={FERR}>
            {error.message}
          </p>
        )}
        <div className={FLD}>
          <span className={LBL_12}>Miejsce</span>
          <div className="flex items-center gap-2.5 rounded-[8px] border border-black/10 py-2 pr-2.5 pl-3">
            <MapPin aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-medium">{hasPlace ? placeText(trip, chosen).title : "Bez adresu"}</b>
              <small className="truncate text-[12.5px] leading-[17px] text-muted-foreground">
                {hasPlace ? placeText(trip, chosen).sub : trip.stayAt ? "na mapie stanie przy noclegu" : "bez miejsca nie będzie go na mapie"}
              </small>
            </span>
            <Button ref={placeButton} type="button" variant="outline" className="h-[30px] border-black/10 bg-white px-3 text-[13px]" onClick={() => setPlaceStep({ value: hasPlace ? chosen : null, query: hasPlace ? "" : fields.title.trim() })}>
              {hasPlace ? "Zmień" : "Dodaj miejsce"}
            </Button>
            {hasPlace && (
              <Button type="button" variant="ghost" aria-label="Usuń miejsce" className="h-[30px] px-3 text-[13px]" onClick={() => setChosen(NO_PLACE)}>
                Usuń
              </Button>
            )}
          </div>
        </div>
        <SwitchRow label="W Kalendarzu" hint={blockNote()} checked={inCalendar && (!checked.ok || checked.startMin !== null)} disabled={checked.ok && checked.startMin === null} onChange={setInCalendar} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </SportDialog>
  );
}
