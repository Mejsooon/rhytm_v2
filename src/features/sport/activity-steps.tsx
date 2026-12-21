"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKinds, durationLabel, parseActivityTime, type ActivityKind, type ActivityKindRow } from "./activities";
import { saveActivity, saveKindColor } from "./activity-actions";
import { metKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import { hhmm, parseHour, parseKm, type IsoDate, type SportItem } from "./model";
import { deleteItems } from "./session-actions";
import { SAVE_ERROR, FERR, FLD, LBL_12 as LBL, INPUT, useSave, useUndoToast } from "./sport-dialog";
import { DayPicker, HowFields, TILE_ROW, INPUT_UNIT, WeekAfter, MUTED_BUTTON } from "./steps";
import { shortDay } from "./week-model";

const DURATIONS = [45, 60, 75, 90, 120];

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <ToggleGroup type="single" aria-label="Kolor sportu" value={value} onValueChange={(v) => v && onChange(v)} spacing={2}>
      {ACTIVITY_COLORS.map((c, i) => (
        <ToggleGroupItem
          key={c}
          value={c}
          aria-label={`Kolor ${i + 1}`}
          className="size-6 min-w-6 rounded-[6px] bg-(--c) p-0 hover:bg-(--c) data-[state=on]:bg-(--c) data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
          style={{ "--c": c } as React.CSSProperties}
        />
      ))}
    </ToggleGroup>
  );
}

