"use client";

// Strona projektu (CMProject): nagłówek z kondycją, odczyt, kamienie, zadania i prawa kolumna.
// Filtr kamienia jest tu, bo zmieniają go kafelki kamieni i przełącznik nad zadaniami.
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { LearnReadouts } from "@/features/learn/readouts";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { blockLabel } from "./blocks-model";
import { EditProjectDialog } from "./edit-project-dialog";
import { Milestones } from "./milestones";
import { condition, currentMilestone, dm, milestoneLabel, milestoneState, PROJECT_STATUS, projectReadout, type Condition, type Project, type ProjectsData, type Task, type TaskStatus } from "./model";
import { NAGLOWEK, PANEL } from "./portfolio-side";
import { useProjectSave } from "./portfolio-view";
import { KOLOR_KONDYCJI, ProjectSide, zapasTekst } from "./project-side";
import { addTask, deleteTask, saveTask, setTaskStatus, type TaskInput } from "./task-actions";
import { TaskDialog } from "./task-dialog";
import { ID_RESZTY, idPtaszka, niezapisane, TASK_STATUS, TasksBoard } from "./tasks-board";
import { TasksList } from "./tasks-list";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TLO_KONDYCJI: Record<Condition["key"], string> = { ok: "#edf4ef", all: "#edf4ef", done: "#edf4ef", risk: "#fff7ed", late: "#fdecec", new: "#eef2fd", none: "#f4f4f5" };
const AKCJA = "h-8 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4";

