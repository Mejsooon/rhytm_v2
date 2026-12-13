import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
    completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(), loadStudyBusy: vi.fn(),
    saveTerm: vi.fn(), setTermDone: vi.fn(), deleteTerm: vi.fn(), restoreTerm: vi.fn(), undoTerm: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => akcje);

import { CoursesView } from "./courses-view";
import { kurs, KURSY, learnData } from "./test-data";

const UNDO = { id: "u" };
const JPT = KURSY[0];
const MINIONY = { id: "stary", courseId: "k", name: "Kolokwium", date: "2026-11-05", startMin: 600, done: false };
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  akcje.changeCourse.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `v${++v}` }));
  akcje.undoCourse.mockResolvedValue({ ok: true });
  akcje.loadStudyBusy.mockResolvedValue({ ok: true, busy: [] });
  akcje.saveTerm.mockResolvedValue({ ok: true, id: "nowy" });
  for (const a of [akcje.setTermDone, akcje.deleteTerm, akcje.restoreTerm, akcje.undoTerm]) a.mockResolvedValue({ ok: true });
});

// Panel otwarty z adresu; `c` zastępuje kursy z makiety jednym
function otworz(id = "jpt", c?: ReturnType<typeof kurs>) {
  const user = userEvent.setup();
  render(<CoursesView data={learnData(c && { courses: [c] })} openCourse={c?.id ?? id} />);
  return user;
}
const panel = () => screen.queryByRole("dialog");
const wPanelu = () => within(screen.getByRole("dialog"));
const przycisk = (name: string | RegExp) => wPanelu().getByRole("button", { name });
const pole = (name: string | RegExp) => wPanelu().getByRole("textbox", { name });
const lekcja = (name: string) => wPanelu().getByRole("checkbox", { name });
const zmiany = () => akcje.changeCourse.mock.calls.map((x) => x[1]);
const tekstToastu = () => toast.mock.lastCall![0];
const cofnij = () => act(() => toast.mock.lastCall![1].action.onClick());

describe("postęp", () => {
  it("zaznaczenie lekcji kończy ją i wcześniejsze, odznaczenie cofa od niej w górę", async () => {
    const user = otworz();
    await user.click(lekcja("Burp Suite — Intruder"));
    expect(zmiany()).toEqual([{ kind: "progress", to: 17 }]);
    expect(lekcja("Burp Suite — podstawy")).toBeChecked();

    await user.click(lekcja("Content discovery"));
    expect(zmiany()[1]).toEqual({ kind: "progress", to: 9 });
    expect(lekcja("Content discovery")).not.toBeChecked();
    expect(lekcja("OWASP Top 10 — przegląd")).toBeChecked();
  });

  it("ukończony kurs nie ma czego kończyć", () => {
    otworz("lin");
    expect(przycisk("Ukończ następną")).toBeDisabled();
    expect(wPanelu().getByText("brak, kurs ukończony")).toBeInTheDocument();
    expect(wPanelu().queryByRole("button", { name: /Zaplanuj|Zmień$/ })).toBeNull();
  });
});