export function ActivitySteps({
  date,
  start,
  today,
  profile,
  kinds,
  items,
  flush,
  onClose,
}: {
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  kinds: ActivityKindRow[];
  // Dots at days that already have something saved
  items: SportItem[];
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [step, setStep] = useState(1);
  const [view, setView] = useState<"list" | "custom" | "colors">("list");
  // A sport added in this dialog, before fresh data comes from the server
  const [added, setAdded] = useState<ActivityKind | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [sport, setSport] = useState<string | null>(null);
  const [custom, setCustom] = useState({ name: "", color: ACTIVITY_COLORS[0], hasDistance: false });
  const [day, setDay] = useState<IsoDate>(date);
  const [time, setTime] = useState(start);
  const [duration, setDuration] = useState("1:00");
  const [km, setKm] = useState("");
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  const saved = activityKinds(kinds);
  const newKinds = added && !saved.some((k) => k.name.toLowerCase() === added.name.toLowerCase()) ? [added] : [];
  const allKinds = [...saved, ...newKinds].map((k) => ({ ...k, color: colors[k.name] ?? k.color }));
  const selected = allKinds.find((k) => k.name === sport) ?? null;
  const painted = selected ?? allKinds[0];

  const startMin = parseHour(time);
  const seconds = parseActivityTime(duration);
  const distance = selected?.hasDistance ? parseKm(km) : null;
  const badDistance = Boolean(selected?.hasDistance) && km.trim() !== "" && !distance;
  const scheduleError =
    startMin === null
      ? "Godzina startu jako gg:mm, np. 07:30."
      : seconds === null
        ? "Czas trwania jako g:mm, np. 1:15."
        : badDistance
          ? "Podaj dystans w kilometrach, np. 25,5."
          : "";
  const kcal = selected && metKcal(selected.met, seconds, profile.weightKg);

  function addCustom() {
    const name = custom.name.trim();
    if (name === "") return;
    // A listed name is the same sport: it keeps its color and distance
    const known = allKinds.find((k) => k.name.toLowerCase() === name.toLowerCase());
    if (!known) {
      setAdded({ ...custom, name, met: 5 });
      // Listed at once, so that it can also be planned without saving a workout
      void saveKindColor(name, custom.color, custom.hasDistance)
        .catch(() => ({ ok: false as const, message: SAVE_ERROR }))
        .then((r) => !r.ok && toast.error(r.message));
    }
    setSport(known?.name ?? name);
    setView("list");
    setStep(2);
  }

  async function changeColor(k: ActivityKind, color: string) {
    setColors((s) => ({ ...s, [k.name]: color }));
    const result = await saveKindColor(k.name, color).catch(() => ({ ok: false as const, message: SAVE_ERROR }));
    if (result.ok) return;
    setColors((s) => ({ ...s, [k.name]: k.color }));
    toast.error(result.message);
  }

  async function save() {
    setTried(true);
    if (!selected || startMin === null || seconds === null || difficulty === null) return;
    setError("");
    const result = await send(() =>
      saveActivity({
        kind: selected.name,
        color: selected.color,
        hasDistance: selected.hasDistance,
        done: true,
        date: day,
        start: hhmm(startMin),
        durationS: seconds,
        distanceKm: distance,
        difficulty,
        note,
        showInCalendar: true,
      }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { id } = result;
    undoToast(`Zapisano „${selected.name}” · ${shortDay(day)}`, id ? () => deleteItems({ sessionIds: [id], occurrences: [] }) : undefined);
    onClose();
  }

  const leftButton = (text: string, action: () => void) => (
    <Button variant="ghost" className="mr-auto px-4" onClick={action}>
      {text}
    </Button>
  );
  return (
    <StepDialog
      kick="zapisz inny sport"
      step={step}
      of={3}
      view={step === 1 ? view : ""}
      title={step === 2 ? "Kiedy i jak długo?" : step === 3 ? "Jak było?" : view === "custom" ? "Własny sport" : view === "colors" ? "Kolory sportów" : "Jaki sport?"}
      crumbs={[sport ?? "", `${shortDay(day)}, ${time}${seconds !== null ? ` · ${durationLabel(seconds / 60)}` : ""}`].slice(0, step - 1)}
      left={
        step > 1
          ? undefined
          : view === "custom"
            ? leftButton("← Wszystkie sporty", () => setView("list"))
            : leftButton(view === "colors" ? "Gotowe" : "Zmień kolory", () => setView(view === "colors" ? "list" : "colors"))
      }
      error={error}
      pending={pending}
      onStep={(n) => {
        setStep(n);
        setView("list");
        setError("");
      }}
      onClose={onClose}
      actions={
        step === 3 ? (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={difficulty === null} disabled={pending} onClick={() => void save()}>
            Zapisz trening
          </Button>
        ) : step === 2 ? (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={scheduleError !== ""} onClick={() => scheduleError === "" && setStep(3)}>
            Dalej
          </Button>
        ) : (
          view === "custom" && (
            <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={custom.name.trim() === ""} onClick={addCustom}>
              Dodaj sport
            </Button>
          )
        )
      }
    >
      {step === 1 && view !== "custom" && (
        <>
          <ToggleGroup type="single" aria-label="Sport" value={view === "colors" ? painted.name : (sport ?? "")} spacing={2} className="grid w-full flex-none grid-cols-3">
            {allKinds.map((k) => (
              <ToggleGroupItem
                key={k.name}
                value={k.name}
                className={TILE_ROW}
                onClick={() => {
                  setSport(k.name);
                  // A click goes on also for the sport that is already selected
                  if (view === "list") setStep(2);
                }}
              >
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: k.color }} />
                <b>{k.name}</b>
              </ToggleGroupItem>
            ))}
            {view === "list" && (
              <Button
                variant="outline"
                className={cn(TILE_ROW, "border-dashed text-[#52525b] shadow-none has-[>svg]:px-3")}
                onClick={() => {
                  setCustom({ ...custom, name: "" });
                  setView("custom");
                }}
              >
                <Plus aria-hidden="true" className="size-[15px] flex-none" />
                <b>Własny sport</b>
              </Button>
            )}
          </ToggleGroup>
          {view === "colors" && (
            <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[12px] bg-[#fafafa] px-3 py-2.5">
              <span className={LBL}>{painted.name}</span>
              <ColorPicker value={painted.color} onChange={(c) => void changeColor(painted, c)} />
              <span className="text-xs text-muted-foreground">w kalendarzu i na liście</span>
            </div>
          )}
        </>
      )}
      {step === 1 && view === "custom" && (
        <>
          <label className={FLD}>
            <span className={LBL}>Nazwa</span>
            <Input
              className="h-9 rounded-[6px] border-black/10 px-2.5"
              maxLength={40}
              placeholder="np. Kalistenika"
              autoComplete="off"
              value={custom.name}
              onChange={(e) => setCustom({ ...custom, name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && addCustom()}
            />
          </label>
          <span className={cn(LBL, "mt-2")}>Kolor</span>
          <ColorPicker value={custom.color} onChange={(color) => setCustom({ ...custom, color })} />
          <label className="mt-1 flex w-fit cursor-pointer items-center gap-2 text-[13px]">
            <Checkbox checked={custom.hasDistance} onCheckedChange={(v) => setCustom({ ...custom, hasDistance: v === true })} />
            Z dystansem
          </label>
        </>
      )}
      {step === 2 && (
        <>
          <DayPicker value={day} onChange={setDay} today={today} weekStart={profile.weekStart} past items={items.filter((i) => !i.planned)} />
          <div className="flex flex-none flex-wrap items-end gap-2.5">
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Start</span>
              <Input className={INPUT} placeholder="gg:mm" autoComplete="off" value={time} aria-invalid={startMin === null} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Czas trwania</span>
              <Input className={INPUT} placeholder="g:mm" autoComplete="off" value={duration} aria-invalid={seconds === null} onChange={(e) => setDuration(e.target.value)} />
            </label>
            {selected?.hasDistance && (
              <label className={cn(FLD, "w-[116px]")}>
                <span className={LBL}>Dystans</span>
                <span className="relative block">
                  <Input className={cn(INPUT, "pr-9")} placeholder="0,0" inputMode="decimal" autoComplete="off" value={km} aria-invalid={badDistance} onChange={(e) => setKm(e.target.value)} />
                  <i aria-hidden="true" className={INPUT_UNIT}>
                    km
                  </i>
                </span>
              </label>
            )}
            {startMin !== null && seconds !== null && (
              <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">{`do ${hhmm((startMin + seconds / 60) % 1440)}`}</span>
            )}
          </div>
          <ToggleGroup
            type="single"
            aria-label="Czas trwania"
            value={seconds === null ? "" : String(seconds / 60)}
            onValueChange={(v) => v && setDuration(`${Math.floor(Number(v) / 60)}:${String(Number(v) % 60).padStart(2, "0")}`)}
            spacing={1.5}
            className="flex-none flex-wrap"
          >
            {DURATIONS.map((c) => (
              <ToggleGroupItem key={c} value={String(c)} className={CHIP}>
                {durationLabel(c)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {scheduleError && (
            <p role="alert" className={FERR}>
              {scheduleError}
            </p>
          )}
        </>
      )}
      {step === 3 && (
        <HowFields
          difficulty={difficulty}
          onDifficulty={setDifficulty}
          missing={tried}
          note={note}
          onNote={setNote}
          placeholder={sport === "Tenis" ? "z kim, wynik, co poprawić" : "jak poszło, co poprawić"}
          footer={<WeekAfter km={null} goal={null} kcal={kcal !== null ? `≈ ${kcal} kcal ponad spoczynek` : ""} />}
        />
      )}
    </StepDialog>
  );
}
