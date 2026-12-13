import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
    addCourse: vi.fn(), loadStudyBusy: vi.fn(), completeNext: vi.fn(), changeCourse: vi.fn(), undoCourse: vi.fn(), dropLessonTime: vi.fn(),
    setLearnGoal: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./course-actions", () => akcje);

import type { BusySlot } from "./course-model";
import { CoursesView } from "./courses-view";
import { kurs, KURSY, learnData } from "./test-data";

const UNDO = { id: "nowy" };
beforeEach(() => {
  vi.resetAllMocks();
  akcje.addCourse.mockResolvedValue({ ok: true, id: "nowy", undo: UNDO, updatedAt: "v1" });
  akcje.changeCourse.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "v1" });
  akcje.undoCourse.mockResolvedValue({ ok: true });
  akcje.loadStudyBusy.mockResolvedValue({ ok: true, busy: [] });
});

const pole = (name: string | RegExp) => screen.getByRole("textbox", { name });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const dzien = przycisk;
const dodaj = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Dodaj kurs" });
const bledy = () => screen.getAllByRole("alert").map((e) => e.textContent);
// Zajęty wtorek 17.11 o podanej godzinie
const zajete = (startMin: number): BusySlot[] => [{ day: "2026-11-17", startMin, endMin: startMin + 60, title: "Bieg 10 km" }];

async function otworz(nazwa = "Kryptografia") {
  const user = userEvent.setup();
  const ekran = render(<CoursesView data={learnData()} openCourse={null} />);
  await user.click(screen.getAllByRole("button", { name: "Dodaj kurs" })[0]);
  if (nazwa) await user.type(pole("Nazwa kursu"), nazwa);
  return { user, ekran };
}

describe("lista lekcji", () => {
  it("wklejona ustawia i blokuje liczbę, a zapis niesie nazwy bez numerów i czasów", async () => {
    const { user } = await otworz();
    await user.type(pole("Liczba lekcji"), "24");
    await user.click(przycisk("Wklej listę lekcji"));
    await user.click(pole("Lista lekcji"));
    await user.paste("1. Wprowadzenie 08:24\n2. Szyfry klasyczne 12:10\n\nLekcja 3\n4. Funkcje skrótu 09:37\n5. TLS");
    expect(pole("Liczba lekcji")).toHaveValue("5");
    expect(pole("Liczba lekcji")).toBeDisabled();
    expect(screen.getByText("i 2 kolejne")).toBeInTheDocument();

    await user.click(dodaj());
    expect(akcje.addCourse).toHaveBeenCalledExactlyOnceWith({
      title: "Kryptografia", platform: "Udemy", lessonMin: 30, due: null, status: "plan", plan: null,
      lessons: ["Wprowadzenie", "Szyfry klasyczne", "", "Funkcje skrótu", "TLS"],
    });
  });

  it("same czasy to nie lekcje", async () => {
    const { user } = await otworz();
    await user.click(przycisk("Wklej listę lekcji"));
    await user.click(pole("Lista lekcji"));
    await user.paste("08:24\n12:10\n\n");
    await user.click(dodaj());
    expect(bledy()).toEqual(["Wklej przynajmniej jedną lekcję."]);
    expect(pole("Lista lekcji")).toHaveFocus();
    expect(akcje.addCourse).not.toHaveBeenCalled();
  });

  it("501 lekcji: błąd od razu i brak zapisu", async () => {
    const { user } = await otworz();
    await user.click(przycisk("Wklej listę lekcji"));
    await user.click(pole("Lista lekcji"));
    await user.paste(Array.from({ length: 501 }, (_, i) => `Temat ${i + 1}`).join("\n"));
    expect(bledy()).toEqual(["Lista ma 501 lekcji, limit to 500."]);
    await user.click(dodaj());
    expect(akcje.addCourse).not.toHaveBeenCalled();
  });

  it("„Podam samą liczbę” zostawia liczbę z listy", async () => {
    const { user } = await otworz();
    await user.click(przycisk("Wklej listę lekcji"));
    await user.click(pole("Lista lekcji"));
    await user.paste("A\nB\nC");
    await user.click(przycisk("Podam samą liczbę"));
    expect(pole("Liczba lekcji")).toHaveValue("3");
    expect(pole("Liczba lekcji")).toBeEnabled();
    await user.click(dodaj());
    expect(akcje.addCourse.mock.calls[0][0].lessons).toEqual(["", "", ""]);
  });
});

