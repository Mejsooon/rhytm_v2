"use client";

// Okna wpisu siłowni (CMGymLog: pick, fin) i formularz własnego ćwiczenia. Rama i pola z sport-dialog.
import { useState } from "react";
import { Check, Plus, Search, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { ExerciseInput } from "./actions";
import { EXERCISE_LIBRARY } from "./library";
import { EXERCISE_KINDS, kindOf, type ExerciseKind, type ExerciseRow } from "./model";
import { FERR, FLD, LBL, POLE, RpeScale, SportDialog, SwitchRow } from "./sport-dialog";

const PARTIE = ["Klatka", "Barki", "Plecy", "Nogi", "Biceps", "Triceps", "Brzuch"];
// „Ramiona” i „Inne” mają tylko własne ćwiczenia
const PARTIE_WLASNE = [...PARTIE, "Ramiona", "Inne"];
const SPRZET = ["Sztanga", "Hantle", "Kettlebell", "Wyciąg", "Maszyna", "Masa ciała", "Guma", "Brak / inne"];
const KOLORY: Record<string, string> = {
  Klatka: "bg-[#fff1e8] text-[#9a3412]",
  Barki: "bg-[#eef2fd] text-[#1d3b8f]",
  Triceps: "bg-[#f3effe] text-[#5b21b6]",
  Plecy: "bg-[#ecf5ee] text-[#2f5239]",
  Nogi: "bg-[#fdf6dc] text-[#713f12]",
  Biceps: "bg-[#fdecf3] text-[#9d174d]",
};

// Grupa z bazy („triceps”, „pośladki”…) → partia z makiety
function partia(group: string | null): string {
  const g = (group ?? "").toLowerCase();
  if (g === "pośladki") return "Nogi";
  return PARTIE_WLASNE.find((p) => p.toLowerCase() === g) ?? "Inne";
}

type Pozycja = { id: string | null; name: string; group: string; equipment: string; kind: ExerciseKind };

// Ćwiczenia użytkownika i biblioteki (bez duplikatów nazw)
export function exerciseCatalog(own: ExerciseRow[]): Pozycja[] {
  const wynik: Pozycja[] = own.map((e) => {
    const zBiblioteki = EXERCISE_LIBRARY.find((l) => l.name.toLowerCase() === e.name.toLowerCase());
    return {
      id: e.id,
      name: e.name,
      group: partia(e.muscle_group),
      equipment: e.equipment ?? zBiblioteki?.equipment ?? "Brak / inne",
      kind: kindOf(e),
    };
  });
  const sa = new Set(own.map((e) => e.name.toLowerCase()));
  for (const l of EXERCISE_LIBRARY) {
    if (!sa.has(l.name.toLowerCase()))
      wynik.push({ id: null, name: l.name, group: partia(l.group), equipment: l.equipment, kind: l.kind });
  }
  return wynik.sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

// .exi.sm: inicjały ćwiczenia w kolorze partii
export function ExerciseIcon({ name, group, className }: { name: string; group: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-7 flex-none place-items-center rounded-[8px] text-[10px] font-bold tracking-[.02em]", KOLORY[group] ?? "bg-[#f1f5f9] text-[#334155]", className)}
    >
      {name.split(" ").filter((s) => s.length > 2).slice(0, 2).map((s) => s[0]).join("").toUpperCase()}
    </span>
  );
}

export function ExercisePickDialog({
  exercises,
  inWorkout,
  onClose,
  onAdd,
  onNew,
  selected,
  onSelect,
}: {
  exercises: ExerciseRow[];
  inWorkout: string[];
  onClose: () => void;
  onAdd: (names: string[]) => void;
  // „Utwórz „…””: otwiera formularz z tą nazwą i partią
  onNew: (name: string, group: string) => void;
  selected: string[];
  onSelect: (names: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [filtr, setFiltr] = useState("Wszystkie");
  const szukane = q.trim().toLowerCase();
  const nazwa = q.trim() ? q.trim()[0].toUpperCase() + q.trim().slice(1) : "";
  const wTreningu = new Set(inWorkout.map((n) => n.toLowerCase()));
  const katalog = exerciseCatalog(exercises);
  const lista = katalog.filter((p) => (filtr === "Wszystkie" || p.group === filtr) && p.name.toLowerCase().includes(szukane));
  const partie = [...PARTIE, ...["Ramiona", "Inne"].filter((g) => katalog.some((p) => p.group === g))];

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
      <label className="flex h-9 flex-none items-center gap-1.5 rounded-[8px] border border-[#e4e4e7] px-2.5 text-[#71717a] focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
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
        {["Wszystkie", ...partie].map((p) => (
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
                <span className="block truncate text-xs leading-4 text-[#52525b]">{`${p.group} · ${p.equipment.toLowerCase()}`}</span>
              </span>
              {jest ? (
                <span className="inline-flex h-6 items-center rounded-[4px] bg-[#f4f4f5] px-[9px] text-xs font-medium text-[#52525b]">w treningu</span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn("grid size-4 flex-none place-items-center rounded-[4px] border-[1.5px] border-field-border bg-white", zaznaczone && "border-[#18181b] bg-[#18181b] text-white")}
                >
                  {zaznaczone && <Check size={12} strokeWidth={3} />}
                </span>
              )}
            </button>
          );
        })}
        {nazwa && !katalog.some((p) => p.name.toLowerCase() === szukane) && (
          <div className={cn("flex flex-none flex-col items-center gap-1.5", lista.length === 0 ? "py-[18px]" : "py-2")}>
            {lista.length === 0 && <span className="text-[13px] text-[#52525b]">{`Nie ma „${nazwa}” w bibliotece.`}</span>}
            <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px]" onClick={() => onNew(nazwa, filtr === "Wszystkie" ? "Inne" : filtr)}>
              <Plus aria-hidden="true" />
              {`Utwórz „${nazwa}”`}
            </Button>
          </div>
        )}
        {!nazwa && lista.length === 0 && <p className="m-0 py-[18px] text-center text-[13px] text-[#52525b]">Nie ma jeszcze ćwiczeń tej partii. Wpisz nazwę, żeby dodać własne.</p>}
      </div>
    </SportDialog>
  );
}

export function ExerciseFormDialog({
  initial,
  takenNames,
  kindWarning,
  onCancel,
  onSave,
}: {
  // id = edycja
  initial: ExerciseInput;
  takenNames: string[];
  // W treningu są wpisane serie tego ćwiczenia (zmiana rodzaju je wyczyści)
  kindWarning: boolean;
  onCancel: () => void;
  // false = zapis się nie udał, okno zostaje
  onSave: (input: ExerciseInput) => Promise<boolean>;
}) {
  const [f, setF] = useState(initial);
  const [zapisuje, setZapisuje] = useState(false);
  const nazwa = f.name.trim();
  const zajeta = takenNames.some((n) => n.toLowerCase() === nazwa.toLowerCase() && n.toLowerCase() !== initial.name.toLowerCase());

  const chipy = (etykieta: string, opcje: string[], wartosc: string, ustaw: (v: string) => void) => (
    <>
      <span className={cn(LBL, "mt-1.5")}>{etykieta}</span>
      <ToggleGroup type="single" aria-label={etykieta} value={wartosc} onValueChange={(v) => v && ustaw(v)} spacing={1.5} className="flex-none flex-wrap">
        {opcje.map((o) => (
          <ToggleGroupItem key={o} value={o} className={CHIP}>
            {o}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </>
  );

  return (
    <SportDialog
      title={initial.id ? "Edytuj ćwiczenie" : "Nowe ćwiczenie"}
      description="Rodzaj pomiaru decyduje, co wpisujesz w seriach."
      pending={zapisuje}
      onClose={onCancel}
      actions={
        <Button
          className="px-4"
          disabled={nazwa === "" || zajeta || zapisuje}
          onClick={async () => {
            setZapisuje(true);
            if (!(await onSave({ ...f, name: nazwa }))) setZapisuje(false);
          }}
        >
          {initial.id ? "Zapisz zmiany" : "Utwórz ćwiczenie"}
        </Button>
      }
    >
      <label className={FLD}>
        <span className={LBL}>Nazwa</span>
        <Input
          className={cn(POLE, "font-sans")}
          value={f.name}
          maxLength={60}
          placeholder="np. Rozciąganie"
          aria-invalid={zajeta}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
      </label>
      {zajeta && (
        <p role="alert" className={FERR}>
          Taka nazwa już istnieje.
        </p>
      )}
      <span className={cn(LBL, "mt-1.5")}>Rodzaj pomiaru</span>
      <RadioGroup aria-label="Rodzaj pomiaru" value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as ExerciseKind })} className="flex-none gap-1.5">
        {(Object.keys(EXERCISE_KINDS) as ExerciseKind[]).map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#f0f0f2] px-3 py-2 hover:bg-[#fafafa] has-[[data-state=checked]]:border-[#18181b]">
            <RadioGroupItem value={k} />
            <span>
              <b className="block text-[13px] leading-5 font-medium">{EXERCISE_KINDS[k].label}</b>
              <span className="block text-xs leading-4 text-[#71717a]">{EXERCISE_KINDS[k].hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {kindWarning && f.kind !== initial.kind && (
        <p role="alert" className="m-0 text-xs text-[#b45309]">
          Zmiana rodzaju wyczyści serie wpisane w tym treningu.
        </p>
      )}
      {chipy("Partia mięśni", PARTIE_WLASNE, partia(f.group), (v) => setF({ ...f, group: v.toLowerCase() }))}
      {chipy("Sprzęt", SPRZET, f.equipment, (v) => setF({ ...f, equipment: v }))}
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
        <Button className="px-4" disabled={pending} onClick={onFinish}>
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
      <span className={cn(LBL, "mt-1.5")}>
        Jak było? <span className="text-[#52525b]">trudność 1–10</span>
      </span>
      <RpeScale value={difficulty} onChange={onDifficulty} />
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
