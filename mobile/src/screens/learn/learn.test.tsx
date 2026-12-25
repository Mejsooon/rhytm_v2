import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import { GestureHandlerRootView, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { LearnData } from "@/features/learn/model";

import { ToastProvider } from "~/components/toast";

import { BookScreen } from "./book";
import { BooksScreen } from "./books";
import { CourseScreen } from "./course";
import { CoursesScreen } from "./courses";
import { LearnScreen } from "./index";
import { LearnProvider } from "./provider";
import { learn, NOW } from "./sample-learn";
import { YearScreen } from "./year";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
const mockBack = jest.fn();
let mockData: LearnData;
let mockParams: object = {};
let mockPath = "/moduly/nauka";
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo, back: mockBack, canGoBack: () => true }), usePathname: () => mockPath, useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
const tree = (body: React.ReactNode) => (
  <GestureHandlerRootView>
    <ToastProvider>
      <LearnProvider>{body}</LearnProvider>
    </ToastProvider>
  </GestureHandlerRootView>
);
async function show(body: React.ReactNode, params: object = {}) {
  mockParams = params;
  await render(tree(body));
  await settle();
}
type Role = "button" | "radio" | "checkbox" | "switch";
const last = async (role: Role, name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const jpt = learn.courses[0];

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = learn;
  mockPath = "/moduly/nauka";
  answers = { studyBusy: saved({ busy: [] }) };
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new" }));
});

it("finishes a lesson and takes it back", async () => {
  answers.changeCourse = saved({ undo: ["u1"], logIds: ["l1"], grew: 0 });
  await show(<LearnScreen />);
  await press(`Ukończ lekcję 15: ${jpt.title}`);
  expect(calls("changeCourse")).toEqual([["jpt", [{ kind: "progress", to: 15 }], jpt.updatedAt]]);
  expect(screen.queryByText("Nie licz czasu")).toBeNull();
  await press("Cofnij");
  expect(calls("undoCourse")).toEqual([[["u1"]]]);
});

it("does not count the time of many lessons when asked", async () => {
  answers.changeCourse = saved({ undo: ["u1"], logIds: ["l1", "l2"], grew: 90 });
  await show(<CourseScreen />, { id: "jpt" });
  await press(/^Lekcja 17:/, "checkbox");
  await press("Nie licz czasu");
  expect(calls("changeCourse")[0][1]).toEqual([{ kind: "progress", to: 17 }]);
  expect(calls("dropLessonTime")).toEqual([[["l1", "l2"]]]);
});

it("unchecks a finished lesson down to it", async () => {
  await show(<CourseScreen />, { id: "jpt" });
  await press(/^Lekcja 14:/, "checkbox");
  expect(calls("changeCourse")[0][1]).toEqual([{ kind: "progress", to: 13 }]);
});

it("does not change a course twice before the new copy comes", async () => {
  let answer = (_: object) => {};
  mockRun.mockImplementation((name: string) => (name === "changeCourse" ? new Promise((resolve) => (answer = resolve)) : Promise.resolve(saved())));
  await show(<CourseScreen />, { id: "jpt" });
  await press(/^Lekcja 15:/, "checkbox");
  await press(/^Lekcja 16:/, "checkbox");
  expect(calls("changeCourse")).toHaveLength(1);
  await act(async () => answer(saved()));
});

it("adds a course with a block at a free time", async () => {
  await show(<CoursesScreen />);
  await press("Dodaj kurs");
  expect(await last("button", "Wpisz nazwę kursu")).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Nazwa kursu"), "Rust");
  await press(/Blok nauki/, "switch");
  await press("Dodaj kurs");
  expect(calls("studyBusy")).toEqual([[null]]);
  const [input] = calls("addCourse")[0];
  expect(input).toMatchObject({ title: "Rust", status: "plan", lessonMin: 30 });
  expect(input.lessons).toHaveLength(20);
  expect(input.plan.days.length).toBeGreaterThan(0);
});

