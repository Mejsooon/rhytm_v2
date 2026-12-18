"use client";

// Okna wpisu siłowni (CMGymLog: pick, fin) i ikona ćwiczenia. Rama i pola z sport-dialog.
import { useState } from "react";
import { Check, Search, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
import { catalogMeta, MUSCLE_GROUPS, type CatalogItem } from "./library";
import { FERR, FLD, LBL, POLE, SportDialog, SwitchRow } from "./sport-dialog";
import { RequiredRpe, WYL } from "./steps";

const KOLORY: Record<string, string> = {
  Klatka: "bg-[#fff1e8] text-[#9a3412]",
  Barki: "bg-[#eef2fd] text-[#1d3b8f]",
  Triceps: "bg-[#f3effe] text-[#5b21b6]",
  Plecy: "bg-[#ecf5ee] text-[#2f5239]",
  Nogi: "bg-[#fdf6dc] text-[#713f12]",
  Biceps: "bg-[#fdecf3] text-[#9d174d]",
  Inne: "bg-[#f4f4f5] text-[#52525b]",
};

// .exi.sm: inicjały ćwiczenia w kolorze partii
export function ExerciseIcon({ name, group, className }: { name: string; group: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-7 flex-none place-items-center rounded-[8px] text-[11px] font-bold tracking-[.02em]", KOLORY[group] ?? "bg-[#f1f5f9] text-[#334155]", className)}
    >
      {(name.split(" ").filter((s) => s.length > 2).slice(0, 2).map((s) => s[0]).join("") || name.slice(0, 1)).toUpperCase()}
    </span>
  );
}

// Ostatni wiersz listy wyboru (tu i w edytorze szablonu): otwiera okno nowego ćwiczenia
export function NewExerciseRow({ label, hint, hintClass = "text-xs leading-4 text-[#52525b]", onClick }: { label: string; hint: string; hintClass?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-none cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left outline-none hover:bg-[#f4f4f5] focus-visible:shadow-[inset_0_0_0_2px_#3f7350]"
    >
      <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[11px] font-bold text-[#52525b]">
        +
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="truncate text-sm leading-5 font-medium">{label}</b>
        <span className={cn("truncate", hintClass)}>{hint}</span>
      </span>
    </button>
  );
}

export function ExercisePickDialog({
  catalog,
  inWorkout,
  onClose,
  onAdd,
  onNew,
  selected,
  onSelect,
}: {
  catalog: CatalogItem[];
  inWorkout: string[];
  onClose: () => void;
  onAdd: (names: string[]) => void;
  // „Utwórz „…”” i „Nowe ćwiczenie”: otwiera okno ćwiczenia z tą nazwą i partią
  onNew: (name: string, group: string) => void;
  selected: string[];
  onSelect: (names: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [filtr, setFiltr] = useState("Wszystkie");
  const szukane = q.trim().toLowerCase();
  // Nazwa nowego ćwiczenia; zajętej nie proponujemy
  const nazwa = catalog.some((p) => p.name.toLowerCase() === szukane) ? "" : q.trim();
  const wTreningu = new Set(inWorkout.map((n) => n.toLowerCase()));
  const lista = catalog.filter((p) => !p.hidden && (filtr === "Wszystkie" || p.group === filtr) && bezOgonkow(p.name).includes(bezOgonkow(szukane)));

  return (
    <SportDialog
      title="Dodaj ćwiczenie"
      description="Zaznacz jedno lub kilka. Każde dodamy z 3 seriami."
      wide
      pending={false}
      onClose={onClose}
      info={<span className="mr-auto text-xs text-[#52525b]">{selected.length ? `Zaznaczone: ${selected.length}` : "Nic nie zaznaczono"}</span>}
      actions={
        <Button className="px-4" disabled={selected.length === 0} onClick={() => onAdd(selected)}>
          {selected.length ? `Dodaj ${selected.length}` : "Dodaj"}
        </Button>
      }
    >
      <label className="flex h-9 flex-none items-center gap-1.5 rounded-[8px] border border-[#e4e4e7] px-2.5 text-muted-foreground focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
        <Search aria-hidden="true" className="size-[15px] flex-none" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Szukaj ćwiczenia…"
          aria-label="Szukaj ćwiczenia"
          className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-foreground outline-none"
        />
      </label>
      <ToggleGroup type="single" aria-label="Partia mięśni" value={filtr} onValueChange={(v) => v && setFiltr(v)} spacing={1.5} className="flex-none flex-wrap">
        {["Wszystkie", ...MUSCLE_GROUPS].map((p) => (
          <ToggleGroupItem key={p} value={p} className={CHIP}>
            {p}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {/* Stała wysokość, żeby okno nie skakało przy filtrowaniu */}
      <div role="group" aria-label="Ćwiczenia" className="mt-1 flex h-[320px] flex-none flex-col gap-0.5 overflow-y-auto">
        {lista.map((p) => {
          const jest = wTreningu.has(p.name.toLowerCase());
          const zaznaczone = selected.includes(p.name);
          return (
            <button
              key={p.name}
              type="button"
              role="checkbox"
              aria-checked={zaznaczone}
              aria-disabled={jest}
              onClick={() => {
                if (!jest) onSelect(zaznaczone ? selected.filter((n) => n !== p.name) : [...selected, p.name]);
              }}
              className={cn(
                "flex w-full flex-none items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left outline-none focus-visible:shadow-[inset_0_0_0_2px_#3f7350]",
                zaznaczone && "bg-[#f6faf7]",
                jest ? "cursor-default opacity-55" : "cursor-pointer hover:bg-[#f4f4f5]",
              )}
            >
              <ExerciseIcon name={p.name} group={p.group} />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm leading-5 font-medium">{p.name}</b>
                <span className="block truncate text-xs leading-4 text-[#52525b]">{catalogMeta(p)}</span>
              </span>
              {jest ? (
                <span className="inline-flex h-6 items-center rounded-[4px] bg-[#f4f4f5] px-[9px] text-xs font-medium text-[#52525b]">w treningu</span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn("grid size-4 flex-none place-items-center rounded-[4px] border-[1.5px] border-[#8a8a86] bg-white", zaznaczone && "border-[#18181b] bg-[#18181b] text-white")}
                >
                  {zaznaczone && <Check size={12} strokeWidth={3} />}
                </span>
              )}
            </button>
          );
        })}
        {lista.length === 0 && <p className="m-0 px-2 py-3.5 text-[13px] leading-[18px] text-[#52525b]">{q.trim() ? `Nie ma „${q.trim()}” na liście.` : "Nie ma jeszcze ćwiczeń tej partii."}</p>}
        <NewExerciseRow label={nazwa ? `Utwórz „${nazwa}”` : "Nowe ćwiczenie"} hint="podasz partię, sprzęt i sposób mierzenia" onClick={() => onNew(nazwa, filtr === "Wszystkie" ? "" : filtr)} />
      </div>
    </SportDialog>
  );
}

export function FinishDialog({
  description,
  stats,
  records,
  empty,
  difficulty,
  onDifficulty,
  note,
  onNote,
  templateName,
  template,
  onTemplate,
  newTemplateName,
  error,
  pending,
  onCancel,
  onFinish,
}: {
  description: string;
  stats: [string, string][];
  // „Wyciskanie na ławce 72,5 kg × 5”
  records: string[];
  // Serie bez wyniku
  empty: number;
  difficulty: number | null;
  onDifficulty: (n: number | null) => void;
  note: string;
  onNote: (v: string) => void;
  // Szablon treningu; null = trening bez szablonu, więc proponujemy nowy
  templateName: string | null;
  template: boolean;
  onTemplate: (v: boolean) => void;
  newTemplateName: string;
  error: string;
  pending: boolean;
  onCancel: () => void;
  onFinish: () => void;
}) {
  const [proba, setProba] = useState(false);
  return (
    <SportDialog
      title="Zapisać trening?"
      description={description}
      mono
      cancelLabel="Wróć do edycji"
      pending={pending}
      onClose={onCancel}
      info={
        error && (
          <p role="alert" className={cn(FERR, "w-full")}>
            {error}
          </p>
        )
      }
      actions={
        <Button className={cn("px-4", WYL)} aria-disabled={difficulty === null} disabled={pending} onClick={() => (difficulty === null ? setProba(true) : onFinish())}>
          Zapisz trening
        </Button>
      }
    >
      <div className="grid flex-none grid-cols-[repeat(5,auto)] gap-px overflow-hidden rounded-[12px] border border-[#f0f0f2] bg-[#f0f0f2]">
        {stats.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5 bg-[#fafafa] px-3 py-2.5">
            <span className="text-xs leading-4 text-[#52525b]">{k}</span>
            <b className="text-lg leading-6 font-semibold tracking-[-.01em] whitespace-nowrap tabular-nums">{v}</b>
          </div>
        ))}
      </div>
      {records.map((r) => (
        <div key={r} className="flex flex-none items-start gap-2 rounded-[10px] bg-[#fdf6dc] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
          <Trophy aria-hidden="true" className="mt-px size-[15px] flex-none" />
          <span>
            <b className="font-semibold">Nowy rekord</b> · {r}
          </span>
        </div>
      ))}
      {empty > 0 && <p className="m-0 text-xs leading-4 text-[#52525b]">{`Puste serie (${empty}) nie zostaną zapisane.`}</p>}
      <RequiredRpe value={difficulty} onChange={onDifficulty} missing={proba} />
      <label className={FLD}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input className={cn(POLE, "font-sans")} value={note} maxLength={1000} placeholder="samopoczucie, co poprawić" onChange={(e) => onNote(e.target.value)} />
      </label>
      {templateName !== null ? (
        <SwitchRow
          label={`Zaktualizuj szablon ${templateName}`}
          hint="dzisiejsze ćwiczenia i liczba serii staną się planem na następny raz"
          checked={template}
          onChange={onTemplate}
        />
      ) : (
        <SwitchRow label="Zapisz jako szablon" hint={`ćwiczenia i liczba serii trafią do szablonu „${newTemplateName}”`} checked={template} onChange={onTemplate} />
      )}
    </SportDialog>
  );
}
