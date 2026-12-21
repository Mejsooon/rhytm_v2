import { startTransition, use, useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => actions);
vi.mock("./area-actions", () => ({}));

import type { ProjectsData } from "./model";
import { PortfolioView } from "./portfolio-view";
import { pickPlace } from "@/features/assistant/ask/pick-place";
import { PROJECTS, projectsData, makeProject, makeTask, BUSY } from "./test-data";

const UNDO = { id: "u" };
const NO_QUESTION = { closeOpen: false, removeCalendar: false };
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  actions.changeProject.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `2026-11-17T15:00:0${++v}+00:00` }));
  actions.undoProject.mockResolvedValue({ ok: true });
  actions.planAttention.mockResolvedValue({ ok: true, undo: UNDO });
  actions.loadProjectBusy.mockResolvedValue({ ok: true, busy: BUSY });
});

type Result = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
function deferred() {
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((r) => (resolve = r));
  return { promise, resolve };
}
const show = (o: Parameters<typeof projectsData>[0] = {}) => render(<PortfolioView data={projectsData(o)} />);
const card = (name: string | RegExp) => within(screen.getByRole("region", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const board = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("radio", { name: "Tablica" }));
const onBoard = (column: string, title: string) => card(column).queryByRole("article", { name: title });
function drag(title: string, column: string) {
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(screen.getByRole("article", { name: title }), { dataTransfer });
  fireEvent.dragOver(screen.getByRole("region", { name: column }), { dataTransfer });
  fireEvent.drop(screen.getByRole("region", { name: column }), { dataTransfer });
}
// The block opens under its button beside the title
const openAttention = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: /^Wymaga uwagi/ }));
  return within(screen.getByRole("dialog", { name: "Wymaga uwagi" }));
};
const toastTexts = () => toast.mock.calls.map((c) => c[0]);