// Przejęte repo może być dowolnym tekstem, więc linkiem jest tylko http(s) i coś w kształcie domeny, ale nie „next.js”
const adresRepo = (r: string) =>
  /^https?:\/\/[^\s/]\S*$/i.test(r) ? r : /^([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(r) && !/^[^/]+\.(js|ts|py|md|json)$/i.test(r) ? `https://${r}` : null;

// Projekt po zmianie zadania, zanim odpowie serwer; nowe = null: usunięte
function zZadaniem(p: Project, t: Task, nowe: Partial<Task> | null): Project {
  if (niezapisane(t)) return { ...p, tasks: [...p.tasks, t] };
  return { ...p, tasks: p.tasks.flatMap((x) => (x.id !== t.id ? x : nowe ? { ...x, ...nowe } : [])) };
}

// „Zakończ projekt” kliknięte w toaście po wyjściu ze strony: dokończy to strona projektu, gdy się otworzy
let doZakonczenia: { id: string; at: number } | null = null;
function zapamietajZakonczenie(id: string) {
  doZakonczenia = { id, at: Date.now() };
}

// Projekt z loadProjects(…, id) jest w danych jedyny
// taskId: z ?zadanie=, okno tego zadania otwarte od razu
export function ProjectView({ data: zSerwera, taskId = null }: { data: ProjectsData; taskId?: string | null }) {
  const router = useRouter();
  const { projects, pending, question, change, save } = useProjectSave(zSerwera);
  const data: ProjectsData = { ...zSerwera, projects };
  const p = projects[0];
  const [edycja, setEdycja] = useState(false);
  const [wybrany, setWybrany] = useState<string | null>(null);
  // Usunięty kamień znika też z filtra
  const kamien = p.milestones.find((m) => m.id === wybrany) ?? null;
  const zadania = p.tasks.filter((t) => !kamien || t.milestoneId === kamien.id);
  const [widok, setWidok] = useState<"board" | "list">("board");
  // Zadanie z chwili otwarcia; null = nowe. nr: każde otwarcie ma świeże pola, odświeżenie danych ich nie rusza.
  const [okno, setOkno] = useState<{ task: Task | null; nr: number } | null>(null);
  const otworz = (task: Task | null) => setOkno((o) => ({ task, nr: (o?.nr ?? 0) + 1 }));
  const kamienNowego = (kamien ?? currentMilestone(p, data.today))?.id ?? null;

  // Przycisk w toaście i koniec zapisu okna przychodzą później, niż powstały
  const teraz = useRef({ p, okno, widoczna: false });
  useEffect(() => {
    teraz.current = { p, okno, widoczna: true };
  });
  useEffect(() => {
    const t = teraz;
    return () => void (t.current.widoczna = false);
  }, []);

  function zakoncz() {
    const { p: biezacy, widoczna } = teraz.current;
    if (widoczna) return void (biezacy.status !== "done" && change(biezacy, { kind: "status", to: "done" }));
    zapamietajZakonczenie(p.id);
    router.push(`/projekty/${p.id}`);
  }
  // Strona mogła się otworzyć z pamięci, więc pytanie czeka na odświeżone dane
  const [odswieza, startOdswiezenie] = useTransition();
  // Wchodzi razem z odświeżonymi danymi. Stan, nie ref: w trybie ścisłym efekt rusza dwa razy na starych.
  const [odswiezone, setOdswiezone] = useState<typeof doZakonczenia>(null);
  useEffect(() => {
    const z = doZakonczenia;
    if (z?.id !== p.id || odswieza) return;
    // Stare kliknięcie, po którym strona się nie otworzyła, nie może zakończyć projektu
    if (odswiezone !== z && Date.now() - z.at < 15_000)
      return startOdswiezenie(() => {
        setOdswiezone(z);
        router.refresh();
      });
    doZakonczenia = null;
    if (odswiezone === z && p.status !== "done") change(p, { kind: "status", to: "done" });
  });

  // Po zmianie kolumny karta powstaje od nowa, więc fokus trzeba oddać jej „ptaszkowi”, po zamknięciu okna
  const fokus = useRef<{ id: string; klawiatura: boolean } | null>(null);
  const zaKarta = (id: string) => (fokus.current = { id, klawiatura: document.activeElement?.matches(":focus-visible") ?? false });
  useEffect(() => {
    if (!fokus.current || okno) return;
    const { id, klawiatura } = fokus.current;
    fokus.current = null;
    // Po kliknięciu myszą strona nie przewija się za kartą
    (document.getElementById(idPtaszka(id)) ?? document.getElementById(ID_RESZTY))?.focus({ preventScroll: !klawiatura });
  });

  // Okno z adresu otwiera się raz na dany adres; nieznane zadanie go nie otwiera
  const [obsluzone, setObsluzone] = useState<string | null>(null);
  if (obsluzone !== taskId) {
    setObsluzone(taskId);
    const task = p.tasks.find((t) => t.id === taskId);
    if (task) otworz(task);
  }

  function zamknijOkno(ktore: typeof okno) {
    // Zapis kończy się, a na miejscu jego okna jest już inne
    if (teraz.current.okno !== ktore) return;
    setOkno(null);
    if (taskId !== null) router.replace(`/projekty/${p.id}`, { scroll: false });
  }

  // Toast po zmianie statusu: kamień, wszystkie zadania albo samo zadanie, z prognozą po zmianie
  function opisStatusu(t: Task, po: Project): [tekst: string, inny?: { label: string; onClick: () => void }] {
    const a = condition(po, data.today);
    if (po.status === "wip" && a.open === 0)
      return [
        `Wszystkie zadania zrobione · ${a.done}/${a.total}`,
        { label: "Zakończ projekt", onClick: zakoncz },
      ];
    const prognoza = ` · prognoza ${a.forecast ? dm(a.forecast) : "—"}`;
    const m = po.milestones.find((x) => x.id === t.milestoneId);
    const stan = m && milestoneState(po, m, data.today);
    if (m && stan?.label === "zrobiony" && milestoneState(p, m, data.today).label !== "zrobiony") return [`Kamień „${m.name}” zrobiony · ${stan.done}/${stan.total}${prognoza}`];
    return [`„${t.title}” → ${TASK_STATUS[t.status].label} · ${a.done}/${a.total}${prognoza}`];
  }

  function zmienStatus(t: Task, status: TaskStatus, mysza = false) {
    if (t.status === status) return;
    const przed = fokus.current;
    if (!mysza) zaKarta(t.id);
    const nowy = fokus.current;
    const nowe = { status, doneOn: status === "done" ? data.today : null };
    const opis = opisStatusu({ ...t, ...nowe }, zZadaniem(p, t, nowe));
    void save(t, status, () => setTaskStatus(t.id, status), () => opis, { projectId: p.id, zmien: (x) => zZadaniem(x, t, nowe) }).then((ok) => {
      // Odrzucone powtórzenie nic nie przerysowuje, więc fokus zabrałby dopiero następny render
      if (!ok && fokus.current === nowy) fokus.current = przed;
    });
  }

  function usunZadanie(t: Task) {
    void save(t, "usun", () => deleteTask(t.id), () => [`Usunięto zadanie „${t.title}”`], { projectId: p.id, zmien: (x) => zZadaniem(x, t, null) });
  }

  function dodajZadanie(i: TaskInput, dopisek: string, naBlad: (message: string) => void): Promise<boolean> {
    const { block, ...pola } = i;
    const t: Task = { ...pola, id: crypto.randomUUID(), doneOn: i.status === "done" ? data.today : null, updatedAt: "", block: null, future: [] };
    const opis = `Dodano „${i.title}”${dopisek} · ${plPlural(p.tasks.length + 1, "zadanie", "zadania", "zadań")}${block ? ` · blok ${blockLabel(block, data.today)}` : ""}`;
    return save(t, "dodaj", () => addTask(p.id, i), () => [opis], { projectId: p.id, zmien: (x) => zZadaniem(x, t, t) }, naBlad);
  }

  // Zapis okna. Blok z chwili otwarcia idzie razem z nowym, żeby serwer poznał, czy okno go ruszyło.
  function zapiszOkno(t: Task, i: TaskInput, naBlad: (message: string) => void): Promise<boolean> {
    const { block, ...pola } = i;
    const seen = t.block && { date: t.block.date, startMin: t.block.startMin, endMin: t.block.endMin };
    const nowe = { ...pola, doneOn: i.status !== "done" ? null : t.status === "done" ? t.doneOn : data.today };
    if (i.status !== t.status) zaKarta(t.id);
    const [tekst, inny] = i.status === t.status ? [`Zapisano „${i.title}”`] : opisStatusu({ ...t, ...nowe }, zZadaniem(p, t, nowe));
    const blok =
      block && (!seen || blockLabel(block, data.today) !== blockLabel(seen, data.today))
        ? ` · blok ${blockLabel(block, data.today)}`
        : t.block && !block
          ? // Cudzy blok zostaje, schodzi z niego tylko zadanie
            t.block.own ? " · blok zdjęty z Kalendarza" : " · zadanie zdjęte z bloku"
          : "";
    return save(t, "okno", (wersja) => saveTask(t.id, i, { updatedAt: wersja, block: seen }), () => [tekst + blok, inny], { projectId: p.id, zmien: (x) => zZadaniem(x, t, nowe) }, naBlad);
  }

  const akcje = { onStatus: (t: Task, to: TaskStatus) => zmienStatus(t, to), onOpen: otworz, onDelete: usunZadanie };

  const c = condition(p, data.today);
  const odczyt = projectReadout(p, data);
  const kondycja = odczyt.find((r) => r.k === "Kondycja")!;
  const odznaka =
    c.key === "none"
      ? PROJECT_STATUS[p.status]
      : c.key === "done"
        ? c.label
        : `${c.label} · ${c.key === "all" ? "wszystko zrobione" : c.key === "new" ? `ocena od ${dm(c.evalOn!)}` : zapasTekst(c.slack)}`;
  const adres = adresRepo(p.repo);
  // Okno trzyma wersję projektu z otwarcia, więc w trakcie zapisu byłoby od razu nieaktualne
  const edytuj = pending ? undefined : () => setEdycja(true);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title={p.title}
        webParent="Projekty"
        webParentHref="/projekty"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => otworz(null)}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj zadanie
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex items-end justify-between gap-4 max-[1100px]:flex-wrap", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk block truncate">
              {`:: 01 · Projekty · ${data.areas.find((a) => a.id === p.areaId)?.name ?? "—"}`}
              {p.repo && " · "}
              {adres ? (
                <a href={adres} target="_blank" rel="noopener noreferrer" className="rounded-sm text-inherit no-underline underline-offset-3 outline-none hover:text-[#18181b] hover:underline focus-visible:shadow-focus">
                  {p.repo}
                </a>
              ) : (
                <span>{p.repo}</span>
              )}
            </span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em] break-words">
              {p.title}
              <span className="text-[#8a8a86]"> / projekt</span>
            </h2>
            {p.description && <p className="m-0 mt-1.5 max-w-[90ch] text-sm leading-5 break-words whitespace-pre-line text-[#52525b]">{p.description}</p>}
          </div>
          <div className="flex flex-none items-center gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    tabIndex={0}
                    className="inline-flex h-8 cursor-default items-center gap-[7px] rounded-md px-3 text-[13px] font-medium whitespace-nowrap outline-none focus-visible:shadow-[0_0_0_2px_#1f3a2b]"
                    style={{ color: KOLOR_KONDYCJI[c.key], background: TLO_KONDYCJI[c.key] }}
                  >
                    <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-current" />
                    {odznaka}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-4">
                  <b className="mb-1 font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">Kondycja</b>
                  {kondycja.rows.map((x) => (
                    <span key={x.k} className="flex items-baseline justify-between gap-5 py-0.5">
                      <span className="whitespace-nowrap text-[#a1a1aa]">{x.k}</span>
                      <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{x.v}</em>
                    </span>
                  ))}
                  <span className={cn(kondycja.rows.length > 0 && "mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]")}>{kondycja.note}</span>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button asChild variant="outline" className={AKCJA}>
              <Link href="/projekty">
                <ArrowLeft aria-hidden="true" className="size-[15px]" />
                Portfel
              </Link>
            </Button>
            {c.key === "all" && (
              <Button className="h-8 shadow-none" onClick={() => change(p, { kind: "status", to: "done" })}>
                Zakończ projekt
              </Button>
            )}
            <Button variant="outline" aria-haspopup="dialog" disabled={!edytuj} className={AKCJA} onClick={edytuj}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </div>
        </div>

        {/* Kondycja ma w odczycie swój kolor, nie tylko zielony albo czerwony */}
        <div
          className={cn("[animation-delay:40ms] [&_[aria-label=Kondycja]>b]:text-(--kondycja) [&_[aria-label=Kondycja]>b+span]:text-(--kondycja)", WEJSCIE)}
          style={{ "--kondycja": KOLOR_KONDYCJI[c.key] } as CSSProperties}
        >
          <LearnReadouts items={odczyt} label="Odczyt projektu" />
        </div>

        {/* Poniżej 1340 px oś i kafelki kamieni nie mieszczą się obok prawej kolumny */}
        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1340px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <Milestones data={data} project={p} selected={kamien?.id ?? null} onSelect={setWybrany} onEdit={edytuj} />

            <section aria-labelledby="tk-t" className={cn(PANEL, "[animation-delay:120ms]")}>
              {/* Wiele kamieni schodzi pod tytuł, zamiast się ucinać */}
              <div className={cn(NAGLOWEK, "flex-wrap")}>
                <span id="tk-t" className="kk whitespace-nowrap">
                  {":: 03 · "}
                  <b>Zadania</b>
                  {` · ${zadania.length}`}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  {p.milestones.length > 0 && (
                    <ToggleGroup type="single" aria-label="Filtr kamienia milowego" value={kamien?.id ?? "all"} onValueChange={(v) => v && setWybrany(v === "all" ? null : v)} className={cn(SEG, "min-w-0")}>
                      {[{ id: "all", name: "Wszystkie", label: "Wszystkie" }, ...p.milestones.map((m) => ({ ...m, label: milestoneLabel(m, p.milestones) }))].map((m) => (
                        <ToggleGroupItem key={m.id} value={m.id} title={m.name} className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]", m.id !== "all" && "min-w-0 shrink")}>
                          <span className="truncate">{m.label}</span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                  <ToggleGroup type="single" aria-label="Widok zadań" value={widok} onValueChange={(v) => v && setWidok(v as typeof widok)} className={cn(SEG, "flex-none")}>
                    <ToggleGroupItem value="board" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tablica
                    </ToggleGroupItem>
                    <ToggleGroupItem value="list" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Lista
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>
              {widok === "board" ? (
                <TasksBoard
                  project={p}
                  tasks={zadania}
                  today={data.today}
                  {...akcje}
                  onDrop={(t, to) => zmienStatus(t, to, true)}
                  onAdd={(title, status) => {
                    const m = p.milestones.find((x) => x.id === kamienNowego);
                    return dodajZadanie({ title, milestoneId: kamienNowego, status, priority: "mid", due: null, note: "", block: null }, m ? ` · ${milestoneLabel(m, p.milestones)}` : "", (message) =>
                      toast.error(`Nie dodano „${title}”. ${message}`),
                    );
                  }}
                />
              ) : (
                <TasksList project={p} milestone={kamien} today={data.today} {...akcje} />
              )}
              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
                {`${kamien ? kamien.name : "wszystkie kamienie"} · ${zadania.filter((t) => t.status === "done").length}/${zadania.length} zrobione · ${
                  widok === "board" ? "przeciągnij kartę albo użyj menu „…” → Przenieś do" : "odhacz zadanie albo zmień status w menu „…”"
                }`}
              </p>
            </section>
          </div>
          <ProjectSide data={data} project={p} onEdit={edytuj} />
        </div>
      </div>

      {question}
      {okno && (
        <TaskDialog
          key={okno.nr}
          project={p}
          task={okno.task}
          data={data}
          milestoneId={kamienNowego}
          onSave={(i, naBlad) => (okno.task ? zapiszOkno(okno.task, i, naBlad) : dodajZadanie(i, "", naBlad))}
          onDelete={(t) => {
            zamknijOkno(okno);
            usunZadanie(t);
          }}
          onClose={() => zamknijOkno(okno)}
        />
      )}
      {edycja && <EditProjectDialog project={p} data={data} onClose={() => setEdycja(false)} onSaved={() => {}} />}
    </div>
  );
}