describe("bloki nauki", () => {
  async function zBlokami() {
    const w = await otworz();
    await w.user.type(pole("Liczba lekcji"), "10");
    await w.user.click(screen.getByRole("switch", { name: /Zaplanuj bloki/ }));
    return w;
  }

  it("podpowiada wolny termin i zapisuje go", async () => {
    akcje.loadStudyBusy.mockResolvedValue({ ok: true, busy: [1140, 1080].flatMap(zajete) });
    const { user } = await zBlokami();
    await waitFor(() => expect(dzien("poniedziałek")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByText(/jest wolny/)).toBeInTheDocument();
    await user.click(dodaj());
    expect(akcje.addCourse.mock.calls[0][0].plan).toEqual({ days: [1, 3], startMin: 1140, durationMin: 45 });
    expect(toast.mock.lastCall![0]).toBe("Dodano kurs „Kryptografia” · bloki: pn i śr, 19:00, od startu kursu");
  });

  it("spóźniona zajętość nie zmienia wybranego terminu, tylko ostrzega", async () => {
    let koniec!: (w: unknown) => void;
    akcje.loadStudyBusy.mockReturnValue(new Promise((r) => (koniec = r)));
    const { user } = await zBlokami();
    expect(screen.queryByText(/jest wolny/)).toBeNull();
    await user.click(dzien("czwartek"));
    await act(async () => koniec({ ok: true, busy: zajete(1140) }));
    expect(dzien("wtorek")).toHaveAttribute("aria-pressed", "true");
    expect(dzien("czwartek")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Wt 19:00 zajmuje „Bieg 10 km”. Możesz zapisać mimo to.")).toBeInTheDocument();
    await user.click(dodaj());
    expect(akcje.addCourse.mock.calls[0][0].plan).toEqual({ days: [2], startMin: 1140, durationMin: 45 });
  });

  it("bez odpowiedzi Kalendarza zapis działa", async () => {
    akcje.loadStudyBusy.mockRejectedValue(new Error("sieć"));
    const { user } = await zBlokami();
    expect(screen.queryByText(/jest wolny/)).toBeNull();
    await user.click(dodaj());
    expect(akcje.addCourse.mock.calls[0][0].plan).toEqual({ days: [2, 4], startMin: 1140, durationMin: 45 });
  });

  it("bez dni nic nie zapisuje", async () => {
    const { user } = await zBlokami();
    await user.click(dzien("wtorek"));
    await user.click(dzien("czwartek"));
    await user.click(dodaj());
    expect(bledy()).toEqual(["Wybierz przynajmniej jeden dzień."]);
    expect(akcje.addCourse).not.toHaveBeenCalled();
  });

  it("blok przez północ i zła godzina nie zapisują się", async () => {
    const { user } = await zBlokami();
    for (const godzina of ["23:30", "25:00"]) {
      await user.clear(pole("Godzina"));
      await user.type(pole("Godzina"), godzina);
      await user.click(dodaj());
      expect(bledy()).toEqual(["Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą."]);
      expect(pole("Godzina")).toHaveFocus();
    }
    expect(akcje.addCourse).not.toHaveBeenCalled();
    // Wyłączone bloki nie blokują zapisu
    await user.click(screen.getByRole("switch", { name: /Zaplanuj bloki/ }));
    await user.click(dodaj());
    expect(akcje.addCourse.mock.calls[0][0].plan).toBeNull();
  });
});

describe("zapis", () => {
  it("puste pola: błędy, fokus na pierwszym i brak zapisu", async () => {
    const { user } = await otworz("");
    await user.clear(pole("Długość lekcji"));
    await user.click(dodaj());
    expect(bledy()).toEqual(["Wpisz nazwę kursu.", "Podaj liczbę od 1 do 500.", "Podaj od 5 do 480 minut."]);
    expect(pole("Nazwa kursu")).toHaveFocus();
    expect(akcje.addCourse).not.toHaveBeenCalled();
  });

  it("podwójny Enter dodaje jeden kurs; zaczęty trafia do „Kontynuuj naukę”, a „Cofnij” go usuwa", async () => {
    const { user, ekran } = await otworz();
    await user.type(pole("Liczba lekcji"), "10");
    await user.click(screen.getByRole("radio", { name: "Zaczynam teraz" }));
    fireEvent.keyDown(pole("Nazwa kursu"), { key: "Enter" });
    fireEvent.keyDown(pole("Nazwa kursu"), { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(akcje.addCourse).toHaveBeenCalledTimes(1);

    ekran.rerender(<CoursesView data={learnData({ courses: [...KURSY, kurs({ id: "nowy", title: "Kryptografia" })] })} openCourse={null} />);
    expect(screen.getByRole("heading", { name: "Kryptografia" })).toBeInTheDocument();
    await act(async () => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoCourse).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("planowany otwiera swoją zakładkę, także gdy szukanie go ukrywa", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<CoursesView data={learnData()} openCourse={null} />);
    await user.type(pole("Szukaj kursu"), "Python");
    await user.click(przycisk("Dodaj kurs"));
    await user.type(pole("Nazwa kursu"), "Kryptografia");
    await user.type(pole("Liczba lekcji"), "10{Enter}");
    rerender(<CoursesView data={learnData({ courses: [...KURSY, kurs({ id: "nowy", title: "Kryptografia", status: "plan" })] })} openCourse={null} />);
    expect(await screen.findByRole("button", { name: "Otwórz kurs: Kryptografia" })).toBeInTheDocument();
  });

  it("odmowa serwera zostawia okno z danymi", async () => {
    akcje.addCourse.mockResolvedValue({ ok: false, message: "Brak sieci" });
    const { user } = await otworz();
    await user.type(pole("Liczba lekcji"), "10{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak sieci");
    expect(pole("Nazwa kursu")).toHaveValue("Kryptografia");
  });
});

describe("edycja", () => {
  async function edytuj(c = kurs({ title: "Git", due: "2026-11-01", updatedAt: "v0" })) {
    const user = userEvent.setup();
    render(<CoursesView data={learnData({ courses: [c] })} openCourse={null} />);
    await user.click(przycisk("Akcje: Git"));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    return user;
  }

  it("zapisuje dane kursu, a miniony termin może zostać", async () => {
    const user = await edytuj();
    expect(screen.queryByRole("textbox", { name: "Liczba lekcji" })).toBeNull();
    await user.clear(pole("Długość lekcji"));
    await user.type(pole("Długość lekcji"), "45");
    await user.click(screen.getByRole("radio", { name: "YouTube" }));
    await user.click(przycisk("Zapisz zmiany"));
    expect(akcje.changeCourse).toHaveBeenCalledExactlyOnceWith("k", { kind: "details", title: "Git", platform: "YouTube", lessonMin: 45, due: "2026-11-01" }, "v0");
    expect(toast.mock.lastCall![0]).toBe("Zapisano „Git”");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("termin da się usunąć, a nieudany zapis nie zamyka okna", async () => {
    akcje.changeCourse.mockResolvedValue({ ok: false, message: "Kurs zmienił się w innym oknie. Odśwież stronę." });
    const user = await edytuj();
    await user.click(przycisk("Wyczyść „Ukończ do”"));
    await user.click(przycisk("Zapisz zmiany"));
    expect(akcje.changeCourse.mock.calls[0][1].due).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Kurs zmienił się w innym oknie. Odśwież stronę.");
    expect(screen.getByRole("dialog", { name: "Edytuj kurs" })).toBeInTheDocument();
    expect(przycisk("Zapisz zmiany")).toBeEnabled();
  });
});