describe("nazwy i lista lekcji", () => {
  it("Esc w polu nazwy nie zamyka panelu i nic nie zapisuje, drugi Esc zamyka", async () => {
    const user = otworz();
    await user.click(przycisk("Zmień nazwę lekcji 3: Metodologia: rozpoznanie"));
    await user.type(pole("Zmień nazwę lekcji 3"), " OSINT{Escape}");
    expect(wPanelu().queryByRole("textbox")).toBeNull();
    expect(przycisk("Zmień nazwę lekcji 3: Metodologia: rozpoznanie")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(panel()).toBeNull();
    expect(akcje.changeCourse).not.toHaveBeenCalled();
  });

  it("Enter i opuszczenie pola zapisują raz, bez zmiany nie ma zapisu", async () => {
    const user = otworz("k", kurs({ lessons: ["A", "B", ""] }));
    await user.click(przycisk("Zmień nazwę lekcji 1: A"));
    await user.type(pole("Zmień nazwę lekcji 1"), "1{Enter}");
    await user.click(przycisk("Zmień nazwę lekcji 2: B"));
    await user.clear(pole("Zmień nazwę lekcji 2"));
    // Klik w inną nazwę zapisuje poprzednią
    await user.click(przycisk("Zmień nazwę lekcji 3"));
    await user.type(pole("Zmień nazwę lekcji 3"), "  ");
    await user.click(wPanelu().getByText("Status"));
    expect(zmiany()).toEqual([
      { kind: "lessons", lessons: ["A1", "B", ""] },
      { kind: "lessons", lessons: ["A1", "", ""] },
    ]);
    expect(toast.mock.calls.map((x) => x[0])).toEqual(["Zmieniono nazwę lekcji 1", "Lekcja 2 jest bez nazwy"]);
  });

  it("„Anuluj zmianę” nie zapisuje, a klik w tło zapisuje i zamyka panel", async () => {
    const user = otworz("k", kurs({ lessons: ["A", "B"] }));
    await user.click(przycisk("Zmień nazwę lekcji 1: A"));
    await user.type(pole("Zmień nazwę lekcji 1"), "x");
    await user.click(przycisk("Anuluj zmianę"));
    expect(akcje.changeCourse).not.toHaveBeenCalled();

    await user.click(przycisk("Zmień nazwę lekcji 1: A"));
    await user.type(pole("Zmień nazwę lekcji 1"), "x");
    await user.click(document.querySelector("[data-slot=sheet-overlay]")!);
    await waitFor(() => expect(panel()).toBeNull());
    expect(zmiany()).toEqual([{ kind: "lessons", lessons: ["Ax", "B"] }]);
  });

  it("lista przesunięta pod otwartym polem: nietknięte nic nie robi, zmienione się nie zapisuje", async () => {
    const user = userEvent.setup();
    const widok = (lessons: string[]) => <CoursesView data={learnData({ courses: [kurs({ lessons })] })} openCourse="k" />;
    for (const dopisek of ["", "x"]) {
      const { rerender, unmount } = render(widok(["A", "B", "C"]));
      await user.click(przycisk("Zmień nazwę lekcji 2: B"));
      if (dopisek) await user.type(pole("Zmień nazwę lekcji 2"), dopisek);
      rerender(widok(["B", "C"]));
      await user.click(wPanelu().getByText("Status"));
      expect(wPanelu().queryByRole("textbox")).toBeNull();
      expect(akcje.changeCourse).not.toHaveBeenCalled();
      expect(toast.error.mock.calls).toEqual(dopisek ? [["Lista lekcji się zmieniła. Spróbuj ponownie."]] : []);
      unmount();
    }
  });

  it("przesunięcie wśród lekcji bez nazw też nie zapisuje nazwy w złym miejscu", async () => {
    const user = userEvent.setup();
    const widok = (n: number) => <CoursesView data={learnData({ courses: [kurs({ lessons: Array(n).fill("") })] })} openCourse="k" />;
    const { rerender } = render(widok(4));
    await user.click(przycisk("Zmień nazwę lekcji 2"));
    await user.type(pole("Zmień nazwę lekcji 2"), "B");
    rerender(widok(3));
    await user.keyboard("{Enter}");
    expect(akcje.changeCourse).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("lekcja z otwartym polem znika z listy: komunikat tylko po zmianie tekstu, a pole nie wraca z dłuższą listą", async () => {
    const user = userEvent.setup();
    const widok = (lessons: string[]) => <CoursesView data={learnData({ courses: [kurs({ lessons })] })} openCourse="k" />;
    for (const dopisek of ["", "x"]) {
      const { rerender, unmount } = render(widok(["A", "B", "C"]));
      await user.click(przycisk("Zmień nazwę lekcji 3: C"));
      if (dopisek) await user.type(pole("Zmień nazwę lekcji 3"), dopisek);
      rerender(widok(["A", "B"]));
      expect(toast.error.mock.calls).toEqual(dopisek ? [["Lista lekcji się zmieniła. Spróbuj ponownie."]] : []);
      rerender(widok(["A", "B", "C"]));
      expect(wPanelu().queryByRole("textbox")).toBeNull();
      unmount();
    }
    expect(akcje.changeCourse).not.toHaveBeenCalled();
  });

  it("dodana lekcja ma od razu pole nazwy, a ukończony kurs wraca do „W trakcie”", async () => {
    const user = otworz("k", kurs({ lessons: ["A"], done: 1, status: "fin", finishedOn: "2026-11-03" }));
    await user.click(przycisk("Dodaj lekcję"));
    expect(tekstToastu()).toBe("Dodano lekcję 2 · kurs wraca do „W trakcie”");
    await user.type(pole("Zmień nazwę lekcji 2"), "B{Enter}");
    expect(zmiany()).toEqual([
      { kind: "lessons", lessons: ["A", ""] },
      { kind: "lessons", lessons: ["A", "B"] },
    ]);
  });

  it("podwójny klik usuwa jedną lekcję, a ostatniej nie da się usunąć", async () => {
    const user = otworz("k", kurs({ lessons: ["A", "B", "C"] }));
    await user.dblClick(przycisk("Usuń lekcję 1"));
    expect(zmiany()).toEqual([{ kind: "removeLesson", index: 0 }]);
    await user.click(przycisk("Usuń lekcję 2"));
    expect(zmiany()).toHaveLength(2);
    expect(wPanelu().getAllByRole("checkbox")).toHaveLength(1);
    expect(wPanelu().queryByRole("button", { name: /^Usuń lekcję/ })).toBeNull();
  });

  it("krótsza lista ostrzega, że kurs będzie ukończony, i zapisuje się po wyczyszczeniu", async () => {
    const user = otworz("k", kurs({ lessons: ["A", "", "C", "D"], done: 3 }));
    await user.click(przycisk("Edytuj całą listę"));
    expect(pole("Lista lekcji")).toHaveValue("A\nLekcja 2\nC\nD");
    await user.clear(pole("Lista lekcji"));
    await user.click(przycisk("Zapisz listę"));
    expect(wPanelu().getByRole("alert")).toHaveTextContent("Wklej przynajmniej jedną lekcję.");

    await user.click(pole("Lista lekcji"));
    await user.paste("1. A 08:24\n2. B 01:10");
    expect(wPanelu().getByText("Masz ukończone 3 lekcje, a lista ma 2. Po zapisie kurs będzie ukończony.")).toBeInTheDocument();
    await user.click(przycisk("Zapisz listę"));
    expect(zmiany()).toEqual([{ kind: "lessons", lessons: ["A", "B"] }]);
    expect(tekstToastu()).toBe("Zapisano listę: 2 lekcje · kurs ukończony");
    expect(wPanelu().queryByRole("textbox")).toBeNull();
  });

  it("nieudany zapis listy zostawia wklejony tekst", async () => {
    akcje.changeCourse.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const user = otworz("k", kurs({ lessons: ["", ""] }));
    await user.click(przycisk("Wklej listę lekcji"));
    await user.type(pole("Lista lekcji"), "Wstęp");
    await user.click(przycisk("Zapisz listę"));
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    expect(pole("Lista lekcji")).toHaveValue("Wstęp");
    expect(przycisk("Zapisz listę")).toBeEnabled();
  });
});

it("„Ukończ następną” przy otwartej liście nie blokuje jej zapisu", async () => {
  akcje.completeNext.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "po-lekcji" });
  const user = otworz("k", kurs({ lessons: ["A", "B", "C"], updatedAt: "v1" }));
  await user.click(przycisk("Edytuj całą listę"));
  await user.type(pole("Lista lekcji"), "1");
  await user.click(przycisk("Ukończ następną"));
  await user.click(przycisk("Zapisz listę"));
  expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "lessons", lessons: ["A", "B", "C1"] }, "po-lekcji");
  expect(wPanelu().queryByRole("textbox")).toBeNull();
});

