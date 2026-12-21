import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, projectActions, taskActions, board } = vi.hoisted(() => ({
  board: { onStatus: null as ((t: Task, to: "done") => void) | null },
  router: { refresh: vi.fn(), replace: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  projectActions: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
  taskActions: { addTask: vi.fn(), saveTask: vi.fn(), setTaskStatus: vi.fn(), deleteTask: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => projectActions);
vi.mock("./task-actions", () => taskActions);
vi.mock("./area-actions", () => ({}));
// The real board; a test can call its action a second time with an old task
vi.mock("./tasks-board", async (original) => {
  const o = await original<typeof import("./tasks-board")>();
  return {
    ...o,
    TasksBoard: (p: Parameters<typeof o.TasksBoard>[0]) => {
      board.onStatus = p.onStatus;
      return <o.TasksBoard {...p} />;
    },
  };
});

import type { Project, Task } from "./model";
import { ProjectView } from "./project-view";
import { PROJECTS, projectsData, makeProject, makeTasks, makeTask } from "./test-data";

const UNDO = { id: "u" };
const V3 = PROJECTS[0];
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  for (const a of Object.values(taskActions)) a.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `2026-11-17T15:00:0${++v}+00:00` }));
  projectActions.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" });
  projectActions.undoProject.mockResolvedValue({ ok: true });
});

