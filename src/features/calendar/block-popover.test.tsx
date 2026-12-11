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
vi.mock("sonner", () => ({ toast: { error: toastError } }));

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
  profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24" },
  sport: [],
};

function Wrapper({
  occurrence = wystapienie(),
  onEdit = () => {},
  onDelete = () => {},
  onClose = () => {},
  today = "2026-11-16",
  nowMinutes = 0,
}: {
  today?: string;
  nowMinutes?: number;
  occurrence?: Occurrence;
  onEdit?: () => void;
  onDelete?: () => void;
  onClose?: () => void;
}) {
  const { data, applyOptimistic } = useCalendarStore(dane);
  return (
    <BlockPopover
      occurrence={occurrence}
      tasks={data.tasks}
      category={data.categories[0]}
      clock={data.profile.clock}
      today={today}
      nowMinutes={nowMinutes}
      applyOptimistic={applyOptimistic}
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

describe("BlockPopover", () => {
  it("wygląd .popv z CMCalendar: 300 px, padding 14 px, Edytuj outline, Usuń czerwony ghost, checkbox 18 px", () => {
    wyrenderuj();
    const dymek = screen.getByRole("dialog", { name: "Szczegóły bloku" });
    expect(dymek).toHaveClass("w-[300px]", "p-3.5", "rounded-[12px]");
    expect(screen.getByRole("button", { name: "Edytuj" })).toHaveAttribute("data-variant", "outline");
    const usun = screen.getByRole("button", { name: "Usuń" });
    expect(usun).toHaveAttribute("data-variant", "ghost");
    expect(usun).toHaveClass("text-[#b42318]");
    expect(screen.getByRole("checkbox", { name: "Szablony" })).toHaveClass("size-[18px]", "data-[state=checked]:bg-[#3f7350]");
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

  it("plakietka stanu jak w siatce: Zaplanowane (szara), Zrobione po odhaczeniu wszystkich (zielona), Trwa w trakcie", async () => {
    const { unmount } = wyrenderuj();
    expect(screen.getByText("Zaplanowane")).toHaveClass("bg-[#f4f4f5]", "text-[#52525b]");
    await userEvent.click(screen.getByRole("checkbox", { name: "Szablony" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Testy RLS" }));
    expect(screen.getByText("Zrobione")).toHaveClass("bg-[#ecf5ee]", "text-[#2f5239]");
    unmount();
    document.body.innerHTML = "";
    // 10:00–12:30 we wtorek 17.11, teraz 11:00
    wyrenderuj({ today: "2026-11-17", nowMinutes: 660 });
    expect(screen.getByText("Trwa")).toHaveClass("bg-[#ecf5ee]");
    // Plakietka stanu stoi przed plakietką powtarzania
    expect(screen.getByText("Trwa").nextElementSibling).toHaveTextContent("jednorazowy");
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
    await userEvent.click(screen.getByRole("button", { name: "Zadanie" }));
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
    await userEvent.click(screen.getByRole("button", { name: "Zadanie" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Nowe zadanie" }),
      "   {Enter}",
    );
    expect(addTask).not.toHaveBeenCalled();
  });

  it("błąd dodania cofa zadanie i pokazuje toast", async () => {
    addTask.mockResolvedValue({ ok: false, message: "x" });
    wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: "Zadanie" }));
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

  it("przycisk × przy zadaniu z myszą widać po najechaniu/fokusie w wierszu, bez hovera (tablet) stale", () => {
    wyrenderuj();
    for (const nazwa of ["Usuń zadanie Szablony"]) {
      const przycisk = screen.getByRole("button", { name: nazwa });
      // Chowanie tylko tam, gdzie jest hover — tablet dotykowy ≥ 800 px widzi przyciski stale
      expect(przycisk).not.toHaveClass("opacity-0");
      expect(przycisk).toHaveClass(
        "[@media(hover:hover)]:opacity-0",
        "group-hover:opacity-100",
        "group-focus-within:opacity-100",
        "focus-visible:opacity-100",
      );
      // Wiersz zadania jest grupą dla group-hover / group-focus-within
      expect(przycisk.parentElement).toHaveClass("group");
    }
  });

  it("zamyka się, gdy bloku-kotwicy nie ma w DOM", () => {
    const onClose = vi.fn();
    wyrenderuj({ onClose, occurrence: wystapienie({ key: "b1:2026-11-18" }) });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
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
