"use client";

// Changes are visible at once, and saves of one project (and of one task on the project page) go one after another,
// each with the version from the previous one
import { startTransition, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { viewRange, weekdayOf } from "@/features/calendar/view-range";
import { weekLabel } from "@/features/learn/model";
import { LearnReadouts } from "@/features/learn/readouts";
import { plPlural } from "@/features/sport/model";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { foldText } from "@/features/pages/table-model";
import { AddProjectDialog } from "./add-project-dialog";
import { AreasDialog } from "./areas-dialog";
import { NO_ROOM, seriesLabel } from "./blocks-model";
import { LeaveDialog } from "./leave-dialog";
import { condition, DAYS, dm, filterAreas, portfolioReadout, type Project, type ProjectsData, type ProjectStatus } from "./model";
import { PortfolioSide, type Slot } from "./portfolio-side";
import { changeProject, planAttention, undoProject, type SaveResult } from "./project-actions";
import { leaveQuestion, projectChange, type LeaveChoice } from "./project-change";
import { COLUMNS, ProjectsBoard } from "./projects-board";
import { MENU, MENU_ITEM, ProjectsTable, type ProjectSort, type QuickChange } from "./projects-table";
import { Timeline } from "./timeline";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TABS: Record<ProjectStatus, { name: string; empty: string }> = {
  wip: { name: "Aktywne", empty: "Nie masz projektów w toku." },
  plan: { name: "Planowane", empty: "Nie masz planowanych projektów." },
  hold: { name: "Wstrzymane", empty: "Nic nie jest wstrzymane." },
  done: { name: "Zrobione", empty: "Jeszcze nic nie oddałeś." },
};
const STATUSES = Object.keys(TABS) as ProjectStatus[];
const ORDER = { late: 0, risk: 1, ok: 2, all: 2, new: 3, none: 4, done: 5 };
const KEEP_ALL: LeaveChoice = { closeOpen: false, removeCalendar: false };

const blocksText = (n: number) => plPlural(n, "blok", "bloki", "bloków");

// The project after a change, the way the server will compute it; null = deleted
function afterChange(p: Project, ch: QuickChange, d: ProjectsData): Project | null {
  if (ch.kind === "delete") return null;
  const changed = projectChange(p, ch, d).change.project;
  // The new data already has this change
  if (!changed) return p;
  return {
    ...p,
    status: ch.to,
    start: changed.start_on ?? p.start,
    finishedOn: changed.finished_on ?? null,
    resumedOn: changed.resumed_on ?? p.resumedOn,
    ...(ch.to === "done" && ch.leave?.closeOpen && { tasks: p.tasks.map((t) => (t.status === "done" ? t : { ...t, status: "done" as const, doneOn: d.today })) }),
  };
}

export function describeChange(p: Project, ch: QuickChange, d: ProjectsData, result: Pick<SaveResult, "notice">, dragged: boolean): string {
  const name = `„${p.title}”`;
  const to = ch.kind === "delete" ? "delete" : ch.to;
  const openTasks = p.tasks.filter((t) => t.status !== "done").length;

  if (to === "wip") {
    const seriesNote = p.status === "done" || !p.plan ? "" : result.notice ? NO_ROOM : ` · bloki: ${seriesLabel(p.plan)}`;
    if (dragged) return `${name} → ${COLUMNS.wip.label}${seriesNote}`;
    if (p.status === "done") return `${name} wraca do W toku${openTasks ? ` · ${plPlural(openTasks, "zadanie znów otwarte", "zadania znów otwarte", "zadań znów otwartych")}` : ""}`;
    return `${p.status === "hold" ? "Wznowiono" : "Zaczynasz"} ${name}${seriesNote}`;
  }

  let outcome = "";
  if (projectChange(p, ch, d).change.blocks?.some((b) => b.op === "end")) {
    const calendarCount = p.future.filter((b) => b.origin === "calendar" || b.foreign).length;
    const removedCount = p.future.filter((b) => b.origin === "project" && !b.foreign).length + (ch.leave?.removeCalendar ? calendarCount : 0);
    const remaining = ch.leave?.removeCalendar ? 0 : calendarCount;
    const hasSeries = p.series !== null && !p.series.ended;
    if (removedCount || hasSeries) outcome += ` · usunięto ${[removedCount && blocksText(removedCount), hasSeries && "stały blok"].filter(Boolean).join(" i ")}`;
    if (remaining) outcome += ` · ${plPlural(remaining, "został", "zostały", "zostało").split(" ")[1]} ${blocksText(remaining)}${to === "delete" ? " bez projektu" : ""}`;
  }
  if (to === "delete") return `Usunięto ${name}${outcome}`;
  if (to === "done") {
    const skipped = ch.leave?.closeOpen ? 0 : openTasks;
    const progress = p.tasks.length ? ` · ${p.tasks.length - skipped}/${p.tasks.length}` : "";
    return `Zakończono ${name}${progress}${skipped ? ` · pominięto ${skipped}` : ""}${outcome}`;
  }
  return `${to === "hold" && p.status === "wip" ? `Wstrzymano ${name}` : `${name} → ${COLUMNS[to].label}`}${outcome}`;
}

// `projects`: projects with the changes still being saved applied on top. `question`: the question about open tasks and
// calendar blocks; a screen renders it in its own place.
export function useProjectSave(data: ProjectsData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [pending, startSaving] = useTransition();
  const [projects, applyOptimistic] = useOptimistic(data.projects, (list, update: { projectId: string; change: (p: Project) => Project | null }) =>
    list.flatMap((p) => (p.id === update.projectId ? (update.change(p) ?? []) : p)),
  );
  const [question, setQuestion] = useState<{ id: string; ch: QuickChange; target: "done" | "hold" | "plan" | "delete"; dragged: boolean } | null>(null);
  const askedProject = question && projects.find((p) => p.id === question.id);
  // The last save of a project or task: the key while it is running, and the version after it
  const saves = useRef(new Map<string, { key: string; version: Promise<string> }>());

  // `r`: a project or a task. `describe`: the toast and its extra button. false = not saved.
  function save(
    r: { id: string; updatedAt: string },
    key: string,
    action: (version: string) => Promise<SaveResult>,
    describe: (result: SaveResult) => [text: string, extra?: { label: string; onClick: () => void }],
    optimistic?: Parameters<typeof applyOptimistic>[0],
    onError: (message: string) => void = (message) => toast.error(message),
  ): Promise<boolean> {
    const previous = saves.current.get(r.id);
    // A second click on the same thing, e.g. in a closing menu
    if (previous?.key === key) return Promise.resolve(false);
    let finish!: (outcome: { ok: boolean; version: string }) => void;
    const saving = new Promise<{ ok: boolean; version: string }>((resolve) => (finish = resolve));
    const entry = { key, version: saving.then((outcome) => outcome.version) };
    saves.current.set(r.id, entry);

    // The action starts inside a transition, so new data from the server arrives together with removing the optimistic
    // change. After `await` Next itself wraps the action in startTransition. Saving a task does not change the project
    // version, so it does not count as `pending`.
    (data.projects.some((p) => p.id === r.id) ? startSaving : startTransition)(async () => {
      if (optimistic) applyOptimistic(optimistic);
      const latest = (await previous?.version) ?? r.updatedAt;
      // The newer of the two: the screen may not have the data after the previous save yet. The timestamps are in UTC,
      // so they compare as text.
      const version = latest > r.updatedAt ? latest : r.updatedAt;
      const result = await action(version).catch(() => null);
      entry.key = "";
      finish({ ok: result?.ok === true, version: result?.ok ? (result.updatedAt ?? version) : version });
      if (!result?.ok) {
        // A change of the status alone does not touch foreign tasks, so the question about them belongs to the edit
        // dialog
        onError(result?.confirmLost ? `${result.message} Zmień to w „Edytuj”.` : (result?.message ?? SAVE_ERROR));
        // The server refused, so the screen may be showing an outdated project
        if (result) router.refresh();
        return;
      }
      const { undo } = result;
      if (undo === undefined) return router.refresh();
      const [text, extra] = describe(result);
      undoToast(
        text,
        async () => {
          const u = await undoProject(undo);
          // Undo brings back an older version
          if (u.ok) saves.current.delete(r.id);
          return u;
        },
        extra,
      );
    });
    return saving.then((outcome) => outcome.ok);
  }

  function change(p: Project, ch: QuickChange, dragged: boolean) {
    void save(p, JSON.stringify(ch), (version) => changeProject(p.id, ch, version), (result) => [describeChange(p, ch, data, result, dragged)], { projectId: p.id, change: (x) => afterChange(x, ch, data) });
  }

  return {
    projects,
    pending,
    save,
    question: question && askedProject && (
      <LeaveDialog
        project={askedProject}
        mode={question.target}
        onCancel={() => setQuestion(null)}
        onConfirm={(leave) => {
          setQuestion(null);
          change(askedProject, { ...question.ch, leave }, question.dragged);
        }}
      />
    ),
    // The only entry for changing the status and deleting. With a question nothing changes yet, so "Anuluj" leaves the
    // card in place.
    change: (p: Project, ch: QuickChange, dragged = false) => {
      const target = ch.kind === "delete" ? "delete" : ch.to;
      if (target !== "wip" && leaveQuestion(p, target)) setQuestion({ id: p.id, ch, target, dragged });
      else change(p, { ...ch, leave: KEEP_ALL }, dragged);
    },
    plan: (p: Project, slots: Slot[]) =>
      save(
        p,
        JSON.stringify(slots),
        () => planAttention(p.id, slots),
        () => {
          const slotsText = slots.map((s) => `${DAYS[weekdayOf(s.date)]} ${dm(s.date)} ${formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, data.clock)}`);
          return [`Dodano ${blocksText(slots.length)} „${p.title}”: ${slotsText.slice(0, 3).join(", ")}${slotsText.length > 3 ? ` i ${slotsText.length - 3} więcej` : ""}`];
        },
      ),
  };
}

export function PortfolioView({ data: serverData }: { data: ProjectsData }) {
  const { projects, pending, question, change, plan } = useProjectSave(serverData);
  const data: ProjectsData = { ...serverData, projects };
  const [dialog, setDialog] = useState<"add" | "areas" | null>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"table" | "board">("table");
  const [tab, setTab] = useState<ProjectStatus>("wip");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ProjectSort>("condition");

  // An area without projects disappears from the filter
  const area = projects.some((p) => p.areaId === selected) ? selected : null;
  const { top, rest } = filterAreas(data, area);
  const count = (id: string) => projects.filter((p) => p.areaId === id).length;

  const query = search.trim();
  const areaName = new Map(data.areas.map((a) => [a.id, a.name]));
  const inArea = projects.filter((p) => area === null || p.areaId === area);
  const rank = new Map(inArea.map((p) => [p.id, ORDER[condition(p, data.today).key]]));
  const byDue = (a: Project, b: Project) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
  const byCondition = (a: Project, b: Project) => rank.get(a.id)! - rank.get(b.id)!;
  const matches = inArea
    .filter((p) => [p.title, p.repo, areaName.get(p.areaId) ?? ""].some((x) => foldText(x).includes(foldText(query))))
    .sort((a, b) => (sort === "condition" ? byCondition(a, b) || byDue(a, b) : byDue(a, b) || byCondition(a, b)));
  const rows = matches.filter((p) => p.status === tab);

  const readout = portfolioReadout(data);
  const [active, atRisk, , , workTime] = readout;
  const week = weekLabel(viewRange("tydzien", data.today, data.weekStart).days.map((date) => ({ date })));
  const ofTotal = `z ${projects.length} ${projects.length === 1 ? "projektu" : "projektów"}`;
  const searchText = query ? ` · szukasz „${query}”` : "";

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Projekty"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog("add")}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj projekt
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", ENTRANCE)}>
          <div>
            <span className="kk">{`:: 01 · Projekty · portfel · tydz. ${week}`}</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Projekty<span className="text-[#8a8a86]"> / portfel</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${active.v} w toku · ${plPlural(Number(atRisk.v), "zagrożony", "zagrożone", "zagrożonych")} · ${workTime.v} z ${workTime.u.slice(2)} w tym tygodniu`}
            </p>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <ToggleGroup type="single" aria-label="Obszar" value={area ?? "all"} onValueChange={(v) => v && setSelected(v === "all" ? null : v)} className={cn(SEG, "min-w-0")}>
              {[{ id: "all", name: "Wszystkie" }, ...top].map((a) => (
                <ToggleGroupItem key={a.id} value={a.id} className={cn(SEG_ITEM, "min-w-0 shrink gap-1.5 text-sm")}>
                  <span className="truncate">{a.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{a.id === "all" ? projects.length : count(a.id)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {rest.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-[34px] gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4">
                    Więcej
                    <ChevronDown aria-hidden="true" className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
                  {rest.map((a) => (
                    <DropdownMenuItem key={a.id} className={cn(MENU_ITEM, "justify-between")} onSelect={() => setSelected(a.id)}>
                      <span className="truncate">{a.name}</span>
                      <span className="font-mono text-xs font-normal text-[#52525b]">{count(a.id)}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button variant="ghost" size="icon-sm" aria-label="Edytuj obszary" title="Edytuj obszary" className="size-7 flex-none rounded-md text-muted-foreground" onClick={() => setDialog("areas")}>
              <Pencil aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>

        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <LearnReadouts items={readout} label="Odczyt portfela" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="pj-t" className={cn("@container/projects min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:80ms]", ENTRANCE)}>
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
                <span id="pj-t" className="kk whitespace-nowrap">
                  {":: 02 · "}
                  <b>Projekty</b>
                  {` · ${inArea.length}`}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  <label className="flex h-8 w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
                    <Search aria-hidden="true" className="size-3.5 flex-none" />
                    <input
                      placeholder="Szukaj projektu"
                      aria-label="Szukaj projektu"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
                    />
                  </label>
                  <ToggleGroup type="single" aria-label="Widok projektów" value={view} onValueChange={(v) => v && setView(v as typeof view)} className={cn(SEG, "flex-none")}>
                    <ToggleGroupItem value="table" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tabela
                    </ToggleGroupItem>
                    <ToggleGroupItem value="board" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tablica
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>

              {view === "board" ? (
                <ProjectsBoard data={data} projects={matches} onChange={change} onDrop={(p, to) => change(p, { kind: "status", to }, true)} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-3">
                    <Tabs value={tab} onValueChange={(v) => setTab(v as ProjectStatus)}>
                      <TabsList aria-label="Stan projektów" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
                        {STATUSES.map((s) => (
                          <TabsTrigger
                            key={s}
                            value={s}
                            aria-controls="pj-list"
                            className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                          >
                            {`${TABS[s].name} `}
                            <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{inArea.filter((p) => p.status === s).length}</span>
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                    <span className="kk truncate">
                      {"sortuj: "}
                      <b>{sort === "condition" ? "kondycja, potem termin" : "termin"}</b>
                    </span>
                  </div>
                  <div id="pj-list" role="tabpanel" aria-label={TABS[tab].name}>
                    {rows.length > 0 ? (
                      <ProjectsTable data={data} projects={rows} sort={sort} onSort={setSort} onChange={change} />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
                        <b>Nic tu nie ma</b>
                        <span className="text-[13px] leading-[18px] text-[#52525b]">{query ? `Brak projektów pasujących do „${query}”.` : TABS[tab].empty}</span>
                        {projects.length === 0 && (
                          <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={() => setDialog("add")}>
                            Dodaj projekt
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
                {view === "board"
                  ? `${matches.length} ${ofTotal} · przeciągnij kartę, żeby zmienić stan${searchText}`
                  : `${rows.length} ${ofTotal} · ${TABS[tab].name.toLowerCase()}${searchText} · klik w nazwę otwiera stronę projektu`}
              </p>
            </section>

            <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
              <Timeline data={data} areaId={area} />
            </div>
          </div>
          <PortfolioSide data={data} pending={pending} onPlan={plan} />
        </div>
      </div>

      {question}
      {dialog === "add" && (
        <AddProjectDialog
          data={data}
          areaId={area}
          onClose={() => setDialog(null)}
          onSaved={(p) => {
            // The new project has to be visible, also when the filter shows another area
            setTab(p.status);
            setSearch("");
            if (area !== p.areaId) setSelected(null);
          }}
        />
      )}
      {dialog === "areas" && <AreasDialog data={data} onClose={() => setDialog(null)} />}
    </div>
  );
}
