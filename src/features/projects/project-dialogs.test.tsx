import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, projectActions, areaActions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  projectActions: { addProject: vi.fn(), changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
  areaActions: { saveArea: vi.fn(), deleteArea: vi.fn(), undoDeleteArea: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => projectActions);
vi.mock("./area-actions", () => areaActions);

import { AddProjectDialog } from "./add-project-dialog";
import { AreasDialog } from "./areas-dialog";
import { EditProjectDialog } from "./edit-project-dialog";
import type { Project, ProjectsData } from "./model";
import { PortfolioView } from "./portfolio-view";
import { PROJECTS, projectsData, makeProject, makeTasks, makeTask, BUSY } from "./test-data";

const UNDO = { id: "u" };
const V3 = PROJECTS[0];
beforeEach(() => {
  vi.resetAllMocks();
  projectActions.addProject.mockResolvedValue({ ok: true, id: "new", undo: UNDO });
  projectActions.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" });
  projectActions.undoProject.mockResolvedValue({ ok: true });
  projectActions.loadProjectBusy.mockResolvedValue({ ok: true, busy: BUSY });
  areaActions.saveArea.mockResolvedValue({ ok: true, id: "vol" });
  areaActions.deleteArea.mockResolvedValue({ ok: true, undo: UNDO });
  areaActions.undoDeleteArea.mockResolvedValue({ ok: true });
});

const dialog = (name: string | RegExp) => within(screen.getByRole("dialog", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const alerts = () => screen.queryAllByRole("alert").map((e) => e.textContent);
const toastTexts = () => toast.mock.calls.map((c) => c[0]);
const dayButton = (day: string) => screen.getByRole("button", { name: day });
type User = ReturnType<typeof userEvent.setup>;
async function data(user: User, name: string, day: RegExp) {
  await user.click(button(new RegExp(`^${name}: `)));
  await user.click(dialog("Wybierz datę").getByRole("button", { name: day }));
}

describe("Add project", () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const show = (o: Partial<ProjectsData> = {}, areaId: string | null = null) => render(<AddProjectDialog data={projectsData(o)} areaId={areaId} onClose={onClose} onSaved={onSaved} />);
  const next = (user: User) => user.click(button("Dalej"));
  const save = (user: User) => user.click(button("Dodaj projekt"));
  // Through the name to the step with the time plan
  async function toPlan(user: User, name = "Sieci") {
    await user.type(field("Nazwa projektu"), name);
    await next(user);
    await next(user);
  }

  it("each step says what to fix before it lets on, and nothing is saved", async () => {
    const user = userEvent.setup();
    show();
    await next(user);
    expect(alerts()).toEqual(["Podaj nazwę projektu."]);
    expect(field("Nazwa projektu")).toHaveFocus();

    await user.type(field("Nazwa projektu"), "Sieci");
    await next(user);
    expect(screen.getByRole("heading", { name: "Od kiedy do kiedy?" })).toBeInTheDocument();
    await data(user, "Termin projektu", /20 listopada/);
    await data(user, "Start projektu", /24 listopada/);
    await data(user, "Kamień 1 — data", /19 listopada/);
    await next(user);
    expect(alerts()).toEqual(["Termin nie może być przed startem.", "Każdy kamień z datą potrzebuje nazwy."]);

    await user.type(field("Kamień 1 — nazwa"), "Topologia");
    await data(user, "Termin projektu", /30 listopada/);
    await next(user);
    expect(alerts()).toEqual(["Kamienie muszą mieścić się między startem a terminem."]);
    await data(user, "Kamień 1 — data", /25 listopada/);
    await next(user);

    expect(screen.getByRole("heading", { name: "Ile czasu w tygodniu?" })).toBeInTheDocument();
    await user.type(field("Repozytorium"), "sieci lab");
    await user.click(screen.getByRole("switch"));
    await user.clear(field("Godzina bloków"));
    await user.type(field("Godzina bloków"), "23:45");
    await save(user);
    expect(alerts()).toEqual(["Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.", "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji."]);
    expect(field("Godzina bloków")).toHaveFocus();
    for (const d of ["wtorek", "piątek"]) await user.click(dayButton(d));
    expect(alerts()).toEqual(["Wybierz przynajmniej jeden dzień.", "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.", "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji."]);
    expect(projectActions.addProject).not.toHaveBeenCalled();
  }, 15_000);

  it("saves a project with milestones and a series, and undo deletes it", async () => {
    const user = userEvent.setup();
    show({}, "Studia");
    await user.type(field("Nazwa projektu"), " Sieci ");
    await user.click(screen.getByRole("radio", { name: "W toku" }));
    await next(user);
    await data(user, "Termin projektu", /30 listopada/);
    await user.type(field("Kamień 1 — nazwa"), "Topologia");
    await data(user, "Kamień 1 — data", /20 listopada/);
    await user.click(button("Dodaj kamień"));
    expect(field("Kamień 2 — nazwa")).toHaveFocus();
    await user.type(field("Kamień 2 — nazwa"), "Raport");
    await data(user, "Kamień 2 — data", /30 listopada/);
    // An empty row does no harm
    await user.click(button("Dodaj kamień"));
    await next(user);
    expect(button("Zmień: 17.11–30.11")).toBeInTheDocument();
    await user.click(screen.getByRole("switch"));
    expect(await screen.findByText("Co tydzień od 17.11 do 30.11 · termin wolny")).toBeInTheDocument();
    await save(user);

    expect(projectActions.addProject).toHaveBeenCalledExactlyOnceWith({
      title: "Sieci",
      areaId: "Studia",
      status: "wip",
      start: "2026-11-17",
      due: "2026-11-30",
      repo: "",
      description: "",
      planHours: 3,
      series: { days: [2, 5], startMin: 1200 },
      milestones: [
        { id: null, name: "Topologia", from: "2026-11-17", to: "2026-11-20" },
        { id: null, name: "Raport", from: "2026-11-21", to: "2026-11-30" },
      ],
    });
    expect(toastTexts()).toEqual(["Dodano „Sieci” · 2 kamienie · bloki: wt i pt, 20:00"]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ areaId: "Studia", status: "wip" }));
    expect(onClose).toHaveBeenCalled();
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(projectActions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  }, 15_000);

  it("a project without dates and milestones is saved too, Enter goes on, and no room for blocks shows in the message", async () => {
    const user = userEvent.setup();
    projectActions.addProject.mockResolvedValue({ ok: true, id: "new", undo: UNDO, notice: "due-passed" });
    show();
    await user.type(field("Nazwa projektu"), "Pomysł{Enter}");
    await user.click(button("Wyczyść start"));
    await next(user);
    await user.click(screen.getByRole("switch"));
    await user.type(field("Repozytorium"), "{Enter}");
    expect(projectActions.addProject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ start: null, due: null, milestones: [], status: "plan" }));
    expect(toastTexts()).toEqual(["Dodano „Pomysł” · do terminu nie ma już miejsca na stałe bloki"]);
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
  });

  it("an untouched suggestion follows the plan, after a day is picked only the length changes", async () => {
    const user = userEvent.setup();
    show();
    await toPlan(user);
    await user.click(screen.getByRole("switch"));
    expect(await screen.findByText("Wt i pt, 20:00–21:30 · 2 × 1 h 30 min = 3 h")).toBeInTheDocument();
    await user.click(button("Więcej godzin w tygodniu"));
    await user.click(button("Więcej godzin w tygodniu"));
    expect(screen.getByText(/^Śr, czw i pt, 20:00–21:45/)).toBeInTheDocument();

    await user.click(dayButton("czwartek"));
    await user.click(button("Mniej godzin w tygodniu"));
    expect(screen.getByText("Śr i pt, 20:00–22:00 · 2 × 2 h = 4 h")).toBeInTheDocument();
    await user.click(button("Więcej godzin w tygodniu"));
    await user.click(button("Więcej godzin w tygodniu"));
    expect(screen.getByText("Śr i pt, 20:00–23:00 · 2 × 3 h = 6 h")).toBeInTheDocument();
  });

  it("a late answer from the calendar does not change the picked days, and an error does not claim the time is free", async () => {
    const user = userEvent.setup();
    let respond!: (result: unknown) => void;
    projectActions.loadProjectBusy.mockReturnValueOnce(new Promise((r) => (respond = r)));
    const { unmount } = show();
    await toPlan(user);
    await user.click(screen.getByRole("switch"));
    await user.click(dayButton("środa"));
    const before = screen.getByText(/, 19:00–20:00 · 3 × 1 h/).textContent;
    await act(async () => respond({ ok: true, busy: BUSY }));
    expect(screen.getByText(before!)).toBeInTheDocument();
    expect(screen.getByText(/19:00 zajmuje „Bazy danych — projekt”/)).toBeInTheDocument();
    unmount();

    projectActions.loadProjectBusy.mockResolvedValueOnce({ ok: false });
    show();
    await toPlan(user);
    await user.click(screen.getByRole("switch"));
    expect(screen.getByText("Co tydzień od startu projektu")).toBeInTheDocument();
    expect(screen.queryByText(/zajmuje|termin wolny/)).not.toBeInTheDocument();
  });

  it("takes the area from the filter, otherwise from the last added project", () => {
    const { unmount } = show({ lastAreaId: "Klient" }, "Studia");
    expect(screen.getByRole("radio", { name: "Studia" })).toBeChecked();
    unmount();
    const second = show({ lastAreaId: "Klient" });
    expect(screen.getByRole("radio", { name: "Klient" })).toBeChecked();
    second.unmount();
    show({ lastAreaId: null });
    expect(screen.getByRole("radio", { name: "Własne" })).toBeChecked();
  });

  it("\"+ Nowy\" adds an area and selects it; Enter and Escape in its field do not touch the project", async () => {
    const user = userEvent.setup();
    show();
    await user.type(field("Nazwa projektu"), "Sieci");
    await user.click(button("+ Nowy"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Nowy obszar" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(button("+ Nowy"));
    await user.type(field("Nowy obszar"), "wszystkie{Enter}");
    expect(alerts()).toEqual(["Taki obszar już jest."]);
    await user.clear(field("Nowy obszar"));
    await user.type(field("Nowy obszar"), "Wolontariat{Enter}");
    expect(await screen.findByRole("radio", { name: "Wolontariat" })).toBeChecked();
    expect(areaActions.saveArea).toHaveBeenCalledExactlyOnceWith({ id: null, name: "Wolontariat" });
    expect(screen.getByRole("heading", { name: "Co to za projekt?" })).toBeInTheDocument();

    await next(user);
    await next(user);
    await save(user);
    expect(projectActions.addProject).toHaveBeenCalledWith(expect.objectContaining({ areaId: "vol" }));
  });

  it("an unsaved new area and a milestone without a date hold the step, the focus goes to them", async () => {
    const user = userEvent.setup();
    show();
    await user.type(field("Nazwa projektu"), "Sieci");
    await user.click(button("+ Nowy"));
    await user.type(field("Nowy obszar"), "Wolontariat");
    await next(user);
    expect(field("Nowy obszar")).toHaveFocus();
    await user.keyboard("{Escape}");
    await next(user);
    await user.type(field("Kamień 1 — nazwa"), "Topologia");
    await next(user);
    expect(button(/^Kamień 1 — data: /)).toHaveFocus();
    expect(projectActions.addProject).not.toHaveBeenCalled();
  });

  it("an empty new-area field closes with step 1, \"Anuluj\" then closes the dialog, and going back focuses the name", async () => {
    const user = userEvent.setup();
    show();
    await user.type(field("Nazwa projektu"), "Sieci");
    await user.click(button("+ Nowy"));
    await next(user);
    await user.click(button("← Wstecz"));
    expect(field("Nazwa projektu")).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: "Nowy obszar" })).not.toBeInTheDocument();
    await next(user);
    await user.click(button("Anuluj"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("two quick clicks are one project, and a server error leaves the dialog open", async () => {
    const user = userEvent.setup();
    projectActions.addProject.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    show();
    await toPlan(user);
    const add = button("Dodaj projekt");
    await act(async () => {
      add.click();
      add.click();
    });
    expect(projectActions.addProject).toHaveBeenCalledTimes(1);
    expect(alerts()).toEqual(["Nie udało się zapisać."]);
    expect(button("Zmień: Sieci")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Edit project", () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const show = (p: Project = V3) => render(<EditProjectDialog project={p} data={projectsData({ projects: [p] })} onClose={onClose} onSaved={onSaved} />);
  const save = (user: User) => user.click(button("Zapisz projekt"));
  const sentValues = () => projectActions.changeProject.mock.lastCall![1].values;

  it("a due date earlier than a milestone and an old repo do not block a change of the description alone", async () => {
    const user = userEvent.setup();
    const p = makeProject({
      id: "a",
      title: "Stary",
      start: "2026-10-01",
      due: "2026-11-10",
      repo: "moje stare repo",
      milestones: [{ id: "m", name: "Całość", from: "2026-10-01", to: "2026-11-30" }],
    });
    show(p);
    await user.type(field("Opis projektu"), "Nowy opis");
    await save(user);
    expect(projectActions.changeProject).toHaveBeenCalledExactlyOnceWith(
      "a",
      {
        kind: "edit",
        values: {
          title: "Stary", areaId: "Własne", status: "wip", start: "2026-10-01", due: "2026-11-10", repo: "moje stare repo", description: "Nowy opis", planHours: 3, series: null,
          milestones: [{ id: "m", name: "Całość", from: "2026-10-01", to: "2026-11-30" }],
        },
      },
      p.updatedAt,
      0,
    );
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("after the save states the condition and forecast, and undo returns the project", async () => {
    const user = userEvent.setup();
    show();
    await data(user, "Termin projektu", /\b2 grudnia/);
    await save(user);
    expect(sentValues().due).toBe("2026-12-02");
    expect(toastTexts()).toEqual(["Zapisano projekt · Na czas · prognoza 28.11 · termin 02.12"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(projectActions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("milestone validation gives the number, and a milestone with tasks cannot be deleted", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("Usuń kamień 1"));
    expect(alerts()).toEqual(["Kamień „Makiety Data Design” ma 8 zadań. Przenieś je do innego kamienia, zanim go usuniesz."]);

    await user.clear(field("Nazwa projektu"));
    await user.click(button("Dodaj kamień"));
    expect(field("Nazwa kamienia 4")).toHaveFocus();
    await save(user);
    expect(alerts()).toEqual(["Wpisz nazwę projektu.", "Kamień 4: wpisz nazwę."]);
    await user.type(field("Nazwa kamienia 4"), "Po wydaniu");
    await data(user, "Koniec kamienia 4", /15 grudnia/);
    expect(alerts()).toEqual(["Wpisz nazwę projektu.", "Kamień 4: „do” jest przed „od”."]);
    expect(projectActions.changeProject).not.toHaveBeenCalled();
    await user.click(button("Usuń kamień 4"));
    expect(alerts()).toEqual(["Wpisz nazwę projektu."]);
  });

  it("finishing asks about open tasks and blocks; \"Anuluj\" returns to the entered data, the choice goes into the save", async () => {
    const user = userEvent.setup();
    show();
    await user.type(field("Opis projektu"), " Koniec.");
    await user.click(screen.getByRole("radio", { name: "Zrobiony" }));
    await save(user);
    const question = dialog("Zakończyć „rhytm v3”?");
    expect(question.getByText("Zostało 10 otwartych zadań z 24.")).toBeInTheDocument();
    expect(question.getByText("Znikną 2 przyszłe bloki z projektu. Minione i trwające zostają.")).toBeInTheDocument();
    expect(projectActions.changeProject).not.toHaveBeenCalled();

    await user.click(question.getByRole("button", { name: "Anuluj" }));
    // A finished project has no series
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(field("Opis projektu")).toHaveValue(`${V3.description} Koniec.`);
    expect(onClose).not.toHaveBeenCalled();

    await save(user);
    const again = dialog("Zakończyć „rhytm v3”?");
    await user.click(again.getByRole("radio", { name: /Oznacz wszystkie jako zrobione/ }));
    await user.click(again.getByRole("radio", { name: /^Usuń/ }));
    await user.click(again.getByRole("button", { name: "Zakończ projekt" }));
    expect(projectActions.changeProject).toHaveBeenCalledExactlyOnceWith(
      "v3",
      { kind: "edit", values: expect.objectContaining({ status: "done", description: `${V3.description} Koniec.` }), leave: { closeOpen: true, removeCalendar: true } },
      V3.updatedAt,
      0,
    );
    expect(toastTexts()).toEqual(["Zakończono „rhytm v3” · 24/24 · usunięto 3 bloki"]);
  });

  it("shows the series from the calendar, and tasks about to be lost need consent", async () => {
    const user = userEvent.setup();
    const p = makeProject({
      id: "a",
      title: "Sieci",
      due: "2026-12-20",
      planHours: 4,
      plan: { days: [1, 3], startMin: 1140 },
      series: { blockId: "s", days: [2, 4], startMin: 1080, durationMin: 120, until: "2026-12-20", ended: false, firstDay: "2026-11-03" },
    });
    projectActions.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 2 });
    show(p);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(projectActions.loadProjectBusy).toHaveBeenCalledExactlyOnceWith("a");
    expect(await screen.findByText(/^Wt i czw, 18:00–20:00/)).toBeInTheDocument();
    // The saved days stay, only the length changes
    await user.click(button("Mniej godzin w tygodniu"));
    expect(screen.getByText(/^Wt i czw, 18:00–19:30/)).toBeInTheDocument();
    await user.click(dayButton("czwartek"));
    await save(user);

    const consent = within(await screen.findByRole("alertdialog"));
    expect(consent.getByText(/2 zadania wpisane do tych bloków znikną/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(consent.getByRole("button", { name: "Wróć" }));
    expect(dayButton("czwartek")).toHaveAttribute("aria-pressed", "false");
    expect(onClose).not.toHaveBeenCalled();

    projectActions.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 2 });
    await save(user);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Zmień mimo to" }));
    expect(projectActions.changeProject).toHaveBeenCalledTimes(3);
    expect(projectActions.changeProject).toHaveBeenLastCalledWith("a", { kind: "edit", values: expect.objectContaining({ series: { days: [2], startMin: 1080 }, planHours: 3 }) }, p.updatedAt, 2);
    expect(onClose).toHaveBeenCalled();
  });

  it("a series deleted in the calendar is a switch turned off, and a project on hold shows the remembered plan", async () => {
    const user = userEvent.setup();
    const plan = { days: [1, 3], startMin: 1140 };
    const { unmount } = show(makeProject({ id: "a", plan }));
    expect(screen.getByRole("switch")).not.toBeChecked();
    await save(user);
    expect(sentValues().series).toBeNull();
    unmount();

    show(makeProject({ id: "b", status: "hold", plan }));
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByText(/^Pn i śr, 19:00/)).toBeInTheDocument();
    await save(user);
    expect(sentValues().series).toEqual(plan);
  });

  it("a block shortened in the calendar has its own length in the description, and after a change of days the length from the plan", async () => {
    const user = userEvent.setup();
    const s = { days: [2, 4], startMin: 1080 };
    projectActions.loadProjectBusy.mockResolvedValue({ ok: true, busy: [{ day: "2026-11-17", startMin: 1140, endMin: 1200, title: "Bieg" }] });
    const p = makeProject({ id: "a", due: "2026-12-20", planHours: 4, plan: s, series: { ...s, blockId: "s", durationMin: 60, until: "2026-12-20", ended: false, firstDay: "2026-11-03" } });
    const { unmount } = show(p);
    expect(await screen.findByText(/termin wolny/)).toBeInTheDocument();
    expect(screen.getByText("Wt i czw, 18:00–19:00 · 2 × 1 h = 2 h z 4 h planu")).toBeInTheDocument();
    expect(screen.queryByText(/zajmuje/)).not.toBeInTheDocument();
    await user.click(dayButton("czwartek"));
    expect(screen.getByText("Wt, 18:00–22:00 · 1 × 4 h = 4 h")).toBeInTheDocument();
    expect(screen.getByText(/zajmuje „Bieg”/)).toBeInTheDocument();
    await user.click(dayButton("czwartek"));
    expect(screen.getByText(/^Wt i czw, 18:00–19:00/)).toBeInTheDocument();
    unmount();

    show(makeProject({ id: "b", planHours: 4, plan: { days: [2], startMin: 1380 }, series: { days: [2], startMin: 1380, blockId: "s", durationMin: 30, until: null, ended: false, firstDay: "2026-11-03" } }));
    expect(screen.getByText(/^Wt, 23:00–23:30/)).toBeInTheDocument();
  });

  it("finishing does not send the series, even with an incomplete time", async () => {
    const user = userEvent.setup();
    show(makeProject({ id: "a", plan: { days: [2], startMin: 1140 }, series: { days: [2], startMin: 1140, blockId: "s", durationMin: 180, until: null, ended: false, firstDay: "2026-11-03" } }));
    await user.clear(field("Godzina bloków"));
    await user.click(screen.getByRole("radio", { name: "Zrobiony" }));
    await save(user);
    expect(sentValues()).toMatchObject({ status: "done", series: null });
  });

  it("asks about the tasks again when another one was added in the meantime", async () => {
    const user = userEvent.setup();
    projectActions.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 1 }).mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 3 });
    show(makeProject({ id: "a" }));
    await save(user);
    await user.click(await screen.findByRole("button", { name: "Zmień mimo to" }));
    expect(await screen.findByText(/3 zadania wpisane/)).toBeInTheDocument();
    await user.click(button("Zmień mimo to"));
    expect(projectActions.changeProject.mock.calls.map((c) => c[3])).toEqual([0, 1, 3]);
  });

  it("a bad date gets the focus, and a past due date can be picked again after \"Wyczyść\"", async () => {
    const user = userEvent.setup();
    show(makeProject({ id: "a", start: "2026-11-01", due: "2026-11-10", milestones: [{ id: "m", name: "Całość", from: "2026-11-01", to: "2026-11-20" }] }));
    await user.click(button("Wyczyść termin"));
    await user.click(button(/^Termin projektu: /));
    for (const d of [/\b9 listopada/, /\b11 listopada/, /16 listopada/]) expect(dialog("Wybierz datę").getByRole("button", { name: d })).toBeDisabled();
    await user.click(dialog("Wybierz datę").getByRole("button", { name: /\b10 listopada/ }));
    await data(user, "Koniec kamienia 1", /15 listopada/);
    await data(user, "Początek kamienia 1", /16 listopada/);
    await save(user);
    expect(button(/^Koniec kamienia 1: /)).toHaveFocus();

    await data(user, "Start projektu", /12 listopada/);
    await save(user);
    expect(alerts()).toContain("Termin nie może być przed startem.");
    expect(button(/^Termin projektu: /)).toHaveFocus();
    expect(projectActions.changeProject).not.toHaveBeenCalled();
  });

  it("an unsaved new area holds the project save", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("+ Nowy"));
    await user.type(field("Nowy obszar"), "Wolontariat");
    await save(user);
    expect(projectActions.changeProject).not.toHaveBeenCalled();
    expect(field("Nowy obszar")).toHaveFocus();
    await user.clear(field("Nowy obszar"));
    await save(user);
    expect(projectActions.changeProject).toHaveBeenCalledTimes(1);
  });

  it("a series time changed in the calendar to a late one does not block saving other fields", async () => {
    const user = userEvent.setup();
    const s = { days: [2], startMin: 1380 };
    show(makeProject({ id: "a", plan: s, series: { ...s, blockId: "s", durationMin: 30, until: null, ended: false, firstDay: "2026-11-03" } }));
    await user.type(field("Opis projektu"), "x");
    await save(user);
    expect(sentValues().series).toEqual(s);
  });
});

describe("Areas", () => {
  const show = (o: Partial<ProjectsData> = {}) => render(<AreasDialog data={projectsData(o)} onClose={vi.fn()} />);

  it("an empty area disappears without a question, and undo returns it", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("Usuń obszar: Praca"));
    expect(areaActions.deleteArea).toHaveBeenCalledExactlyOnceWith("Praca", null);
    expect(toastTexts()).toEqual(["Usunięto obszar „Praca”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(areaActions.undoDeleteArea).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("an area with projects asks where to move them", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("Usuń obszar: Klient"));
    const question = dialog("Usunąć „Klient”?");
    expect(question.getByText("Ma 1 projekt. Wybierz, dokąd go przenieść.")).toBeInTheDocument();
    expect(question.getByRole("radio", { name: "Własne" })).toBeChecked();
    await user.click(question.getByRole("button", { name: "Wróć" }));
    expect(areaActions.deleteArea).not.toHaveBeenCalled();

    await user.click(button("Usuń obszar: Własne"));
    expect(screen.getByRole("radio", { name: "Studia" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Praca" }));
    await user.click(button("Przenieś i usuń"));
    expect(areaActions.deleteArea).toHaveBeenCalledExactlyOnceWith("Własne", "Praca");
    expect(toastTexts()).toEqual(["Usunięto obszar „Własne” · 6 projektów w „Praca”"]);
    expect(screen.getByRole("dialog", { name: "Obszary" })).toBeInTheDocument();
  });

  it("a rename has an undo, a taken name does not pass, and the last area cannot be deleted", async () => {
    const user = userEvent.setup();
    const { unmount } = show();
    areaActions.saveArea.mockResolvedValue({ ok: true, id: "Klient", before: { id: "Klient", name: "Klient" } });
    await user.click(button("Edytuj obszar: Klient"));
    await user.clear(field("Nazwa obszaru"));
    await user.type(field("Nazwa obszaru"), "PRACA{Enter}");
    expect(alerts()).toEqual(["Taki obszar już jest."]);
    await user.clear(field("Nazwa obszaru"));
    await user.type(field("Nazwa obszaru"), "Zlecenia{Enter}");
    expect(toastTexts()).toEqual(["Zapisano obszar „Zlecenia”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(areaActions.saveArea).toHaveBeenLastCalledWith({ id: "Klient", name: "Klient" });
    unmount();

    show({ areas: [{ id: "Własne", name: "Własne" }] });
    expect(screen.queryByRole("button", { name: /^Usuń obszar/ })).not.toBeInTheDocument();
  });
});

describe("The question when leaving in the portfolio", () => {
  const show = (projects = PROJECTS) => render(<PortfolioView data={projectsData({ projects })} />);
  const board = (user: User) => user.click(screen.getByRole("radio", { name: "Tablica" }));
  const onBoard = (column: string, title: string) => within(screen.getByRole("region", { name: column })).queryByRole("article", { name: title });
  function drag(title: string, column: string) {
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(screen.getByRole("article", { name: title }), { dataTransfer });
    fireEvent.dragOver(screen.getByRole("region", { name: column }), { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: column }), { dataTransfer });
  }
  async function fromMenu(user: User, title: string, item: string) {
    await user.click(button(`Akcje: ${title}`));
    await user.click(screen.getByRole("menuitem", { name: item }));
  }

  it("\"Anuluj\" after dragging leaves the card in place and saves nothing", async () => {
    const user = userEvent.setup();
    show();
    await board(user);
    drag("rhytm v3", "Wstrzymane");
    const question = dialog("Wstrzymać „rhytm v3”?");
    expect(question.queryByText("Otwarte zadania")).not.toBeInTheDocument();
    await user.click(question.getByRole("button", { name: "Anuluj" }));
    expect(onBoard("W toku", "rhytm v3")).toBeInTheDocument();
    expect(projectActions.changeProject).not.toHaveBeenCalled();
  });

  it("finishing with \"Oznacz wszystkie\" sends the choice and shows full progress at once", async () => {
    const user = userEvent.setup();
    let respond!: (result: unknown) => void;
    projectActions.changeProject.mockReturnValueOnce(new Promise((r) => (respond = r)));
    show([makeProject({ id: "a", title: "Sieci", tasks: [makeTask({ id: "1", doneOn: "2026-11-10" }), ...makeTasks(2)] })]);
    await board(user);
    drag("Sieci", "Zrobione");
    await user.click(screen.getByRole("radio", { name: /Oznacz wszystkie jako zrobione/ }));
    await user.click(button("Zakończ projekt"));
    expect(within(onBoard("Zrobione", "Sieci")!).getByText("3/3")).toBeInTheDocument();
    await waitFor(() => expect(projectActions.changeProject).toHaveBeenCalledExactlyOnceWith("a", { kind: "status", to: "done", leave: { closeOpen: true, removeCalendar: false } }, expect.any(String)));
    await act(async () => respond({ ok: true, undo: UNDO }));
    expect(toastTexts()).toEqual(["Zakończono „Sieci” · 3/3"]);
  });

  it("a project without open tasks and calendar blocks finishes right away", async () => {
    const user = userEvent.setup();
    show([makeProject({ id: "a", title: "Sieci", tasks: [makeTask({ doneOn: "2026-11-10" })] })]);
    await fromMenu(user, "Sieci", "Zakończ projekt");
    await waitFor(() => expect(toastTexts()).toEqual(["Zakończono „Sieci” · 1/1"]));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("deleting asks only about calendar blocks", async () => {
    const user = userEvent.setup();
    show();
    await fromMenu(user, "Strona Fanaberia", "Usuń projekt");
    const question = dialog("Usunąć „Strona Fanaberia”?");
    expect(question.getByText("2 bloki dodane w Kalendarzu")).toBeInTheDocument();
    expect(question.getByText("Zostaną w Kalendarzu jako „Bez projektu”.")).toBeInTheDocument();
    await user.click(question.getByRole("radio", { name: /^Usuń/ }));
    await user.click(question.getByRole("button", { name: "Usuń projekt" }));
    await waitFor(() => expect(toastTexts()).toEqual(["Usunięto „Strona Fanaberia” · usunięto 2 bloki"]));
    expect(projectActions.changeProject).toHaveBeenCalledWith("fb", { kind: "delete", leave: { closeOpen: false, removeCalendar: true } }, expect.any(String));
  });

  it("an added project is visible: the screen goes to its tab and clears the filter of another area", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("radio", { name: /^Studia/ }));
    await user.type(field("Szukaj projektu"), "baz");
    await user.click(button("Dodaj projekt"));
    const newDialog = dialog("Co to za projekt?");
    expect(newDialog.getByRole("radio", { name: "Studia" })).toBeChecked();
    await user.type(newDialog.getByRole("textbox", { name: "Nazwa projektu" }), "Sieci");
    await user.click(newDialog.getByRole("radio", { name: "Klient" }));
    await user.click(button("Dalej"));
    await user.click(button("Dalej"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Dodaj projekt" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: /Planowane/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("radio", { name: /^Wszystkie/ })).toBeChecked();
    expect(field("Szukaj projektu")).toHaveValue("");
  });
});
