import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createBlock, changeOccurrence, createCategory, toast, loadBlockInsight } = vi.hoisted(() => ({
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
  createCategory: vi.fn(),
  toast: vi.fn(),
  loadBlockInsight: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(toast, { error: vi.fn() }) }));
vi.mock("./actions", () => ({ createBlock, changeOccurrence }));
vi.mock("@/features/categories/actions", () => ({ createCategory }));
vi.mock("./insight-actions", () => ({ loadBlockInsight }));

const { setBlockTasks, undoBlockTasks, loadBlockTaskOptions } = vi.hoisted(() => ({ setBlockTasks: vi.fn(), undoBlockTasks: vi.fn(), loadBlockTaskOptions: vi.fn() }));
vi.mock("@/features/projects/block-tasks", () => ({ setBlockTasks, undoBlockTasks, loadBlockTaskOptions }));

import { BlockDialog, type BlockDialogInitial } from "./block-dialog";
import type { CategoryRow } from "./load-calendar";

function category(
  id: string,
  name: string,
  color: string,
  isSystem = false,
): CategoryRow {
  return {
    id,
    name,
    color,
    hidden: false,
    is_system: isSystem,
    position: 1,
    user_id: "u1",
    created_at: null,
  };
}
const CATEGORIES = [
  category("c1", "Studia", "#0070f3"),
  category("c2", "Projekty", "#15803d"),
  category("c3", "Sport", "#c2410c", true),
];

const NEW_BLOCK: BlockDialogInitial = {
  title: "",
  categoryId: null,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};

const RECURRING: BlockDialogInitial = {
  ...NEW_BLOCK,
  title: "rhytm — kod",
  categoryId: "c2",
  durationMin: 150,
  recurrence: { freq: "weekly", until: "2027-01-31" },
  blockId: "b1",
  occurrenceDate: "2026-11-17",
};

function renderUi(
  mode: "create" | "edit" = "create",
  initial: BlockDialogInitial = NEW_BLOCK,
) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <BlockDialog
      mode={mode}
      initial={initial}
      categories={CATEGORIES}
      projects={[]}
      clock="24"
      weekStart="mon"
      today="2026-11-17"
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

async function pickRecurrence(name: RegExp) {
  await userEvent.click(screen.getByRole("combobox", { name: /^Powtarzanie: / }));
  await userEvent.click(await screen.findByRole("option", { name }));
}
const openMoreOptions = () => userEvent.click(screen.getByRole("button", { name: /^Więcej opcji/ }));

// Insight from 4 weeks: 90% finished at 10–13, 55% after 18:00
const INSIGHT = {
  n: 40,
  doneCount: 30,
  ready: true,
  best: { from: 10, to: 13, done: 18, n: 20, rate: 90 },
  evening: { done: 6, n: 11, rate: 55 },
  candidate: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  loadBlockInsight.mockResolvedValue({ ok: false });
});

