import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(), loadStudyBusy: vi.fn(),
    saveTerm: vi.fn(), setTermDone: vi.fn(), deleteTerm: vi.fn(), restoreTerm: vi.fn(), undoTerm: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => actions);

import { CoursesView } from "./courses-view";
import { makeCourse, COURSES, learnData } from "./test-data";

const UNDO = { id: "u" };
const JPT = COURSES[0];
const PAST = { id: "old", courseId: "k", name: "Kolokwium", date: "2026-11-05", startMin: 600, done: false };
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  actions.changeCourse.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `v${++v}` }));
  actions.undoCourse.mockResolvedValue({ ok: true });
  actions.loadStudyBusy.mockResolvedValue({ ok: true, busy: [] });
  actions.saveTerm.mockResolvedValue({ ok: true, id: "new" });
  for (const a of [actions.setTermDone, actions.deleteTerm, actions.restoreTerm, actions.undoTerm]) a.mockResolvedValue({ ok: true });
});

// The sheet opened from the address; `c` replaces the mockup courses with one
function open(id = "jpt", c?: ReturnType<typeof makeCourse>) {
  const user = userEvent.setup();
  render(<CoursesView data={learnData(c && { courses: [c] })} openCourse={c?.id ?? id} />);
  return user;
}
const panel = () => screen.queryByRole("dialog");
const inSheet = () => within(screen.getByRole("dialog"));
const button = (name: string | RegExp) => inSheet().getByRole("button", { name });
const field = (name: string | RegExp) => inSheet().getByRole("textbox", { name });
const lesson = (name: string) => inSheet().getByRole("checkbox", { name });
const changes = () => actions.changeCourse.mock.calls.map((x) => x[1]);
const toastText = () => toast.mock.lastCall![0];
const undo = () => act(() => toast.mock.lastCall![1].action.onClick());

describe("progress", () => {
  it("checking a lesson finishes it and the earlier ones, unchecking reverts from it upwards", async () => {
    const user = open();
    await user.click(lesson("Burp Suite — Intruder"));
    expect(changes()).toEqual([{ kind: "progress", to: 17 }]);
    expect(lesson("Burp Suite — podstawy")).toBeChecked();

    await user.click(lesson("Content discovery"));
    expect(changes()[1]).toEqual({ kind: "progress", to: 9 });
    expect(lesson("Content discovery")).not.toBeChecked();
    expect(lesson("OWASP Top 10 — przegląd")).toBeChecked();
  });

  it("a finished course has nothing to finish", () => {
    open("lin");
    expect(button("Ukończ następną")).toBeDisabled();
    expect(inSheet().getByText("brak, kurs ukończony")).toBeInTheDocument();
    expect(inSheet().queryByRole("button", { name: /Zaplanuj|Zmień$/ })).toBeNull();
  });
});

