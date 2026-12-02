import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  replace,
  toastError,
  setHabitCheck,
  createHabit,
  updateHabit,
  saveSleepLog,
  setHabitPinned,
  toastSuccess,
} = vi.hoisted(() => ({
  replace: vi.fn(),
  toastError: vi.fn(),
  setHabitCheck: vi.fn(),
  createHabit: vi.fn(),
  updateHabit: vi.fn(),
  saveSleepLog: vi.fn(),
  setHabitPinned: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }));
vi.mock("./actions", () => ({
  setHabitCheck,
  createHabit,
  updateHabit,
  saveSleepLog,
  setHabitPinned,
}));
// Drzewo telefonu (w DOM obok webu) ma własne testy; tu sprawdzamy web
vi.mock("./mobile/m-habits", () => ({ MHabits: () => null }));

import { HabitsView } from "./habits-view";
import type { HabitsPageData } from "./load-habits";

function dane(): HabitsPageData {
  return {
    today: "2026-11-17",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    habits: [
      {
        id: "h1",
        name: "Woda 2 l",
        remindAt: null,
        showOnToday: true,
        createdAt: "",
        schedules: [
          {
            validFrom: "2026-11-01",
            type: "daily",
            weekdays: [],
            timesPerWeek: null,
          },
        ],
      },
      {
        id: "h2",
        name: "Czytanie 20 min",
        remindAt: null,
        showOnToday: true,
        createdAt: "",
        schedules: [
          {
            validFrom: "2026-11-01",
            type: "daily",
            weekdays: [],
            timesPerWeek: null,
          },
        ],
      },
    ],
    checks: [{ habitId: "h1", date: "2026-11-17" }],
    sleepLogs: [],
  };
}

beforeEach(() => vi.clearAllMocks());

describe("HabitsView", () => {
  it("nagłówek z datą i przyciskami", () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Nawyki i sen" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Wtorek, 17 listopada · 1 z 2 nawyków zrobione dziś"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "+ Wpis snu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Dodaj nawyk" }),
    ).toBeInTheDocument();
  });

  it("przyciski z ikonami: księżyc przy „Wpis snu”, plus przy „Dodaj nawyk” (bez widocznego „+”)", () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    const web = screen.getByTestId("web-nawyki");
    for (const nazwa of ["+ Wpis snu", "Dodaj nawyk"]) {
      const przycisk = within(web).getByRole("button", { name: nazwa });
      const ikona = przycisk.querySelector("svg");
      expect(ikona, nazwa).toHaveAttribute("aria-hidden", "true");
      // Widoczny tekst bez „+” — plus jest ikoną
      expect(przycisk.textContent, nazwa).not.toContain("+");
    }
    expect(
      within(web).getByRole("button", { name: "+ Wpis snu" }).querySelector("svg"),
    ).toHaveClass("lucide-moon");
    expect(
      within(web).getByRole("button", { name: "Dodaj nawyk" }).querySelector("svg"),
    ).toHaveClass("lucide-plus");
  });

  it("odhaczenie dziś zmienia 1/2 na 2/2 przed odpowiedzią serwera", async () => {
    let zakoncz!: (v: { ok: true }) => void;
    setHabitCheck.mockReturnValue(new Promise((r) => (zakoncz = r)));
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    expect(screen.getByText("Odhaczasz też na ekranie Dziś · 1 z 2 dziś")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Odhacz dziś: Czytanie 20 min" }),
    );
    expect(screen.getByText("Odhaczasz też na ekranie Dziś · 2 z 2 dziś")).toBeInTheDocument();
    expect(setHabitCheck).toHaveBeenCalledWith("h2", "2026-11-17", true);
    await act(async () => zakoncz({ ok: true }));
    expect(screen.getByText("Odhaczasz też na ekranie Dziś · 2 z 2 dziś")).toBeInTheDocument();
  });

  it("błąd akcji cofa odhaczenie i woła toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Odhacz dziś: Czytanie 20 min" }),
    );
    expect(screen.getByText("Odhaczasz też na ekranie Dziś · 1 z 2 dziś")).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
  });

  it("Nowy nawyk otwiera okno nawyku, a Anuluj je zamyka", async () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(
      screen.getByRole("dialog", { name: "Nowy nawyk" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("?nowy=nawyk otwiera okno nawyku od razu", () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad="nawyk" />);
    expect(
      screen.getByRole("dialog", { name: "Nowy nawyk" }),
    ).toBeInTheDocument();
  });

  it("?nowy=sen otwiera wpis snu na dziś", () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad="sen" />);
    expect(
      screen.getByRole("dialog", { name: "Wpis snu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Noc z poniedziałku na wtorek"),
    ).toBeInTheDocument();
  });

  it("+ Wpis snu dla dnia z wpisem otwiera okno z jego wartościami", async () => {
    const d = dane();
    d.sleepLogs = [
      {
        date: "2026-11-17",
        sleptAt: "23:48",
        wokeAt: "07:00",
        feeling: 4,
        tags: [],
        note: null,
      },
    ];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Wpis snu" }));
    expect(screen.getByRole("button", { name: "Zaśnięcie" })).toHaveTextContent(
      "23:48",
    );
  });

  it("klik w „Ostatnia noc” otwiera okno edycji tego wpisu", async () => {
    const d = dane();
    d.sleepLogs = [
      {
        date: "2026-11-16",
        sleptAt: "22:30",
        wokeAt: "06:30",
        feeling: null,
        tags: [],
        note: null,
      },
    ];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Edytuj ostatnią noc/ }),
    );
    expect(
      screen.getByText("Noc z niedzieli na poniedziałek"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zaśnięcie" })).toHaveTextContent(
      "22:30",
    );
  });

  it("?nowy= czyści adres po otwarciu okna i zachowuje tab", () => {
    const { unmount } = render(
      <HabitsView data={dane()} initialTab={null} openOnLoad="nawyk" />,
    );
    expect(replace).toHaveBeenCalledWith("/nawyki");
    unmount();
    render(<HabitsView data={dane()} initialTab="sen" openOnLoad="sen" />);
    expect(replace).toHaveBeenLastCalledWith("/nawyki?tab=sen");
  });

  it("?nowy= pojawiające się przy działającym widoku też otwiera okno", () => {
    const { rerender } = render(
      <HabitsView data={dane()} initialTab={null} openOnLoad={null} />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    rerender(<HabitsView data={dane()} initialTab={null} openOnLoad="nawyk" />);
    expect(
      screen.getByRole("dialog", { name: "Nowy nawyk" }),
    ).toBeInTheDocument();
  });
});

