import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(), setLearnGoal: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => akcje);

import { CoursesView, useCourseActions, useCoursePanel } from "./courses-view";
import { kurs, KURSY, learnData } from "./test-data";

const UNDO = { id: "u" };
const DANE = learnData();
beforeEach(() => {
  vi.resetAllMocks();
  // Każdy zapis nadaje kursowi nową wersję: v1, v2…
  let v = 0;
  const zapis = async () => ({ ok: true, undo: UNDO, updatedAt: `v${++v}` });
  akcje.completeNext.mockImplementation(zapis);
  akcje.changeCourse.mockImplementation(zapis);
  akcje.undoCourse.mockResolvedValue({ ok: true });
  akcje.dropLessonTime.mockResolvedValue({ ok: true });
  akcje.setLearnGoal.mockResolvedValue({ ok: true });
});

type Wynik = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
// Zapis, na który odpowiada test
function odroczony() {
  let koniec!: (w: Wynik) => void;
  const obietnica = new Promise<Wynik>((r) => (koniec = r));
  return { obietnica, koniec };
}
const pokaz = (o: Parameters<typeof learnData>[0] = {}, openCourse: string | null = null) => render(<CoursesView data={learnData(o)} openCourse={openCourse} />);
const karta = (nazwa: RegExp) => within(screen.getByRole("region", { name: nazwa }));
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
// Przyciski ostatniego toastu
const opcje = () => toast.mock.lastCall![1] as { action: { label: string; onClick: () => Promise<void> }; cancel?: { label: string; onClick: () => Promise<void> } };
const wersja = (id: string) => KURSY.find((c) => c.id === id)!.updatedAt;