describe("names and the lesson list", () => {
  it("Esc in a name field does not close the sheet and saves nothing, a second Esc closes it", async () => {
    const user = open();
    await user.click(button("Zmień nazwę lekcji 3: Metodologia: rozpoznanie"));
    await user.type(field("Zmień nazwę lekcji 3"), " OSINT{Escape}");
    expect(inSheet().queryByRole("textbox")).toBeNull();
    expect(button("Zmień nazwę lekcji 3: Metodologia: rozpoznanie")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(panel()).toBeNull();
    expect(actions.changeCourse).not.toHaveBeenCalled();
  });

  it("Enter and leaving the field save once, no change means no save", async () => {
    const user = open("k", makeCourse({ lessons: ["A", "B", ""] }));
    await user.click(button("Zmień nazwę lekcji 1: A"));
    await user.type(field("Zmień nazwę lekcji 1"), "1{Enter}");
    await user.click(button("Zmień nazwę lekcji 2: B"));
    await user.clear(field("Zmień nazwę lekcji 2"));
    // A click on another name saves the previous one
    await user.click(button("Zmień nazwę lekcji 3"));
    await user.type(field("Zmień nazwę lekcji 3"), "  ");
    await user.click(inSheet().getByText("Status"));
    expect(changes()).toEqual([
      { kind: "lessons", lessons: ["A1", "B", ""] },
      { kind: "lessons", lessons: ["A1", "", ""] },
    ]);
    expect(toast.mock.calls.map((x) => x[0])).toEqual(["Zmieniono nazwę lekcji 1", "Lekcja 2 jest bez nazwy"]);
  });

  it("\"Anuluj zmianę\" does not save, and a click on the backdrop saves and closes the sheet", async () => {
    const user = open("k", makeCourse({ lessons: ["A", "B"] }));
    await user.click(button("Zmień nazwę lekcji 1: A"));
    await user.type(field("Zmień nazwę lekcji 1"), "x");
    await user.click(button("Anuluj zmianę"));
    expect(actions.changeCourse).not.toHaveBeenCalled();

    await user.click(button("Zmień nazwę lekcji 1: A"));
    await user.type(field("Zmień nazwę lekcji 1"), "x");
    await user.click(document.querySelector("[data-slot=sheet-overlay]")!);
    await waitFor(() => expect(panel()).toBeNull());
    expect(changes()).toEqual([{ kind: "lessons", lessons: ["Ax", "B"] }]);
  });

  it("the list shifted under an open field: an untouched one does nothing, a changed one is not saved", async () => {
    const user = userEvent.setup();
    const view = (lessons: string[]) => <CoursesView data={learnData({ courses: [makeCourse({ lessons })] })} openCourse="k" />;
    for (const suffix of ["", "x"]) {
      const { rerender, unmount } = render(view(["A", "B", "C"]));
      await user.click(button("Zmień nazwę lekcji 2: B"));
      if (suffix) await user.type(field("Zmień nazwę lekcji 2"), suffix);
      rerender(view(["B", "C"]));
      await user.click(inSheet().getByText("Status"));
      expect(inSheet().queryByRole("textbox")).toBeNull();
      expect(actions.changeCourse).not.toHaveBeenCalled();
      expect(toast.error.mock.calls).toEqual(suffix ? [["Lista lekcji się zmieniła. Spróbuj ponownie."]] : []);
      unmount();
    }
  });

  it("a shift among unnamed lessons does not save the name in the wrong place either", async () => {
    const user = userEvent.setup();
    const view = (n: number) => <CoursesView data={learnData({ courses: [makeCourse({ lessons: Array(n).fill("") })] })} openCourse="k" />;
    const { rerender } = render(view(4));
    await user.click(button("Zmień nazwę lekcji 2"));
    await user.type(field("Zmień nazwę lekcji 2"), "B");
    rerender(view(3));
    await user.keyboard("{Enter}");
    expect(actions.changeCourse).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("a lesson with an open field leaves the list: a message only after the text changed, and the field does not come back with a longer list", async () => {
    const user = userEvent.setup();
    const view = (lessons: string[]) => <CoursesView data={learnData({ courses: [makeCourse({ lessons })] })} openCourse="k" />;
    for (const suffix of ["", "x"]) {
      const { rerender, unmount } = render(view(["A", "B", "C"]));
      await user.click(button("Zmień nazwę lekcji 3: C"));
      if (suffix) await user.type(field("Zmień nazwę lekcji 3"), suffix);
      rerender(view(["A", "B"]));
      expect(toast.error.mock.calls).toEqual(suffix ? [["Lista lekcji się zmieniła. Spróbuj ponownie."]] : []);
      rerender(view(["A", "B", "C"]));
      expect(inSheet().queryByRole("textbox")).toBeNull();
      unmount();
    }
    expect(actions.changeCourse).not.toHaveBeenCalled();
  });

  it("an added lesson gets its name field at once, and a finished course returns to \"W trakcie\"", async () => {
    const user = open("k", makeCourse({ lessons: ["A"], done: 1, status: "fin", finishedOn: "2026-11-03" }));
    await user.click(button("Dodaj lekcję"));
    expect(toastText()).toBe("Dodano lekcję 2 · kurs wraca do „W trakcie”");
    await user.type(field("Zmień nazwę lekcji 2"), "B{Enter}");
    expect(changes()).toEqual([
      { kind: "lessons", lessons: ["A", ""] },
      { kind: "lessons", lessons: ["A", "B"] },
    ]);
  });

  it("a double click deletes one lesson, and the last one cannot be deleted", async () => {
    const user = open("k", makeCourse({ lessons: ["A", "B", "C"] }));
    await user.dblClick(button("Usuń lekcję 1"));
    expect(changes()).toEqual([{ kind: "removeLesson", index: 0 }]);
    await user.click(button("Usuń lekcję 2"));
    expect(changes()).toHaveLength(2);
    expect(inSheet().getAllByRole("checkbox")).toHaveLength(1);
    expect(inSheet().queryByRole("button", { name: /^Usuń lekcję/ })).toBeNull();
  });

  it("a shorter list warns that the course will be finished, and is saved cleaned", async () => {
    const user = open("k", makeCourse({ lessons: ["A", "", "C", "D"], done: 3 }));
    await user.click(button("Edytuj całą listę"));
    expect(field("Lista lekcji")).toHaveValue("A\nLekcja 2\nC\nD");
    await user.clear(field("Lista lekcji"));
    await user.click(button("Zapisz listę"));
    expect(inSheet().getByRole("alert")).toHaveTextContent("Wklej przynajmniej jedną lekcję.");

    await user.click(field("Lista lekcji"));
    await user.paste("1. A 08:24\n2. B 01:10");
    expect(inSheet().getByText("Masz ukończone 3 lekcje, a lista ma 2. Po zapisie kurs będzie ukończony.")).toBeInTheDocument();
    await user.click(button("Zapisz listę"));
    expect(changes()).toEqual([{ kind: "lessons", lessons: ["A", "B"] }]);
    expect(toastText()).toBe("Zapisano listę: 2 lekcje · kurs ukończony");
    expect(inSheet().queryByRole("textbox")).toBeNull();
  });

  it("a failed list save keeps the pasted text", async () => {
    actions.changeCourse.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const user = open("k", makeCourse({ lessons: ["", ""] }));
    await user.click(button("Wklej listę lekcji"));
    await user.type(field("Lista lekcji"), "Wstęp");
    await user.click(button("Zapisz listę"));
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    expect(field("Lista lekcji")).toHaveValue("Wstęp");
    expect(button("Zapisz listę")).toBeEnabled();
  });
});

it("\"Ukończ następną\" with the list open does not block saving it", async () => {
  actions.completeNext.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "after-lesson" });
  const user = open("k", makeCourse({ lessons: ["A", "B", "C"], updatedAt: "v1" }));
  await user.click(button("Edytuj całą listę"));
  await user.type(field("Lista lekcji"), "1");
  await user.click(button("Ukończ następną"));
  await user.click(button("Zapisz listę"));
  expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "lessons", lessons: ["A", "B", "C1"] }, "after-lesson");
  expect(inSheet().queryByRole("textbox")).toBeNull();
});

