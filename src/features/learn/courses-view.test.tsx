import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(), setLearnGoal: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => actions);

import { CoursesView, useCourseActions, useCoursePanel } from "./courses-view";
import { makeCourse, COURSES, learnData } from "./test-data";

const UNDO = { id: "u" };
const DATA = learnData();
beforeEach(() => {
  vi.resetAllMocks();
  // Every save gives the course a new version: v1, v2…
  let v = 0;
  const saveResult = async () => ({ ok: true, undo: UNDO, updatedAt: `v${++v}` });
  actions.completeNext.mockImplementation(saveResult);
  actions.changeCourse.mockImplementation(saveResult);
  actions.undoCourse.mockResolvedValue({ ok: true });
  actions.dropLessonTime.mockResolvedValue({ ok: true });
  actions.setLearnGoal.mockResolvedValue({ ok: true });
});

type Result = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
function deferred() {
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((r) => (resolve = r));
  return { promise, resolve };
}
const show = (o: Parameters<typeof learnData>[0] = {}, openCourse: string | null = null) => render(<CoursesView data={learnData(o)} openCourse={openCourse} />);
const card = (name: RegExp) => within(screen.getByRole("region", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const options = () => toast.mock.lastCall![1] as { action: { label: string; onClick: () => Promise<void> }; cancel?: { label: string; onClick: () => Promise<void> } };
const version = (id: string) => COURSES.find((c) => c.id === id)!.updatedAt;

describe("finishing a lesson", () => {
  it("two quick clicks: two saves one after another and two lessons", async () => {
    const user = userEvent.setup();
    const first = deferred();
    actions.completeNext.mockReturnValueOnce(first.promise);
    show();

    await user.dblClick(button("Ukończ lekcję"));
    expect(screen.getByText("Lekcja 17: Burp Suite — Intruder")).toBeInTheDocument();
    await waitFor(() => expect(actions.completeNext).toHaveBeenCalledTimes(1));

    await act(async () => first.resolve({ ok: true, undo: UNDO, updatedAt: "first" }));
    expect(actions.completeNext.mock.calls).toEqual([["jpt"], ["jpt"]]);
    expect(screen.getByText("Lekcja 17: Burp Suite — Intruder")).toBeInTheDocument();
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Ukończono: Burp Suite — podstawy", "Ukończono: Burp Suite — Repeater"]);
  });

  it("new data between the saves does not count a lesson twice", async () => {
    const user = userEvent.setup();
    const second = deferred();
    actions.completeNext.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2" }).mockReturnValueOnce(second.promise);
    const { rerender } = show();
    await user.dblClick(button("Ukończ lekcję"));

    const after = (done: number, updatedAt: string) => learnData({ courses: COURSES.map((c) => (c.id === "jpt" ? { ...c, done, updatedAt } : c)) });
    rerender(<CoursesView data={after(15, "v2")} openCourse={null} />);
    expect(screen.getByText(/^Lekcja 17:/)).toBeInTheDocument();
    rerender(<CoursesView data={after(16, "v3")} openCourse={null} />);
    await act(async () => second.resolve({ ok: true, undo: UNDO, updatedAt: "v3" }));
    expect(screen.getByText(/^Lekcja 17:/)).toBeInTheDocument();
  });

  it("a failed save returns the lesson and shows an error", async () => {
    const user = userEvent.setup();
    actions.completeNext.mockResolvedValueOnce({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
    show();
    await user.click(button("Ukończ lekcję"));
    expect(screen.getByText("Lekcja 15: Burp Suite — podstawy")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("the last lesson ends the course and removes the blocks, \"Cofnij\" returns \"W trakcie\"", async () => {
    const user = userEvent.setup();
    show({ courses: [makeCourse({ title: "Git", done: 9, nextBlock: { date: "2026-11-18", startMin: 1200 } })] });
    await user.click(button("Ukończ lekcję: Git"));

    expect(screen.getByText("Nie masz kursu w trakcie")).toBeInTheDocument();
    await user.click(button(/^Certyfikaty/));
    expect(within(screen.getByRole("dialog", { name: "Certyfikaty" })).getByText("Git")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany, przyszłe bloki usunięte");

    await act(() => options().action.onClick());
    expect(actions.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
    expect(button("Ukończ lekcję: Git")).toBeInTheDocument();
    expect(card(/Kontynuuj naukę/).getByText("Lekcja 10")).toBeInTheDocument();
  });

  it("without blocks the finish message does not mention them, and without a change there is no message", async () => {
    const user = userEvent.setup();
    show({ courses: [makeCourse({ title: "Git", done: 9 })] });
    await user.click(button("Ukończ lekcję"));
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany");

    toast.mockClear();
    actions.completeNext.mockResolvedValueOnce({ ok: true, updatedAt: "v9" });
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => void (await result.current.next(COURSES[0])));
    expect(toast).not.toHaveBeenCalled();
    // The screen was showing a stale course
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("useCourseActions", () => {
  it("several lessons at once: \"Nie licz czasu\" deletes the entries of the save, and \"Cofnij\" still works", async () => {
    actions.changeCourse.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2", logIds: ["l1", "l2"], grew: 90 });
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => void (await result.current.change(COURSES[0], { kind: "progress", to: 16 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono 2 lekcje · +1 h 30 min dziś");
    expect([options().action.label, options().cancel?.label]).toEqual(["Nie licz czasu", "Cofnij"]);

    await act(() => options().action.onClick());
    expect(actions.dropLessonTime).toHaveBeenCalledExactlyOnceWith(["l1", "l2"]);
    expect(options().action.label).toBe("Cofnij");
    await act(() => options().action.onClick());
    expect(actions.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("a failed \"Nie licz czasu\" shows an error and offers \"Cofnij\" again", async () => {
    actions.changeCourse.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2", logIds: ["l1", "l2"], grew: 90 });
    actions.dropLessonTime.mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => void (await result.current.change(COURSES[0], { kind: "progress", to: 16 })));
    const latest = options();
    toast.mockClear();
    await act(() => latest.action.onClick());
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    expect([options().action.label, options().cancel?.label]).toEqual(["Nie licz czasu", "Cofnij"]);
  });

  it("one lesson and finishing with one lesson do not mention time, even when the server counted it", async () => {
    actions.changeCourse.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "v2", grew: 45 });
    const data = learnData({ courses: [COURSES[0], makeCourse({ title: "Git", done: 9 })] });
    const { result } = renderHook(() => useCourseActions(data));
    await act(async () => void (await result.current.change(COURSES[0], { kind: "progress", to: 15 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono: Burp Suite — podstawy");
    await act(async () => void (await result.current.change(result.current.courses[1], { kind: "progress", to: 10 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany");
  });

  it("after a failed save the next one in the queue does not touch a course that is not visible", async () => {
    const first = deferred();
    actions.changeCourse.mockReturnValueOnce(first.promise);
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => {
      void result.current.change(COURSES[0], { kind: "removeLesson", index: 2 });
      void result.current.change(COURSES[0], { kind: "removeLesson", index: 2 });
      first.resolve({ ok: false, message: "Brak sieci" });
    });
    // A version the server does not know, so it will refuse
    expect(actions.changeCourse.mock.calls[1]).toEqual(["jpt", { kind: "removeLesson", index: 2 }, ""]);
  });

  it("\"Ukończ lekcję\" queued after \"Cofnij\" does not give the version back to later changes, and without \"Cofnij\" it does", async () => {
    const { result } = renderHook(() => useCourseActions(DATA));
    const trash = { kind: "removeLesson", index: 2 } as const;
    await act(async () => {
      void result.current.next(COURSES[0]);
      void result.current.next(COURSES[0]);
      void result.current.change(COURSES[0], trash);
    });
    expect(actions.changeCourse.mock.calls).toEqual([["jpt", trash, "v2"]]);

    await act(async () => {
      void options().action.onClick();
      void result.current.next(COURSES[0]);
      void result.current.change(COURSES[0], trash);
    });
    expect(actions.completeNext).toHaveBeenCalledTimes(3);
    expect(actions.changeCourse.mock.calls[1]).toEqual(["jpt", trash, ""]);
  });

  it("a change made during \"Cofnij\" is rejected, and after it the version from the screen counts again", async () => {
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => void (await result.current.change(COURSES[0], { kind: "removeLesson", index: 0 })));
    const undoCall = deferred();
    actions.undoCourse.mockReturnValueOnce(undoCall.promise);
    await act(async () => {
      void options().action.onClick();
      void result.current.change(result.current.courses[0], { kind: "removeLesson", index: 2 });
      void result.current.change(result.current.courses[0], { kind: "status", to: "plan" });
      // The server returns the version from before the change, which the second save would pass with
      undoCall.resolve({ ok: true, updatedAt: version("jpt") });
    });
    expect(actions.changeCourse.mock.calls[1]).toEqual(["jpt", { kind: "removeLesson", index: 2 }, ""]);

    actions.changeCourse.mockClear();
    await act(() => options().action.onClick());
    await act(async () => void (await result.current.change(result.current.courses[0], { kind: "progress", to: 3 })));
    expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("jpt", { kind: "progress", to: 3 }, version("jpt"));
  });

  it("later changes carry the version from the previous save, a repeated one in progress is not sent twice", async () => {
    const { result } = renderHook(() => useCourseActions(DATA));
    await act(async () => {
      void result.current.change(COURSES[0], { kind: "progress", to: 13 });
      void result.current.change(COURSES[0], { kind: "progress", to: 12 });
      void result.current.change(COURSES[0], { kind: "progress", to: 12 });
      // A separate queue of another course
      void result.current.change(COURSES[1], { kind: "status", to: "plan" });
    });
    expect(actions.changeCourse.mock.calls).toEqual(
      expect.arrayContaining([
        ["jpt", { kind: "progress", to: 13 }, version("jpt")],
        ["jpt", { kind: "progress", to: 12 }, expect.stringMatching(/^v/)],
        ["py", { kind: "status", to: "plan" }, version("py")],
      ]),
    );
    expect(actions.changeCourse).toHaveBeenCalledTimes(3);
    expect(result.current.courses.find((c) => c.id === "jpt")).toMatchObject({ done: 12, updatedAt: expect.stringMatching(/^v/) });
  });
});

describe("my courses", () => {
  it("\"Zacznij\" moves to \"W trakcie\" and to \"Kontynuuj naukę\"", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(button("Zacznij: Framer dla projektantów"));
    expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("fr", { kind: "status", to: "active" }, version("fr"));
    expect(screen.getByRole("tab", { name: /W trakcie/ })).toHaveAttribute("aria-selected", "true");
    expect(card(/Kontynuuj naukę/).getByRole("heading", { name: "Framer dla projektantów" })).toBeInTheDocument();
    expect(toast.mock.lastCall![0]).toBe("Zaczynasz „Framer dla projektantów”");
  });

  it("a failed \"Zacznij\" returns to the previous tab and course", async () => {
    actions.changeCourse.mockRejectedValueOnce(new Error("sieć"));
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("radio", { name: "Python od podstaw" }));
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(button("Zacznij: Framer dla projektantów"));
    expect(toast.error).toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /Planowane/ })).toHaveAttribute("aria-selected", "true");
    expect(card(/Kontynuuj naukę/).getByRole("heading", { name: "Python od podstaw" })).toBeInTheDocument();
  });

  it("menu: a deleted course disappears at once, \"Cofnij\" returns it", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button("Akcje: Jr Penetration Tester"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń kurs" }));
    expect(actions.changeCourse).toHaveBeenCalledExactlyOnceWith("jpt", { kind: "delete" }, version("jpt"));
    expect(screen.queryByRole("button", { name: "Otwórz kurs: Jr Penetration Tester" })).toBeNull();
    expect(toast.mock.lastCall![0]).toBe("Usunięto kurs „Jr Penetration Tester” i przyszłe bloki");
    await act(() => options().action.onClick());
    expect(button("Otwórz kurs: Jr Penetration Tester")).toBeInTheDocument();
  });

  it("the search covers the name and the platform", async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole("textbox", { name: "Szukaj kursu" }), "udemy");
    expect(screen.getAllByRole("button", { name: /^Otwórz kurs:.*(Python|Jr)/ })).toHaveLength(1);
    await user.type(screen.getByRole("textbox", { name: "Szukaj kursu" }), "x");
    expect(screen.getByText("Brak kursów pasujących do „udemyx”.")).toBeInTheDocument();
  });
});

describe("blocks beside the title and the week", () => {
  it("quick clicks on the goal count at once, the first and the last are saved, an error returns the confirmed one", async () => {
    const user = userEvent.setup();
    const first = deferred();
    actions.setLearnGoal.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    show();
    for (let i = 0; i < 3; i++) await user.click(button("Zwiększ cel"));
    expect(screen.getByText("8 h")).toBeInTheDocument();
    await act(async () => first.resolve({ ok: true }));
    expect(actions.setLearnGoal.mock.calls).toEqual([[6], [8]]);
    expect(screen.getByText("6 h")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("terms: four and \"Pokaż wszystkie\", a past one is \"po terminie\"", async () => {
    const user = userEvent.setup();
    show({ courses: [...COURSES, makeCourse({ id: "old", title: "Stary", due: "2026-11-10" })] });
    await user.click(button(/^Terminy/));
    const terms = within(screen.getByRole("dialog", { name: "Terminy" }));
    expect(terms.getAllByRole("listitem")).toHaveLength(4);
    expect(terms.getAllByRole("listitem")[0]).toHaveTextContent(/Stary.*po terminie/);
    await user.click(terms.getByRole("button", { name: "Pokaż wszystkie (6)" }));
    expect(terms.getAllByRole("listitem")).toHaveLength(6);
  });

  it("new minutes update \"3:20\" in the tile and in the week section", async () => {
    const { rerender } = show();
    const tile = () => screen.getByRole("group", { name: "Nauka w ostatnich 7 dniach" });
    expect(tile()).toHaveTextContent("3:20 h");
    expect(screen.getByText("3:20")).toBeInTheDocument();
    rerender(<CoursesView data={learnData({ week: DATA.week.map((d, i) => (i === 6 ? { ...d, courses: 75 } : d)) })} openCourse={null} />);
    expect(tile()).toHaveTextContent("4:05 h");
    await waitFor(() => expect(screen.getByText("4:05")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("without a reading habit it leads to adding one", () => {
    show({ readingHabits: [], week: learnData().week.map((d) => ({ ...d, reading: 0 })) });
    expect(screen.getByRole("link", { name: "Dodaj nawyk" })).toHaveAttribute("href", "/nawyki?nowy=czytanie");
  });
});

it("an empty module: the buttons beside the title are disabled with a reason", () => {
  show({ courses: [], books: [] });
  expect(screen.getByText("Nie masz kursu w trakcie")).toBeInTheDocument();
  expect(button(/^Terminy/)).toHaveAttribute("title", "Dodasz je do kursu, który nie jest ukończony");
  expect(button(/^Certyfikaty/)).toHaveAttribute("title", "Pojawią się po ukończeniu kursu");
  expect(button(/^Czytam teraz/)).toBeDisabled();
});


it("a course in the address opens the sheet, closing clears the address, and the same address opens it again", () => {
  const { result, rerender } = renderHook(({ path }) => useCoursePanel(path, COURSES), { initialProps: { path: "net" as string | null } });
  expect(result.current.panel?.id).toBe("net");
  act(() => result.current.closePanel());
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/nauka/kursy", { scroll: false });
  rerender({ path: null });
  act(() => result.current.openPanel("py"));
  act(() => result.current.closePanel());
  expect(router.replace).toHaveBeenCalledTimes(1);
  rerender({ path: "net" });
  expect(result.current.panel?.id).toBe("net");
});

it("going back to an address without a course closes the sheet from the address, and an unknown course clears the address", () => {
  const { result, rerender } = renderHook(({ path }) => useCoursePanel(path, COURSES), { initialProps: { path: "net" as string | null } });
  rerender({ path: null });
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).not.toHaveBeenCalled();
  rerender({ path: "missing" });
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/nauka/kursy", { scroll: false });
});
