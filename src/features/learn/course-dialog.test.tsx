import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addCourse: vi.fn(), loadStudyBusy: vi.fn(), completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(),
    setLearnGoal: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => actions);

import type { BusySlot } from "./course-model";
import { CoursesView } from "./courses-view";
import { makeCourse, COURSES, learnData } from "./test-data";

const UNDO = { id: "new" };
beforeEach(() => {
  vi.resetAllMocks();
  actions.addCourse.mockResolvedValue({ ok: true, id: "new", undo: UNDO, updatedAt: "v1" });
  actions.changeCourse.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "v1" });
  actions.undoCourse.mockResolvedValue({ ok: true });
  actions.loadStudyBusy.mockResolvedValue({ ok: true, busy: [] });
});

const field = (name: string | RegExp) => screen.getByRole("textbox", { name });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const day = button;
const add = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Dodaj kurs" });
const next = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Dalej" });
const errors = () => screen.getAllByRole("alert").map((e) => e.textContent);
// Busy on Tuesday 17.11 at the given time
const busyAt = (startMin: number): BusySlot[] => [{ day: "2026-11-17", startMin, endMin: startMin + 60, title: "Bieg 10 km" }];

// Opens the dialog and goes to the second step, "Ile ma lekcji?"
async function open(name = "Kryptografia") {
  const user = userEvent.setup();
  const view = render(<CoursesView data={learnData()} openCourse={null} />);
  await user.click(screen.getAllByRole("button", { name: "Dodaj kurs" })[0]);
  if (name) {
    await user.type(field("Nazwa kursu"), name);
    await user.click(next());
  }
  return { user, view };
}
// From the second step: on to the last one and save
async function finish(user: ReturnType<typeof userEvent.setup>) {
  await user.click(next());
  await user.click(add());
}

describe("lesson list", () => {
  it("a pasted one sets and locks the count, and the save carries names without numbers and times", async () => {
    const { user } = await open();
    await user.type(field("Liczba lekcji"), "24");
    await user.click(button("Wklej listę lekcji"));
    await user.click(field("Lista lekcji"));
    await user.paste("1. Wprowadzenie 08:24\n2. Szyfry klasyczne 12:10\n\nLekcja 3\n4. Funkcje skrótu 09:37\n5. TLS");
    expect(field("Liczba lekcji")).toHaveValue("5");
    expect(field("Liczba lekcji")).toBeDisabled();
    expect(screen.getByText("i 2 kolejne")).toBeInTheDocument();

    await finish(user);
    expect(actions.addCourse).toHaveBeenCalledExactlyOnceWith({
      title: "Kryptografia", platform: "Udemy", lessonMin: 30, due: null, status: "plan", plan: null,
      lessons: ["Wprowadzenie", "Szyfry klasyczne", "", "Funkcje skrótu", "TLS"],
    });
  });

  it("times alone are not lessons", async () => {
    const { user } = await open();
    await user.click(button("Wklej listę lekcji"));
    await user.click(field("Lista lekcji"));
    await user.paste("08:24\n12:10\n\n");
    await user.click(next());
    expect(errors()).toEqual(["Wklej przynajmniej jedną lekcję."]);
    expect(field("Lista lekcji")).toHaveFocus();
    expect(actions.addCourse).not.toHaveBeenCalled();
  });

  it("501 lessons: an error at once and no save", async () => {
    const { user } = await open();
    await user.click(button("Wklej listę lekcji"));
    await user.click(field("Lista lekcji"));
    await user.paste(Array.from({ length: 501 }, (_, i) => `Temat ${i + 1}`).join("\n"));
    expect(errors()).toEqual(["Lista ma 501 lekcji, limit to 500."]);
    await user.click(next());
    expect(actions.addCourse).not.toHaveBeenCalled();
  });

  it("\"Podam samą liczbę\" keeps the count from the list", async () => {
    const { user } = await open();
    await user.click(button("Wklej listę lekcji"));
    await user.click(field("Lista lekcji"));
    await user.paste("A\nB\nC");
    await user.click(button("Podam samą liczbę"));
    expect(field("Liczba lekcji")).toHaveValue("3");
    expect(field("Liczba lekcji")).toBeEnabled();
    await finish(user);
    expect(actions.addCourse.mock.calls[0][0].lessons).toEqual(["", "", ""]);
  });
});