describe("Board", () => {
  it("dragging to \"Wstrzymane\" saves the status, and undo returns it", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    actions.changeProject.mockReturnValueOnce(saving.promise);
    show();
    await board(user);

    drag("rhytm v3", "Wstrzymane");
    await user.click(button("Wstrzymaj projekt"));
    // The card is in place before the server answers
    expect(onBoard("Wstrzymane", "rhytm v3")).toBeInTheDocument();
    expect(onBoard("W toku", "rhytm v3")).not.toBeInTheDocument();
    await waitFor(() => expect(actions.changeProject).toHaveBeenCalledExactlyOnceWith("v3", { kind: "status", to: "hold", leave: NO_QUESTION }, PROJECTS[0].updatedAt));

    await act(async () => saving.resolve({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" }));
    expect(toastTexts()).toEqual(["Wstrzymano „rhytm v3” · usunięto 2 bloki · został 1 blok"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("a failed save returns the card and shows the error", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    actions.changeProject.mockReturnValueOnce(saving.promise);
    show();
    await board(user);

    drag("NetScope", "W toku");
    expect(onBoard("W toku", "NetScope")).toBeInTheDocument();
    await act(async () => saving.resolve({ ok: false, message: "Projekt zmienił się w innym oknie. Odśwież stronę." }));
    expect(onBoard("Planowane", "NetScope")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Projekt zmienił się w innym oknie. Odśwież stronę.");
    expect(toast).not.toHaveBeenCalled();
  });

  it("a drop during a save waits for it and builds on its version", async () => {
    const user = userEvent.setup();
    const first = deferred();
    actions.changeProject.mockReturnValueOnce(first.promise);
    show();
    await board(user);

    drag("NetScope", "W toku");
    drag("NetScope", "Wstrzymane");
    expect(onBoard("Wstrzymane", "NetScope")).toBeInTheDocument();
    await waitFor(() => expect(actions.changeProject).toHaveBeenCalledTimes(1));
    await act(async () => first.resolve({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" }));
    expect(actions.changeProject).toHaveBeenLastCalledWith("ns", { kind: "status", to: "hold", leave: NO_QUESTION }, "2026-11-17T16:00:00+00:00");
  });

  it("the card does not go back to the old column for a moment when new data arrives", async () => {
    const user = userEvent.setup();
    const respond = deferred();
    const after = projectsData({ projects: PROJECTS.map((p) => (p.id === "ns" ? { ...p, status: "hold" as const } : p)) });
    // As in Next: the router gets a promise of new data at the moment the action is called
    let pushData!: (d: Promise<ProjectsData>) => void;
    function TestScreen() {
      const [d, setD] = useState<ProjectsData | Promise<ProjectsData>>(() => projectsData());
      pushData = setD;
      return <PortfolioView data={d instanceof Promise ? use(d) : d} />;
    }
    actions.changeProject.mockImplementationOnce(() => {
      startTransition(() => pushData(respond.promise.then(() => after)));
      return respond.promise;
    });
    render(<TestScreen />);
    await board(user);
    drag("NetScope", "Wstrzymane");
    let inOldColumn = 0;
    const observer = new MutationObserver(() => (inOldColumn += onBoard("Planowane", "NetScope") ? 1 : 0));
    observer.observe(document.body, { childList: true, subtree: true });
    await act(async () => respond.resolve({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" }));
    observer.disconnect();
    expect(onBoard("Wstrzymane", "NetScope")).toBeInTheDocument();
    expect(inOldColumn).toBe(0);
  });

  it("a drop on the same column saves nothing", async () => {
    const user = userEvent.setup();
    show();
    await board(user);
    drag("NetScope", "Planowane");
    expect(actions.changeProject).not.toHaveBeenCalled();
  });
});

describe("Project menu", () => {
  it("two quick clicks are one save, and resuming mentions the series", async () => {
    const user = userEvent.setup();
    const saving = deferred();
    actions.changeProject.mockReturnValue(saving.promise);
    show({ projects: [makeProject({ id: "a", title: "Sieci", status: "hold", plan: { days: [2, 4], startMin: 1140 } })] });
    await user.click(screen.getByRole("tab", { name: /Wstrzymane/ }));
    await user.click(button("Akcje: Sieci"));
    const resume = screen.getByRole("menuitem", { name: "Wznów" });
    fireEvent.click(resume);
    fireEvent.click(resume);
    await waitFor(() => expect(actions.changeProject).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Nic nie jest wstrzymane.")).toBeInTheDocument();
    await act(async () => saving.resolve({ ok: true, undo: UNDO }));
    expect(actions.changeProject).toHaveBeenCalledTimes(1);
    expect(toastTexts()).toEqual(["Wznowiono „Sieci” · bloki: wt i czw, 19:00"]);
  });

  it("finishing states the skipped tasks, and deleting what happens to the blocks", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("Akcje: rhytm v3"));
    await user.click(screen.getByRole("menuitem", { name: "Zakończ projekt" }));
    await user.click(button("Zakończ projekt"));
    await waitFor(() => expect(toastTexts()).toEqual(["Zakończono „rhytm v3” · 14/24 · pominięto 10 · usunięto 2 bloki · został 1 blok"]));

    await user.click(button("Akcje: Strona Fanaberia"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń projekt" }));
    await user.click(button("Usuń projekt"));
    await waitFor(() => expect(toastTexts()[1]).toBe("Usunięto „Strona Fanaberia” · zostały 2 bloki bez projektu"));
    expect(actions.changeProject).toHaveBeenLastCalledWith("fb", { kind: "delete", leave: NO_QUESTION }, expect.any(String));
  });

  it("entering \"W toku\" without room for the series says so in the message", async () => {
    const user = userEvent.setup();
    actions.changeProject.mockResolvedValue({ ok: true, undo: UNDO, notice: "due-passed" });
    show({ projects: [makeProject({ id: "a", title: "Sieci", status: "plan", plan: { days: [2], startMin: 1140 } })] });
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(button("Akcje: Sieci"));
    await user.click(screen.getByRole("menuitem", { name: "Zacznij teraz" }));
    await waitFor(() => expect(toastTexts()).toEqual(["Zaczynasz „Sieci” · do terminu nie ma już miejsca na stałe bloki"]));
  });
});

describe("Table", () => {
  const titles = () => within(screen.getByRole("tabpanel")).queryAllByRole("row").slice(1).map((row) => within(row).getByRole("link").textContent);

  it("in the ask mode a press anywhere in a row picks its project, not the section around it", () => {
    render(<PortfolioView data={projectsData()} />, { container: document.body.appendChild(document.createElement("main")) });
    const row = within(screen.getByRole("tabpanel")).getAllByRole("row")[1];
    for (const cell of within(row).getAllByRole("cell")) expect(pickPlace(cell.firstElementChild ?? cell)).toBe(row);
    expect(row).toHaveAttribute("data-ask", "project");
    expect(row.getAttribute("data-ask-label")).toBe(within(row).getByRole("link").getAttribute("title"));
  });

  it("searches by area name and sorts by due date", async () => {
    const user = userEvent.setup();
    show();
    expect(titles()[0]).toMatch(/^Projekt z baz danych/);
    await user.click(button("Termin"));
    expect(titles().map((n) => n!.slice(0, 9))).toEqual(["Projekt z", "Strona Fa", "rhytm v3W", "Chainlock"]);

    await user.type(screen.getByRole("textbox", { name: "Szukaj projektu" }), "klie");
    expect(titles()).toHaveLength(1);
    expect(titles()[0]).toMatch(/^Strona Fanaberia/);
    await user.type(screen.getByRole("textbox", { name: "Szukaj projektu" }), "x");
    expect(screen.getByText("Brak projektów pasujących do „kliex”.")).toBeInTheDocument();
  });

  it("the area filter works on the table and the timeline, and an area that became empty goes back to \"Wszystkie\"", async () => {
    const user = userEvent.setup();
    const { rerender } = show();
    await user.click(screen.getByRole("radio", { name: /^Studia/ }));
    expect(titles()).toHaveLength(1);
    expect(card(/Oś czasu/).getAllByRole("link")).toHaveLength(1);

    rerender(<PortfolioView data={projectsData({ projects: PROJECTS.filter((p) => p.areaId !== "Studia") })} />);
    expect(screen.getByRole("radio", { name: /^Wszystkie/ })).toBeChecked();
    expect(titles()).toHaveLength(3);
  });
});

describe("Needs attention", () => {
  it("\"Zaplanuj w Kalendarzu\" only proposes, \"Dodaj 2 bloki\" is what saves, once despite two clicks", async () => {
    const user = userEvent.setup();
    show();
    await openAttention(user);
    await user.click(button("Zaplanuj w Kalendarzu"));
    const proposals = within(await screen.findByRole("list", { name: "Proponowane wolne terminy" }));
    expect(proposals.getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Środa, 18.1120:00–22:00", "Czwartek, 19.1117:00–19:00"]);
    expect(actions.planAttention).not.toHaveBeenCalled();

    const saving = deferred();
    actions.planAttention.mockReturnValueOnce(saving.promise);
    // Both clicks before the button manages to disable itself
    const add = button("Dodaj 2 bloki");
    await act(async () => {
      add.click();
      add.click();
    });
    expect(actions.planAttention).toHaveBeenCalledExactlyOnceWith("dr", [
      { date: "2026-11-18", startMin: 1200 },
      { date: "2026-11-19", startMin: 1020 },
    ]);
    await act(async () => saving.resolve({ ok: true, undo: UNDO }));
    // The proposal disappears at once, also before the data with the blocks arrives
    expect(screen.queryByRole("list", { name: "Proponowane wolne terminy" })).not.toBeInTheDocument();
    expect(toastTexts()).toEqual(["Dodano 2 bloki „Projekt z baz danych — drony”: śr. 18.11 20:00, czw. 19.11 17:00"]);
  });

  it("the proposal stays after a data refresh, disappears after a project change, and a failed save does not take it away", async () => {
    const user = userEvent.setup();
    const { rerender } = show();
    const newData = (updatedAt?: string) =>
      rerender(<PortfolioView data={projectsData({ projects: PROJECTS.map((p) => ({ ...p, updatedAt: updatedAt ?? p.updatedAt })) })} />);
    await openAttention(user);
    await user.click(button("Zaplanuj w Kalendarzu"));
    await screen.findByRole("button", { name: "Dodaj 2 bloki" });
    newData();
    actions.planAttention.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.click(button("Dodaj 2 bloki"));
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
    await waitFor(() => expect(button("Dodaj 2 bloki")).toBeEnabled());
    newData("2026-11-17T16:00:00+00:00");
    expect(button("Zaplanuj w Kalendarzu")).toBeInTheDocument();
  });

  it("\"Anuluj\" returns to the button, and a calendar read error shows no slots", async () => {
    const user = userEvent.setup();
    show();
    await openAttention(user);
    await user.click(button("Zaplanuj w Kalendarzu"));
    await user.click(await screen.findByRole("button", { name: "Anuluj" }));
    actions.loadProjectBusy.mockResolvedValueOnce({ ok: false });
    await user.click(button("Zaplanuj w Kalendarzu"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(button("Zaplanuj w Kalendarzu")).toBeInTheDocument();
    expect(actions.planAttention).not.toHaveBeenCalled();
  });

  it("tasks with blocks, a due date that has passed and no free slots give nothing to add", async () => {
    const user = userEvent.setup();
    const block = (date: string) => ({ blockId: date, rowId: date, date, startMin: 600, endMin: 720, own: true });
    const atRisk = { start: "2026-10-01", resumedOn: null };
    show({
      projects: [
        makeProject({ id: "a", title: "Zaplanowany", ...atRisk, due: "2026-11-20", tasks: [makeTask({ id: "1", block: block("2026-11-18") }), makeTask({ id: "2", block: block("2026-11-19") })] }),
        makeProject({ id: "b", title: "Spóźniony", ...atRisk, due: "2026-11-10", tasks: [makeTask()] }),
        makeProject({ id: "c", title: "Zajęty", ...atRisk, due: "2026-11-18", tasks: [makeTask()] }),
      ],
    });
    const attention = await openAttention(user);
    expect(attention.getByText("2 bloki w Kalendarzu · 18.11 i 19.11")).toBeInTheDocument();
    expect(attention.getByText(/termin minął/)).toBeInTheDocument();

    actions.loadProjectBusy.mockResolvedValueOnce({ ok: true, busy: [{ day: "2026-11-18", startMin: 0, endMin: 1440, title: "Wyjazd" }] });
    await user.click(button("Zaplanuj w Kalendarzu"));
    expect(await attention.findByText(/nie ma już wolnych 2 h/)).toBeInTheDocument();
    expect(attention.queryByRole("button", { name: /Zaplanuj|Dodaj/ })).not.toBeInTheDocument();
  });
});

describe("Empty and incomplete data", () => {
  it("an empty account shows texts and the add button", async () => {
    const user = userEvent.setup();
    show({ projects: [] });
    expect(card(/^:: 02/).getByText("Nie masz projektów w toku.")).toBeInTheDocument();
    expect(card(/^:: 02/).getByRole("button", { name: "Dodaj projekt" })).toBeInTheDocument();
    expect(screen.getByText("Brak projektów na osi")).toBeInTheDocument();
    // Empty blocks are disabled buttons that say why
    expect(screen.getByRole("button", { name: /^Wymaga uwagi/ })).toHaveAttribute("title", expect.stringMatching(/^Wszystko idzie na czas/));
    expect(screen.getByRole("button", { name: /^Terminy/ })).toHaveAttribute("title", "Brak terminów w projektach w toku.");
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
    await board(user);
    expect(screen.getAllByText("Przeciągnij tutaj")).toHaveLength(4);
  });

  it("a project without dates, milestones and tasks is on the timeline described as \"bez dat\"", () => {
    show({ projects: [makeProject({ title: "Pomysł", status: "plan" })] });
    expect(card(/Oś czasu/).getByText("bez dat · dodaj start i termin")).toBeInTheDocument();
    expect(card(/Oś czasu/).getByText(/ · bez dat: Pomysł$/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
  });
});
