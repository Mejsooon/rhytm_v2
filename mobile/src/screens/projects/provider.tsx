import { usePathname, useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import type { BusySlot } from "@/features/learn/course-model";
import { LIMIT_INFO, limitTitle } from "@/features/plan/limits";
import type { Area, BlockItem, Project, ProjectsData, Task } from "@/features/projects/model";
import { leaveQuestion } from "@/features/projects/project-change";

import { limitParts } from "~/components/limit-sheet";
import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { useBusy } from "~/data/use-busy";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { areaParts, areasParts, moveParts } from "./area-sheets";
import { blockParts, rescueParts } from "./block-sheets";
import { type AreaDraft, blockDraft, type BlockDraft, changeOf, type LeaveDraft, leftText, type LeaveTo, milestoneDraft, type MilestoneDraft, type MilestoneRow, newBlock, newMilestone, newProject, newTask, projectDraft, type ProjectDraft, taskDraft, type TaskDraft, withMilestone, withoutMilestone } from "./form-model";
import { historyParts, leaveParts, lostParts } from "./leave-sheets";
import { atNow, type Filter, needsHelp, stateOf, withoutBlocks } from "./model";
import { milestoneParts, projectParts } from "./project-sheets";
import { addParts, taskParts } from "./task-sheets";
import { type ProjectActions, useProjectActions } from "./use-project-actions";

type NewSheet =
  | { name: "add" }
  | { name: "project"; draft: ProjectDraft }
  // `entry`: the form it was opened from, which comes back
  | { name: "milestone"; draft: MilestoneDraft; entry: ProjectDraft }
  | { name: "task"; draft: TaskDraft }
  | { name: "block"; draft: BlockDraft; entry?: TaskDraft }
  | { name: "rescue"; projectId: string }
  | { name: "leave"; draft: LeaveDraft }
  | { name: "lost"; count: number; save: () => void; back?: Open }
  | { name: "time" | "log"; projectId: string }
  | { name: "areas" }
  | { name: "area"; draft: AreaDraft; entry?: ProjectDraft }
  | { name: "move"; draft: { area: Area; to: string } }
  | { name: "limit"; back?: Open };
type Open = NewSheet & { id: number };
type WithDraft = Extract<NewSheet, { draft: object }>;

type Value = {
  data: ProjectsData;
  // null: not known yet
  busy: BusySlot[] | null;
  hasBusyFailed: boolean;
  filter: Filter;
  setFilter: (next: Partial<Filter>) => void;
  actions: ProjectActions;
  openAdd: () => void;
  // null: a new one
  openProject: (project: Project | null) => void;
  // Without a project it asks which one
  openTask: (task: Task | null, project: Project | null, milestoneId?: string) => void;
  openBlock: (block: BlockItem | null, project: Project) => void;
  openRescue: (project: Project) => void;
  leave: (project: Project, to: LeaveTo) => void;
  openTime: (project: Project) => void;
  openLog: (project: Project) => void;
  openAreas: () => void;
  openArea: (area: Area | null) => void;
  removeArea: (area: Area) => void;
};
const ProjectsContext = createContext<Value | null>(null);
export function useProjects(): Value {
  const value = useContext(ProjectsContext);
  if (!value) throw new Error("Outside of ProjectsProvider");
  return value;
}

// One copy of the module for all its screens
export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("projects");
  const now = useNow();
  const data = useMemo(() => loaded && atNow(loaded, now), [loaded, now]);
  if (!data)
    return (
      <Place title="Projekty" left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}>
        {hasFailed ? <Failed what="projektów" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję projekty.</Txt>}
      </Place>
    );
  return (
    <Content loaded={data} loadedAt={loadedAt} refresh={refresh}>
      {children}
    </Content>
  );
}

// For what happens after a wait: a late answer must not close a form opened since
function useLatest<Value>(value: Value) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  return useCallback(() => latest.current, []);
}

let nextId = 1;
const MODULE = "/moduly/projekty";