describe("usuwanie nawyku z listy", () => {
  it("okno ostrzega o historii i ma „Archiwizuj”", async () => {
    const user = userEvent.setup();
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    await user.click(screen.getByRole("button", { name: "Akcje nawyku Woda 2 l" }));
    await user.click(screen.getByRole("button", { name: "Usuń nawyk" }));
    const okno = screen.getByRole("alertdialog", { name: /Usunąć nawyk/ });
    expect(okno).toHaveTextContent("Zniknie też historia: 1 odhaczeń i notatki.");
    expect(within(okno).getByRole("button", { name: "Archiwizuj" })).toBeInTheDocument();
    expect(within(okno).getByRole("button", { name: "Usuń na zawsze" })).toBeInTheDocument();
  });
});

describe("przypinanie nawyku w pasku bocznym", () => {
  it("menu nawyku ma „Przypnij w pasku bocznym” po „Edytuj”; klik przypina i pokazuje komunikat", async () => {
    setHabitPinned.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    await user.click(screen.getByRole("button", { name: "Akcje nawyku Woda 2 l" }));
    const edytuj = screen.getByRole("button", { name: "Edytuj" });
    const przypnij = screen.getByRole("button", { name: "Przypnij w pasku bocznym" });
    expect(edytuj.compareDocumentPosition(przypnij) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(przypnij);
    expect(setHabitPinned).toHaveBeenCalledWith("h1", true);
    expect(toastSuccess).toHaveBeenCalledWith("Przypięto „Woda 2 l”");
  });

  it("przypięty nawyk ma „Odepnij z paska bocznego”", async () => {
    setHabitPinned.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    const d = dane();
    d.habits[0] = { ...d.habits[0], pinned: true };
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    await user.click(screen.getByRole("button", { name: "Akcje nawyku Woda 2 l" }));
    await user.click(screen.getByRole("button", { name: "Odepnij z paska bocznego" }));
    expect(setHabitPinned).toHaveBeenCalledWith("h1", false);
    expect(toastSuccess).toHaveBeenCalledWith("Odpięto „Woda 2 l”");
  });
});
