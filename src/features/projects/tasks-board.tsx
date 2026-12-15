"use client";

// Tablica zadań projektu (CMProject .pj-bd): przeciągnięcie karty zmienia status, z klawiatury to samo robi menu „…”.
// „Ptaszek”, menu i termin zadania są wspólne z listą.
import { useState } from "react";
import { Calendar, Ellipsis, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { blockLabel } from "./blocks-model";
import { dm, dniOd, milestoneLabel, relDays, type Priority, type Project, type Task, type TaskStatus } from "./model";
import { MENU, POZYCJA } from "./projects-table";

export const TASK_STATUS: Record<TaskStatus, { label: string; color: string }> = {
  todo: { label: "Do zrobienia", color: "#a1a1aa" },
  doing: { label: "W toku", color: "#8ea3e0" },
  done: { label: "Zrobione", color: "#3f7350" },
};
export const PRIORITY: Record<Priority, { label: string; color: string }> = {
  hi: { label: "Wysoki", color: "#b42318" },
  mid: { label: "Średni", color: "#a16207" },
  lo: { label: "Niski", color: "#a1a1aa" },
};
export const STATUSY = Object.keys(TASK_STATUS) as TaskStatus[];
export const wgTerminu = (a: Task, b: Task) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
// Dodane przed chwilą: nie ma jeszcze id z serwera
export const niezapisane = (t: Task) => t.updatedAt === "";
// Tyle zrobionych widać od razu
const OSTATNIE = 6;
// Tu wraca fokus po zmianie statusu
export const idPtaszka = (taskId: string) => `tk-${taskId}`;
export const ID_RESZTY = "tk-reszta";

export type TaskHandlers = {
  onStatus: (t: Task, to: TaskStatus) => void;
  onOpen: (t: Task) => void;
  onDelete: (t: Task) => void;
};

// Ptaszek podskakuje po zaznaczeniu, ale nie przy otwarciu strony
export function TaskCheck({ task: t, onStatus }: { task: Task; onStatus: TaskHandlers["onStatus"] }) {
  const checked = t.status === "done";
  const [stan, setStan] = useState({ checked, zmieniony: false });
  if (stan.checked !== checked) setStan({ checked, zmieniony: true });
  return (
    <Checkbox
      id={idPtaszka(t.id)}
      checked={checked}
      disabled={niezapisane(t)}
      onCheckedChange={() => onStatus(t, checked ? "todo" : "done")}
      aria-label={`Zrobione: ${t.title}`}
      className={cn(
        "size-[18px] cursor-pointer bg-white hover:border-[#3f7350] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-3 [&_svg]:stroke-3",
        stan.zmieniony && "[&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]",
      )}
    />
  );
}

export function TaskMenu({ task: t, onStatus, onOpen, onDelete, className }: TaskHandlers & { task: Task; className: string }) {
  return (
    // modal={false}: menu modalne blokowałoby kliknięcia w oknie, które się z niego otwiera
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" disabled={niezapisane(t)} aria-label={`Akcje: ${t.title}`} className={cn("flex-none rounded-md text-[#18181b]", className)}>
          <Ellipsis aria-hidden="true" className="size-[15px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
        <DropdownMenuItem className={POZYCJA} onSelect={() => onOpen(t)}>
          Otwórz zadanie
        </DropdownMenuItem>
        <DropdownMenuLabel className="px-2 pt-1.5 pb-1 text-[11px] leading-5 font-medium text-muted-foreground">Przenieś do</DropdownMenuLabel>
        {STATUSY.filter((s) => s !== t.status).map((s) => (
          <DropdownMenuItem key={s} className={cn(POZYCJA, "gap-5")} onSelect={() => onStatus(t, s)}>
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: TASK_STATUS[s].color }} />
            {TASK_STATUS[s].label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onDelete(t)}>
          Usuń zadanie
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// „18.11 · jutro”, „zrobione 16.11”, w zakończonym projekcie „pominięte”
export function TaskDue({ task: t, project: p, today, className }: { task: Task; project: Project; today: IsoDate; className?: string }) {
  const dni = t.due ? dniOd(today, t.due) : 0;
  const [tekst, kolor] =
    t.status === "done"
      ? [`zrobione${t.doneOn ? ` ${dm(t.doneOn)}` : ""}`, "text-muted-foreground"]
      : p.status === "done"
        ? ["pominięte", "text-muted-foreground"]
        : !t.due
          ? ["bez terminu", "text-muted-foreground"]
          : [`${dm(t.due)} · ${dni < 0 ? "po terminie" : relDays(dni)}`, dni < 0 ? "text-[#b42318]" : dni <= 3 ? "text-[#c2410c]" : "text-[#52525b]"];
  return <span className={cn("font-mono text-[11.5px] whitespace-nowrap", kolor, className)}>{tekst}</span>;
}

export function TasksBoard({
  project: p,
  tasks,
  today,
  onAdd,
  onDrop,
  ...akcje
}: TaskHandlers & {
  project: Project;
  // z filtra kamienia
  tasks: Task[];
  today: IsoDate;
  // false = nie dodano
  onAdd: (title: string, status: TaskStatus) => Promise<boolean>;
  onDrop: (t: Task, to: TaskStatus) => void;
}) {
  const [przeciagana, setPrzeciagana] = useState<string | null>(null);
  const [nad, setNad] = useState<TaskStatus | null>(null);
  const [dodawane, setDodawane] = useState<TaskStatus | null>(null);
  const [wszystkie, setWszystkie] = useState(false);
  function koniec() {
    setPrzeciagana(null);
    setNad(null);
  }

  return (
    <div className="grid grid-cols-3 items-start gap-3 px-6 pt-4 pb-5">
      {STATUSY.map((stan) => {
        const { label, color } = TASK_STATUS[stan];
        const zadania = tasks.filter((t) => t.status === stan).sort(stan === "done" ? (a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "") : wgTerminu);
        const reszta = stan === "done" ? zadania.length - OSTATNIE : 0;
        const karty = reszta > 0 && !wszystkie ? zadania.slice(0, OSTATNIE) : zadania;
        const idPola = `tk-nowe-${stan}`;
        const otworzPole = () => {
          setDodawane(stan);
          document.getElementById(idPola)?.focus();
        };
        return (
          <section
            key={stan}
            aria-label={label}
            // Tylko nasze karty: plik upuszczony z pulpitu nie jest przyjmowany
            onDragOver={(e) => {
              if (przeciagana === null) return;
              e.preventDefault();
              setNad(stan);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setNad(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const t = tasks.find((x) => x.id === przeciagana);
              koniec();
              if (t) onDrop(t, stan);
            }}
            className={cn(
              "flex min-h-40 min-w-0 flex-col gap-2 rounded-[8px] border border-dashed border-transparent bg-[#f6f6f4] p-2 transition-colors duration-150",
              nad === stan && "border-[#3f7350] bg-[#eef5f0]",
            )}
          >
            <header className="flex h-7 items-center gap-2 pr-0.5 pl-1.5">
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: color }} />
              <b className="truncate text-[13px] font-semibold">{label}</b>
              <span className="font-mono text-[11.5px] text-muted-foreground">{zadania.length}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Dodaj zadanie: ${label}`} className="ml-auto size-[26px] rounded-md" onClick={otworzPole}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </header>

            {karty.map((t) => {
              const kamien = p.milestones.find((m) => m.id === t.milestoneId);
              const zrobione = t.status === "done";
              const pominiete = p.status === "done" && !zrobione;
              return (
                <article
                  key={t.id}
                  aria-label={t.title}
                  draggable={!niezapisane(t)}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", t.title);
                    setPrzeciagana(t.id);
                  }}
                  onDragEnd={koniec}
                  className={cn(
                    "flex min-w-0 cursor-grab animate-[rh-rise_.35s_cubic-bezier(.16,1,.3,1)_backwards] flex-col gap-2 rounded-md border border-black/[.07] bg-white py-2.5 pr-2.5 pl-3 shadow-xs hover:border-black/[.14]",
                    pominiete && "bg-[#fafafa] shadow-none",
                    przeciagana === t.id && "opacity-40",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <TaskCheck task={t} onStatus={akcje.onStatus} />
                    <TaskName task={t} skipped={pominiete} onOpen={akcje.onOpen} className="flex-1" />
                    <TaskMenu task={t} {...akcje} className="-my-0.5 -mr-1 size-6" />
                  </div>
                  <div className="flex min-w-0 items-center gap-2 text-xs leading-5 whitespace-nowrap text-muted-foreground">
                    <i
                      role="img"
                      aria-label={`Priorytet: ${PRIORITY[t.priority].label}`}
                      title={`Priorytet: ${PRIORITY[t.priority].label}`}
                      className={cn("size-2 flex-none rounded-[2px]", pominiete && "opacity-50")}
                      style={{ background: PRIORITY[t.priority].color }}
                    />
                    <span title={kamien?.name} className="truncate">
                      {kamien && milestoneLabel(kamien, p.milestones)}
                    </span>
                    <TaskDue task={t} project={p} today={today} className="ml-auto" />
                  </div>
                  {t.block && !zrobione && (
                    <span className="flex h-6 items-center gap-1.5 overflow-hidden rounded-[4px] bg-[#f3f7f4] px-2 text-xs whitespace-nowrap text-[#2f5239]">
                      <Calendar aria-hidden="true" className="size-[13px] flex-none" />
                      {blockLabel(t.block, today)}
                    </span>
                  )}
                </article>
              );
            })}

            {zadania.length === 0 && <div className="px-2 py-4 text-center text-[12.5px] leading-5 text-muted-foreground">Przeciągnij tu kartę</div>}
            {reszta > 0 && (
              <button
                type="button"
                id={ID_RESZTY}
                aria-expanded={wszystkie}
                onClick={() => setWszystkie(!wszystkie)}
                className="h-7 cursor-pointer rounded-md border-0 bg-transparent text-sm text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
              >
                {wszystkie ? "Zwiń" : `Pokaż jeszcze ${reszta}`}
              </button>
            )}
            {dodawane === stan ? (
              <Input
                id={idPola}
                autoFocus
                autoComplete="off"
                maxLength={200}
                placeholder="Nazwa zadania i Enter"
                aria-label={`Nowe zadanie: ${label}`}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setDodawane(null);
                  if (e.key !== "Enter") return;
                  // Pole pustoszeje w tej samej chwili, więc drugi Enter nie ma czego dodać
                  const pole = e.currentTarget;
                  const tytul = pole.value.trim();
                  if (!tytul) return;
                  pole.value = "";
                  void onAdd(tytul, stan).then((ok) => {
                    if (!ok && !pole.value) pole.value = tytul;
                  });
                }}
                className="h-[34px] rounded-md border-black/10 bg-white px-2.5 text-[13px] md:text-[13px]"
              />
            ) : (
              <button
                type="button"
                onClick={otworzPole}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-sm text-[#52525b] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                zadanie
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function TaskName({ task: t, skipped, onOpen, className }: { task: Task; skipped: boolean; onOpen: TaskHandlers["onOpen"]; className?: string }) {
  return (
    <button
      type="button"
      title={t.title}
      disabled={niezapisane(t)}
      onClick={() => onOpen(t)}
      className={cn(
        "min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left text-sm leading-5 font-medium underline-offset-3 outline-none focus-visible:shadow-focus",
        t.status === "done" ? "text-muted-foreground line-through" : cn("hover:underline", skipped ? "text-muted-foreground" : "text-[#18181b]"),
        className,
      )}
    >
      {t.title}
    </button>
  );
}