describe("Ukończ lekcję", () => {
  it("dwa szybkie kliknięcia: dwa zapisy po kolei i dwie lekcje", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.completeNext.mockReturnValueOnce(pierwszy.obietnica);
    pokaz();

    await user.dblClick(przycisk("Ukończ lekcję"));
    expect(screen.getByText("Lekcja 17: Burp Suite — Intruder")).toBeInTheDocument();
    await waitFor(() => expect(akcje.completeNext).toHaveBeenCalledTimes(1));

    await act(async () => pierwszy.koniec({ ok: true, undo: UNDO, updatedAt: "pierwszy" }));
    expect(akcje.completeNext.mock.calls).toEqual([["jpt"], ["jpt"]]);
    expect(screen.getByText("Lekcja 17: Burp Suite — Intruder")).toBeInTheDocument();
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Ukończono: Burp Suite — podstawy", "Ukończono: Burp Suite — Repeater"]);
  });

  it("nowe dane między zapisami nie liczą lekcji drugi raz", async () => {
    const user = userEvent.setup();
    const drugi = odroczony();
    akcje.completeNext.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2" }).mockReturnValueOnce(drugi.obietnica);
    const { rerender } = pokaz();
    await user.dblClick(przycisk("Ukończ lekcję"));

    const po = (done: number, updatedAt: string) => learnData({ courses: KURSY.map((c) => (c.id === "jpt" ? { ...c, done, updatedAt } : c)) });
    rerender(<CoursesView data={po(15, "v2")} openCourse={null} />);
    expect(screen.getByText(/^Lekcja 17:/)).toBeInTheDocument();
    rerender(<CoursesView data={po(16, "v3")} openCourse={null} />);
    await act(async () => drugi.koniec({ ok: true, undo: UNDO, updatedAt: "v3" }));
    expect(screen.getByText(/^Lekcja 17:/)).toBeInTheDocument();
  });

  it("nieudany zapis oddaje lekcję i pokazuje błąd", async () => {
    const user = userEvent.setup();
    akcje.completeNext.mockResolvedValueOnce({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
    pokaz();
    await user.click(przycisk("Ukończ lekcję"));
    expect(screen.getByText("Lekcja 15: Burp Suite — podstawy")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("ostatnia lekcja kończy kurs i usuwa bloki, „Cofnij” oddaje „W trakcie”", async () => {
    const user = userEvent.setup();
    pokaz({ courses: [kurs({ title: "Git", done: 9, nextBlock: { date: "2026-11-18", startMin: 1200 } })] });
    await user.click(przycisk("Ukończ lekcję: Git"));

    expect(screen.getByText("Nie masz kursu w trakcie")).toBeInTheDocument();
    expect(karta(/Certyfikaty/).getByText("Git")).toBeInTheDocument();
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany, przyszłe bloki usunięte");

    await act(() => opcje().action.onClick());
    expect(akcje.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
    expect(przycisk("Ukończ lekcję: Git")).toBeInTheDocument();
    expect(karta(/Kontynuuj naukę/).getByText("Lekcja 10")).toBeInTheDocument();
  });

  it("bez bloków komunikat o ukończeniu nie wspomina o nich, a bez zmiany nie ma komunikatu", async () => {
    const user = userEvent.setup();
    pokaz({ courses: [kurs({ title: "Git", done: 9 })] });
    await user.click(przycisk("Ukończ lekcję"));
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany");

    toast.mockClear();
    akcje.completeNext.mockResolvedValueOnce({ ok: true, updatedAt: "v9" });
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => void (await result.current.next(KURSY[0])));
    expect(toast).not.toHaveBeenCalled();
    // Ekran pokazywał nieaktualny kurs
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("useCourseActions", () => {
  it("kilka lekcji naraz: „Nie licz czasu” kasuje wpisy z zapisu, a „Cofnij” dalej działa", async () => {
    akcje.changeCourse.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2", logIds: ["l1", "l2"], grew: 90 });
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => void (await result.current.change(KURSY[0], { kind: "progress", to: 16 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono 2 lekcje · +1 h 30 min dziś");
    expect([opcje().action.label, opcje().cancel?.label]).toEqual(["Nie licz czasu", "Cofnij"]);

    await act(() => opcje().action.onClick());
    expect(akcje.dropLessonTime).toHaveBeenCalledExactlyOnceWith(["l1", "l2"]);
    expect(opcje().action.label).toBe("Cofnij");
    await act(() => opcje().action.onClick());
    expect(akcje.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("nieudane „Nie licz czasu” pokazuje błąd i znów daje „Cofnij”", async () => {
    akcje.changeCourse.mockResolvedValueOnce({ ok: true, undo: UNDO, updatedAt: "v2", logIds: ["l1", "l2"], grew: 90 });
    akcje.dropLessonTime.mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => void (await result.current.change(KURSY[0], { kind: "progress", to: 16 })));
    const ostatnie = opcje();
    toast.mockClear();
    await act(() => ostatnie.action.onClick());
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    expect([opcje().action.label, opcje().cancel?.label]).toEqual(["Nie licz czasu", "Cofnij"]);
  });

  it("jedna lekcja i ukończenie jedną lekcją nie mówią o czasie, nawet gdy serwer go policzył", async () => {
    akcje.changeCourse.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "v2", grew: 45 });
    const dane = learnData({ courses: [KURSY[0], kurs({ title: "Git", done: 9 })] });
    const { result } = renderHook(() => useCourseActions(dane));
    await act(async () => void (await result.current.change(KURSY[0], { kind: "progress", to: 15 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono: Burp Suite — podstawy");
    await act(async () => void (await result.current.change(result.current.courses[1], { kind: "progress", to: 10 })));
    expect(toast.mock.lastCall![0]).toBe("Ukończono kurs „Git” — certyfikat dodany");
  });

  it("po nieudanym zapisie następny z kolejki nie rusza kursu, którego nie widać", async () => {
    const pierwszy = odroczony();
    akcje.changeCourse.mockReturnValueOnce(pierwszy.obietnica);
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => {
      void result.current.change(KURSY[0], { kind: "removeLesson", index: 2 });
      void result.current.change(KURSY[0], { kind: "removeLesson", index: 2 });
      pierwszy.koniec({ ok: false, message: "Brak sieci" });
    });
    // Wersja, której serwer nie zna, więc odmówi
    expect(akcje.changeCourse.mock.calls[1]).toEqual(["jpt", { kind: "removeLesson", index: 2 }, ""]);
  });

  it("„Ukończ lekcję” w kolejce za „Cofnij” nie przywraca wersji następnym zmianom, a bez „Cofnij” ją podaje", async () => {
    const { result } = renderHook(() => useCourseActions(DANE));
    const kosz = { kind: "removeLesson", index: 2 } as const;
    await act(async () => {
      void result.current.next(KURSY[0]);
      void result.current.next(KURSY[0]);
      void result.current.change(KURSY[0], kosz);
    });
    expect(akcje.changeCourse.mock.calls).toEqual([["jpt", kosz, "v2"]]);

    await act(async () => {
      void opcje().action.onClick();
      void result.current.next(KURSY[0]);
      void result.current.change(KURSY[0], kosz);
    });
    expect(akcje.completeNext).toHaveBeenCalledTimes(3);
    expect(akcje.changeCourse.mock.calls[1]).toEqual(["jpt", kosz, ""]);
  });

  it("zmiana zrobiona w trakcie „Cofnij” jest odrzucana, a po nim liczy się znów wersja z ekranu", async () => {
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => void (await result.current.change(KURSY[0], { kind: "removeLesson", index: 0 })));
    const cofniecie = odroczony();
    akcje.undoCourse.mockReturnValueOnce(cofniecie.obietnica);
    await act(async () => {
      void opcje().action.onClick();
      void result.current.change(result.current.courses[0], { kind: "removeLesson", index: 2 });
      void result.current.change(result.current.courses[0], { kind: "status", to: "plan" });
      // Serwer oddaje wersję sprzed zmiany, którą drugi zapis by przeszedł
      cofniecie.koniec({ ok: true, updatedAt: wersja("jpt") });
    });
    expect(akcje.changeCourse.mock.calls[1]).toEqual(["jpt", { kind: "removeLesson", index: 2 }, ""]);

    akcje.changeCourse.mockClear();
    await act(() => opcje().action.onClick());
    await act(async () => void (await result.current.change(result.current.courses[0], { kind: "progress", to: 3 })));
    expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("jpt", { kind: "progress", to: 3 }, wersja("jpt"));
  });

  it("kolejne zmiany niosą wersję z poprzedniego zapisu, powtórzona w toku nie idzie drugi raz", async () => {
    const { result } = renderHook(() => useCourseActions(DANE));
    await act(async () => {
      void result.current.change(KURSY[0], { kind: "progress", to: 13 });
      void result.current.change(KURSY[0], { kind: "progress", to: 12 });
      void result.current.change(KURSY[0], { kind: "progress", to: 12 });
      // Osobna kolejka innego kursu
      void result.current.change(KURSY[1], { kind: "status", to: "plan" });
    });
    expect(akcje.changeCourse.mock.calls).toEqual(
      expect.arrayContaining([
        ["jpt", { kind: "progress", to: 13 }, wersja("jpt")],
        ["jpt", { kind: "progress", to: 12 }, expect.stringMatching(/^v/)],
        ["py", { kind: "status", to: "plan" }, wersja("py")],
      ]),
    );
    expect(akcje.changeCourse).toHaveBeenCalledTimes(3);
    expect(result.current.courses.find((c) => c.id === "jpt")).toMatchObject({ done: 12, updatedAt: expect.stringMatching(/^v/) });
  });
});

describe("Moje kursy", () => {
  it("„Zacznij” przenosi do „W trakcie” i do „Kontynuuj naukę”", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(przycisk("Zacznij: Framer dla projektantów"));
    expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("fr", { kind: "status", to: "active" }, wersja("fr"));
    expect(screen.getByRole("tab", { name: /W trakcie/ })).toHaveAttribute("aria-selected", "true");
    expect(karta(/Kontynuuj naukę/).getByRole("heading", { name: "Framer dla projektantów" })).toBeInTheDocument();
    expect(toast.mock.lastCall![0]).toBe("Zaczynasz „Framer dla projektantów”");
  });

  it("nieudane „Zacznij” wraca do poprzedniej zakładki i kursu", async () => {
    akcje.changeCourse.mockRejectedValueOnce(new Error("sieć"));
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Python od podstaw" }));
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(przycisk("Zacznij: Framer dla projektantów"));
    expect(toast.error).toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /Planowane/ })).toHaveAttribute("aria-selected", "true");
    expect(karta(/Kontynuuj naukę/).getByRole("heading", { name: "Python od podstaw" })).toBeInTheDocument();
  });

  it("menu: usunięty kurs znika od razu, „Cofnij” go oddaje", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Akcje: Jr Penetration Tester"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń kurs" }));
    expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("jpt", { kind: "delete" }, wersja("jpt"));
    expect(screen.queryByRole("button", { name: "Otwórz kurs: Jr Penetration Tester" })).toBeNull();
    expect(toast.mock.lastCall![0]).toBe("Usunięto kurs „Jr Penetration Tester” i przyszłe bloki");
    await act(() => opcje().action.onClick());
    expect(przycisk("Otwórz kurs: Jr Penetration Tester")).toBeInTheDocument();
  });

  it("szukanie działa w nazwie i platformie", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.type(screen.getByRole("textbox", { name: "Szukaj kursu" }), "udemy");
    expect(screen.getAllByRole("button", { name: /^Otwórz kurs:.*(Python|Jr)/ })).toHaveLength(1);
    await user.type(screen.getByRole("textbox", { name: "Szukaj kursu" }), "x");
    expect(screen.getByText("Brak kursów pasujących do „udemyx”.")).toBeInTheDocument();
  });
});

describe("Prawa kolumna", () => {
  it("szybkie kliknięcia celu liczą się od razu, zapisuje się pierwsze i ostatnie, błąd oddaje potwierdzony", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.setLearnGoal.mockReturnValueOnce(pierwszy.obietnica).mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    pokaz();
    for (let i = 0; i < 3; i++) await user.click(przycisk("Zwiększ cel"));
    expect(screen.getByText("8 h")).toBeInTheDocument();
    await act(async () => pierwszy.koniec({ ok: true }));
    expect(akcje.setLearnGoal.mock.calls).toEqual([[6], [8]]);
    expect(screen.getByText("6 h")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("terminy: cztery i „Pokaż wszystkie”, miniony jest „po terminie”", async () => {
    const user = userEvent.setup();
    pokaz({ courses: [...KURSY, kurs({ id: "stary", title: "Stary", due: "2026-11-10" })] });
    const terminy = karta(/Terminy/);
    expect(terminy.getAllByRole("listitem")).toHaveLength(4);
    expect(terminy.getAllByRole("listitem")[0]).toHaveTextContent(/Stary.*po terminie/);
    await user.click(terminy.getByRole("button", { name: "Pokaż wszystkie (6)" }));
    expect(terminy.getAllByRole("listitem")).toHaveLength(6);
  });

  it("nowe minuty przeliczają „3:20” na obu kartach", async () => {
    const { rerender } = pokaz();
    expect(screen.getAllByText("3:20")).toHaveLength(2);
    rerender(<CoursesView data={learnData({ week: DANE.week.map((d, i) => (i === 6 ? { ...d, courses: 75 } : d)) })} openCourse={null} />);
    await waitFor(() => expect(screen.getAllByText("4:05")).toHaveLength(2), { timeout: 3000 });
  });

  it("bez nawyku czytania prowadzi do jego dodania", () => {
    pokaz({ readingHabits: [], week: learnData().week.map((d) => ({ ...d, reading: 0 })) });
    expect(screen.getByRole("link", { name: "Dodaj nawyk" })).toHaveAttribute("href", "/nawyki?nowy=czytanie");
  });
});

it("pusty moduł: teksty pustych kart zamiast list", () => {
  pokaz({ courses: [], books: [] });
  expect(screen.getByText("Brak terminów.")).toBeInTheDocument();
  expect(screen.getByText("Ukończ kurs, żeby pojawił się tutaj.")).toBeInTheDocument();
  expect(screen.getByText("Nie masz kursu w trakcie")).toBeInTheDocument();
  expect(przycisk("Dodaj termin")).toBeDisabled();
});

it("?kurs= otwiera panel, zamknięcie czyści adres, a ten sam adres otwiera go drugi raz", () => {
  const { result, rerender } = renderHook(({ adres }) => useCoursePanel(adres, KURSY), { initialProps: { adres: "net" as string | null } });
  expect(result.current.panel?.id).toBe("net");
  act(() => result.current.closePanel());
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/nauka/kursy", { scroll: false });
  rerender({ adres: null });
  act(() => result.current.openPanel("py"));
  act(() => result.current.closePanel());
  expect(router.replace).toHaveBeenCalledTimes(1);
  rerender({ adres: "net" });
  expect(result.current.panel?.id).toBe("net");
});

it("„Wstecz” do adresu bez ?kurs zamyka panel z adresu, a nieznany kurs czyści adres", () => {
  const { result, rerender } = renderHook(({ adres }) => useCoursePanel(adres, KURSY), { initialProps: { adres: "net" as string | null } });
  rerender({ adres: null });
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).not.toHaveBeenCalled();
  rerender({ adres: "nie-ma" });
  expect(result.current.panel).toBeUndefined();
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/nauka/kursy", { scroll: false });
});