describe("project tasks in the block dialog", () => {
  const project = { id: "p1", title: "rhytm v3", status: "wip" as const, color: 0, origin: "calendar" as const };
  const UNDO = { inserted: ["n1"], moved: [], deleted: [] };
  const option = (id: string, title: string) => ({ id, title, milestone: "Makiety", sub: "", moves: false });
  beforeEach(() => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [option("z1", "Wykresy"), option("z2", "Projekty")], pinned: [], today: "2026-11-17", nowMin: 0 });
    setBlockTasks.mockResolvedValue({ ok: true, added: 1, moved: 0, undo: UNDO });
    undoBlockTasks.mockResolvedValue({ ok: true });
    changeOccurrence.mockResolvedValue({ ok: true });
    createBlock.mockResolvedValue({ ok: true, id: "new" });
  });
  async function selectTask(name: string) {
    await userEvent.click(await screen.findByRole("button", { name: /^Zadania z projektu: / }));
    await userEvent.click(await screen.findByRole("checkbox", { name }));
    await userEvent.keyboard("{Escape}");
  }

  it("a new recurring block: tasks go to the first occurrence, and Undo returns them first", async () => {
    // Tuesday with a Wednesday series: the first occurrence is on 18 Nov
    renderUi("create", { ...NEW_BLOCK, title: "Kod", categoryId: "c2", project, recurrence: { freq: "custom", byWeekday: [3] } });
    await selectTask("Wykresy");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "new", date: "2026-11-18", taskIds: ["z1"], mode: "set" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("rhytm v3 · 1 zadanie"), expect.anything()));
    await act(async () => toast.mock.calls[0][1].action.onClick());
    expect(undoBlockTasks).toHaveBeenCalledWith(UNDO);
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ blockId: "new", delete: true, discard: true }));
  });

  it("in a series a change of tasks alone does not ask about the scope and does not change the block", async () => {
    const { onSaved } = renderUi("edit", { ...RECURRING, project });
    await selectTask("Projekty");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", taskIds: ["z2"], mode: "set" });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("changing the repetition moves pinned tasks to the date from the server even if nobody touched them", async () => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [option("z1", "Wykresy")], pinned: ["z1"], today: "2026-11-17", nowMin: 0 });
    changeOccurrence.mockResolvedValue({ ok: true, date: "2026-11-18" });
    renderUi("edit", { ...RECURRING, recurrence: null, project });
    await screen.findByRole("button", { name: "Zadania z projektu: Wykresy" });
    await pickRecurrence(/^Co tydzień/);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-18", taskIds: ["z1"], mode: "set" }));
  });

  it("without task changes the block save leaves them alone; a category change unlinks the project and its tasks", async () => {
    const ONE_OFF = { ...RECURRING, recurrence: null, project };
    const { onSaved } = renderUi("edit", ONE_OFF);
    await screen.findByRole("button", { name: /^Zadania z projektu: / });
    await userEvent.type(screen.getByRole("textbox", { name: "Tytuł" }), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setBlockTasks).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", taskIds: [], mode: "set" }));
  });

  it("a past block does not show the field", async () => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [option("z1", "Wykresy")], pinned: [], today: "2026-11-17", nowMin: 900 });
    renderUi("edit", { ...RECURRING, project });
    await waitFor(() => expect(loadBlockTaskOptions).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Zadania z projektu: / })).toBeNull();
  });
});