type Result = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
function deferred() {
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((r) => (resolve = r));
  return { promise, resolve };
}
const OK = { ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" };

const view = (p: Project, taskId: string | null = null) => <ProjectView data={projectsData({ projects: [p] })} taskId={taskId} />;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const taskCheck = (title: string) => screen.getByRole("checkbox", { name: `Zrobione: ${title}` });
const column = (name: string) => within(screen.getByRole("region", { name }));
const inColumn = (name: string, title: string) => column(name).queryByRole("article", { name: title });
const readout = (name: string) => screen.getByRole("group", { name });
const dialog = () => within(screen.getByRole("dialog"));
const toastTexts = () => toast.mock.calls.map((c) => c[0]);
function drag(title: string, name: string) {
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(screen.getByRole("article", { name: title }), { dataTransfer });
  fireEvent.dragOver(screen.getByRole("region", { name }), { dataTransfer });
  fireEvent.drop(screen.getByRole("region", { name }), { dataTransfer });
}

describe("Status change", () => {
  it("two quick clicks on the checkbox are saved one after another and the second one stays", async () => {
    const user = userEvent.setup();
    const first = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(first.promise);
    render(view(V3));

    await user.click(taskCheck("Wykresy"));
    await user.click(taskCheck("Wykresy"));
    expect(inColumn("Do zrobienia", "Wykresy")).toBeInTheDocument();
    expect(taskActions.setTaskStatus.mock.calls).toEqual([["t15", "done"]]);
    await act(async () => first.resolve(OK));
    expect(taskActions.setTaskStatus.mock.calls).toEqual([["t15", "done"], ["t15", "todo"]]);
  });

  it("progress, the milestone and the forecast change before the server answers, and the toast states the forecast", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(saving.promise);
    render(view(V3));
    expect(readout("Kondycja")).toHaveTextContent("prognoza końca 28.11");

    await user.click(taskCheck("Projekty"));
    expect(readout("Zrobione zadania")).toHaveTextContent("15 z 24");
    expect(readout("Kondycja")).toHaveTextContent("prognoza końca 26.11");
    expect(toast).not.toHaveBeenCalled();
    await act(async () => saving.resolve(OK));
    expect(toastTexts()).toEqual(["„Projekty” → Zrobione · 15/24 · prognoza 26.11"]);
  });

  it("the last task of a milestone announces the milestone", async () => {
    const user = userEvent.setup();
    render(view({ ...V3, tasks: V3.tasks.filter((t) => t.title !== "Projekty") }));
    await user.click(taskCheck("Ustawienia i kosz"));
    await waitFor(() => expect(toastTexts()).toEqual(["Kamień „Makiety Data Design” zrobiony · 7/7 · prognoza 25.11"]));
  });

  it("a card dropped while another is being saved is not lost, and a failed save returns only its own", async () => {
    const first = deferred();
    const second = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { rerender } = render(view(V3));
    drag("Wykresy", "W toku");
    drag("Testy e2e", "Zrobione");
    expect(inColumn("W toku", "Wykresy")).toBeInTheDocument();
    expect(inColumn("Zrobione", "Testy e2e")).toBeInTheDocument();
    await waitFor(() => expect(taskActions.setTaskStatus.mock.calls).toEqual([["t15", "doing"], ["t23", "done"]]));

    await act(async () => second.resolve({ ok: false, message: "Nie znaleziono zadania." }));
    expect(toast.error).toHaveBeenCalledWith("Nie znaleziono zadania.");
    await act(async () => {
      first.resolve(OK);
      rerender(view({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t15" ? { ...t, status: "doing" as const } : t)) }));
    });
    expect(inColumn("W toku", "Wykresy")).toBeInTheDocument();
    expect(inColumn("Do zrobienia", "Testy e2e")).toBeInTheDocument();
    expect(screen.getAllByRole("article", { name: "Testy e2e" })).toHaveLength(1);
  });

  it("the menu moves a task, and a drop on the same column saves nothing", async () => {
    const user = userEvent.setup();
    render(view(V3));
    drag("Wykresy", "Do zrobienia");
    expect(taskActions.setTaskStatus).not.toHaveBeenCalled();
    await user.click(button("Akcje: Wykresy"));
    await user.click(screen.getByRole("menuitem", { name: "W toku" }));
    await waitFor(() => expect(taskActions.setTaskStatus).toHaveBeenCalledExactlyOnceWith("t15", "doing"));
  });
});

describe("The last task", () => {
  const almostDone = makeProject({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: [...makeTasks(1, { doneOn: "2026-11-16" }), makeTask({ id: "o", title: "Raport" })] });

  it("the toast has \"Zakończ projekt\" and \"Cofnij\", and finishing asks about calendar blocks", async () => {
    const user = userEvent.setup();
    render(view({ ...almostDone, future: [V3.future[2]] }));
    await user.click(taskCheck("Raport"));
    await waitFor(() => expect(toastTexts()).toEqual(["Wszystkie zadania zrobione · 2/2"]));
    const { action, cancel } = toast.mock.lastCall![1];
    expect([action.label, cancel.label]).toEqual(["Zakończ projekt", "Cofnij"]);

    act(() => action.onClick());
    expect(projectActions.changeProject).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Anuluj" }));
    await act(() => cancel.onClick());
    expect(projectActions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("\"Zakończ projekt\" from the toast counts the tasks of this moment, not of the moment of checking", async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(almostDone));
    await user.click(taskCheck("Raport"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    rerender(view({ ...almostDone, tasks: [...almostDone.tasks, makeTask({ id: "n", title: "Nowe" })] }));
    act(() => toast.mock.lastCall![1].action.onClick());
    expect(projectActions.changeProject).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
  });
});

describe("\"Zakończ projekt\" from the toast after leaving the page", () => {
  const openProject = makeProject({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: [makeTask({ id: "o", title: "Raport" })] });
  const ready = { ...openProject, tasks: [makeTask({ id: "o", title: "Raport", doneOn: "2026-11-17" })] };
  async function checkAndLeave() {
    const user = userEvent.setup();
    const { unmount } = render(view(openProject));
    await user.click(taskCheck("Raport"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    unmount();
    act(() => toast.mock.lastCall![1].action.onClick());
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/projekty/g");
    expect(projectActions.changeProject).not.toHaveBeenCalled();
  }

  it("returns to the project and asks based on fresh data, not the data from memory", async () => {
    await checkAndLeave();
    // A page from the cache does not have the new task yet; it arrives with the refresh
    let show!: (p: Project) => void;
    function TestScreen() {
      const [p, setP] = useState(ready);
      show = setP;
      return view(p);
    }
    router.refresh.mockImplementationOnce(() => show({ ...ready, tasks: [...ready.tasks, makeTask({ id: "n", title: "Nowe" })] }));
    render(<TestScreen />);
    expect(await screen.findByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    expect(projectActions.changeProject).not.toHaveBeenCalled();
  });

  it("waits for fresh data in strict mode too", async () => {
    await checkAndLeave();
    let show!: (p: Project) => void;
    function TestScreen() {
      const [p, setP] = useState(ready);
      show = setP;
      return view(p);
    }
    router.refresh.mockImplementation(() => show({ ...ready, tasks: [...ready.tasks, makeTask({ id: "n", title: "Nowe" })] }));
    render(<TestScreen />, { wrapper: StrictMode });
    expect(await screen.findByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    expect(projectActions.changeProject).not.toHaveBeenCalled();
  });

  it("finishes once without a question, and another project does not react", async () => {
    await checkAndLeave();
    const { unmount } = render(view(V3));
    expect(router.refresh).not.toHaveBeenCalled();
    unmount();
    render(view(ready));
    await waitFor(() => expect(projectActions.changeProject).toHaveBeenCalledExactlyOnceWith("g", expect.objectContaining({ kind: "status", to: "done" }), ready.updatedAt));
  });
});

describe("Focus after a column change", () => {
  const inNewColumn = (name: string, title: string) => column(name).getByRole("checkbox", { name: `Zrobione: ${title}` });

  it("follows the card after the checkbox, the menu and a dialog save", async () => {
    const user = userEvent.setup();
    const openProjectData = { ...V3, tasks: V3.tasks.filter((t) => t.status !== "done") };
    const { rerender } = render(view(openProjectData));
    // A save in progress: after it the card would return to its place, because the test data does not change
    const status = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(status.promise);
    taskCheck("Wykresy").focus();
    await user.keyboard(" ");
    expect(inNewColumn("Zrobione", "Wykresy")).toHaveFocus();
    await act(async () => status.resolve(OK));

    const fromMenu = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(fromMenu.promise);
    await user.click(button("Akcje: Testy e2e"));
    await user.click(screen.getByRole("menuitem", { name: "W toku" }));
    await waitFor(() => expect(inNewColumn("W toku", "Testy e2e")).toHaveFocus());
    await act(async () => fromMenu.resolve(OK));

    const saving = deferred();
    taskActions.saveTask.mockReturnValueOnce(saving.promise);
    await user.click(button("Sport mobile"));
    await user.click(dialog().getByRole("radio", { name: "W toku" }));
    await user.click(button("Zapisz"));
    await act(async () => {
      saving.resolve(OK);
      rerender(view({ ...openProjectData, tasks: openProjectData.tasks.map((t) => (t.title === "Sport mobile" ? { ...t, status: "doing" as const } : t)) }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(inNewColumn("W toku", "Sport mobile")).toHaveFocus();
  });

  it("when the card ends up under \"Pokaż jeszcze\", goes to that button", async () => {
    const user = userEvent.setup();
    render(view(makeProject({ tasks: [...makeTasks(6, { doneOn: "2026-11-17" }), makeTask({ id: "s", title: "Siódme" })] })));
    const saving = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(saving.promise);
    taskCheck("Siódme").focus();
    await user.keyboard(" ");
    expect(button("Pokaż jeszcze 1")).toHaveFocus();
    // An unfinished transition would hold up the next tests too
    await act(async () => saving.resolve(OK));
  });

  it("a rejected repeat does not take it away on the next refresh", async () => {
    const { rerender } = render(view(V3));
    const saving = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(saving.promise);
    const before = V3.tasks.find((t) => t.title === "Wykresy")!;
    const { onStatus } = board;
    // Two clicks at once: the second does not take the focus away from the first
    await act(async () => {
      onStatus!(before, "done");
      onStatus!(before, "done");
    });
    expect(inNewColumn("Zrobione", "Wykresy")).toHaveFocus();

    act(() => button("Edytuj").focus());
    await act(async () => onStatus!(before, "done"));
    rerender(view({ ...V3 }));
    expect(button("Edytuj")).toHaveFocus();
    expect(taskActions.setTaskStatus).toHaveBeenCalledOnce();
    await act(async () => saving.resolve(OK));
  });

  it("dragging with the mouse does not move it", async () => {
    render(view(V3));
    drag("Wykresy", "W toku");
    await waitFor(() => expect(taskActions.setTaskStatus).toHaveBeenCalled());
    expect(taskCheck("Wykresy")).not.toHaveFocus();
  });
});

it("saving a task does not disable \"Edytuj\", saving the project does", async () => {
  const user = userEvent.setup();
  const saves = [deferred(), deferred()];
  taskActions.setTaskStatus.mockReturnValueOnce(saves[0].promise);
  const { unmount } = render(view(V3));
  await user.click(taskCheck("Wykresy"));
  expect(button("Edytuj")).toBeEnabled();
  unmount();

  projectActions.changeProject.mockReturnValueOnce(saves[1].promise);
  render(view(makeProject({ title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: makeTasks(2, { doneOn: "2026-11-16" }) })));
  await user.click(button("Zakończ projekt"));
  expect(button("Edytuj")).toBeDisabled();
  await act(async () => saves.forEach((saving) => saving.resolve(OK)));
});

describe("Quick add", () => {
  const addButton = (state: string) => button(`Dodaj zadanie: ${state}`);

  it("Enter twice adds one task to the current milestone, and the field stays empty and active", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    taskActions.addTask.mockReturnValueOnce(saving.promise);
    render(view(V3));
    await user.click(addButton("W toku"));
    const field = screen.getByRole("textbox", { name: "Nowe zadanie: W toku" });
    await user.type(field, "Pomoc");
    await act(async () => {
      fireEvent.keyDown(field, { key: "Enter" });
      fireEvent.keyDown(field, { key: "Enter" });
    });
    expect(inColumn("W toku", "Pomoc")).toBeInTheDocument();
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    expect(taskActions.addTask).toHaveBeenCalledExactlyOnceWith("v3", { title: "Pomoc", milestoneId: "m1", status: "doing", priority: "mid", due: null, note: "", block: null });
    // A task without an id from the server does not accept changes yet
    expect(taskCheck("Pomoc")).toBeDisabled();
    await act(async () => saving.resolve(OK));
    expect(toastTexts()).toEqual(["Dodano „Pomoc” · Makiety · 25 zadań"]);
  });

  it("adds to the milestone from the filter, and an error removes the card and returns the text", async () => {
    const user = userEvent.setup();
    taskActions.addTask.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    render(view(V3));
    await user.click(button("Filtruj zadania: Telefon i wydanie"));
    await user.click(addButton("Do zrobienia"));
    const field = screen.getByRole("textbox", { name: /Nowe zadanie/ });
    await user.type(field, "Splash{Enter}");
    expect(taskActions.addTask).toHaveBeenCalledWith("v3", expect.objectContaining({ milestoneId: "m3" }));
    await waitFor(() => expect(field).toHaveValue("Splash"));
    await waitFor(() => expect(inColumn("Do zrobienia", "Splash")).not.toBeInTheDocument());
    expect(toast.error).toHaveBeenCalledWith("Nie dodano „Splash”. Nie udało się zapisać.");
    await user.keyboard("{Escape}");
    expect(field).not.toBeInTheDocument();
  });
});

describe("Task dialog", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, title = "Projekty") => user.click(button(title));
  const BLOCK = { date: "2026-11-18", startMin: 540, endMin: 660 };

  it("switching the block off sends null and the block from the opening, although the data under the dialog changed; entered values stay", async () => {
    const user = userEvent.setup();
    taskActions.saveTask.mockResolvedValueOnce({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
    const { rerender } = render(view(V3));
    await open(user);
    await user.type(dialog().getByRole("textbox", { name: "Nazwa zadania" }), " 2");
    await user.click(dialog().getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" }));
    const extra = { blockId: "x", rowId: "y", date: "2026-11-19", startMin: 600, endMin: 660, own: true };
    rerender(view({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t7" ? { ...t, title: "Inna", updatedAt: "2026-11-17T14:00:00+00:00", block: extra, future: [extra] } : t)) }));

    await user.click(button("Zapisz"));
    const input = { title: "Projekty 2", milestoneId: "m1", status: "doing", priority: "hi", due: "2026-11-18", note: V3.tasks[6].note, block: null };
    expect(taskActions.saveTask).toHaveBeenCalledExactlyOnceWith("t7", input, { updatedAt: V3.tasks[6].updatedAt, block: BLOCK });
    expect(await dialog().findByRole("alert")).toHaveTextContent("Blok zmienił się w Kalendarzu. Odśwież stronę.");
    expect(dialog().getByRole("textbox", { name: "Nazwa zadania" })).toHaveValue("Projekty 2");
  });

  it("an untouched block returns the same, and the change of status and block are in the toast", async () => {
    const user = userEvent.setup();
    render(view(V3));
    await open(user);
    await user.click(button("Zapisz"));
    expect(taskActions.saveTask).toHaveBeenCalledWith("t7", expect.objectContaining({ block: BLOCK }), expect.objectContaining({ block: BLOCK }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toastTexts()).toEqual(["Zapisano „Projekty”"]);

    await open(user);
    await user.click(dialog().getByRole("radio", { name: "Zrobione" }));
    await user.click(dialog().getByRole("switch"));
    await user.click(button("Zapisz"));
    await waitFor(() => expect(toastTexts()[1]).toBe("„Projekty” → Zrobione · 15/24 · prognoza 26.11 · blok zdjęty z Kalendarza"));
  });

  it("a dialog opened right after checking saves on the version from that check", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    taskActions.setTaskStatus.mockReturnValueOnce(saving.promise);
    render(view(V3));
    await user.click(taskCheck("Wykresy"));
    await open(user, "Wykresy");
    await user.click(button("Zapisz"));
    expect(taskActions.saveTask).not.toHaveBeenCalled();
    await act(async () => saving.resolve(OK));
    expect(taskActions.saveTask).toHaveBeenCalledExactlyOnceWith("t15", expect.objectContaining({ status: "done" }), { updatedAt: OK.updatedAt, block: null });
  });

  it("a block in the past, a bad time and an empty name stop the save", async () => {
    const user = userEvent.setup();
    render(view({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t7" ? { ...t, block: { ...t.block!, date: "2026-11-17", startMin: 1000, endMin: 1060 } } : t)) }));
    await open(user);
    const startField = dialog().getByRole("textbox", { name: "Początek bloku" });
    const type = async (text: string) => {
      await user.clear(startField);
      await user.type(startField, text);
      await user.click(button("Zapisz"));
    };
    await type("16:00");
    expect(dialog().getByRole("alert")).toHaveTextContent("Blok w przeszłości: teraz jest 17.11, 16:20.");
    await type("18:00");
    expect(dialog().getByRole("alert")).toHaveTextContent("Podaj dzień do 15.12.2026 i godziny gg:mm, koniec po początku.");
    await user.clear(dialog().getByRole("textbox", { name: "Nazwa zadania" }));
    await user.click(button("Zapisz"));
    expect(dialog().getByText("Wpisz nazwę zadania.")).toBeInTheDocument();
    expect(taskActions.saveTask).not.toHaveBeenCalled();
  });

  it("a new task with a block is added once despite two clicks", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    taskActions.addTask.mockReturnValueOnce(saving.promise);
    render(view(V3));
    await user.click(button("Dodaj zadanie"));
    // The first step does not let on without a name
    await user.click(button("Dalej"));
    expect(dialog().getByText("Wpisz nazwę zadania.")).toBeInTheDocument();
    await user.type(dialog().getByRole("textbox", { name: "Nazwa zadania" }), "Pomoc");
    await user.click(dialog().getByRole("radio", { name: "Bez kamienia" }));
    await user.click(button("Dalej"));
    await user.click(dialog().getByRole("switch"));
    const save = dialog().getByRole("button", { name: "Dodaj zadanie" });
    act(() => {
      save.click();
      save.click();
    });
    await act(async () => saving.resolve(OK));
    expect(taskActions.addTask).toHaveBeenCalledExactlyOnceWith("v3", {
      title: "Pomoc",
      milestoneId: null,
      status: "todo",
      priority: "mid",
      due: null,
      note: "",
      block: { date: "2026-11-19", startMin: 1080, endMin: 1200 },
    });
    expect(toastTexts()).toEqual(["Dodano „Pomoc” · 25 zadań · blok czw. 19.11 · 18:00–20:00"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Deleting", () => {
  it("a task deleted from its dialog disappears at once, undo calls undoProject, and a refusal is shown", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    taskActions.deleteTask.mockReturnValueOnce(saving.promise);
    projectActions.undoProject.mockResolvedValueOnce({ ok: false, message: "Dane są nowsze. Odśwież stronę." });
    render(view(V3));
    await user.click(button("Wykresy"));
    await user.click(dialog().getByRole("button", { name: "Usuń zadanie" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Wykresy" })).not.toBeInTheDocument();
    expect(readout("Zrobione zadania")).toHaveTextContent("14 z 23");
    expect(taskActions.deleteTask).toHaveBeenCalledExactlyOnceWith("t15");
    await act(async () => saving.resolve(OK));
    expect(toastTexts()).toEqual(["Usunięto zadanie „Wykresy”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(projectActions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
    expect(toast.error).toHaveBeenCalledWith("Dane są nowsze. Odśwież stronę.");
  });
});

describe("the `?zadanie=` parameter", () => {
  it("opens the dialog once, and the parameter disappears after closing", async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(V3, "t15"));
    expect(dialog().getByRole("textbox", { name: "Nazwa zadania" })).toHaveValue("Wykresy");
    await user.click(dialog().getByRole("button", { name: "Anuluj" }));
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/projekty/v3", { scroll: false });
    rerender(view({ ...V3 }, "t15"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The same address once more, e.g. from Ctrl K
    rerender(view(V3, null));
    rerender(view(V3, "t15"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("another task with the dialog open shows its own fields, and the ending save of the first one does not close it", async () => {
    const user = userEvent.setup();
    const first = deferred();
    taskActions.saveTask.mockReturnValueOnce(first.promise);
    const { rerender } = render(view(V3, "t15"));
    const name = () => dialog().getByRole("textbox", { name: "Nazwa zadania" });
    await user.type(name(), " 2");
    await user.click(button("Zapisz"));
    rerender(view(V3, "t23"));
    expect(name()).toHaveValue("Testy e2e");
    await act(async () => first.resolve(OK));
    expect(name()).toHaveValue("Testy e2e");
    expect(router.replace).not.toHaveBeenCalled();

    await user.click(button("Zapisz"));
    expect(taskActions.saveTask).toHaveBeenLastCalledWith("t23", expect.objectContaining({ title: "Testy e2e", milestoneId: "m3" }), expect.anything());
  });

  it("an unknown id shows the regular page", () => {
    render(view(V3, "missing"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(inColumn("W toku", "Projekty")).toBeInTheDocument();
  });
});

describe("List and extreme data", () => {
  it("milestones with the same first word can be told apart on the card, in the filter and in the dialog", async () => {
    const user = userEvent.setup();
    const milestones = ["Etap 1", "Etap 2", "Testy końcowe"].map((name, i) => ({ id: `k${i}`, name, from: "2026-11-01", to: "2026-12-01" }));
    render(view(makeProject({ milestones, tasks: milestones.map((m) => makeTask({ id: m.id, title: `Z ${m.name}`, milestoneId: m.id })) })));
    for (const name of ["Etap 1", "Etap 2", "Testy"]) {
      expect(screen.getByRole("radio", { name })).toBeInTheDocument();
      expect(within(screen.getByRole("article", { name: new RegExp(`Z ${name}`) })).getByText(name)).toBeInTheDocument();
    }
    await user.click(button("Dodaj zadanie"));
    for (const name of ["Etap 1", "Etap 2", "Testy końcowe"]) expect(dialog().getByRole("radio", { name })).toBeInTheDocument();
  });

  const openList = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("radio", { name: "Lista" }));

  it("the list has a \"Bez kamienia\" group and checks tasks", async () => {
    const user = userEvent.setup();
    render(view({ ...V3, tasks: [...V3.tasks, makeTask({ id: "loose", title: "Luźne" })] }));
    await openList(user);
    const rows = screen.getAllByRole("row").map((row) => row.textContent!);
    expect(rows.filter((row) => / · \d+\/\d+/.test(row))).toEqual([
      "Makiety Data Design · 6/8 · 01.11–24.11",
      "Komponenty w kodzie · 6/9 · 25.11–05.12",
      "Telefon i wydanie · 2/7 · 06.12–15.12",
      "Bez kamienia · 0/1",
    ]);
    await user.click(taskCheck("Luźne"));
    expect(taskActions.setTaskStatus).toHaveBeenCalledExactlyOnceWith("loose", "done");
  });

  it("200 tasks: all open ones are visible, done ones by 6 with \"Pokaż jeszcze\"", async () => {
    const user = userEvent.setup();
    render(view(makeProject({ tasks: [...makeTasks(200), ...makeTasks(200, { doneOn: "2026-11-16" })] })));
    expect(column("Do zrobienia").getAllByRole("article")).toHaveLength(200);
    expect(column("Zrobione").getAllByRole("article")).toHaveLength(6);
    await user.click(button("Pokaż jeszcze 194"));
    expect(column("Zrobione").getAllByRole("article")).toHaveLength(200);
  }, 20_000);

  it("in a finished project open tasks are skipped", async () => {
    const user = userEvent.setup();
    render(view({ ...V3, status: "done", finishedOn: "2026-11-16" }));
    expect(column("Do zrobienia").getAllByText("pominięte")).toHaveLength(9);
    await openList(user);
    expect(screen.getAllByText("Pominięte", { selector: "td *" })).toHaveLength(10);
  });
});
