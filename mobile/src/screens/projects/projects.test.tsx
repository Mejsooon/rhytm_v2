import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { ProjectsData } from "@/features/projects/model";

import { ToastProvider } from "~/components/toast";

import { AllProjectsScreen } from "./all";
import { AxisScreen } from "./axis";
import { ProjectsScreen } from "./index";
import { ProjectScreen } from "./project";
import { ProjectsProvider } from "./provider";
import { NOW, projects } from "./sample-projects";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
const mockBack = jest.fn();
let mockData: ProjectsData;
let mockParams: object = {};
let mockPath = "/moduly/projekty";
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo, back: mockBack, canGoBack: () => true }), usePathname: () => mockPath, useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: (name: string) => ({ data: name === "projects" ? mockData : { weeks: [], log: [], logCount: 7 }, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
async function show(body: React.ReactNode, params: object = {}) {
  mockParams = params;
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <ProjectsProvider>{body}</ProjectsProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
type Role = "button" | "radio" | "checkbox" | "switch";
const last = async (role: Role, name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const [v3, drones] = projects.projects;
const page = (id: string) => {
  mockPath = `/moduly/projekty/projekt/${id}`;
  return show(<ProjectScreen />, { id });
};

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = projects;
  mockPath = "/moduly/projekty";
  answers = { projectBusy: saved({ busy: [] }) };
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new", undo: { id: "undo" } }));
});

it("plans blocks for a project at risk and takes them back", async () => {
  await show(<ProjectsScreen />);
  await press(/^Zaplanuj 2 bloki/);
  await press("Dodaj 2 bloki");
  expect(calls("planAttention")).toEqual([["dr", [{ date: "2026-11-18", startMin: 1020 }, { date: "2026-11-19", startMin: 1020 }]]]);
  await press("Cofnij");
  expect(calls("undoProject")).toEqual([[{ id: "undo" }]]);
});

it("checks a task on the list of due dates and takes it back", async () => {
  await show(<ProjectsScreen />);
  await press("Odhacz: Raport końcowy", "checkbox");
  expect(calls("setProjectTaskStatus")).toEqual([["dr-5", "done"]]);
  expect(await screen.findByText(/^Zrobione: Raport końcowy/)).toBeTruthy();
  await press("Cofnij");
  expect(calls("undoProject")).toHaveLength(1);
});

it("starts with a project when there is none", async () => {
  mockData = { ...projects, projects: [] };
  await show(<ProjectsScreen />);
  await press("Dodaj projekt");
  await fireEvent.changeText(screen.getByLabelText("Nazwa projektu"), "Sklep");
  await press("Zaczynam teraz", "radio");
  await press(/Stałe godziny/, "switch");
  await press("Dodaj projekt");
  const [input] = calls("addProject")[0];
  expect(input).toMatchObject({ title: "Sklep", status: "wip", areaId: "Własne", planHours: 3, start: "2026-11-17", due: null });
  expect(input.series.days).toHaveLength(2);
});

it("goes back from a milestone and from a new area to the project being typed", async () => {
  answers.saveArea = saved({ id: "home" });
  await show(<AllProjectsScreen />);
  await press("Dodaj projekt");
  await fireEvent.changeText(screen.getByLabelText("Nazwa projektu"), "Remont");
  await press("Dodaj kamień");
  await fireEvent.changeText(screen.getByLabelText("Nazwa kamienia"), "Kuchnia");
  await press(/28\.11/);
  await press("Dodaj kamień");
  expect(screen.getByLabelText("Nazwa projektu").props.value).toBe("Remont");
  expect(screen.getByText("Kuchnia")).toBeTruthy();
  await press("Nowy obszar");
  await fireEvent.changeText(screen.getByLabelText("Nazwa obszaru"), "Dom");
  await press("Dodaj obszar");
  expect(calls("saveArea")).toEqual([[{ id: null, name: "Dom" }]]);
  await press("Dodaj projekt");
  expect(calls("addProject")[0][0]).toMatchObject({ title: "Remont", areaId: "home", milestones: [{ id: null, name: "Kuchnia", from: "2026-11-17", to: "2026-11-28" }] });
});

it("shows the limit of the plan and goes back to the form", async () => {
  answers.addProject = { ok: true, result: { ok: false, message: "Limit", limit: "projects" } };
  await show(<AllProjectsScreen />);
  await press("Dodaj projekt");
  await fireEvent.changeText(screen.getByLabelText("Nazwa projektu"), "Remont");
  await press("Dodaj projekt");
  expect(screen.getByText("Tyle mieści plan Free.")).toBeTruthy();
  await press("Wróć");
  expect(screen.getByLabelText("Nazwa projektu").props.value).toBe("Remont");
});

it("adds a task with a new block", async () => {
  await page("v3");
  await press("Dodaj zadanie");
  await fireEvent.changeText(screen.getByLabelText("Co jest do zrobienia?"), "Opis w sklepie");
  await press("Nowy blok", "radio");
  await press("Wybierz ten blok");
  expect(await last("radio", "Nowy: jutro, 18:00")).toBeTruthy();
  await press("Dodaj zadanie");
  expect(calls("saveProjectTask")[0][0]).toMatchObject({ id: null, projectId: "v3", task: { title: "Opis w sklepie", milestoneId: "m1" }, place: { kind: "new", slot: { date: "2026-11-18", startMin: 1080, endMin: 1200 } } });
});

it("moves a task to another block and takes it back", async () => {
  answers.saveProjectTask = saved({ id: "t7", undo: { project: null, blockTasks: { moved: [] } } });
  await page("v3");
  await press(/^Zmień zadanie: ważne, Projekty/);
  await press("Pt. 20.11, 09:00", "radio");
  await press("Zapisz zmiany");
  expect(calls("saveProjectTask")[0][0]).toMatchObject({ id: "t7", place: { kind: "pin", blockId: "b2", date: "2026-11-20" } });
  await press("Cofnij");
  expect(calls("undoProjectTask")).toEqual([[{ project: null, blockTasks: { moved: [] } }]]);
});

it("adds a block with its tasks and takes both back", async () => {
  answers.createBlock = saved({ id: "b9" });
  answers.setBlockTasks = saved({ undo: { moved: ["x"] } });
  await page("v3");
  await press("Dodaj blok");
  await press("Wykresy");
  await press("Dodaj blok");
  expect(calls("createBlock")[0][0]).toMatchObject({ title: "rhytm v3", date: "2026-11-18", startMin: 1080, durationMin: 120, project: { id: "v3", origin: "project" } });
  expect(calls("setBlockTasks")).toEqual([[{ blockId: "b9", date: "2026-11-18", taskIds: ["t15"], mode: "set" }]]);
  await press("Cofnij");
  expect(calls("undoBlockTasks")).toEqual([[{ moved: ["x"] }]]);
  expect(calls("changeOccurrence")).toEqual([[{ blockId: "b9", date: "2026-11-18", scope: "all", delete: true, discard: true }]]);
});

it("changes the length of a block and takes it back on the day it is on", async () => {
  answers.changeOccurrence = saved({ date: "2026-11-18" });
  await page("v3");
  await press(/^Projekty, jutro/);
  await press("3 h", "radio");
  await press("Zapisz blok");
  await press("Cofnij");
  expect(calls("changeOccurrence")).toEqual([[{ blockId: "b1", date: "2026-11-18", scope: "this", patch: { durationMin: 180 } }], [{ blockId: "b1", date: "2026-11-18", scope: "this", patch: { durationMin: 120 }, undo: true }]]);
  expect(calls("setBlockTasks")).toEqual([]);
});

it("deletes a block when there is no way back any more", async () => {
  await page("v3");
  await press(/^rhytm — landing/);
  await press("Usuń blok");
  expect(screen.queryByText("rhytm — landing")).toBeNull();
  expect(calls("changeOccurrence")).toEqual([]);
  await press("Cofnij");
  expect(screen.getByText("rhytm — landing")).toBeTruthy();
  await press(/^rhytm — landing/);
  await press("Usuń blok");
  await act(async () => jest.advanceTimersByTime(10_000));
  expect(calls("changeOccurrence")).toEqual([[{ blockId: "b3", date: "2026-11-21", scope: "this", delete: true }]]);
});

it("asks what to do with open tasks before finishing", async () => {
  await page("v3");
  await press("Zakończ projekt");
  await press(/Oznacz jako zrobione/, "radio");
  await press("Zakończ projekt");
  expect(calls("changeProject")).toEqual([["v3", { kind: "status", to: "done", leave: { closeOpen: true, removeCalendar: false } }, v3.updatedAt, undefined]]);
});

it("holds a project without a question when there is nothing to ask about", async () => {
  await page("dr");
  await press("Wstrzymaj");
  expect(calls("changeProject")[0][1]).toEqual({ kind: "status", to: "hold", leave: { closeOpen: false, removeCalendar: false } });
});

it("leaves the page of a deleted project", async () => {
  await page("dr");
  await press("Edytuj");
  await press("Usuń projekt");
  expect(calls("changeProject")[0][1]).toMatchObject({ kind: "delete" });
  expect(mockBack).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(1000));
  expect(screen.queryByLabelText("Nazwa projektu")).toBeNull();
});

it("asks before the user's own tasks go away with the blocks", async () => {
  mockRun.mockImplementation(async (name: string, ...args: unknown[]) => (name === "changeProject" && args[3] === undefined ? { ok: true, result: { ok: false, message: "…", confirmLost: 2 } } : (answers[name] ?? saved())));
  await page("dr");
  await press("Edytuj");
  await press("Zapisz zmiany");
  expect(screen.getByText("Usunąć też Twoje zadania?")).toBeTruthy();
  await press("Zapisz i usuń zadania");
  expect(calls("changeProject").map((args) => args[3])).toEqual([undefined, 2]);
  expect(await screen.findByText(`Zapisano: ${drones.title}`)).toBeTruthy();
});

it("moves projects before deleting their area", async () => {
  answers.deleteArea = saved({ undo: { area: 1 } });
  await show(<AllProjectsScreen />);
  await press("Edytuj obszary");
  await press("Usuń obszar: Praca");
  expect(calls("deleteArea")).toEqual([["Praca", null]]);
  await press("Usuń obszar: Studia");
  await press(/^Klient/, "radio");
  await press("Przenieś i usuń obszar");
  expect(calls("deleteArea")[1]).toEqual(["Studia", "Klient"]);
  await press("Cofnij");
  expect(calls("undoDeleteArea")).toEqual([[{ area: 1 }]]);
});

it("reads the log and the time from the server", async () => {
  answers.projectHistory = { ok: true, result: { weeks: v3.weeks, log: [{ day: "2026-11-16", text: "termin projektu → 15.12" }], logCount: 1 } };
  await page("v3");
  await press(/^Dziennik/);
  expect(screen.getByText("termin projektu: 15.12")).toBeTruthy();
  await press(/^Czas/);
  expect(screen.getByText("9 h 30 min z 8 h")).toBeTruthy();
});

it("says that a project is gone", async () => {
  await page("none");
  expect(screen.getByText("Tego projektu już nie ma.")).toBeTruthy();
});

it("opens a project from the axis", async () => {
  await show(<AxisScreen />);
  await press(/^NetScope, planowany/);
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/projekty/projekt/[id]", params: { id: "ns", from: "axis" } });
});

describe("while the answer or the new copy is on its way", () => {
  const waiting = () => {
    let finish = () => {};
    mockRefresh.mockImplementationOnce(() => new Promise<void>((done) => (finish = done)));
    return () => act(async () => finish());
  };

  it("adds a task once for two taps", async () => {
    await page("v3");
    await press("Dodaj zadanie");
    await fireEvent.changeText(screen.getByLabelText("Co jest do zrobienia?"), "Opis");
    const finish = waiting();
    await press("Dodaj zadanie");
    await press("Dodaj zadanie");
    await finish();
    expect(calls("saveProjectTask")).toHaveLength(1);
  });

  it("sends two quick check-offs, and one of a task tapped twice", async () => {
    await show(<ProjectsScreen />);
    const boxes = (await screen.findAllByRole("checkbox")).slice(0, 2);
    const finish = waiting();
    await fireEvent.press(boxes[0]);
    await fireEvent.press(boxes[0]);
    await fireEvent.press(boxes[1]);
    await finish();
    await settle();
    expect(new Set(calls("setProjectTaskStatus").map(([id]) => id)).size).toBe(2);
    expect(calls("setProjectTaskStatus")).toHaveLength(2);
  });

  it("does not open a form over one opened in the meantime", async () => {
    await show(<ProjectsScreen />);
    const finish = waiting();
    await press("Odhacz: Raport końcowy", "checkbox");
    await press(/^Zmień zadanie: .*Raport końcowy/);
    await press("Dodaj");
    await finish();
    expect(screen.queryByLabelText("Co jest do zrobienia?")).toBeNull();
  });
});

it("deletes a removed block before a new one is planned for its task", async () => {
  await page("v3");
  await press(/^rhytm — landing/);
  await press("Usuń blok");
  await press("Dodaj zadanie");
  await fireEvent.changeText(screen.getByLabelText("Co jest do zrobienia?"), "Opis");
  await press("Dodaj zadanie");
  const order = mockRun.mock.calls.map(([name]) => name);
  expect(order.indexOf("changeOccurrence")).toBeGreaterThan(-1);
  expect(order.indexOf("changeOccurrence")).toBeLessThan(order.indexOf("saveProjectTask"));
});

it("offers no hours when the calendar cannot be read", async () => {
  answers.projectBusy = { ok: false, code: "server" };
  await show(<ProjectsScreen />);
  expect(screen.queryByRole("button", { name: /^Zaplanuj/ })).toBeNull();
});

it("closes the form after the question about own tasks", async () => {
  answers.changeProject = { ok: true, result: { ok: false, message: "Zadania", confirmLost: 2 } };
  await page("v3");
  await press("Edytuj");
  await fireEvent.changeText(screen.getByLabelText("Nazwa projektu"), "Wersja 3.1");
  await press("Zapisz zmiany");
  answers.changeProject = saved();
  await press(/^Zapisz i usuń/);
  await act(async () => jest.advanceTimersByTime(1000));
  expect(calls("changeProject").map((call) => call[3])).toEqual([undefined, 2]);
  expect(screen.queryByLabelText("Nazwa projektu")).toBeNull();
});