it("lekcje zmienione po otwarciu całej listy: zapis niesie wersję z otwarcia, a odmowa zostawia tekst", async () => {
  akcje.changeCourse.mockResolvedValue({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
  const user = userEvent.setup();
  const widok = (lessons: string[], updatedAt: string) => <CoursesView data={learnData({ courses: [kurs({ lessons, updatedAt })] })} openCourse="k" />;
  const { rerender } = render(widok(["A", "B"], "v1"));
  await user.click(przycisk("Edytuj całą listę"));
  await user.type(pole("Lista lekcji"), "1");
  rerender(widok(["A", "B", "C"], "v2"));
  await user.click(przycisk("Zapisz listę"));
  expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "lessons", lessons: ["A", "B1"] }, "v1");
  expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
  expect(pole("Lista lekcji")).toHaveValue("A\nB1");
});

describe("bloki nauki", () => {
  it("„Zaplanuj” podpowiada wolny termin, pomijając bloki tego kursu", async () => {
    akcje.loadStudyBusy.mockResolvedValue({ ok: true, busy: [{ day: "2026-11-17", startMin: 1140, endMin: 1200, title: "Bieg" }] });
    const user = otworz("fr");
    await user.click(przycisk("Zaplanuj"));
    expect(akcje.loadStudyBusy).toHaveBeenCalledWith("fr");
    await waitFor(() => expect(przycisk("poniedziałek")).toHaveAttribute("aria-pressed", "true"));
    await user.click(przycisk("Zapisz termin"));
    expect(zmiany()).toEqual([{ kind: "plan", plan: { days: [1, 3], startMin: 1140, durationMin: 45 } }]);
    expect(tekstToastu()).toBe("Bloki nauki: pn i śr, 19:00, od startu kursu");
    expect(wPanelu().getByText("pn i śr, 19:00 · 45 min · od startu kursu")).toBeInTheDocument();
  });

  it("„Zmień” zaczyna od terminu z Kalendarza, a „Usuń bloki” go kasuje", async () => {
    const user = otworz();
    await user.click(przycisk("Zmień"));
    expect(pole("Godzina")).toHaveValue("20:00");
    await user.clear(pole("Godzina"));
    await user.click(przycisk("Zapisz termin"));
    expect(wPanelu().getByRole("alert")).toHaveTextContent(/Wpisz godzinę/);
    expect(akcje.changeCourse).not.toHaveBeenCalled();

    await user.click(przycisk("Usuń bloki"));
    expect(zmiany()).toEqual([{ kind: "plan", plan: null }]);
    expect(tekstToastu()).toBe("Usunięto przyszłe bloki kursu „Jr Penetration Tester”");
    expect(przycisk("Zaplanuj")).toBeInTheDocument();
  });
});

