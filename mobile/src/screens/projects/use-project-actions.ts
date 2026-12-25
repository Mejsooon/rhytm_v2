import { useRef } from "react";

import type { PhoneFunctions } from "@/features/phone/contract";
import type { LimitKind } from "@/features/plan/limits";
import { NO_ROOM } from "@/features/projects/blocks-model";
import type { Area, BlockItem, Project, ProjectsData, Task } from "@/features/projects/model";
import type { ProjectChange, ProjectInput } from "@/features/projects/project-change";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useDeferred } from "~/data/use-deferred";
import { isSaved, SAVE_ERROR, useSend } from "~/data/use-send";
import { useSettle } from "~/data/use-settle";
import { dayName } from "~/screens/money/model";
import { blocksText } from "~/screens/today/words";

import { blockBefore, blockChange, type BlockDraft } from "./form-model";
import { blockAt, blockTitle, checkText, keyOf, logText } from "./model";

type TaskInput = Parameters<PhoneFunctions["saveProjectTask"]>[0];
type Undo = Parameters<PhoneFunctions["undoProject"]>[0];
type TasksUndo = Parameters<PhoneFunctions["undoBlockTasks"]>[0];
type Removed = Pick<BlockItem, "blockId" | "day">;
const TASKS_FAILED = "Blok zapisany, ale zadania z projektu nie.";
const noRoom = (notice: string | undefined) => (notice ? logText(NO_ROOM) : "");
const removeBlock = ({ blockId, day }: Removed) => run("changeOccurrence", { blockId, date: day, scope: "this", delete: true });