function Content({ loaded, loadedAt, refresh, children }: { loaded: ProjectsData; loadedAt: number; refresh: () => Promise<void>; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const [filter, setFilter] = useState<Filter>({ status: "wip", areaId: null, isByDue: false });
  const latestId = useLatest(openId);
  const latestPath = useLatest(pathname);

  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  // In place of the open one, unless it was closed in the meantime
  const swap = (from: number, next: NewSheet) => {
    const id = nextId++;
    setSheet((now) => (now?.id === from ? { ...next, id } : now));
    setOpenId((now) => (now === from ? id : now));
  };
  // As it was, so that what is still being saved can close it
  const giveBack = (from: number, before: Open) => {
    setSheet((now) => (now?.id === from ? before : now));
    setOpenId((now) => (now === from ? before.id : now));
  };
  const back = openId !== 0 && sheet ? sheet : undefined;
  const canSay = () => latestId() === openId;
  const actions = useProjectActions(refresh, {
    onFull: () => canSay() && (show({ name: "limit", back }), true),
    onLost: (count, save) => canSay() && (show({ name: "lost", count, save, back }), true),
  });
  const { isHidden } = actions;
  const data = withoutBlocks(loaded, isHidden(loadedAt));
  const latestData = useLatest(data);
  const isRisky = data.projects.some((project) => needsHelp(stateOf(project, data.today)));
  const asked = useBusy("projectBusy", null, isRisky, loadedAt);
  // An unread calendar is not an empty one
  const busy = asked.hasFailed ? null : asked.busy;

  // With the values from the newest copy, unless something else was opened in the meantime
  const fresh = (project: Project, open: (now: Project) => void) => {
    const from = latestId();
    actions.whenFresh(() => {
      const now = latestId() === from && latestData().projects.find(({ id }) => id === project.id);
      if (now) open(now);
    });
  };
  const unfinished = data.projects.filter(({ status }) => status !== "done");
  const changeStatus = (draft: LeaveDraft, onSaved?: () => void) => actions.changeProject(draft.project, changeOf(draft), leftText(draft), onSaved);
  // From the page of what was deleted. A form can also be opened from a list.
  const leavePage = ({ id }: Project) => {
    if (latestPath() !== `${MODULE}/projekt/${id}`) return;
    if (router.canGoBack()) router.back();
    else router.dismissTo(MODULE);
  };

  const value: Value = {
    data,
    busy,
    hasBusyFailed: asked.hasFailed,
    filter,
    setFilter: (next) => setFilter((now) => ({ ...now, ...next })),
    actions,
    openAdd: () => (unfinished.length > 0 ? show({ name: "add" }) : value.openProject(null)),
    openProject: (project) => (project ? fresh(project, (now) => show({ name: "project", draft: projectDraft(now) })) : show({ name: "project", draft: newProject(data, filter.areaId) })),
    openTask(task, project, milestoneId) {
      const own = project ?? unfinished.find(({ status }) => status === "wip") ?? unfinished[0];
      if (!own) return;
      if (!task) return show({ name: "task", draft: newTask(own, data.today, project !== null, milestoneId) });
      fresh(own, (now) => {
        const current = now.tasks.find(({ id }) => id === task.id);
        if (current) show({ name: "task", draft: taskDraft(current, now) });
      });
    },
    openBlock: (block, project) =>
      fresh(project, (now) => {
        const current = block && now.future.find((b) => b.blockId === block.blockId && b.day === block.day);
        if (!block || current) show({ name: "block", draft: current ? blockDraft(current, now) : newBlock(now, data.today) });
      }),
    openRescue: ({ id }) => show({ name: "rescue", projectId: id }),
    leave: (project, to) =>
      fresh(project, (now) => {
        const draft = { project: now, to, closeOpen: false, removeCalendar: false };
        if (leaveQuestion(now, to)) return show({ name: "leave", draft });
        const from = latestId();
        void changeStatus(draft, () => {
          setOpenId((id) => (id === from ? 0 : id));
          if (to === "delete") leavePage(now);
        });
      }),
    openTime: ({ id }) => show({ name: "time", projectId: id }),
    openLog: ({ id }) => show({ name: "log", projectId: id }),
    openAreas: () => show({ name: "areas" }),
    openArea: (area) => show({ name: "area", draft: { edit: area, name: area?.name ?? "" } }),
    removeArea(area) {
      const others = data.areas.filter(({ id }) => id !== area.id);
      if (!data.projects.some(({ areaId }) => areaId === area.id)) return void actions.removeArea(area, null);
      show({ name: "move", draft: { area, to: others[0].id } });
    },
  };

  const partsOf = (current: Open): SheetParts => {
    const { id } = current;
    const changer =
      <Name extends WithDraft["name"]>(name: Name) =>
      (next: Partial<Extract<WithDraft, { name: Name }>["draft"]>) =>
        setSheet((now) => (now?.id === id && now.name === name && "draft" in now ? ({ ...now, draft: { ...now.draft, ...next } } as Open) : now));
    const projectOf = (projectId: string) => data.projects.find((project) => project.id === projectId);
    switch (current.name) {
      case "add":
        return addParts({ onTask: () => value.openTask(null, null), onProject: () => value.openProject(null) });
      case "project": {
        const { draft } = current;
        return projectParts({
          draft,
          change: changer("project"),
          close,
          onNewArea: () => swap(id, { name: "area", draft: { edit: null, name: "" }, entry: draft }),
          onMilestone: (row: MilestoneRow | null) => swap(id, { name: "milestone", draft: row ? milestoneDraft(row) : newMilestone(draft), entry: draft }),
          onDelete: () => draft.edit && value.leave(draft.edit, "delete"),
        });
      }
      case "milestone": {
        const { draft, entry } = current;
        const done = (next: ProjectDraft) => swap(id, { name: "project", draft: next });
        return milestoneParts({ draft, entry, change: changer("milestone"), onSave: () => done(withMilestone(entry, draft)), onRemove: () => done(withoutMilestone(entry, draft.at)) });
      }
      case "task": {
        const { draft } = current;
        const project = projectOf(draft.projectId);
        return taskParts({ draft, project, change: changer("task"), close, onNewBlock: () => project && swap(id, { name: "block", draft: newBlock(project, data.today, draft.slot), entry: draft }) });
      }
      case "block": {
        const { draft, entry } = current;
        return blockParts({ draft, project: projectOf(draft.projectId), change: changer("block"), close, onPick: entry && ((slot) => swap(id, { name: "task", draft: { ...entry, place: "new", slot } })) });
      }
      case "rescue":
        return rescueParts({ project: projectOf(current.projectId), today: data.today, close });
      case "leave": {
        const { draft } = current;
        const onSaved = () => {
          if (latestId() === id) close();
          if (draft.to === "delete") leavePage(draft.project);
        };
        return leaveParts({ draft, today: data.today, change: changer("leave"), onSave: () => void changeStatus(draft, onSaved) });
      }
      case "lost":
        return lostParts({
          count: current.count,
          onBack: () => (current.back ? giveBack(id, current.back) : close()),
          onSave: () => {
            current.save();
            if (current.back) giveBack(id, current.back);
            else close();
          },
        });
      case "time":
      case "log":
        return historyParts({ name: current.name, project: projectOf(current.projectId) });
      case "areas":
        return areasParts();
      case "area": {
        const { draft, entry } = current;
        return areaParts({ draft, change: changer("area"), onSaved: (areaId) => swap(id, entry ? { name: "project", draft: { ...entry, areaId } } : { name: "areas" }) });
      }
      case "move": {
        const { area, to } = current.draft;
        return moveParts({ draft: current.draft, count: data.projects.filter(({ areaId }) => areaId === area.id).length, change: changer("move"), onSave: () => void actions.removeArea(area, to, () => swap(id, { name: "areas" })) });
      }
      case "limit": {
        const { back: before } = current;
        return limitParts({
          title: limitTitle("projects"),
          amount: `${LIMIT_INFO.projects.limit} aktywnych`,
          advice: "Możesz też zwolnić miejsce: zakończ albo usuń projekt, do którego już nie wrócisz.",
          onPlans: () => {
            close();
            toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.");
          },
          onClose: () => (before ? giveBack(id, before) : close()),
        });
      }
    }
  };
  const parts = sheet && partsOf(sheet);
  // One opened from a form goes back there
  const dismiss = () => {
    if (!sheet) return;
    if ("back" in sheet && sheet.back) return giveBack(sheet.id, sheet.back);
    if (sheet.name === "milestone" || (sheet.name === "area" && sheet.entry)) return swap(sheet.id, { name: "project", draft: sheet.entry! });
    if (sheet.name === "block" && sheet.entry) return swap(sheet.id, { name: "task", draft: sheet.entry });
    if (sheet.name === "area" || sheet.name === "move") return swap(sheet.id, { name: "areas" });
    close();
  };
  return (
    <ProjectsContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet?.id} onClose={dismiss} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </ProjectsContext>
  );
}