describe("BlockDialog", () => {
  it("shows the day, start and end from initial; categories without the system ones", () => {
    renderUi();
    expect(
      screen.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dzień" })).toHaveTextContent(
      /^wt\. 17 lis$/,
    );
    expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    expect(
      within(screen.getByRole("radiogroup", { name: "Kategoria" })).getByRole("radio", { name: "Studia" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Sport" })).not.toBeInTheDocument();
  });

  it("an empty title: \"Dodaj blok\" shows a field error and saves nothing", async () => {
    renderUi();
    expect(screen.queryByText("Podaj tytuł bloku.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(screen.getByText("Podaj tytuł bloku.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveAttribute("aria-invalid", "true");
    expect(createBlock).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra");
    expect(screen.queryByText("Podaj tytuł bloku.")).not.toBeInTheDocument();
  });

  it("changing the start moves the end and keeps the duration", async () => {
    renderUi("create", { ...NEW_BLOCK, durationMin: 90 });
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "12" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent(
      "12:00",
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "13:30",
    );
  });

  it("an end not later than the start blocks saving and shows a message", async () => {
    renderUi("create", { ...NEW_BLOCK, title: "X" });
    await userEvent.click(screen.getByRole("button", { name: "Do" }));
    await userEvent.click(screen.getByRole("button", { name: "09" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    expect(
      screen.getByText("Godzina „Do” musi być później niż „Od”."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeDisabled();
  });

  it("\"W wybrane dni\" without days blocks saving", async () => {
    renderUi("create", { ...NEW_BLOCK, title: "X" });
    await pickRecurrence(/W wybrane dni/);
    expect(screen.getByRole("button", { name: "Wtorek" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Wtorek" }));
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Piątek" }));
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeEnabled();
  });

  it("the weekly summary with an end date is the sentence from the mockup", () => {
    renderUi("create", {
      ...NEW_BLOCK,
      recurrence: { freq: "weekly", until: "2027-01-31" },
    });
    expect(
      screen.getByText(
        "Co tydzień we wtorki, do 31.01.2027. Każde powtórzenie ma własną, pustą listę zadań.",
      ),
    ).toBeInTheDocument();
  });

  it("the summary changes live with the repetition", async () => {
    renderUi();
    expect(screen.queryByText(/Każde powtórzenie/)).not.toBeInTheDocument();
    await pickRecurrence(/W dni robocze/);
    expect(screen.getByText(/^Pon–pt, bez końca\./)).toBeInTheDocument();
  });

  it("saving a new block calls createBlock with the data and onSaved", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const { onSaved } = renderUi();
    await userEvent.type(screen.getByLabelText("Tytuł"), "  Algebra ");
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await openMoreOptions();
    await userEvent.type(screen.getByLabelText(/Notatka/), "Rozdział 3");
    await userEvent.click(
      screen.getByRole("switch", { name: "Przypomnienie" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith({
      title: "Algebra",
      categoryId: "c1",
      date: "2026-11-17",
      startMin: 600,
      durationMin: 60,
      recurrence: null,
      note: "Rozdział 3",
      remind: false,
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(
      "Dodano „Algebra” · wt. 17 lis 10:00",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
    );
  });

  it("Enter in the title saves the block, and an empty title only shows an error", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const { onSaved } = renderUi();
    await userEvent.type(screen.getByLabelText("Tytuł"), "{Enter}");
    expect(screen.getByText("Podaj tytuł bloku.")).toBeInTheDocument();
    expect(createBlock).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra{Enter}");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(createBlock).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: "Algebra", remind: true }));
  });

  it("collapsing \"Więcej opcji\" keeps the note, and a block with a note opens expanded", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", { ...NEW_BLOCK, title: "X", note: "old", blockId: "b1", occurrenceDate: "2026-11-17" });
    await userEvent.type(screen.getByLabelText(/Notatka/), "!");
    await openMoreOptions();
    expect(screen.queryByLabelText(/Notatka/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ patch: { note: "old!" } }));
  });

  it("Undo in the toast after adding deletes the new block and calls onUndone", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    changeOccurrence.mockResolvedValue({ ok: true });
    const onUndone = vi.fn();
    render(
      <BlockDialog
        mode="create"
        initial={{ ...NEW_BLOCK, title: "Algebra", recurrence: { freq: "weekdays" }, date: "2026-11-21" }}
        categories={CATEGORIES}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onUndone={onUndone}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [text, options] = toast.mock.calls[0];
    expect(text).toBe("Dodano „Algebra” · sob. 21 lis 10:00 · powtarza się");
    // The same id as the edit toast: a later edit or drag takes this Undo away
    expect(options.id).toBe("edit-block-b9");
    options.action.onClick();
    // A weekdays series from a Saturday starts on Monday: the whole block is deleted from that day
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b9",
      date: "2026-11-23",
      scope: "all",
      delete: true, discard: true,
    });
    await waitFor(() => expect(onUndone).toHaveBeenCalled());
  });

  it("saving in a hidden category shows a toast, because the block disappears from the calendar", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const onSaved = vi.fn();
    render(
      <BlockDialog
        mode="create"
        initial={NEW_BLOCK}
        categories={[{ ...CATEGORIES[0], hidden: true }, CATEGORIES[1]]}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(
      "Blok zapisany w ukrytej kategorii „Studia”.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
    );
  });

  it("an action error shows a message and keeps the dialog open", async () => {
    createBlock.mockResolvedValue({
      ok: false,
      message: "Nowe powtarzanie musi obejmować ten dzień.",
    });
    const { onSaved } = renderUi("create", { ...NEW_BLOCK, title: "X" });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(
      await screen.findByText("Nowe powtarzanie musi obejmować ten dzień."),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("\"+ Nowa\" opens the category dialog; after adding, the block dialog returns with the new category and the title", async () => {
    createCategory.mockResolvedValue({ ok: true, id: "c9" });
    renderUi();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Hiszpański");
    await userEvent.click(screen.getByRole("button", { name: "+ Nowa" }));
    expect(
      screen.getByRole("dialog", { name: "Nowa kategoria" }),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nazwa"), "Języki");
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj kategorię" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveValue("Hiszpański");
    expect(screen.getByRole("radio", { name: "Języki" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("Cancel in the category dialog returns to the block dialog", async () => {
    renderUi("create", { ...NEW_BLOCK, title: "Zostaje" });
    await userEvent.click(screen.getByRole("button", { name: "+ Nowa" }));
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveValue("Zostaje");
  });

  it("editing a recurring block: \"Zapisz zmiany\" opens the scope step; \"To i następne\" calls changeOccurrence", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { onSaved } = renderUi("edit", RECURRING);
    expect(
      screen.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Tytuł"));
    await userEvent.type(screen.getByLabelText("Tytuł"), "rhytm — UI");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", {
        name: "Zapisać zmianę w bloku cyklicznym?",
      }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(
      screen.getByRole("button", { name: "Zapisz" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "following",
      patch: { title: "rhytm — UI" },
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("Cancel in the scope step saves nothing and returns to the form", async () => {
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("dialog", { name: "Edytuj blok" }),
    ).toBeInTheDocument();
  });

  it("a change of category, note or reminder disables \"Tylko to wystąpienie\"", async () => {
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeDisabled();
    expect(
      screen.getByText(
        "Kategoria, notatka i przypomnienie zmieniają się dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("a change of times alone keeps \"Tylko to wystąpienie\" available", async () => {
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "11" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
  });

  it("Undo after editing a one-off block saves the previous values back", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const onUndone = vi.fn();
    render(
      <BlockDialog
        mode="edit"
        initial={{ ...NEW_BLOCK, title: "Algebra", categoryId: "c1", note: "old", blockId: "b2", occurrenceDate: "2026-11-17" }}
        categories={CATEGORIES}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onUndone={onUndone}
      />,
    );
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("radio", { name: "Projekty" }));
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: "Jutro" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [text, options] = toast.mock.calls[0];
    expect(text).toBe("Zapisano „Algebra!”");
    changeOccurrence.mockClear();
    options.action.onClick();
    // A moved one-off block has its occurrence under the new date
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b2",
      date: "2026-11-18",
      scope: "all",
      patch: { title: "Algebra", categoryId: "c1", date: "2026-11-17" },
      undo: true,
    });
    await waitFor(() => expect(onUndone).toHaveBeenCalled());
  });

  it("Undo after \"Tylko to wystąpienie\" restores the exception under the original date", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "11" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [text, options] = toast.mock.calls[0];
    expect(text).toBe("Zapisano „rhytm — kod” · tylko wt. 17 lis");
    changeOccurrence.mockClear();
    options.action.onClick();
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "this",
      patch: { startMin: 600 },
      undo: true,
    });
  });

  it("the edit toast has one id per block, so a new edit replaces the old Undo", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", { ...NEW_BLOCK, title: "Algebra", blockId: "b2", occurrenceDate: "2026-11-17" });
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toEqual(expect.objectContaining({ id: "edit-block-b2" }));
  });

  it.each([
    ["To i następne", "following"],
    ["Wszystkie wystąpienia", "all"],
  ])("%s: a toast without Undo (a split series or deleted tasks)", async (option) => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", RECURRING);
    await userEvent.clear(screen.getByLabelText("Tytuł"));
    await userEvent.type(screen.getByLabelText("Tytuł"), "rhytm — UI");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByLabelText(new RegExp(option)));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toEqual({ id: "edit-block-b1", action: undefined });
  });

  it("editing a one-off block saves at once, without the scope step", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", {
      ...NEW_BLOCK,
      title: "Algebra",
      blockId: "b2",
      occurrenceDate: "2026-11-17",
    });
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b2",
      date: "2026-11-17",
      scope: "all",
      patch: { title: "Algebra!" },
    });
  });

  it("day: a popover with a calendar and the Today / Tomorrow shortcuts; start and end every 15 minutes with the block duration", async () => {
    renderUi("create", { ...NEW_BLOCK, durationMin: 90 });
    expect(screen.getByText("1 h 30 min")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    expect(screen.getByRole("dialog", { name: "Wybierz dzień" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jutro" }));
    expect(screen.getByRole("button", { name: "Dzień" })).toHaveTextContent("śr. 18 lis");
    await userEvent.click(screen.getByRole("button", { name: "Do" }));
    expect(screen.getByRole("button", { name: ":45" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ":05" })).not.toBeInTheDocument();
    expect(screen.getByText("Długość: 1 h 30 min")).toBeInTheDocument();
  });

  it("Cancel and ✕ call onCancel", async () => {
    const { onCancel } = renderUi();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("a 23:00–24:00 block shows 24:00 as the end and saves 60 minutes", async () => {
    createBlock.mockResolvedValue({ ok: true });
    renderUi("create", {
      ...NEW_BLOCK,
      title: "Noc",
      startMin: 23 * 60,
      durationMin: 60,
    });
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "24:00",
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ startMin: 1380, durationMin: 60 }),
    );
  });

  it("editing a 23:00–24:00 block shows 24:00", () => {
    renderUi("edit", {
      ...NEW_BLOCK,
      title: "Noc",
      startMin: 1380,
      durationMin: 60,
      blockId: "b3",
      occurrenceDate: "2026-11-17",
    });
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "24:00",
    );
  });

  it("a day change with \"Wszystkie wystąpienia\" passes the new date in the patch", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByLabelText(/Wszystkie wystąpienia/));
    await userEvent.click(
      screen.getByRole("button", { name: "Zapisz" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "all",
        date: "2026-11-17",
        patch: expect.objectContaining({ date: "2026-11-18" }),
      }),
    );
  });

  it("a double click on \"Dodaj blok\" calls createBlock once", async () => {
    let finish: (v: { ok: true }) => void = () => {};
    createBlock.mockReturnValue(new Promise((r) => (finish = r)));
    renderUi("create", { ...NEW_BLOCK, title: "X" });
    const saveButton = screen.getByRole("button", { name: "Dodaj blok" });
    await userEvent.dblClick(saveButton);
    expect(createBlock).toHaveBeenCalledTimes(1);
    finish({ ok: true });
  });

  it("a day change away from the first occurrence disables \"To i następne\" with a hint", async () => {
    renderUi("edit", RECURRING);
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
    expect(
      screen.getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("a day change on the first occurrence keeps \"To i następne\" available", async () => {
    renderUi("edit", { ...RECURRING, firstOccurrence: true });
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/To i następne/)).toBeEnabled();
  });
  it("a day change in a daily series disables \"To i następne\" and \"Wszystkie\" with a hint", async () => {
    renderUi("edit", {
      ...RECURRING,
      recurrence: { freq: "daily" },
      firstOccurrence: true,
    });
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Wszystkie wystąpienia/)).toBeDisabled();
    expect(
      screen.getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
      ),
    ).toBeInTheDocument();
  });

  describe("time of day warning", () => {
    it("a start ≥ 18:00 with insight.ready and evening → a warning with \"Ustaw HH:MM–HH:MM\", and a click sets the times", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: INSIGHT });
      renderUi("create", { ...NEW_BLOCK, startMin: 19 * 60, durationMin: 90 });
      const hint = await screen.findByRole("status");
      expect(hint).toHaveTextContent("55%");
      expect(hint).toHaveTextContent("90%");
      await userEvent.click(within(hint).getByRole("button", { name: "Ustaw 10:00–11:30" }));
      expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent("10:00");
      expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent("11:30");
      expect(screen.getByRole("status")).toHaveTextContent(/^Dobra pora/);
    });

    it("a start in the best window → \"Dobra pora…\"", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: INSIGHT });
      renderUi("create", { ...NEW_BLOCK, startMin: 11 * 60 });
      const hint = await screen.findByRole("status");
      expect(hint).toHaveTextContent(/^Dobra pora/);
      expect(within(hint).queryByRole("button")).not.toBeInTheDocument();
    });

    it("without ready → nothing", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: { ...INSIGHT, ready: false } });
      renderUi("create", { ...NEW_BLOCK, startMin: 19 * 60 });
      await waitFor(() => expect(loadBlockInsight).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("evenings finished as often as the best window → no warning", async () => {
      loadBlockInsight.mockResolvedValue({
        ok: true,
        insight: { ...INSIGHT, evening: { done: 9, n: 10, rate: 90 } },
      });
      renderUi("create", { ...NEW_BLOCK, startMin: 19 * 60 });
      await waitFor(() => expect(loadBlockInsight).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });
});