// `onFull`: the plan has no more places; `onLost`: a change would also take away tasks written into the blocks.
// Both return false when they could not say so.
type Handlers = { onFull: (kind: LimitKind) => boolean; onLost: (count: number, save: () => void) => boolean };
export function useProjectActions(refresh: () => Promise<void>, { onFull, onLost }: Handlers) {
  const toast = useToast();
  const retry = useRef<((lost: number) => void) | null>(null);
  // A change says which version it was made on, so the next one waits for the new copy
  const isChanging = useRef(false);
  const { submit, send } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź w Projektach.", (result) => {
    if ("limit" in result && result.limit !== undefined) return onFull(result.limit as LimitKind);
    const lost = "confirmLost" in result ? (result.confirmLost as number) : 0;
    const save = retry.current;
    const again = () => {
      isChanging.current = false;
      save?.(lost);
    };
    return lost > 0 && save !== null && onLost(lost, again);
  });
  const { settle, whenFresh } = useSettle();
  const { hiding, remove, flush } = useDeferred(removeBlock, keyOf, refresh);
  const undoing: ReturnType<typeof useSend>["undoing"] = (what, onUndone) => void settle(send(what, onUndone, { waits: true }));
  const undoProject = (undo?: Undo) => (undo === undefined ? undefined : () => undoing(() => run("undoProject", undo)));

  // A block deleted a moment ago would come back with the old series, or stand in the way of a new one
  const submitLast: typeof submit = (...change) => settle(flush().then(() => submit(...change)));
  const checking = useRef(new Set<string>());
  async function changeProject(project: Project, change: ProjectChange, text: string, onSaved?: () => void, acceptLost?: number) {
    if (isChanging.current) return;
    isChanging.current = true;
    retry.current = (lost) => void changeProject(project, change, text, onSaved, lost);
    await submitLast(
      () => run("changeProject", project.id, change, project.updatedAt, acceptLost),
      ({ undo, notice }) => toast(`${text}${noRoom(notice)}`, undoProject(undo)),
      { onFresh: onSaved },
    ).finally(() => {
      isChanging.current = false;
    });
  }

  async function saveTasks(blockId: string, date: string, taskIds: string[] | null): Promise<{ hasFailed: boolean; undo: TasksUndo | null; message: string }> {
    if (!taskIds) return { hasFailed: false, undo: null, message: "" };
    const answer = await run("setBlockTasks", { blockId, date, taskIds, mode: "set" });
    const undo = answer.ok && "result" in answer && answer.result.ok ? answer.result.undo : null;
    return { hasFailed: undo === null, undo, message: answer.ok && "result" in answer && !answer.result.ok ? answer.result.message : SAVE_ERROR };
  }
  // Moved tasks go back to their blocks first. Returns the answer only when it failed.
  async function undoTasks(pins: { undo: TasksUndo | null }) {
    if (!pins.undo) return null;
    const answer = await run("undoBlockTasks", pins.undo);
    if (!isSaved(answer)) return answer;
    pins.undo = null;
    return null;
  }

  return {
    whenFresh,
    isHidden: (loadedAt: number) => {
      const gone = new Set(hiding(loadedAt).map(keyOf));
      return (key: string) => gone.has(key);
    },

    addProject: (input: ProjectInput, onSaved: () => void) =>
      submit(
        () => run("addProject", input),
        ({ undo, notice }) => {
          onSaved();
          toast(`Dodano projekt: ${input.title}${noRoom(notice)}`, undoProject(undo));
        },
        { once: true },
      ),
    changeProject,

    // One 2 h block for each of the first tasks
    planBlocks: ({ id }: Project, slots: { date: string; startMin: number }[], today: string, onSaved: () => void) =>
      submitLast(
        () => run("planAttention", id, slots.map(({ date, startMin }) => ({ date, startMin }))),
        ({ undo }) => toast(`Dodano ${blocksText(slots.length)}: ${slots.map(({ date }) => dayName(date, today)).join(", ")}`, undoProject(undo)),
        { once: true, onFresh: onSaved },
      ),

    saveTask: (input: TaskInput, onSaved: () => void) =>
      submitLast(
        () => run("saveProjectTask", input),
        ({ undo }) => toast(`${input.id ? "Zapisano" : "Dodano zadanie"}: ${input.task.title}`, undo && (() => undoing(() => run("undoProjectTask", undo)))),
        { once: input.id === null, onFresh: onSaved },
      ),
    checkTask(task: Task, project: Project, today: string) {
      const status = task.status === "done" ? "todo" : "done";
      if (checking.current.has(task.id)) return;
      checking.current.add(task.id);
      return settle(send(() => run("setProjectTaskStatus", task.id, status), ({ undo }) => toast(checkText(project, task, status, today), undoProject(undo)), { waits: true })).finally(() => checking.current.delete(task.id));
    },
    removeTask: ({ id, title }: Task, onSaved: () => void) =>
      submitLast(() => run("deleteProjectTask", id), ({ undo }) => toast(`Usunięto zadanie: ${title}`, undoProject(undo)), { onFresh: onSaved }),

    addBlock(draft: BlockDraft, project: Project, data: ProjectsData, onSaved: () => void) {
      const { date, startMin, endMin } = draft;
      const { taskIds } = blockChange(draft, project);
      let pins: Awaited<ReturnType<typeof saveTasks>>;
      return submitLast(
          async () => {
            const answer = await run("createBlock", { title: project.title, categoryId: null, date, startMin, durationMin: endMin - startMin, recurrence: null, note: "", remind: false, project: { id: project.id, origin: "project" } });
            if (answer.ok && "result" in answer && answer.result.ok && answer.result.id) pins = await saveTasks(answer.result.id, date, taskIds);
            return answer;
          },
          ({ id }) => {
            const undo = async () => (await undoTasks(pins)) ?? run("changeOccurrence", { blockId: id!, date, scope: "all", delete: true, discard: true });
            toast(pins?.hasFailed ? TASKS_FAILED : `Dodano blok: ${blockAt(draft, data)}`, id ? () => undoing(undo) : undefined);
          },
          { once: true, onFresh: onSaved },
      );
    },
    changeBlock(draft: BlockDraft, project: Project, data: ProjectsData, onSaved: () => void) {
      const block = draft.edit!;
      const { blockId, day } = block;
      const { patch, taskIds } = blockChange(draft, project);
      const isMoved = Object.keys(patch).length > 0;
      if (!isMoved && !taskIds) return onSaved();
      let pins: Awaited<ReturnType<typeof saveTasks>>;
      // One that does not repeat has the day it is on
      let now = day;
      return submitLast(
          async () => {
            const answer = isMoved ? await run("changeOccurrence", { blockId, date: day, scope: "this", patch }) : null;
            if (answer && !isSaved(answer)) return answer;
            if (answer?.ok && "result" in answer && answer.result.ok) now = answer.result.date ?? day;
            pins = await saveTasks(blockId, now, taskIds);
            return answer ?? { ok: true as const, result: pins.hasFailed ? { ok: false as const, message: pins.message } : { ok: true as const } };
          },
          () => {
            const undo = async () => (await undoTasks(pins)) ?? (isMoved ? run("changeOccurrence", { blockId, date: now, scope: "this", patch: blockBefore(block, patch), undo: true }) : { ok: true as const, result: { ok: true as const } });
            toast(pins.hasFailed ? TASKS_FAILED : `Zapisano blok: ${blockAt(draft, data)}`, () => undoing(undo));
          },
          { onFresh: onSaved },
      );
    },
    removeBlock: (block: BlockItem, project: Project, data: ProjectsData, onRemoved: () => void) => remove(block, `Usunięto blok: ${blockTitle(block, project)}, ${blockAt(block, data)}`) && onRemoved(),

    saveArea: ({ id, name }: { id: string | null; name: string }, onSaved: (id: string) => void) =>
      submitLast(
        () => run("saveArea", { id, name }),
        ({ id: newId, before }) => {
          const saved = id ?? newId;
          if (saved) onSaved(saved);
          const undo = before ? () => undoing(() => run("saveArea", before)) : saved && !id ? () => undoing(() => run("deleteArea", saved, null)) : undefined;
          toast(`${id ? "Zapisano" : "Dodano"} obszar: ${name}`, undo);
        },
        { once: id === null },
      ),
    // `to`: where its projects go
    removeArea: ({ id, name }: Area, to: string | null, onSaved?: () => void) =>
      submitLast(
        () => run("deleteArea", id, to),
        ({ undo }) => {
          onSaved?.();
          toast(`Usunięto obszar: ${name}`, undo !== undefined ? () => undoing(() => run("undoDeleteArea", undo)) : undefined);
        },
      ),
  };
}
export type ProjectActions = ReturnType<typeof useProjectActions>;