describe("terminy", () => {
  it("nowy termin: wczoraj jest niedostępne, bez nazwy i daty nie ma zapisu", async () => {
    const user = otworz();
    await user.click(przycisk("Dodaj termin"));
    await user.type(pole("Godzina"), "25:00");
    await user.click(przycisk("Dodaj termin"));
    expect(wPanelu().getAllByRole("alert").map((e) => e.textContent)).toEqual([
      "Wpisz nazwę terminu.", "Wybierz datę, nie wcześniej niż dziś.", "Wpisz godzinę jako gg:mm albo zostaw puste.",
    ]);
    expect(akcje.saveTerm).not.toHaveBeenCalled();

    await user.type(pole("Nazwa"), "Egzamin");
    await user.clear(pole("Godzina"));
    await user.type(pole("Godzina"), "9:30");
    await user.click(przycisk(/^Data:/));
    const dni = within(screen.getByRole("dialog", { name: "Wybierz datę" }));
    expect(dni.getByRole("button", { name: /16 listopada/ })).toBeDisabled();
    await user.click(dni.getByRole("button", { name: /18 listopada/ }));
    await user.click(przycisk("Dodaj termin"));
    expect(akcje.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: null, courseId: "jpt", name: "Egzamin", date: "2026-11-18", startMin: 570 });
    expect(tekstToastu()).toBe("Dodano termin „Egzamin” · 18.11, 09:30");
    expect(przycisk("Edytuj termin: Egzamin")).toBeInTheDocument();
    await cofnij();
    expect(akcje.deleteTerm).toHaveBeenCalledExactlyOnceWith("nowy");
    expect(wPanelu().queryByText(/Egzamin · /)).toBeNull();
  });

  it("miniony termin: zmiana nazwy bez zmiany daty przechodzi, „Cofnij” oddaje poprzedni", async () => {
    akcje.saveTerm.mockResolvedValue({ ok: true, id: "stary", before: MINIONY });
    const user = otworz("k", kurs({ terms: [MINIONY] }));
    expect(wPanelu().getByText("po terminie")).toBeInTheDocument();
    await user.click(przycisk("Edytuj termin: Kolokwium"));
    await user.type(pole("Nazwa"), " 1{Enter}");
    expect(akcje.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: "stary", courseId: "k", name: "Kolokwium 1", date: "2026-11-05", startMin: 600 });
    expect(przycisk("Edytuj termin: Kolokwium 1")).toBeInTheDocument();
    await cofnij();
    expect(akcje.undoTerm).toHaveBeenCalledExactlyOnceWith(MINIONY);
    expect(przycisk("Edytuj termin: Kolokwium")).toBeInTheDocument();
  });

  it("odmowa serwera zostawia formularz, a Esc zamyka najpierw jego", async () => {
    akcje.saveTerm.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const user = otworz("k", kurs({ terms: [MINIONY] }));
    await user.click(przycisk("Edytuj termin: Kolokwium"));
    await user.type(pole("Nazwa"), " 1{Enter}");
    expect(await wPanelu().findByRole("alert")).toHaveTextContent("Brak sieci");
    expect(przycisk("Edytuj termin: Kolokwium")).toBeInTheDocument();
    expect(przycisk("Zapisz termin")).toBeEnabled();
    await user.keyboard("{Escape}");
    expect(wPanelu().queryByRole("textbox")).toBeNull();
  });

  it("zapis kończący się po zamknięciu formularza: błąd w toaście, a sukces nie zamyka następnego", async () => {
    const user = otworz("net");
    for (const wynik of [{ ok: false, message: "Brak sieci" }, { ok: true, id: "m7" }]) {
      let koniec!: (w: unknown) => void;
      akcje.saveTerm.mockReturnValueOnce(new Promise((r) => (koniec = r)));
      await user.click(przycisk("Edytuj termin: Test modułu 7"));
      await user.type(pole("Nazwa"), "a{Enter}");
      await user.click(przycisk("Edytuj termin: Test modułu 8"));
      await act(async () => koniec(wynik));
      expect(pole("Nazwa")).toHaveValue("Test modułu 8");
      expect(wPanelu().queryByRole("alert")).toBeNull();
    }
    expect(toast.error.mock.calls).toEqual([["Brak sieci"]]);
  });

  it("ponowny klik w edytowany termin nie przeszkadza zamknąć formularza po zapisie", async () => {
    let koniec!: (w: unknown) => void;
    akcje.saveTerm.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    const user = otworz("net");
    await user.click(przycisk("Edytuj termin: Test modułu 8"));
    await user.type(pole("Nazwa"), "a{Enter}");
    await user.click(przycisk("Edytuj termin: Test modułu 8a"));
    await act(async () => koniec({ ok: true, id: "m8" }));
    expect(wPanelu().queryByRole("textbox")).toBeNull();
  });

  it("odhaczenie działa od razu, szybkie kliknięcia zapisują się po kolei", async () => {
    let koniec!: (w: unknown) => void;
    akcje.setTermDone.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    const user = otworz("net");
    const m7 = () => wPanelu().getByRole("checkbox", { name: /Test modułu 7/ });
    await user.click(m7());
    expect(m7()).toBeChecked();
    await user.click(m7());
    expect(m7()).not.toBeChecked();
    expect(akcje.setTermDone.mock.calls).toEqual([["m7", true]]);
    await act(async () => koniec({ ok: true }));
    expect(akcje.setTermDone.mock.calls).toEqual([["m7", true], ["m7", false]]);
    expect(m7()).not.toBeChecked();
    expect(toast.mock.calls.map((x) => x[0])).toEqual(["Odhaczono „Test modułu 7”", "Cofnięto „Test modułu 7”"]);
  });

  it("usunięty termin znika, nieudane usunięcie go oddaje, a „Cofnij” przywraca", async () => {
    akcje.deleteTerm.mockResolvedValueOnce({ ok: false, message: "Brak sieci" });
    const user = otworz("net");
    await user.click(przycisk("Usuń termin: Test modułu 8"));
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
    await user.click(przycisk("Usuń termin: Test modułu 8"));
    expect(wPanelu().queryByText("Test modułu 8")).toBeNull();
    await cofnij();
    expect(akcje.restoreTerm).toHaveBeenCalledExactlyOnceWith("m8");
    expect(wPanelu().getByText("Test modułu 8")).toBeInTheDocument();
  });

  it("okno z karty „Terminy”: kurs z „Kontynuuj naukę”, da się wybrać inny nieukończony", async () => {
    const user = userEvent.setup();
    render(<CoursesView data={learnData()} openCourse={null} />);
    await user.click(screen.getByRole("button", { name: "Dodaj termin" }));
    expect(wPanelu().getByRole("radio", { name: JPT.title })).toBeChecked();
    expect(wPanelu().queryByRole("radio", { name: "Git i GitHub" })).toBeNull();
    await user.click(wPanelu().getByRole("radio", { name: "Matematyka dyskretna" }));
    await user.type(pole("Nazwa"), "Egzamin");
    await user.click(przycisk(/^Data:/));
    await user.click(within(screen.getByRole("dialog", { name: "Wybierz datę" })).getByRole("button", { name: /17 listopada/ }));
    await user.click(przycisk("Dodaj termin"));
    expect(akcje.saveTerm).toHaveBeenCalledExactlyOnceWith({ id: null, courseId: "mat", name: "Egzamin", date: "2026-11-17", startMin: null });
    await waitFor(() => expect(panel()).toBeNull());
    expect(screen.getByRole("button", { name: /^Otwórz kurs: Egzamin/ })).toBeInTheDocument();
  });
});

it("„Usuń kurs” zamyka panel, a „Cofnij” oddaje kurs", async () => {
  const user = otworz();
  await user.click(przycisk("Usuń kurs"));
  expect(panel()).toBeNull();
  expect(router.replace).toHaveBeenCalledWith("/nauka/kursy", { scroll: false });
  expect(screen.queryByRole("button", { name: `Otwórz kurs: ${JPT.title}` })).toBeNull();
  expect(tekstToastu()).toBe("Usunięto kurs „Jr Penetration Tester” i przyszłe bloki");
  await cofnij();
  expect(akcje.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  expect(screen.getByRole("button", { name: `Otwórz kurs: ${JPT.title}` })).toBeInTheDocument();
  expect(panel()).toBeNull();
});

it("„Edytuj” otwiera okno kursu nad panelem, a jego zamknięcie zostawia panel", async () => {
  const user = otworz();
  await user.click(przycisk("Edytuj"));
  expect(screen.getByRole("dialog", { name: "Edytuj kurs" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: JPT.title })).toBeInTheDocument();
});
