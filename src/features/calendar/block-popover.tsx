"use client";

// Dymek bloku wg CMCalendar.dc.html (.popv): kategoria, tytuł, termin, odznaka statusu i powtarzania,
// zadania wystąpienia z odhaczaniem, pod nimi nawyki bloku (bez ×, nazwa prowadzi do szczegółów), przy „Do potwierdzenia” Zrobione / Niezrobione,
// notatka i stopka Edytuj / Usuń. Pod listą pole „Nowe zadanie” i, przy bloku z projektem, „Dodaj z projektu”
// (CMBlockTasks). Zapis statusu robi rodzic (kalendarz).
// Radix Popover zakotwiczony przy klikniętym bloku.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import type { HabitBlockItem } from "@/features/habits/block-items";
import {
  formatQty,
  HabitQtyPopover,
} from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import { setBlockTasks, undoBlockTasks, type BlockTasksUndo } from "@/features/projects/block-tasks";
import { addTask, deleteTask, toggleTask } from "@/features/tasks/actions";
import type { TaskRow } from "@/features/tasks/model";
import type { OccStatus } from "@/features/today/status-model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import type { BlockProject, CalendarData, CategoryRow } from "./load-calendar";
import type { Occurrence } from "./occurrences";
import { projectDot } from "./project-field";
import { ProjectTaskList, useTaskOptions, zadan } from "./project-task-list";
import { recurrenceBadge } from "./recurrence-text";
import { weekdayOf } from "./view-range";

