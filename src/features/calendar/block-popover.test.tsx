import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { addTask, toggleTask, deleteTask, toastError } = vi.hoisted(
  () => ({
    addTask: vi.fn(),
    toggleTask: vi.fn(),
    deleteTask: vi.fn(),
    toastError: vi.fn(),
  }),
);
vi.mock("@/features/tasks/actions", () => ({
  addTask,
  toggleTask,
  deleteTask,
}));
vi.mock("@/features/habits/actions", () => ({ setHabitProgress: vi.fn() }));
const { setBlockTasks, undoBlockTasks, loadBlockTaskOptions, toastInfo } = vi.hoisted(() => ({
  setBlockTasks: vi.fn(),
  undoBlockTasks: vi.fn(),
  loadBlockTaskOptions: vi.fn(),
  toastInfo: vi.fn(),
}));
vi.mock("@/features/projects/block-tasks", () => ({ setBlockTasks, undoBlockTasks, loadBlockTaskOptions }));
vi.mock("sonner", () => ({ toast: Object.assign(toastInfo, { error: toastError }) }));

import type { HabitBlockItem } from "@/features/habits/block-items";
import type { TaskRow } from "@/features/tasks/model";
import { BlockPopover } from "./block-popover";
import type { CalendarData } from "./load-calendar";
import type { Occurrence } from "./occurrences";
import { useCalendarStore } from "./use-calendar-store";

function task(id: string, title: string, done: boolean): TaskRow {
  return {
    id,
    user_id: "u1",
    title,
    done,
    done_at: null,
    due_date: "2026-11-17",
    block_id: "b1",
    occurrence_date: "2026-11-17",
    position: 0,
    created_at: null,
    project_task_id: null,
  };
}

function makeOccurrence(overrides: Partial<Occurrence> = {}): Occurrence {
  return {
    key: "b1:2026-11-17",
    blockId: "b1",
    date: "2026-11-17",
    startMin: 600,
    durationMin: 150,
    title: "rhytm — kod",
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
    ...overrides,
  };
}

const initialData: CalendarData = {
  projects: [],
  blockProjects: new Map(),
  statuses: [],
  statusSince: "2026-11-17",
  blocks: [],
  exceptions: [],
  tasks: [
    task("t1", "Migracja", true),
    task("t2", "Szablony", false),
    task("t3", "Testy RLS", false),
  ],
  categories: [
    {
      id: "c1",
      name: "Projekty",
      color: "#15803d",
      hidden: false,
      is_system: false,
      position: 1,
      user_id: "u1",
      created_at: null,
    },
  ],
  profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
  sport: [],
};

