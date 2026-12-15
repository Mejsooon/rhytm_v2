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

function zadanie(id: string, title: string, done: boolean): TaskRow {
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

function wystapienie(nadpisz: Partial<Occurrence> = {}): Occurrence {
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
    ...nadpisz,
  };
}

const dane: CalendarData = {
  projects: [],
  blockProjects: new Map(),
  statuses: [],
  statusSince: "2026-11-17",
  blocks: [],
  exceptions: [],
  tasks: [
    zadanie("t1", "Migracja", true),
    zadanie("t2", "Szablony", false),
    zadanie("t3", "Testy RLS", false),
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
  occurrence = wystapienie(),
  habits = [],
  onToggleHabit = () => {},
  onEdit = () => {},
  onDelete = () => {},
  onClose = () => {},
  initial = dane,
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
      onDelete={onDelete}
      onClose={onClose}
    />
  );
}

function wyrenderuj(props: React.ComponentProps<typeof Wrapper> = {}) {
  const kotwica = document.createElement("button");
  kotwica.dataset.occurrenceKey = "b1:2026-11-17";
  document.body.appendChild(kotwica);
  return render(<Wrapper {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = "";
  addTask.mockResolvedValue({ ok: true });
  toggleTask.mockResolvedValue({ ok: true });
  deleteTask.mockResolvedValue({ ok: true });
});

function nawyk(id: string, name: string, nadpisz: Partial<HabitBlockItem> = {}, cel = {}): HabitBlockItem {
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
      ...cel,
    },
    date: "2026-11-17",
    done: false,
    canToggle: true,
    ...nadpisz,
  };
}