describe("study blocks", () => {
  async function withBlocks() {
    const result = await open();
    await result.user.type(field("Liczba lekcji"), "10");
    await result.user.click(next());
    await result.user.click(screen.getByRole("switch", { name: /Zaplanuj bloki/ }));
    return result;
  }

  it("suggests free times and saves them", async () => {
    actions.loadStudyBusy.mockResolvedValue({ ok: true, busy: [1140, 1080].flatMap(busyAt) });
    const { user } = await withBlocks();
    await waitFor(() => expect(day("poniedziałek")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByText(/jest wolny/)).toBeInTheDocument();
    await user.click(add());
    expect(actions.addCourse.mock.calls[0][0].plan).toEqual({ days: [1, 3], startMin: 1140, durationMin: 45 });
    expect(toast.mock.lastCall![0]).toBe("Dodano kurs „Kryptografia” · bloki: pn i śr, 19:00, od startu kursu");
  });

  it("a late busy answer does not change the chosen times, only warns", async () => {
    let resolve!: (result: unknown) => void;
    actions.loadStudyBusy.mockReturnValue(new Promise((r) => (resolve = r)));
    const { user } = await withBlocks();
    expect(screen.queryByText(/jest wolny/)).toBeNull();
    await user.click(day("czwartek"));
    await act(async () => resolve({ ok: true, busy: busyAt(1140) }));
    expect(day("wtorek")).toHaveAttribute("aria-pressed", "true");
    expect(day("czwartek")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Wt 19:00 zajmuje „Bieg 10 km”. Możesz zapisać mimo to.")).toBeInTheDocument();
    await user.click(add());
    expect(actions.addCourse.mock.calls[0][0].plan).toEqual({ days: [2], startMin: 1140, durationMin: 45 });
  });

  it("saving works without an answer from the Calendar", async () => {
    actions.loadStudyBusy.mockRejectedValue(new Error("sieć"));
    const { user } = await withBlocks();
    expect(screen.queryByText(/jest wolny/)).toBeNull();
    await user.click(add());
    expect(actions.addCourse.mock.calls[0][0].plan).toEqual({ days: [2, 4], startMin: 1140, durationMin: 45 });
  });

  it("saves nothing without days", async () => {
    const { user } = await withBlocks();
    await user.click(day("wtorek"));
    await user.click(day("czwartek"));
    await user.click(add());
    expect(errors()).toEqual(["Wybierz przynajmniej jeden dzień."]);
    expect(actions.addCourse).not.toHaveBeenCalled();
  });

  it("a block across midnight and a bad time are not saved", async () => {
    const { user } = await withBlocks();
    for (const time of ["23:30", "25:00"]) {
      await user.clear(field("Godzina"));
      await user.type(field("Godzina"), time);
      await user.click(add());
      expect(errors()).toEqual(["Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą."]);
      expect(field("Godzina")).toHaveFocus();
    }
    expect(actions.addCourse).not.toHaveBeenCalled();
    // Switched-off blocks do not stop the save
    await user.click(screen.getByRole("switch", { name: /Zaplanuj bloki/ }));
    await user.click(add());
    expect(actions.addCourse.mock.calls[0][0].plan).toBeNull();
  });
});

describe("saving", () => {
  it("empty fields: each step stops on its own errors, with focus on the first one, and nothing is saved", async () => {
    const { user } = await open("");
    await user.click(next());
    expect(errors()).toEqual(["Wpisz nazwę kursu."]);
    expect(field("Nazwa kursu")).toHaveFocus();
    await user.type(field("Nazwa kursu"), "Kryptografia{Enter}");
    await user.clear(field("Długość lekcji"));
    await user.click(next());
    expect(errors()).toEqual(["Podaj liczbę od 1 do 500.", "Podaj od 5 do 480 minut."]);
    expect(field("Liczba lekcji")).toHaveFocus();
    expect(actions.addCourse).not.toHaveBeenCalled();
  });

  it("a double Enter adds one course; a started one goes to \"Kontynuuj naukę\", and \"Cofnij\" removes it", async () => {
    const { user, view } = await open();
    await user.type(field("Liczba lekcji"), "10{Enter}");
    await user.click(screen.getByRole("radio", { name: "Zaczynam teraz" }));
    // In the last step only the study block has a single-line field
    await user.click(screen.getByRole("switch", { name: /Zaplanuj bloki/ }));
    fireEvent.keyDown(field("Godzina"), { key: "Enter" });
    fireEvent.keyDown(field("Godzina"), { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.addCourse).toHaveBeenCalledTimes(1);

    view.rerender(<CoursesView data={learnData({ courses: [...COURSES, makeCourse({ id: "new", title: "Kryptografia" })] })} openCourse={null} />);
    expect(screen.getByRole("heading", { name: "Kryptografia" })).toBeInTheDocument();
    await act(async () => toast.mock.lastCall![1].action.onClick());
    expect(actions.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("a planned one opens its tab, also when the search hides it", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<CoursesView data={learnData()} openCourse={null} />);
    await user.type(field("Szukaj kursu"), "Python");
    await user.click(button("Dodaj kurs"));
    await user.type(field("Nazwa kursu"), "Kryptografia{Enter}");
    await user.type(field("Liczba lekcji"), "10{Enter}");
    await user.click(add());
    rerender(<CoursesView data={learnData({ courses: [...COURSES, makeCourse({ id: "new", title: "Kryptografia", status: "plan" })] })} openCourse={null} />);
    expect(await screen.findByRole("button", { name: "Otwórz kurs: Kryptografia" })).toBeInTheDocument();
  });

  it("a server refusal leaves the dialog with its data", async () => {
    actions.addCourse.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const { user } = await open();
    await user.type(field("Liczba lekcji"), "10");
    await finish(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak sieci");
    expect(screen.getByRole("button", { name: "Zmień: Kryptografia" })).toBeInTheDocument();
  });
});

describe("editing", () => {
  async function edit(c = makeCourse({ title: "Git", due: "2026-11-01", updatedAt: "v0" })) {
    const user = userEvent.setup();
    render(<CoursesView data={learnData({ courses: [c] })} openCourse={null} />);
    await user.click(button("Akcje: Git"));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    return user;
  }

  it("saves the course details, and a past due date may stay", async () => {
    const user = await edit();
    expect(screen.queryByRole("textbox", { name: "Liczba lekcji" })).toBeNull();
    await user.clear(field("Długość lekcji"));
    await user.type(field("Długość lekcji"), "45");
    await user.click(screen.getByRole("radio", { name: "YouTube" }));
    await user.click(button("Zapisz zmiany"));
    expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "details", title: "Git", platform: "YouTube", lessonMin: 45, due: "2026-11-01" }, "v0");
    expect(toast.mock.lastCall![0]).toBe("Zapisano „Git”");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the due date can be removed, and a failed save does not close the dialog", async () => {
    actions.changeCourse.mockResolvedValue({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
    const user = await edit();
    await user.click(button("Wyczyść „Ukończ do”"));
    await user.click(button("Zapisz zmiany"));
    expect(actions.changeCourse.mock.calls[0][1].due).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
    expect(screen.getByRole("dialog", { name: "Edytuj kurs" })).toBeInTheDocument();
    expect(button("Zapisz zmiany")).toBeEnabled();
  });
});