function Wrapper({
  occurrence = makeOccurrence(),
  habits = [],
  onToggleHabit = () => {},
  onEdit = () => {},
  onDelete = () => {},
  onClose = () => {},
  initial = initialData,
  status = "planned",
  project,
  projectTasks,
}: Partial<Pick<React.ComponentProps<typeof BlockPopover>, "status" | "project" | "projectTasks">> & {
  initial?: CalendarData;
  occurrence?: Occurrence;
  habits?: HabitBlockItem[];
  onToggleHabit?: (item: HabitBlockItem, qty?: number) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onClose?: () => void;
}) {
  const { data, applyOptimistic } = useCalendarStore(initial);
  return (
    <BlockPopover
      occurrence={occurrence}
      tasks={data.tasks}
      habits={habits}
      progress={[{ habitId: "h2", date: "2026-11-17", qty: 1 }]}
      onToggleHabit={onToggleHabit}
      category={data.categories[0]}
      clock={data.profile.clock}
      status={status}
      project={project}
      projectTasks={projectTasks}
      applyOptimistic={applyOptimistic}
      onConfirm={() => {}}
      onMissed={() => {}}
      onEdit={onEdit}
      onDuplicate={() => {}}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
}

function renderUi(props: React.ComponentProps<typeof Wrapper> = {}) {
  const anchor = document.createElement("button");
  anchor.dataset.occurrenceKey = "b1:2026-11-17";
  document.body.appendChild(anchor);
  return render(<Wrapper {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = "";
  addTask.mockResolvedValue({ ok: true });
  toggleTask.mockResolvedValue({ ok: true });
  deleteTask.mockResolvedValue({ ok: true });
});

function habit(id: string, name: string, overrides: Partial<HabitBlockItem> = {}, goal = {}): HabitBlockItem {
  return {
    habit: {
      id,
      name,
      remindAt: null,
      showOnToday: true,
      createdAt: "",
      countsReading: false,
      schedules: [],
      icon: "book",
      color: "szalwia",
      links: [],
      ...goal,
    },
    date: "2026-11-17",
    done: false,
    canToggle: true,
    ...overrides,
  };
}

describe("BlockPopover", () => {
  it("a habit: checking is passed to the parent, there is no ×, and the name leads to the details", async () => {
    const onToggleHabit = vi.fn();
    const reading = habit("h1", "Czytanie");
    renderUi({
      occurrence: makeOccurrence({ blockId: "no-tasks" }),
      habits: [reading, habit("h3", "Jutrzejszy", { canToggle: false })],
      onToggleHabit,
    });
    expect(screen.queryByText(/Brak zadań/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Usuń zadanie/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Czytanie" })).toHaveAttribute("href", "/nawyki/h1");
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(onToggleHabit).toHaveBeenCalledExactlyOnceWith(reading, undefined);
    expect(toggleTask).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Jutrzejszy" })).toBeDisabled();
  });

  it("a habit with an amount: a small popover with that day's amount; Esc and saving close only the small one", async () => {
    const onToggleHabit = vi.fn();
    const onClose = vi.fn();
    const water = habit("h2", "Woda", {}, { goalQty: 2, goalUnit: "l" });
    renderUi({ habits: [water], onToggleHabit, onClose });
    const field = screen.getByRole("checkbox", { name: /^Woda/ });
    await userEvent.click(field);
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("1");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Zrobiona ilość" })).toBeNull();
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.click(field);
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(onToggleHabit).toHaveBeenCalledExactlyOnceWith(water, 2);
    expect(screen.getByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the category, title, date, the \"jednorazowy\" badge and tasks", () => {
    renderUi();
    expect(screen.getByText("Projekty")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "rhytm — kod" })).toBeInTheDocument();
    expect(screen.getByText("Wtorek, 17 listopada · 10:00–12:30")).toBeInTheDocument();
    expect(screen.getByText("jednorazowy")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Migracja" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Szablony" })).not.toBeChecked();
  });

  it("a block without tasks: \"Brak zadań. Dodaj pierwsze.\"", () => {
    renderUi({ occurrence: makeOccurrence({ key: "b1:2026-11-17", blockId: "b2" }) });
    expect(screen.getByText("Brak zadań. Dodaj pierwsze.")).toBeInTheDocument();
  });

  it("checking marks the box at once and calls toggleTask", async () => {
    renderUi();
    await userEvent.click(screen.getByRole("checkbox", { name: "Szablony" }));
    expect(screen.getByRole("checkbox", { name: "Szablony" })).toBeChecked();
    expect(toggleTask).toHaveBeenCalledWith({ id: "t2", done: true });
  });

  it("a save error reverts the check and shows a toast", async () => {
    toggleTask.mockResolvedValue({ ok: false, message: "x" });
    renderUi();
    await userEvent.click(screen.getByRole("checkbox", { name: "Szablony" }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Szablony" })).not.toBeChecked(),
    );
    expect(toastError).toHaveBeenCalled();
  });

  it("Enter in the field adds a task with the original date of the occurrence", async () => {
    // A moved block: shown on 18 Nov, the original date 17 Nov is in the key
    renderUi({ occurrence: makeOccurrence({ date: "2026-11-18" }) });
    const input = screen.getByRole("textbox", { name: "Nowe zadanie" });
    await userEvent.type(input, "Kupić mleko{Enter}");
    expect(screen.getByRole("checkbox", { name: "Kupić mleko" })).not.toBeChecked();
    expect(addTask).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      title: "Kupić mleko",
    });
    expect(input).toHaveValue("");
  });

  it("an empty text calls no action", async () => {
    renderUi();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nowe zadanie" }),
      "   {Enter}",
    );
    expect(addTask).not.toHaveBeenCalled();
  });

  it("an add error removes the task and shows a toast", async () => {
    addTask.mockResolvedValue({ ok: false, message: "x" });
    renderUi();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nowe zadanie" }),
      "Kupić mleko{Enter}",
    );
    await waitFor(() =>
      expect(screen.queryByText("Kupić mleko")).not.toBeInTheDocument(),
    );
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(toastError).toHaveBeenCalled();
  });

  it("a delete error restores the task and shows a toast", async () => {
    deleteTask.mockResolvedValue({ ok: false, message: "x" });
    renderUi();
    await userEvent.click(
      screen.getByRole("button", { name: "Usuń zadanie Szablony" }),
    );
    await waitFor(() =>
      expect(screen.getByText("Szablony")).toBeInTheDocument(),
    );
    expect(toastError).toHaveBeenCalled();
  });

  it("closes when the anchor block is not in the DOM", () => {
    const onClose = vi.fn();
    renderUi({ onClose, occurrence: makeOccurrence({ key: "b1:2026-11-18" }) });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
  });

  describe("project tasks", () => {
    const project = { id: "p1", title: "rhytm v3", status: "wip" as const, color: 0, origin: "calendar" as const };
    const option = (id: string, title: string, moves = false) => ({ id, title, milestone: "Makiety", sub: "", moves });
    const UNDO = { inserted: ["n1"], moved: [], deleted: [] };
    beforeEach(() => {
      loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [option("z1", "Wykresy"), option("z2", "Projekty", true)], pinned: [], today: "2026-11-17", nowMin: 0 });
      setBlockTasks.mockResolvedValue({ ok: true, added: 2, moved: 1, undo: UNDO });
      undoBlockTasks.mockResolvedValue({ ok: true });
    });

    it("\"Dodaj z projektu\" pins the selected ones, reports the moved ones and offers Undo", async () => {
      renderUi({ project, status: "planned" });
      await userEvent.click(screen.getByRole("button", { name: "Dodaj z projektu" }));
      await userEvent.click(await screen.findByRole("checkbox", { name: "Wykresy" }));
      await userEvent.click(screen.getByRole("checkbox", { name: "Projekty" }));
      await userEvent.click(screen.getByRole("button", { name: "Dodaj 2 zadania" }));
      expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", taskIds: ["z1", "z2"], mode: "add" });
      await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Przypięto 2 zadania do „rhytm — kod” · z innego bloku: 1", expect.anything()));
      expect(screen.queryByRole("group", { name: "Dodaj z projektu" })).toBeNull();
      await act(async () => toastInfo.mock.calls[0][1].action.onClick());
      expect(undoBlockTasks).toHaveBeenCalledWith(UNDO);
    });

    it("no button without a project, with a finished project or after the block", () => {
      const { unmount } = renderUi({ status: "planned" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
      unmount();
      const second = renderUi({ project: { ...project, status: "done" }, status: "planned" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
      second.unmount();
      renderUi({ project, status: "missed" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
    });

    it("unpinning keeps the task in the project and can be undone", async () => {
      renderUi({
        project,
        projectTasks: new Map([["z9", { milestone: "Telefon", project }]]),
        initial: { ...initialData, tasks: [{ ...task("t9", "Wykresy", false), project_task_id: "z9" }] },
      });
      expect(screen.getByText("z projektu · Telefon")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Odepnij od bloku: Wykresy" }));
      expect(deleteTask).toHaveBeenCalledWith({ id: "t9" });
      await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Odpięto „Wykresy”, zadanie zostaje w projekcie", expect.anything()));
      await act(async () => toastInfo.mock.calls[0][1].action.onClick());
      expect(undoBlockTasks).toHaveBeenCalledWith(expect.objectContaining({ deleted: [expect.objectContaining({ id: "t9", project_task_id: "z9", block_id: "b1" })] }));
    });
  });

  it("× deletes a task", async () => {
    renderUi();
    await userEvent.click(
      screen.getByRole("button", { name: "Usuń zadanie Szablony" }),
    );
    expect(screen.queryByText("Szablony")).not.toBeInTheDocument();
    expect(deleteTask).toHaveBeenCalledWith({ id: "t2" });
  });

  it("a recurring block shows a badge, and Delete and Edit call the callbacks", async () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    renderUi({
      occurrence: makeOccurrence({
        recurring: true,
        recurrence: { freq: "weekly" },
      }),
      onDelete,
      onEdit,
    });
    expect(screen.getByText("co tydzień")).toBeInTheDocument();
    expect(screen.queryByText("jednorazowy")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(onDelete).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Edytuj" }));
    expect(onEdit).toHaveBeenCalled();
  });

  it("the note is shown when the block has one", () => {
    renderUi({ occurrence: makeOccurrence({ note: "Najpierw migracje" }) });
    expect(screen.getByText("Najpierw migracje")).toBeInTheDocument();
  });

  it("Esc closes the popover", async () => {
    const onClose = vi.fn();
    renderUi({ onClose });
    await act(async () => {
      await userEvent.keyboard("{Escape}");
    });
    expect(onClose).toHaveBeenCalled();
  });
});