describe("BlockPopover", () => {
  it("nawyk: odhaczenie oddaje rodzicowi, nie ma ×, a nazwa prowadzi do szczegółów", async () => {
    const onToggleHabit = vi.fn();
    const czytanie = nawyk("h1", "Czytanie");
    wyrenderuj({
      occurrence: wystapienie({ blockId: "bez-zadan" }),
      habits: [czytanie, nawyk("h3", "Jutrzejszy", { canToggle: false })],
      onToggleHabit,
    });
    expect(screen.queryByText(/Brak zadań/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Usuń zadanie/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Czytanie" })).toHaveAttribute("href", "/nawyki/h1");
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(onToggleHabit).toHaveBeenCalledExactlyOnceWith(czytanie, undefined);
    expect(toggleTask).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Jutrzejszy" })).toBeDisabled();
  });

  it("nawyk ilościowy: okienko z ilością tego dnia; Esc i zapis zamykają tylko okienko", async () => {
    const onToggleHabit = vi.fn();
    const onClose = vi.fn();
    const woda = nawyk("h2", "Woda", {}, { goalQty: 2, goalUnit: "l" });
    wyrenderuj({ habits: [woda], onToggleHabit, onClose });
    const pole = screen.getByRole("checkbox", { name: /^Woda/ });
    await userEvent.click(pole);
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("1");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Zrobiona ilość" })).toBeNull();
    await waitFor(() => expect(pole).toHaveFocus());
    await userEvent.click(pole);
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(onToggleHabit).toHaveBeenCalledExactlyOnceWith(woda, 2);
    expect(screen.getByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pokazuje kategorię, tytuł, termin, plakietkę „jednorazowy” i zadania", () => {
    wyrenderuj();
    expect(screen.getByText("Projekty")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "rhytm — kod" })).toBeInTheDocument();
    expect(screen.getByText("Wtorek, 17 listopada · 10:00–12:30")).toBeInTheDocument();
    expect(screen.getByText("jednorazowy")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Migracja" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Szablony" })).not.toBeChecked();
  });

  it("blok bez zadań: „Brak zadań. Dodaj pierwsze.”", () => {
    wyrenderuj({ occurrence: wystapienie({ key: "b1:2026-11-17", blockId: "b2" }) });
    expect(screen.getByText("Brak zadań. Dodaj pierwsze.")).toBeInTheDocument();
  });

  it("odhaczenie od razu zaznacza pole i woła toggleTask", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("checkbox", { name: "Szablony" }));
    expect(screen.getByRole("checkbox", { name: "Szablony" })).toBeChecked();
    expect(toggleTask).toHaveBeenCalledWith({ id: "t2", done: true });
  });

  it("błąd zapisu cofa odhaczenie i pokazuje toast", async () => {
    toggleTask.mockResolvedValue({ ok: false, message: "x" });
    wyrenderuj();
    await userEvent.click(screen.getByRole("checkbox", { name: "Szablony" }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Szablony" })).not.toBeChecked(),
    );
    expect(toastError).toHaveBeenCalled();
  });

  it("Enter w polu dodaje zadanie z oryginalną datą wystąpienia", async () => {
    // Blok przesunięty: wyświetlany 18.11, oryginalna data 17.11 siedzi w kluczu
    wyrenderuj({ occurrence: wystapienie({ date: "2026-11-18" }) });
    const pole = screen.getByRole("textbox", { name: "Nowe zadanie" });
    await userEvent.type(pole, "Kupić mleko{Enter}");
    expect(screen.getByRole("checkbox", { name: "Kupić mleko" })).not.toBeChecked();
    expect(addTask).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      title: "Kupić mleko",
    });
    expect(pole).toHaveValue("");
  });

  it("pusty tekst nie wywołuje akcji", async () => {
    wyrenderuj();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nowe zadanie" }),
      "   {Enter}",
    );
    expect(addTask).not.toHaveBeenCalled();
  });

  it("błąd dodania cofa zadanie i pokazuje toast", async () => {
    addTask.mockResolvedValue({ ok: false, message: "x" });
    wyrenderuj();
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

  it("błąd usunięcia przywraca zadanie i pokazuje toast", async () => {
    deleteTask.mockResolvedValue({ ok: false, message: "x" });
    wyrenderuj();
    await userEvent.click(
      screen.getByRole("button", { name: "Usuń zadanie Szablony" }),
    );
    await waitFor(() =>
      expect(screen.getByText("Szablony")).toBeInTheDocument(),
    );
    expect(toastError).toHaveBeenCalled();
  });

  it("zamyka się, gdy bloku-kotwicy nie ma w DOM", () => {
    const onClose = vi.fn();
    wyrenderuj({ onClose, occurrence: wystapienie({ key: "b1:2026-11-18" }) });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
  });

  describe("zadania z projektu", () => {
    const project = { id: "p1", title: "rhytm v3", status: "wip" as const, color: 0, origin: "calendar" as const };
    const opcja = (id: string, title: string, moves = false) => ({ id, title, milestone: "Makiety", sub: "", moves });
    const UNDO = { inserted: ["n1"], moved: [], deleted: [] };
    beforeEach(() => {
      loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [opcja("z1", "Wykresy"), opcja("z2", "Projekty", true)], pinned: [], today: "2026-11-17", nowMin: 0 });
      setBlockTasks.mockResolvedValue({ ok: true, added: 2, moved: 1, undo: UNDO });
      undoBlockTasks.mockResolvedValue({ ok: true });
    });

    it("„Dodaj z projektu” przypina zaznaczone, mówi o przeniesionych i daje Cofnij", async () => {
      wyrenderuj({ project, status: "planned" });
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

    it("bez projektu, przy zakończonym projekcie i po bloku nie ma przycisku", () => {
      const { unmount } = wyrenderuj({ status: "planned" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
      unmount();
      const drugi = wyrenderuj({ project: { ...project, status: "done" }, status: "planned" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
      drugi.unmount();
      wyrenderuj({ project, status: "missed" });
      expect(screen.queryByRole("button", { name: "Dodaj z projektu" })).toBeNull();
    });

    it("odpięcie zostawia zadanie w projekcie i da się cofnąć", async () => {
      wyrenderuj({
        project,
        projectTasks: new Map([["z9", { milestone: "Telefon", project }]]),
        initial: { ...dane, tasks: [{ ...zadanie("t9", "Wykresy", false), project_task_id: "z9" }] },
      });
      expect(screen.getByText("z projektu · Telefon")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Odepnij od bloku: Wykresy" }));
      expect(deleteTask).toHaveBeenCalledWith({ id: "t9" });
      await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Odpięto „Wykresy”, zadanie zostaje w projekcie", expect.anything()));
      await act(async () => toastInfo.mock.calls[0][1].action.onClick());
      expect(undoBlockTasks).toHaveBeenCalledWith(expect.objectContaining({ deleted: [expect.objectContaining({ id: "t9", project_task_id: "z9", block_id: "b1" })] }));
    });
  });

  it("× usuwa zadanie", async () => {
    wyrenderuj();
    await userEvent.click(
      screen.getByRole("button", { name: "Usuń zadanie Szablony" }),
    );
    expect(screen.queryByText("Szablony")).not.toBeInTheDocument();
    expect(deleteTask).toHaveBeenCalledWith({ id: "t2" });
  });

  it("blok cykliczny pokazuje znaczek, a Usuń i Edytuj wołają callbacki", async () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    wyrenderuj({
      occurrence: wystapienie({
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

  it("notatka pokazuje się, gdy blok ją ma", () => {
    wyrenderuj({ occurrence: wystapienie({ note: "Najpierw migracje" }) });
    expect(screen.getByText("Najpierw migracje")).toBeInTheDocument();
  });

  it("Esc zamyka dymek", async () => {
    const onClose = vi.fn();
    wyrenderuj({ onClose });
    await act(async () => {
      await userEvent.keyboard("{Escape}");
    });
    expect(onClose).toHaveBeenCalled();
  });
});