it("lessons changed after opening the whole list: the save carries the version from the opening, and a refusal keeps the text", async () => {
  actions.changeCourse.mockResolvedValue({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
  const user = userEvent.setup();
  const view = (lessons: string[], updatedAt: string) => <CoursesView data={learnData({ courses: [makeCourse({ lessons, updatedAt })] })} openCourse="k" />;
  const { rerender } = render(view(["A", "B"], "v1"));
  await user.click(button("Edytuj całą listę"));
  await user.type(field("Lista lekcji"), "1");
  rerender(view(["A", "B", "C"], "v2"));
  await user.click(button("Zapisz listę"));
  expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "lessons", lessons: ["A", "B1"] }, "v1");
  expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
  expect(field("Lista lekcji")).toHaveValue("A\nB1");
});

describe("study blocks", () => {
  it("\"Zaplanuj\" suggests free times, ignoring the blocks of this course", async () => {
    actions.loadStudyBusy.mockResolvedValue({ ok: true, busy: [{ day: "2026-11-17", startMin: 1140, endMin: 1200, title: "Bieg" }] });
    const user = open("fr");
    await user.click(button("Zaplanuj"));
    expect(actions.loadStudyBusy).toHaveBeenCalledWith("fr");
    await waitFor(() => expect(button("poniedziałek")).toHaveAttribute("aria-pressed", "true"));
    await user.click(button("Zapisz termin"));
    expect(changes()).toEqual([{ kind: "plan", plan: { days: [1, 3], startMin: 1140, durationMin: 45 } }]);
    expect(toastText()).toBe("Bloki nauki: pn i śr, 19:00, od startu kursu");
    expect(inSheet().getByText("pn i śr, 19:00 · 45 min · od startu kursu")).toBeInTheDocument();
  });

  it("\"Zmień\" starts from the times in the Calendar, and \"Usuń bloki\" clears them", async () => {
    const user = open();
    await user.click(button("Zmień"));
    expect(field("Godzina")).toHaveValue("20:00");
    await user.clear(field("Godzina"));
    await user.click(button("Zapisz termin"));
    expect(inSheet().getByRole("alert")).toHaveTextContent(/Wpisz godzinę/);
    expect(actions.changeCourse).not.toHaveBeenCalled();

    await user.click(button("Usuń bloki"));
    expect(changes()).toEqual([{ kind: "plan", plan: null }]);
    expect(toastText()).toBe("Usunięto przyszłe bloki kursu „Jr Penetration Tester”");
    expect(button("Zaplanuj")).toBeInTheDocument();
  });
});

