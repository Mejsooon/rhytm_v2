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

import { HabitsView } from "./habits-view";
import type { HabitsPageData } from "./load-habits";

function dane(): HabitsPageData {
  return {
    today: "2026-11-17",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    progress: [],
    series: [],
    habitPushOn: true,
    todayCount: 1,
    habits: [
      {
        id: "h1",
        name: "Woda 2 l",
        remindAt: null,
        showOnToday: true,
        createdAt: "",
        icon: "act",
        color: "szalwia",
        links: [],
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
        icon: "act",
        color: "szalwia",
        links: [],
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
        wakeups: null,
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
        wakeups: null,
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

describe("karta „Dziś” (NWHabits, .hh)", () => {
  const codzienny = (id: string, name: string, validFrom = "2026-11-01") => ({
    id,
    name,
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    icon: "act" as const,
    color: "szalwia" as const,
    links: [],
    schedules: [{ validFrom, type: "daily" as const, weekdays: [], timesPerWeek: null }],
  });
  const karta = () => within(screen.getByTestId("web-nawyki")).getByRole("region", { name: "Podsumowanie" });

  it("2 z 3: pierścień, plakietka „zostało 1” i „Jeszcze dziś: …”", () => {
    const d = dane();
    d.habits.push(codzienny("h3", "Bieganie"));
    d.checks = [{ habitId: "h1", date: "2026-11-17" }, { habitId: "h3", date: "2026-11-17" }];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const k = within(karta());
    const pierscien = k.getByRole("img", { name: "2 z 3 nawyków zrobione dziś" });
    expect(pierscien.querySelectorAll("circle")[1]).toHaveAttribute("stroke-dasharray", "67 100");
    expect(k.getByText("2/3")).toBeInTheDocument();
    expect(k.getByText("zostało 1")).toHaveClass("bg-lime");
    expect(k.getByText("Jeszcze dziś: Czytanie 20 min.")).toBeInTheDocument();
  });

  it("3 z 3: „komplet” i „Wszystkie dzisiejsze nawyki odhaczone.”", () => {
    const d = dane();
    d.checks = [{ habitId: "h1", date: "2026-11-17" }, { habitId: "h2", date: "2026-11-17" }];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const k = within(karta());
    expect(k.getByRole("img", { name: "2 z 2 nawyków zrobione dziś" })).toBeInTheDocument();
    expect(k.getByText("komplet")).toHaveClass("bg-[#e3ede5]");
    expect(k.getByText("Wszystkie dzisiejsze nawyki odhaczone.")).toBeInTheDocument();
  });

  it("zero nawyków na dziś: 0/0, wypełnienie 0, „komplet”, słupki 0% o wysokości 4%", () => {
    const d = dane();
    d.habits = [];
    d.checks = [];
    d.sleepLogs = [{ date: "2026-11-17", sleptAt: "23:00", wokeAt: "07:00", wakeups: null, feeling: null, tags: [], note: null }];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const k = within(karta());
    const pierscien = k.getByRole("img", { name: "0 z 0 nawyków zrobione dziś" });
    expect(pierscien.querySelectorAll("circle")[1]).toHaveAttribute("stroke-dasharray", "0 100");
    expect(k.getByText("0/0")).toBeInTheDocument();
    expect(k.getByText("komplet")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("NaN");
    const slupki = k.getByRole("img", { name: /^Odsetek zrobionych nawyków/ }).querySelectorAll("i");
    expect(slupki).toHaveLength(7);
    for (const s of slupki) expect(s).toHaveStyle({ height: "4%" });
  });

  it("nawyk bez historii: wszystkie słupki 0% z minimalną wysokością 4%", () => {
    const d = dane();
    d.habits = [codzienny("n", "Nowy", "2026-11-17")];
    d.checks = [];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const wykres = within(karta()).getByRole("img", { name: /^Odsetek zrobionych nawyków/ });
    expect(wykres.getAttribute("aria-label")).toBe(
      "Odsetek zrobionych nawyków w ostatnich 7 dniach: śr 11 0%, cz 12 0%, pt 13 0%, sb 14 0%, nd 15 0%, pn 16 0%, wt 17 0%",
    );
    for (const s of wykres.querySelectorAll("i")) {
      expect(s).toHaveStyle({ height: "4%", background: "#a7c4ae" });
    }
  });

  it("ostatnie 7 dni: kolory 100/50/0 %, dziś pogrubiony", () => {
    const d = dane();
    d.checks = [
      { habitId: "h1", date: "2026-11-17" },
      { habitId: "h2", date: "2026-11-17" },
      { habitId: "h1", date: "2026-11-16" },
    ];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const wykres = within(karta()).getByRole("img", { name: /^Odsetek zrobionych nawyków w ostatnich 7 dniach: / });
    const slupki = wykres.querySelectorAll("i");
    expect(slupki).toHaveLength(7);
    expect(slupki[6]).toHaveStyle({ height: "100%", background: "#3f7350" });
    expect(slupki[5]).toHaveStyle({ height: "50%", background: "#6b9a78" });
    expect(slupki[4]).toHaveStyle({ height: "4%", background: "#a7c4ae" });
    const dni = wykres.children;
    expect(dni[6]).toHaveClass("font-semibold");
    expect(dni[5]).not.toHaveClass("font-semibold");
    expect(dni[6]).toHaveTextContent("wt 17");
  });

  it("odhaczony nawyk X/tydz.: pierścień i podtytuł z tych samych liczb, słupek równy komórce heatmapy", () => {
    const d = dane();
    d.habits.push({
      id: "h3",
      name: "Basen",
      remindAt: null,
      showOnToday: true,
      createdAt: "",
      icon: "act",
      color: "szalwia",
      links: [],
      schedules: [{ validFrom: "2026-11-01", type: "times_per_week" as const, weekdays: [], timesPerWeek: 3 }],
    });
    d.checks = [
      { habitId: "h1", date: "2026-11-17" },
      { habitId: "h3", date: "2026-11-17" },
      { habitId: "h3", date: "2026-11-16" },
    ];
    render(<HabitsView data={d} initialTab={null} openOnLoad={null} />);
    const web = within(screen.getByTestId("web-nawyki"));
    expect(web.getByText("Wtorek, 17 listopada · 2 z 3 nawyków zrobione dziś")).toBeInTheDocument();
    expect(web.getByText("Odhaczasz też na ekranie Dziś · 2 z 3 dziś")).toBeInTheDocument();
    const k = within(karta());
    expect(k.getByRole("img", { name: "2 z 3 nawyków zrobione dziś" })).toBeInTheDocument();
    expect(k.getByText("2/3")).toBeInTheDocument();
    expect(k.getByText("zostało 1")).toBeInTheDocument();
    expect(k.getByText("Jeszcze dziś: Czytanie 20 min.")).toBeInTheDocument();
    // 16.11: tylko X/tydz. odhaczony → 1 z 3 = 33% na słupku i w heatmapie
    expect(web.getByLabelText("16.11.2026 · 1 z 3 nawyków")).toBeInTheDocument();
    const wykres = k.getByRole("img", { name: /^Odsetek zrobionych nawyków/ });
    expect(wykres.getAttribute("aria-label")).toContain("pn 16 33%");
    expect(wykres.querySelectorAll("i")[5]).toHaveStyle({ height: "33%" });
  });

  it("3 kafelki KPI bez „Dziś” dla tygodnia i miesiąca", async () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    const k = within(karta());
    expect(k.getAllByTestId("kafelek")).toHaveLength(3);
    expect(k.queryByText("Dziś", { selector: "[data-testid=kafelek] *" })).not.toBeInTheDocument();
    expect(k.getByText("Ten tydzień")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    expect(k.getAllByTestId("kafelek")).toHaveLength(3);
    expect(k.getByText("Listopad")).toBeInTheDocument();
  });

  it("karta ma dwie kolumny 304 px i jedną poniżej 1100 px; strona 24 px odstępu", () => {
    render(<HabitsView data={dane()} initialTab={null} openOnLoad={null} />);
    const k = karta();
    expect(k).toHaveClass("grid-cols-[304px_minmax(0,1fr)]", "max-[1100px]:grid-cols-1");
    expect(k.firstElementChild).toHaveClass("bg-brand-soft", "max-[1100px]:border-r-0");
    expect(k.parentElement).toHaveClass("gap-6", "px-8", "pt-[30px]", "pb-10");
  });
});

describe("archiwum na webie (NWHabitsArchive)", () => {
  it("treść do 1400 px, bez centrowania, odstęp 20 px", async () => {
    const { HabitsArchive } = await import("./habits-archive");
    render(<HabitsArchive data={dane()} />);
    const tresc = screen.getByRole("heading", { name: "Zarchiwizowane nawyki" }).parentElement!.parentElement!;
    expect(tresc).toHaveClass("max-w-[1400px]", "pt-[30px]", "pb-10", "gap-5");
    expect(tresc).not.toHaveClass("mx-auto");
  });
});
