"use client";

// Okno ćwiczenia (CMExerciseNew): nowe albo edycja, to samo w szablonie, treningu, na stronie „Ćwiczenia” i na stronie
// ćwiczenia. W gotowym ćwiczeniu zmienia się tylko przerwa i notatka, a po zapisanych seriach nie zmienia się pomiar.
import { useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP, RGI } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { saveExercise, type ExerciseInput, type ExerciseTargets } from "./exercise-actions";
import { fromLibrary, MUSCLE_GROUPS, EQUIPMENT, type CatalogItem } from "./library";
import { DEFAULT_REST_S, EXERCISE_KINDS, formatRest, parseRest, type ExerciseKind } from "./model";
import { FERR, FLD, LBL, POLE, SportDialog, useSave } from "./sport-dialog";

// Ćwiczenie z katalogu jako dane zapisu (okno i „Cofnij”)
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
  // null = nowe ćwiczenie, z wpisaną już nazwą i partią
  item?: CatalogItem | null;
  name?: string;
  group?: string;
  // Przerwa, gdy ćwiczenie nie ma własnej
  restS?: number;
  // Ma zapisane serie, więc pomiar jest zablokowany
  used?: boolean;
  // Wszystkie ćwiczenia, także ukryte: nazwa nie może się powtórzyć
  catalog: CatalogItem[];
  saveLabel?: string;
  // Niewysłane wpisy idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // `przed`: stan sprzed edycji, null = nowe ćwiczenie; `targets`: cele serii do „Cofnij”. Okno zamyka wołający.
  onSaved: (zapisane: CatalogItem, przed: CatalogItem | null, targets?: ExerciseTargets) => void;
  onClose: () => void;
}) {
  // „Utwórz nowe” z zablokowanej edycji zamienia okno w nowe ćwiczenie
  const [edytowane, setEdytowane] = useState(item);
  const [f, setF] = useState({
    name: item?.name ?? name.slice(0, 60),
    group: item?.group ?? group,
    equipment: item?.equipment ?? "",
    kind: item?.kind ?? ("wr" as ExerciseKind),
    rest: formatRest(item?.restS ?? restS),
    note: item?.note ?? "",
  });
  const [proba, setProba] = useState(false);
  const [zSerwera, setZSerwera] = useState<{ field?: "name"; message: string } | null>(null);
  const { pending, save: wyslij } = useSave(flush);

  const gotowe = edytowane !== null && !edytowane.own;
  const nazwa = f.name.trim();
  const taSama = catalog.find((c) => c.name.toLowerCase() === nazwa.toLowerCase() && c.name.toLowerCase() !== edytowane?.name.toLowerCase());
  const bladNazwy =
    nazwa === ""
      ? "Wpisz nazwę ćwiczenia."
      : taSama?.hidden
        ? "Takie ćwiczenie jest ukryte. Przywrócisz je w „Ćwiczeniach”."
        : taSama || (!gotowe && nazwa.toLowerCase() !== edytowane?.name.toLowerCase() && fromLibrary(nazwa))
          ? "Takie ćwiczenie już jest."
          : "";
  const przerwa = parseRest(f.rest);
  const pokazNazwe = proba && bladNazwy ? bladNazwy : zSerwera?.field === "name" ? zSerwera.message : "";
  const zmien = (z: Partial<typeof f>) => {
    setF((s) => ({ ...s, ...z }));
    setZSerwera(null);
  };

  async function zapisz() {
    setProba(true);
    if (bladNazwy || !f.group || (edytowane && przerwa === null)) return;
    setZSerwera(null);
    const nowe: CatalogItem = {
      id: edytowane?.id ?? null,
      name: nazwa,
      group: f.group,
      equipment: f.equipment,
      kind: f.kind,
      own: !gotowe,
      hidden: edytowane?.hidden ?? false,
      restS: edytowane ? przerwa : null,
      note: f.note.trim(),
    };
    const w = await wyslij(() => saveExercise(exerciseInput(nowe)));
    if (!w) return;
    if (!w.ok) return setZSerwera(w);
    onSaved({ ...nowe, id: w.id }, edytowane, w.targets);
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void zapisz();
  };

  const chipy = (etykieta: string, opcje: readonly string[], wartosc: string, ustaw: (v: string) => void) => (
    <ToggleGroup type="single" aria-label={etykieta} value={wartosc} onValueChange={ustaw} spacing={1.5} className="flex-wrap">
      {opcje.map((o) => (
        <ToggleGroupItem key={o} value={o} className={CHIP}>
          {o}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  return (
    <SportDialog
      title={gotowe ? f.name : edytowane ? "Edytuj ćwiczenie" : "Nowe ćwiczenie"}
      description={
        gotowe
          ? `${[f.group, f.equipment.toLowerCase()].filter(Boolean).join(" · ")}. W gotowym ćwiczeniu zmienisz przerwę i notatkę.`
          : edytowane
            ? "Zmiana obejmie wszystkie szablony i treningi, także stare."
            : "Zapiszemy je w „Ćwiczeniach”. Użyjesz go w każdym szablonie i treningu."
      }
      pending={pending}
      onClose={onClose}
      info={
        zSerwera &&
        !zSerwera.field && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {zSerwera.message}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {edytowane ? "Zapisz zmiany" : saveLabel}
        </Button>
      }
    >
      {!gotowe && (
        <>
          <label className={FLD}>
            <span className={LBL}>Nazwa</span>
            <Input
              className={cn(POLE, "font-sans")}
              maxLength={60}
              placeholder="np. Rozciąganie bioder"
              autoComplete="off"
              value={f.name}
              aria-invalid={pokazNazwe !== ""}
              onChange={(e) => zmien({ name: e.target.value })}
              onKeyDown={enter}
            />
          </label>
          {pokazNazwe && (
            <p role="alert" className={FERR}>
              {pokazNazwe}
            </p>
          )}
          <div className="mt-1.5 flex flex-none flex-col gap-2">
            <span className={LBL}>Partia mięśni</span>
            {chipy("Partia mięśni", MUSCLE_GROUPS, f.group, (v) => v && zmien({ group: v }))}
            {proba && !f.group && (
              <p role="alert" className={FERR}>
                Wybierz partię mięśni.
              </p>
            )}
          </div>
          <div className="mt-1.5 flex flex-none flex-col gap-2">
            <span className={LBL}>Sprzęt · opcjonalnie</span>
            {chipy("Sprzęt", EQUIPMENT, f.equipment, (v) => zmien({ equipment: v }))}
          </div>
          <div className="mt-1.5 flex flex-none flex-col gap-2">
            <span className={LBL}>Jak mierzysz serię</span>
            {edytowane && used ? (
              <div className="flex items-center gap-2 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
                <span className="flex-1">
                  <b className="font-semibold">{EXERCISE_KINDS[f.kind].label}</b>. Masz już zapisane serie tego ćwiczenia, więc sposobu mierzenia nie zmienisz.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-none border-black/10 bg-white text-[13.5px]"
                  onClick={() => {
                    setEdytowane(null);
                    setProba(false);
                    zmien({ name: "", note: "" });
                  }}
                >
                  Utwórz nowe
                </Button>
              </div>
            ) : (
              <RadioGroup aria-label="Jak mierzysz serię" value={f.kind} onValueChange={(v) => zmien({ kind: v as ExerciseKind })} className="grid-cols-2 gap-2">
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
        </>
      )}
      {edytowane && (
        <>
          <div className="mt-1.5 grid flex-none grid-cols-[130px_1fr] gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Przerwa po serii</span>
              <Input
                className={POLE}
                placeholder="m:ss"
                autoComplete="off"
                value={f.rest}
                aria-invalid={proba && przerwa === null}
                onChange={(e) => zmien({ rest: e.target.value })}
                onKeyDown={enter}
              />
            </label>
            <label className={FLD}>
              <span className={LBL}>Notatka · opcjonalnie</span>
              <Input
                className={cn(POLE, "font-sans")}
                maxLength={500}
                placeholder="np. ławka na 3. otworze"
                autoComplete="off"
                value={f.note}
                onChange={(e) => zmien({ note: e.target.value })}
                onKeyDown={enter}
              />
            </label>
          </div>
          {proba && przerwa === null && (
            <p role="alert" className={FERR}>
              Przerwę wpisz jako m:ss, np. 1:30.
            </p>
          )}
        </>
      )}
    </SportDialog>
  );
}