// Termin jak w makiecie: „Wtorek, 17 listopada · 10:00–12:30”
const DNI = [
  "",
  "Poniedziałek",
  "Wtorek",
  "Środa",
  "Czwartek",
  "Piątek",
  "Sobota",
  "Niedziela",
];
const MIESIACE = [
  "",
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
const PREFIKS_TYMCZASOWY = "tmp-";
// Odznaka statusu wg STX/STS z makiety; „Częściowo” (brak w makiecie) bursztynowe jak częściowe na Dziś
const STATUS: Record<OccStatus, { tekst: string; klasa: string }> = {
  done: { tekst: "Zrobione", klasa: "bg-[#ecf5ee] text-[#2f5239]" },
  partial: { tekst: "Częściowo", klasa: "bg-[#fbf3e2] text-[#8a6a1f]" },
  missed: { tekst: "Niezrobione", klasa: "bg-[#fdecec] text-[#b42318]" },
  pending: { tekst: "Do potwierdzenia", klasa: "bg-[#fdf4d7] text-[#7a5a06]" },
  running: { tekst: "Trwa", klasa: "bg-[#ecf5ee] text-[#2f5239]" },
  planned: { tekst: "Zaplanowane", klasa: "bg-[#f4f4f5] text-[#52525b]" },
};
// .btn.s z makiety: 30 px, promień 8 px, 13 px
const PRZYCISK =
  "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px] has-[>svg]:px-2.5";
// .chk: 18 px, promień 5 px, ramka 1,5 px; zaznaczone zielone #3f7350
const POLE =
  "size-[18px] rounded-[5px] border-[1.5px] bg-white shadow-none data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white [&_svg]:size-[11px] [&_svg]:stroke-[3]";
const BLYSK =
  "animate-[rh-tkfl_1.2s_ease-out] [&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]";

// Przez applyOptimistic dymek zmienia tylko zadania, więc działa z każdym magazynem, który je ma
// (kalendarz: CalendarData, Dziś: TodayData)
export type TasksChange = <D extends { tasks: TaskRow[] }>(data: D) => D;

type ApplyOptimistic = (
  zmiana: TasksChange,
  akcja: () => Promise<ActionResult>,
) => Promise<boolean>;

export function BlockPopover({
  occurrence: o,
  tasks,
  habits,
  progress,
  onToggleHabit,
  category,
  project,
  projectTasks,
  clock,
  status,
  applyOptimistic,
  onConfirm,
  onMissed,
  onEdit,
  onDelete,
  onClose,
  align = "start",
  side = "right",
}: {
  occurrence: Occurrence;
  // Wszystkie zadania kalendarza (z optymistycznymi zmianami); dymek wybiera swoje
  tasks: TaskRow[];
  // Nawyki tego wystąpienia i częściowe ilości (wszystkie wczytane; dymek wybiera swoje)
  habits: HabitBlockItem[];
  progress: HabitQty[];
  // Zapis odhaczenia robi rodzic; qty = wpisana ilość nawyku ilościowego
  onToggleHabit: (item: HabitBlockItem, qty?: number) => void;
  category?: CategoryRow;
  project?: BlockProject;
  // Kamień zadania z projektu („z projektu · Makiety”)
  projectTasks?: CalendarData["projectTasks"];
  clock: "24" | "12";
  // Status wystąpienia z buildTodayBlocks (ten sam co w siatce)
  status: OccStatus;
  applyOptimistic: ApplyOptimistic;
  // „Do potwierdzenia”: Zrobione i Niezrobione (to drugie otwiera okno przeniesienia)
  onConfirm: () => void;
  onMissed: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
  // Wyrównanie dymku do kotwicy: "end" (dół dymku przy dole kotwicy) otwiera go w górę
  align?: "start" | "end";
  // Strona dymka względem bloku; Agenda ma wiersze na całą szerokość, więc otwiera pod wierszem
  side?: "right" | "bottom";
}) {
  const [nowy, setNowy] = useState("");
  // „Dodaj z projektu”: zaznaczone zadania; null = lista zamknięta
  const [wybierane, setWybierane] = useState<string[] | null>(null);
  const opcje = useTaskOptions(wybierane && project ? project.id : null, { blockId: o.blockId, date: o.key.slice(o.blockId.length + 1) });
  const licznikTymczasowych = useRef(0);
  const tresc = useRef<HTMLDivElement>(null);
  // Właśnie odhaczone zadanie albo nawyk: błysk wiersza i „wyskok” znacznika (.tks li.fl z makiety)
  const [blysk, setBlysk] = useState<string | null>(null);

  // Kotwica to przycisk bloku w siatce, szukany po kluczu wystąpienia (element mógł zostać
  // podmieniony przy odświeżeniu); bez niego dymek się zamyka
  const kotwica = document.querySelector<HTMLElement>(
    `[data-occurrence-key="${o.key}"]`,
  );
  const anchor = kotwica?.isConnected ? kotwica : null;
  useEffect(() => {
    if (!anchor) onClose();
  });
  if (!anchor) return null;

  // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
  const dataOryginalna = o.key.slice(o.blockId.length + 1);
  const zadania = tasks
    .filter(
      (t) => t.block_id === o.blockId && t.occurrence_date === dataOryginalna,
    )
    .sort((a, b) => a.position - b.position);

  const dostepne = opcje?.ok ? opcje.options.filter((x) => !zadania.some((t) => t.project_task_id === x.id)) : [];

  const czas = Math.min(o.durationMin, 1440 - o.startMin);
  const koniec = o.startMin + czas;
  const godziny = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
  const [, miesiac, dzien] = o.date.split("-").map(Number);
  const kiedy = `${DNI[weekdayOf(o.date)]}, ${dzien} ${MIESIACE[miesiac]} · ${godziny}`;
  const kolor = category?.color ?? "#a3a3a3";

  // Po bloku zadanie z projektu zostaje na jego liście, a w projekcie jest znów do zaplanowania
  const przedKoncem = status === "planned" || status === "running";
  const zProjektu = project !== undefined && (project.status === "wip" || project.status === "plan") && przedKoncem;
  // Jeden komunikat naraz: starsze „Cofnij” mogłoby wstawić zadanie, które stoi już w innym bloku
  const cofnij = (undo: BlockTasksUndo) => ({
    id: "zadania-projektu",
    action: {
      label: "Cofnij",
      onClick: () =>
        void undoBlockTasks(undo)
          .catch(() => null)
          .then((w) => w?.ok || toast.error("Nie udało się cofnąć. Spróbuj ponownie.")),
    },
  });

  function zamknijWybor() {
    setWybierane(null);
    // Przycisk z fokusem znika razem z listą: fokus zostaje w dymku
    window.setTimeout(() => {
      if (document.activeElement === document.body) tresc.current?.focus();
    });
  }

  async function dodajZProjektu() {
    if (!wybierane || wybierane.length === 0 || !opcje?.ok) return;
    zamknijWybor();
    const dodane = opcje.options.filter((x) => wybierane.includes(x.id));
    let wynik: Awaited<ReturnType<typeof setBlockTasks>> | null = null;
    const udane = await applyOptimistic(
      (d) => ({
        ...d,
        tasks: [
          ...d.tasks,
          ...dodane.map((x): TaskRow => ({
            id: `${PREFIKS_TYMCZASOWY}${x.id}`,
            user_id: "",
            title: x.title,
            done: false,
            done_at: null,
            due_date: o.date,
            block_id: o.blockId,
            occurrence_date: dataOryginalna,
            position: 0,
            created_at: null,
            project_task_id: x.id,
          })),
        ],
      }),
      async () => (wynik = await setBlockTasks({ blockId: o.blockId, date: dataOryginalna, taskIds: wybierane, mode: "add" })),
    );
    const w = wynik as Awaited<ReturnType<typeof setBlockTasks>> | null;
    // Po błędzie lista wraca z tym samym wyborem
    if (!udane || !w?.ok) return setWybierane(wybierane);
    toast(`Przypięto ${zadan(w.added)} do „${o.title}”${w.moved > 0 ? ` · z innego bloku: ${w.moved}` : ""}`, cofnij(w.undo));
  }

  async function odepnij(t: TaskRow) {
    const udane = await applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id) }),
      () => deleteTask({ id: t.id }),
    );
    if (!udane || !t.project_task_id) return;
    const { id, title, position, project_task_id, due_date } = t;
    toast(
      `Odpięto „${title}”, zadanie zostaje w projekcie`,
      cofnij({ inserted: [], moved: [], deleted: [{ id, title, position, project_task_id, due_date, block_id: o.blockId, occurrence_date: dataOryginalna }] }),
    );
  }

  function przelacz(zadanie: TaskRow) {
    const wykonane = !zadanie.done;
    if (wykonane) setBlysk(zadanie.id);
    void applyOptimistic(
      (d) => ({
        ...d,
        tasks: d.tasks.map((t) =>
          t.id === zadanie.id ? { ...t, done: wykonane } : t,
        ),
      }),
      () => toggleTask({ id: zadanie.id, done: wykonane }),
    );
  }

  function przelaczNawyk(pozycja: HabitBlockItem, qty?: number) {
    const cel = pozycja.habit.goalQty ?? 0;
    if (qty === undefined ? !pozycja.done : qty >= cel)
      setBlysk(pozycja.habit.id);
    onToggleHabit(pozycja, qty);
    // „X razy w tygodniu” ponad cel znika po zdjęciu odhaczenia: fokus zostaje w dymku
    window.setTimeout(() => {
      if (document.activeElement === document.body) tresc.current?.focus();
    });
  }

  function usun(zadanie: TaskRow) {
    void applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== zadanie.id) }),
      () => deleteTask({ id: zadanie.id }),
    );
  }

  function dodaj() {
    const tytul = nowy.trim();
    if (tytul === "") return;
    setNowy("");
    licznikTymczasowych.current += 1;
    const tymczasowe: TaskRow = {
      id: `${PREFIKS_TYMCZASOWY}${o.key}-${licznikTymczasowych.current}`,
      user_id: "",
      title: tytul,
      done: false,
      done_at: null,
      due_date: o.date,
      block_id: o.blockId,
      occurrence_date: dataOryginalna,
      position: Number.MAX_SAFE_INTEGER,
      created_at: null,
      project_task_id: null,
    };
    void applyOptimistic(
      (d) => ({ ...d, tasks: [...d.tasks, tymczasowe] }),
      () => addTask({ blockId: o.blockId, date: dataOryginalna, title: tytul }),
    );
  }

  return (
    <Popover open onOpenChange={(otwarty) => !otwarty && onClose()}>
      <PopoverAnchor virtualRef={{ current: anchor }} />
      <PopoverContent
        ref={tresc}
        role="dialog"
        aria-label="Szczegóły bloku"
        // Najpierw w prawo od bloku; przy prawej krawędzi Radix przerzuca w lewo,
        // a przy dolnej przesuwa dymek w górę (collisionPadding)
        side={side}
        align={align}
        sideOffset={8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // Klik w ten sam blok zamyka dymek (przełącza go onBlockClick), nie otwiera od nowa
          if (e.target instanceof Node && anchor.contains(e.target))
            e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Klik w inny blok otworzył już następny dymek: oddanie fokusu zamknęłoby go od razu
          if (anchor.isConnected && !document.querySelector("[data-slot=popover-content]")) anchor.focus();
        }}
        // .popv: 300 px, padding 14 px, promień 8 px, ramka czarna 7%, cień shadow-lg
        className="relative flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Zamknij"
          onClick={onClose}
          className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        {/* .pill w kolorze kategorii z kropką */}
        <Badge
          className="h-6 gap-1.5 px-[9px]"
          style={{
            background: `${kolor}1a`,
            color: category?.color ?? "#525252",
          }}
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-current"
          />
          {category?.name ?? "Bez kategorii"}
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {o.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {kiedy}
        </span>
        {/* .prl */}
        {project && (
          <Link
            href={`/projekty/${project.id}`}
            aria-label={`Projekt: ${project.title}`}
            className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-[4px] text-[13px] leading-[18px] font-medium text-[#2f5239] underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181b]"
          >
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: projectDot(project) }} />
            <span className="min-w-0 break-words">{project.title} →</span>
          </Link>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge className={`h-6 gap-1.5 px-[9px] ${STATUS[status].klasa}`}>
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-current"
            />
            {STATUS[status].tekst}
          </Badge>
          <Badge className="h-6 bg-[#f4f4f5] px-[9px] text-[#52525b]">
            {o.recurrence
              ? recurrenceBadge(o.recurrence).slice(2)
              : "jednorazowy"}
          </Badge>
        </div>

        {/* .tks: wiersze 6×4 px, 13 px, szare tło po najechaniu */}
        {zadania.length + habits.length > 0 && (
          <ul className="mt-3 mb-0 flex list-none flex-col gap-0.5 p-0">
            {zadania.map((t) => {
              const tymczasowe = t.id.startsWith(PREFIKS_TYMCZASOWY);
              const kamien = t.project_task_id === null ? null : (projectTasks?.get(t.project_task_id)?.milestone ?? null);
              const blyska = t.done && blysk === t.id;
              return (
                <li
                  key={t.id}
                  className={`group flex items-center gap-1 rounded-[6px] px-1 py-1.5 text-[13px] hover:bg-[#fafafa] ${blyska ? BLYSK : ""}`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={t.done}
                      disabled={tymczasowe}
                      onCheckedChange={() => przelacz(t)}
                      className={POLE}
                    />
                    <span
                      className={`min-w-0 break-words transition-colors duration-200 ${t.done ? "text-muted-foreground line-through" : ""}`}
                    >
                      {t.title}
                      {t.project_task_id !== null && (
                        <small className="block text-[11.5px] leading-[15px] text-[#2f5239]">{`z projektu${kamien ? ` · ${kamien}` : ""}`}</small>
                      )}
                    </span>
                  </label>
                  {/* × z myszą pojawia się po najechaniu na wiersz lub przy fokusie w nim; bez hovera stale */}
                  {(t.project_task_id === null || (!t.done && przedKoncem)) && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t.project_task_id === null ? `Usuń zadanie ${t.title}` : `Odepnij od bloku: ${t.title}`}
                      title={t.project_task_id === null ? undefined : "Odepnij od bloku, zadanie zostaje w projekcie"}
                      disabled={tymczasowe}
                      onClick={() => (t.project_task_id === null ? usun(t) : void odepnij(t))}
                      className={`text-muted-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0 ${t.project_task_id === null ? "hover:text-[#b42318]" : ""}`}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
            {habits.map((n) => {
              const { habit, done } = n;
              const cel =
                habit.goalQty && habit.goalUnit
                  ? { qty: habit.goalQty, unit: habit.goalUnit }
                  : null;
              const ilosc = !cel
                ? 0
                : done
                  ? cel.qty
                  : (progress.find(
                      (p) => p.habitId === habit.id && p.date === n.date,
                    )?.qty ?? 0);
              const postep = cel
                ? `${formatQty(ilosc)} z ${formatQty(cel.qty)} ${cel.unit}`
                : null;
              const zIloscia = cel !== null && n.canToggle;
              const pole = (
                <Checkbox
                  checked={done}
                  // Wyzwalacz okienka ilości nadpisałby data-state, od którego zależy wygląd pola
                  data-state={done ? "checked" : "unchecked"}
                  disabled={!n.canToggle}
                  aria-label={postep ? `${habit.name}, ${postep}` : habit.name}
                  onCheckedChange={
                    zIloscia ? undefined : () => przelaczNawyk(n)
                  }
                  className={POLE}
                />
              );
              return (
                <li
                  key={habit.id}
                  // min-h: wysokość wiersza zadania, który ma jeszcze ×
                  className={`flex min-h-9 items-center gap-2 rounded-[6px] px-1 py-1.5 text-[13px] hover:bg-[#fafafa] ${done && blysk === habit.id ? BLYSK : ""}`}
                >
                  {zIloscia ? (
                    <HabitQtyPopover
                      habit={{
                        name: habit.name,
                        goalQty: cel.qty,
                        goalUnit: cel.unit,
                      }}
                      qty={ilosc}
                      done={done}
                      trigger={pole}
                      align="start"
                      onSave={(qty) => przelaczNawyk(n, qty)}
                    />
                  ) : (
                    pole
                  )}
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/nawyki/${habit.id}`}
                      className={`rounded-[4px] break-words outline-none transition-colors duration-200 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 ${done ? "text-muted-foreground line-through hover:[text-decoration-line:underline_line-through]" : ""}`}
                    >
                      {habit.name}
                    </Link>
                  </span>
                  {postep && (
                    <span
                      aria-hidden="true"
                      className="flex-none text-xs text-muted-foreground tabular-nums"
                    >
                      {postep}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {zadania.length + habits.length === 0 && (
          <p className="mt-2.5 mb-0 text-[13px] leading-[18px] text-[#52525b]">
            Brak zadań. Dodaj pierwsze.
          </p>
        )}
        {/* .tka: pole bez ramki, zawsze pod listą */}
        {wybierane === null && (
          <label className="mt-1 flex items-center gap-2 rounded-[6px] px-1 text-muted-foreground focus-within:shadow-[0_0_0_1px_#3f7350]">
          <Plus className="size-[13px] flex-none" aria-hidden="true" />
          <input
            type="text"
            aria-label="Nowe zadanie"
            placeholder="Nowe zadanie i Enter"
            value={nowy}
            onChange={(e) => setNowy(e.target.value)}
            onKeyDown={(e) => {
              // Enter zatwierdzający wybór znaku w IME nie dodaje zadania
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                dodaj();
              }
            }}
            className="h-8 min-w-0 flex-1 border-0 bg-transparent text-[13px] text-[#18181b] outline-none placeholder:text-faint-foreground"
          />
          </label>
        )}
        {zProjektu && wybierane === null && (
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setWybierane([])}
            className="mt-0.5 flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-1 text-left text-[13px] font-medium text-[#2f5239] outline-none hover:bg-[#f3f7f4] focus-visible:shadow-focus"
          >
            <Plus className="size-[13px]" aria-hidden="true" />
            Dodaj z projektu
          </button>
        )}
        {wybierane !== null && project && (
          <div role="group" aria-label="Dodaj z projektu" className="mt-3 border-t border-black/[.07] pt-2.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px] font-medium">
              <span className="flex-none">Dodaj z projektu</span>
              <span className="truncate text-xs font-normal text-muted-foreground">{project.title}</span>
            </div>
            {opcje?.ok ? (
              <div className="-mx-1.5 mt-1.5 max-h-[248px] overflow-y-auto">
                <ProjectTaskList
                  options={dostepne}
                  selected={wybierane}
                  onToggle={(id) => setWybierane(wybierane.includes(id) ? wybierane.filter((x) => x !== id) : [...wybierane, id])}
                />
                {dostepne.length === 0 && <p className="mx-1.5 mt-2 mb-0 text-[13px] text-muted-foreground">W tym projekcie nie ma więcej otwartych zadań.</p>}
              </div>
            ) : (
              <p role="status" className="mt-2 mb-0 text-[13px] text-muted-foreground">
                {opcje ? opcje.message : "Wczytuję zadania…"}
              </p>
            )}
            <div className="mt-2.5 flex justify-end gap-1.5">
              <Button variant="ghost" size="sm" autoFocus onClick={zamknijWybor} className={PRZYCISK}>
                Anuluj
              </Button>
              {wybierane.length > 0 && (
                <Button size="sm" onClick={() => void dodajZProjektu()} className={PRZYCISK}>
                  {`Dodaj ${zadan(wybierane.length)}`}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* .cfm: dwie kolumny, odstęp 6 px */}
        {status === "pending" && (
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <Button size="sm" onClick={onConfirm} className={PRZYCISK}>
              <Check className="size-[13px]" aria-hidden="true" />
              Zrobione
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onMissed}
              className={PRZYCISK}
            >
              <X className="size-[13px]" aria-hidden="true" />
              Niezrobione
            </Button>
          </div>
        )}

        {o.note && (
          <p className="mt-2.5 mb-0 text-[13px] leading-[18px] break-words whitespace-pre-wrap text-[#52525b]">
            {o.note}
          </p>
        )}

        {/* .pf: kreska #f0f0f2, odstęp 6 px; Usuń jako czerwony ghost. Przy liście z projektu schowana */}
        <div hidden={wybierane !== null} className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3 [&[hidden]]:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            className={PRZYCISK}
          >
            Edytuj
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className={`${PRZYCISK} text-[#b42318] hover:bg-[#f4f4f5] hover:text-[#b42318]`}
          >
            Usuń
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