describe("terms", () => {
  it("a new term: yesterday is unavailable, no save without a name and a date", async () => {
    const user = open();
    await user.click(button("Dodaj termin"));
    await user.type(field("Godzina"), "25:00");
    await user.click(button("Dodaj termin"));
    expect(inSheet().getAllByRole("alert").map((e) => e.textContent)).toEqual([
      "Wpisz nazwę terminu.", "Wybierz datę, nie wcześniej niż dziś.", "Wpisz godzinę jako gg:mm albo zostaw puste.",
    ]);
    expect(actions.saveTerm).not.toHaveBeenCalled();

    await user.type(field("Nazwa"), "Egzamin");
    await user.clear(field("Godzina"));
    await user.type(field("Godzina"), "9:30");
    await user.click(button(/^Data:/));
    const days = within(screen.getByRole("dialog", { name: "Wybierz datę" }));
    expect(days.getByRole("button", { name: /16 listopada/ })).toBeDisabled();
    await user.click(days.getByRole("button", { name: /18 listopada/ }));
    await user.click(button("Dodaj termin"));
    expect(actions.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: null, courseId: "jpt", name: "Egzamin", date: "2026-11-18", startMin: 570 });
    expect(toastText()).toBe("Dodano termin „Egzamin” · 18.11, 09:30");
    expect(button("Edytuj termin: Egzamin")).toBeInTheDocument();
    await undo();
    expect(actions.deleteTerm).toHaveBeenCalledExactlyOnceWith("new");
    expect(inSheet().queryByText(/Egzamin · /)).toBeNull();
  });

  it("a past term: changing the name without the date passes, \"Cofnij\" returns the previous one", async () => {
    actions.saveTerm.mockResolvedValue({ ok: true, id: "old", before: PAST });
    const user = open("k", makeCourse({ terms: [PAST] }));
    expect(inSheet().getByText("po terminie")).toBeInTheDocument();
    await user.click(button("Edytuj termin: Kolokwium"));
    await user.type(field("Nazwa"), " 1{Enter}");
    expect(actions.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: "old", courseId: "k", name: "Kolokwium 1", date: "2026-11-05", startMin: 600 });
    expect(button("Edytuj termin: Kolokwium 1")).toBeInTheDocument();
    await undo();
    expect(actions.undoTerm).toHaveBeenCalledExactlyOnceWith(PAST);
    expect(button("Edytuj termin: Kolokwium")).toBeInTheDocument();
  });

  it("a server refusal leaves the form, and Esc closes the form first", async () => {
    actions.saveTerm.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const user = open("k", makeCourse({ terms: [PAST] }));
    await user.click(button("Edytuj termin: Kolokwium"));
    await user.type(field("Nazwa"), " 1{Enter}");
    expect(await inSheet().findByRole("alert")).toHaveTextContent("Brak sieci");
    expect(button("Edytuj termin: Kolokwium")).toBeInTheDocument();
    expect(button("Zapisz termin")).toBeEnabled();
    await user.keyboard("{Escape}");
    expect(inSheet().queryByRole("textbox")).toBeNull();
  });

  it("a save that ends after the form was closed: the error goes to a toast, and a success does not close the next form", async () => {
    const user = open("net");
    for (const result of [{ ok: false, message: "Brak sieci" }, { ok: true, id: "m7" }]) {
      let resolve!: (result: unknown) => void;
      actions.saveTerm.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      await user.click(button("Edytuj termin: Test modułu 7"));
      await user.type(field("Nazwa"), "a{Enter}");
      await user.click(button("Edytuj termin: Test modułu 8"));
      await act(async () => resolve(result));
      expect(field("Nazwa")).toHaveValue("Test modułu 8");
      expect(inSheet().queryByRole("alert")).toBeNull();
    }
    expect(toast.error.mock.calls).toEqual([["Brak sieci"]]);
  });

  it("another click on the edited term does not stop the form from closing after the save", async () => {
    let resolve!: (result: unknown) => void;
    actions.saveTerm.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const user = open("net");
    await user.click(button("Edytuj termin: Test modułu 8"));
    await user.type(field("Nazwa"), "a{Enter}");
    await user.click(button("Edytuj termin: Test modułu 8a"));
    await act(async () => resolve({ ok: true, id: "m8" }));
    expect(inSheet().queryByRole("textbox")).toBeNull();
  });

  it("checking off works at once, quick clicks are saved one by one", async () => {
    let resolve!: (result: unknown) => void;
    actions.setTermDone.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const user = open("net");
    const m7 = () => inSheet().getByRole("checkbox", { name: /Test modułu 7/ });
    await user.click(m7());
    expect(m7()).toBeChecked();
    await user.click(m7());
    expect(m7()).not.toBeChecked();
    expect(actions.setTermDone.mock.calls).toEqual([["m7", true]]);
    await act(async () => resolve({ ok: true }));
    expect(actions.setTermDone.mock.calls).toEqual([["m7", true], ["m7", false]]);
    expect(m7()).not.toBeChecked();
    expect(toast.mock.calls.map((x) => x[0])).toEqual(["Odhaczono „Test modułu 7”", "Cofnięto „Test modułu 7”"]);
  });

  it("a deleted term disappears, a failed deletion returns it, and \"Cofnij\" restores it", async () => {
    actions.deleteTerm.mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    const user = open("net");
    await user.click(button("Usuń termin: Test modułu 8"));
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    await user.click(button("Usuń termin: Test modułu 8"));
    expect(inSheet().queryByText("Test modułu 8")).toBeNull();
    await undo();
    expect(actions.restoreTerm).toHaveBeenCalledExactlyOnceWith("m8");
    expect(inSheet().getByText("Test modułu 8")).toBeInTheDocument();
  });

  it("the dialog from the \"Terminy\" card: the course from \"Kontynuuj naukę\", another unfinished one can be picked", async () => {
    const user = userEvent.setup();
    render(<CoursesView data={learnData()} openCourse={null} />);
    await user.click(screen.getByRole("button", { name: /^Terminy/ }));
    await user.click(screen.getByRole("button", { name: "Dodaj termin" }));
    expect(inSheet().getByRole("radio", { name: JPT.title })).toBeChecked();
    expect(inSheet().queryByRole("radio", { name: "Git i GitHub" })).toBeNull();
    await user.click(inSheet().getByRole("radio", { name: "Matematyka dyskretna" }));
    await user.type(field("Nazwa"), "Egzamin");
    await user.click(button(/^Data:/));
    await user.click(within(screen.getByRole("dialog", { name: "Wybierz datę" })).getByRole("button", { name: /17 listopada/ }));
    await user.click(button("Dodaj termin"));
    expect(actions.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: null, courseId: "mat", name: "Egzamin", date: "2026-11-17", startMin: null });
    await waitFor(() => expect(panel()).toBeNull());
    await user.click(screen.getByRole("button", { name: /^Terminy/ }));
    expect(screen.getByRole("button", { name: /^Otwórz kurs: Egzamin/ })).toBeInTheDocument();
  });
});

it("\"Usuń kurs\" closes the sheet, and \"Cofnij\" returns the course", async () => {
  const user = open();
  await user.click(button("Usuń kurs"));
  expect(panel()).toBeNull();
  expect(router.replace).toHaveBeenCalledWith("/nauka/kursy", { scroll: false });
  expect(screen.queryByRole("button", { name: `Otwórz kurs: ${JPT.title}` })).toBeNull();
  expect(toastText()).toBe("Usunięto kurs „Jr Penetration Tester” i przyszłe bloki");
  await undo();
  expect(actions.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  expect(screen.getByRole("button", { name: `Otwórz kurs: ${JPT.title}` })).toBeInTheDocument();
  expect(panel()).toBeNull();
});

it("\"Edytuj\" opens the course dialog over the sheet, and closing it leaves the sheet", async () => {
  const user = open();
  await user.click(button("Edytuj"));
  expect(screen.getByRole("dialog", { name: "Edytuj kurs" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: JPT.title })).toBeInTheDocument();
});