it("leaves the page of a deleted course", async () => {
  mockPath = "/moduly/nauka/kurs/jpt";
  await show(<CourseScreen />, { id: "jpt" });
  await press("Edytuj");
  await press("Usuń kurs");
  expect(calls("changeCourse")[0][1]).toEqual([{ kind: "delete" }]);
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("says that a course is gone", async () => {
  await show(<CourseScreen />, { id: "none" });
  expect(screen.getByText("Tego kursu już nie ma.")).toBeTruthy();
});

it("adds a term and takes it back", async () => {
  await show(<CourseScreen />, { id: "net" });
  await press("Dodaj termin");
  await fireEvent.changeText(screen.getByLabelText("Nazwa terminu"), "Egzamin");
  await press("Dodaj termin");
  expect(calls("saveTerm")[0][0]).toMatchObject({ id: null, courseId: "net", name: "Egzamin", date: "2026-11-24", startMin: null });
  await press("Cofnij");
  expect(calls("deleteTerm")).toEqual([["new"]]);
});

it("changes the name of a term", async () => {
  const { id, terms: [term] } = learn.courses.find(({ terms }) => terms.length > 0)!;
  await show(<CourseScreen />, { id });
  await press(new RegExp(`^Zmień termin: ${term.name}`));
  await fireEvent.changeText(screen.getByLabelText("Nazwa terminu"), "Poprawka");
  await press("Zapisz zmiany");
  expect(calls("saveTerm")[0][0]).toMatchObject({ id: term.id, name: "Poprawka" });
});

it("saves the page of a book typed on the keypad", async () => {
  await show(<LearnScreen />);
  await press("Zmień stronę: Atomic Habits");
  for (const key of ["1", "6", "0"]) await press(key);
  await press("Zapisz stronę");
  expect(calls("patchBook")).toEqual([["b1", { page: 160 }]]);
});

it("asks for a rating on the last page", async () => {
  await show(<BookScreen />, { id: "b1" });
  await press("Zmień stronę");
  for (const key of ["3", "2", "0"]) await press(key);
  await press("Skończona, oceń");
  await press("Zapisz jako przeczytaną");
  expect(calls("finishBook")).toEqual([["b1", { rating: 0, finishedOn: "2026-11-17", note: "" }]]);
  expect(calls("patchBook")).toEqual([]);
});

it("opens a form with the new copy after a save", async () => {
  let free = () => {};
  mockRefresh.mockImplementationOnce(() => new Promise<void>((resolve) => (free = resolve)));
  await show(<BookScreen />, { id: "b1" });
  await press("Zmień stronę");
  for (const key of ["1", "6", "0"]) await press(key);
  await press("Zapisz stronę");
  await press("Edytuj");
  expect(screen.queryByLabelText("Tytuł")).toBeNull();
  mockData = { ...learn, books: learn.books.map((book) => (book.id === "b1" ? { ...book, page: 160 } : book)) };
  await act(async () => free());
  await screen.rerender(tree(<BookScreen />));
  await press("Edytuj");
  await press("Zapisz zmiany");
  expect(calls("updateBook")[0][1]).toMatchObject({ page: 160 });
});

it("stays in the module after deleting a book from its first screen", async () => {
  mockData = { ...learn, books: learn.books.map((book) => (book.id === "b1" ? { ...book, pages: null, page: 0 } : book)) };
  await show(<LearnScreen />);
  await press("Zmień stronę: Atomic Habits");
  await press("Usuń książkę");
  expect(calls("deleteBook")).toEqual([["b1"]]);
  expect(mockBack).not.toHaveBeenCalled();
});

it("returns to the book with a new genre", async () => {
  await show(<BooksScreen />);
  await press("Dodaj książkę");
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), "Solaris");
  await fireEvent.changeText(screen.getByLabelText("Liczba stron"), "340");
  await press("Nowy gatunek");
  await fireEvent.changeText(screen.getByLabelText("Nazwa gatunku"), "Science fiction");
  answers.saveGenre = saved({ id: "sf" });
  mockData = { ...learn, genres: [...learn.genres, { id: "sf", name: "Science fiction", color: "#6b9a78" }] };
  await press("Dodaj gatunek");
  await press("Dodaj książkę");
  expect(calls("addBook")[0][0]).toMatchObject({ title: "Solaris", pages: 340, genreId: "sf" });
});

it("keeps the typed course under the message about the limit", async () => {
  answers.addCourse = { ok: true, result: { ok: false, message: "Limit", limit: "learn" } };
  await show(<CoursesScreen />);
  await press("Dodaj kurs");
  await fireEvent.changeText(screen.getByLabelText("Nazwa kursu"), "Rust");
  await press("Dodaj kurs");
  expect(await screen.findByText(/w toku/)).toBeTruthy();
  await press("Zamknij");
  expect(screen.getByLabelText("Nazwa kursu").props.value).toBe("Rust");
});

it("saves a goal once after several taps, also when the app is left", async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    listeners.push(listener as (state: string) => void);
    return { remove: () => {} };
  });
  await show(<YearScreen />);
  await press(/^(Więcej|Zwiększ).*Cel na rok/);
  await press(/^(Więcej|Zwiększ).*Cel na rok/);
  expect(calls("setBookGoal")).toEqual([]);
  await act(async () => listeners.forEach((listen) => listen("background")));
  expect(calls("setBookGoal")).toEqual([[14]]);
  await act(async () => jest.advanceTimersByTime(1000));
  expect(calls("setBookGoal")).toHaveLength(1);
});

it("shows one book of the shelf after a tap", async () => {
  await show(<YearScreen />);
  await fireEvent(screen.getByLabelText(/^Półka 2026/), "layout", { nativeEvent: { layout: { width: 360, height: 130, x: 0, y: 0 } } });
  await act(async () => fireGestureHandler(getByGestureTestId("learn-shelf"), [{ state: State.BEGAN, x: 5 }, { state: State.ACTIVE, x: 5 }, { state: State.END, x: 5 }]));
  expect(screen.getByText("Ostatnie życzenie")).toBeTruthy();
});
