"use client";

import { useState, type KeyboardEvent } from "react";

import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP, RGI } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { saveExercise, type ExerciseInput, type ExerciseTargets } from "./exercise-actions";
import { fromLibrary, MUSCLE_GROUPS, EQUIPMENT, type CatalogItem } from "./library";
import { DEFAULT_REST_S, EXERCISE_KINDS, formatRest, parseRest, type ExerciseKind } from "./model";
import { FERR, FLD, LBL_12 as LBL, INPUT, SportDialog, useSave } from "./sport-dialog";

export const exerciseInput = (c: CatalogItem): ExerciseInput => ({
  ...(c.id && { id: c.id }),
  name: c.name,
  group: c.group as ExerciseInput["group"],
  equipment: c.equipment as ExerciseInput["equipment"],
  kind: c.kind,
  restS: c.restS,
  note: c.note,
});

export function ExerciseDialog({
  item = null,
  name = "",
  group = "",
  restS = DEFAULT_REST_S,
  used = false,
  catalog,
  saveLabel = "Dodaj ćwiczenie",
  flush,
  onSaved,
  onClose,
}: {
  // null = new exercise, with the name and muscle group already filled
  item?: CatalogItem | null;
  name?: string;
  group?: string;
  // The rest used when the exercise has none of its own
  restS?: number;
  // Has completed sets, so the measurement is locked
  used?: boolean;
  // All exercises, also hidden ones: a name must not repeat
  catalog: CatalogItem[];
  saveLabel?: string;
  // Unsent values go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  // `previous`: state before the edit, null = new exercise; `targets`: set targets for undo. The caller closes the
  // dialog.
  onSaved: (saved: CatalogItem, previous: CatalogItem | null, targets?: ExerciseTargets) => void;
  onClose: () => void;
}) {
  // "Utwórz nowe" in a locked edit turns the dialog into a new exercise
  const [edited, setEdited] = useState(item);
  const [f, setF] = useState({
    name: item?.name ?? name.slice(0, 60),
    group: item?.group ?? group,
    equipment: item?.equipment ?? "",
    kind: item?.kind ?? ("wr" as ExerciseKind),
    rest: formatRest(item?.restS ?? restS),
    note: item?.note ?? "",
  });
  // A new exercise is added in two steps, an edit is one dialog
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<{ field?: "name"; message: string } | null>(null);
  const { pending, save: send } = useSave(flush);

  const builtIn = edited !== null && !edited.own;
  const trimmedName = f.name.trim();
  const sameName = catalog.find((c) => c.name.toLowerCase() === trimmedName.toLowerCase() && c.name.toLowerCase() !== edited?.name.toLowerCase());
  const nameError =
    trimmedName === ""
      ? "Wpisz nazwę ćwiczenia."
      : sameName?.hidden
        ? "Takie ćwiczenie jest ukryte. Przywrócisz je w „Ćwiczeniach”."
        : sameName || (!builtIn && trimmedName.toLowerCase() !== edited?.name.toLowerCase() && fromLibrary(trimmedName))
          ? "Takie ćwiczenie już jest."
          : "";
  const rest = parseRest(f.rest);
  const shownNameError = tried && nameError ? nameError : serverError?.field === "name" ? serverError.message : "";
  const change = (patch: Partial<typeof f>) => {
    setF((s) => ({ ...s, ...patch }));
    setServerError(null);
  };

  async function save() {
    setTried(true);
    if (nameError || !f.group || (edited && rest === null)) return;
    setServerError(null);
    const newItem: CatalogItem = {
      id: edited?.id ?? null,
      name: trimmedName,
      group: f.group,
      equipment: f.equipment,
      kind: f.kind,
      own: !builtIn,
      hidden: edited?.hidden ?? false,
      restS: edited ? rest : null,
      note: f.note.trim(),
    };
    const result = await send(() => saveExercise(exerciseInput(newItem)));
    if (!result) return;
    if (!result.ok) {
      // The name is in the first step
      if (result.field === "name") setStep(1);
      return setServerError(result);
    }
    onSaved({ ...newItem, id: result.id }, edited, result.targets);
  }
  // Only the step on the screen is checked
  function next() {
    const ready = !nameError && f.group !== "";
    setTried(!ready);
    if (ready) setStep(2);
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (edited) void save();
    else next();
  };

  const chips = (label: string, options: readonly string[], value: string, onPick: (v: string) => void) => (
    <ToggleGroup type="single" aria-label={label} value={value} onValueChange={onPick} spacing={1.5} className="flex-wrap">
      {options.map((o) => (
        <ToggleGroupItem key={o} value={o} className={CHIP}>
          {o}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  const whatFields = (
    <>
      <label className={FLD}>
        <span className={LBL}>Nazwa</span>
        <Input
          className={cn(INPUT, "font-sans")}
          maxLength={60}
          placeholder="np. Rozciąganie bioder"
          autoComplete="off"
          value={f.name}
          aria-invalid={shownNameError !== ""}
          onChange={(e) => change({ name: e.target.value })}
          onKeyDown={enter}
        />
      </label>
      {shownNameError && (
        <p role="alert" className={FERR}>
          {shownNameError}
        </p>
      )}
      <div className="mt-1.5 flex flex-none flex-col gap-2">
        <span className={LBL}>Partia mięśni</span>
        {chips("Partia mięśni", MUSCLE_GROUPS, f.group, (v) => v && change({ group: v }))}
        {tried && !f.group && (
          <p role="alert" className={FERR}>
            Wybierz partię mięśni.
          </p>
        )}
      </div>
      <div className="mt-1.5 flex flex-none flex-col gap-2">
        <span className={LBL}>Sprzęt · opcjonalnie</span>
        {chips("Sprzęt", EQUIPMENT, f.equipment, (v) => change({ equipment: v }))}
      </div>
    </>
  );
  const measureField = (
    <div className="mt-1.5 flex flex-none flex-col gap-2">
      <span className={LBL}>Jak mierzysz serię</span>
      {edited && used ? (
        <div className="flex items-center gap-2 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
          <span className="flex-1">
            <b className="font-semibold">{EXERCISE_KINDS[f.kind].label}</b>. Masz już zapisane serie tego ćwiczenia, więc sposobu mierzenia nie zmienisz.
          </span>
          <Button
            variant="outline"
            size="sm"
            className="flex-none border-black/10 bg-white text-[13.5px]"
            onClick={() => {
              setEdited(null);
              setTried(false);
              change({ name: "", note: "" });
            }}
          >
            Utwórz nowe
          </Button>
        </div>
      ) : (
        <RadioGroup aria-label="Jak mierzysz serię" value={f.kind} onValueChange={(v) => change({ kind: v as ExerciseKind })} className="grid-cols-2 gap-2">
          {(Object.keys(EXERCISE_KINDS) as ExerciseKind[]).map((k) => (
            <label key={k} className={cn(RGI, "gap-3 py-[9px] last:col-span-2 has-data-[state=checked]:bg-[#f6faf7]")}>
              <RadioGroupItem
                value={k}
                className="mt-0.5 border-[1.5px] shadow-none data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden"
              />
              <span>
                <b className="block text-sm leading-5 font-medium">{EXERCISE_KINDS[k].label}</b>{" "}
                <small className="block text-xs leading-4 text-muted-foreground">{EXERCISE_KINDS[k].hint}</small>
              </span>
            </label>
          ))}
        </RadioGroup>
      )}
    </div>
  );

  if (!edited)
    return (
      <StepDialog
        kick="nowe ćwiczenie"
        step={step}
        of={2}
        title={step === 1 ? "Jakie to ćwiczenie?" : "Jak mierzysz serię?"}
        crumbs={step === 1 ? [] : [`${trimmedName} · ${f.group}`]}
        error={serverError && !serverError.field ? serverError.message : undefined}
        pending={pending}
        onStep={setStep}
        onClose={onClose}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step === 1 ? next() : void save())}>
            {step === 1 ? "Dalej" : saveLabel}
          </Button>
        }
      >
        {step === 1 ? whatFields : measureField}
      </StepDialog>
    );

  return (
    <SportDialog
      title={builtIn ? f.name : "Edytuj ćwiczenie"}
      description={
        builtIn
          ? `${[f.group, f.equipment.toLowerCase()].filter(Boolean).join(" · ")}. W gotowym ćwiczeniu zmienisz przerwę i notatkę.`
          : "Zmiana obejmie wszystkie szablony i treningi, także stare."
      }
      pending={pending}
      onClose={onClose}
      info={
        serverError &&
        !serverError.field && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {serverError.message}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          Zapisz zmiany
        </Button>
      }
    >
      {!builtIn && whatFields}
      {!builtIn && measureField}
      <div className="mt-1.5 grid flex-none grid-cols-[130px_1fr] gap-2.5">
        <label className={FLD}>
          <span className={LBL}>Przerwa po serii</span>
          <Input
            className={INPUT}
            placeholder="m:ss"
            autoComplete="off"
            value={f.rest}
            aria-invalid={tried && rest === null}
            onChange={(e) => change({ rest: e.target.value })}
            onKeyDown={enter}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Notatka · opcjonalnie</span>
          <Input
            className={cn(INPUT, "font-sans")}
            maxLength={500}
            placeholder="np. ławka na 3. otworze"
            autoComplete="off"
            value={f.note}
            onChange={(e) => change({ note: e.target.value })}
            onKeyDown={enter}
          />
        </label>
      </div>
      {tried && rest === null && (
        <p role="alert" className={FERR}>
          Przerwę wpisz jako m:ss, np. 1:30.
        </p>
      )}
    </SportDialog>
  );
}
