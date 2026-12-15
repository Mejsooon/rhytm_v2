import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  setCategoryHidden,
  createCategory,
  toastError,
  toastShow,
  toastDismiss,
  push,
  replace,
  refresh,
  createBlock,
  changeOccurrence,
  updateField,
  saveCalendarSettings,
  setBlockStatus,
  moveOccurrence,
  restoreOccurrence,
  loadMoveBusy,
  setHabitCheck,
  setHabitProgress,
  toggleTask,
  setPointCalendar,
} = vi.hoisted(() => ({
  setHabitCheck: vi.fn(),
  setHabitProgress: vi.fn(),
  toggleTask: vi.fn(),
  setPointCalendar: vi.fn(),
  loadMoveBusy: vi.fn(),
  setBlockStatus: vi.fn(),
  moveOccurrence: vi.fn(),
  restoreOccurrence: vi.fn(),
  toastShow: vi.fn(),
  toastDismiss: vi.fn(),
  updateField: vi.fn(),
  saveCalendarSettings: vi.fn(),
  setCategoryHidden: vi.fn(),
  createCategory: vi.fn(),
  toastError: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
}));
vi.mock("@/features/categories/actions", () => ({
  setCategoryHidden,
  createCategory,
}));
vi.mock("./settings-actions", () => ({ saveCalendarSettings }));
vi.mock("./actions", () => ({ createBlock, changeOccurrence, loadMoveBusy }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck, setHabitProgress }));
vi.mock("@/features/pages/actions", () => ({ updateField }));
vi.mock("@/features/travel/actions", () => ({
  movePoint: vi.fn(), restoreSkipped: vi.fn(), setBookingCalendar: vi.fn(), setPointCalendar, undoTrip: vi.fn(), addItem: vi.fn(), addTripExpense: vi.fn(), deleteBooking: vi.fn(), deletePoint: vi.fn(), deleteTripExpense: vi.fn(),
  markPackingSeen: vi.fn(), payBooking: vi.fn(), refundBooking: vi.fn(), saveBooking: vi.fn(), savePoint: vi.fn(), toggleItem: vi.fn(), uncheckItems: vi.fn(), updateTrip: vi.fn(),
}));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus, moveOccurrence, restoreOccurrence }));
vi.mock("@/features/tasks/actions", () => ({
  addTask: vi.fn(),
  toggleTask,
  deleteTask: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(toastShow, { error: toastError, dismiss: toastDismiss }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh }) }));


import { CalendarView } from "./calendar-view";
import type { Habit } from "@/features/habits/model";
import type { CalendarData, PageDate, RenewalsData, TermItem } from "./load-calendar";
import { planZSzablonu, trening } from "./fixtures";
import { lizbona } from "@/features/travel/test-data";

function blok(id: string, title: string, categoryId: string) {
  return {
    id,
    user_id: "u1",
    title,
    start_local: "2026-11-18T08:00:00",
    duration_min: 60,
    category_id: categoryId,
    note: null,
    recurrence: null,
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  };
}

function dane(): CalendarData {
  return {
    projects: [],
    blockProjects: new Map(),
    statuses: [],
    statusSince: "2026-11-17",
    blocks: [blok("b1", "Algebra", "c1"), blok("b2", "Sprzątanie", "c2")],
    exceptions: [],
    tasks: [],
    categories: [
      {
        id: "c1",
        name: "Studia",
        color: "#0070f3",
        hidden: false,
        is_system: false,
        position: 1,
        user_id: "u1",
        created_at: null,
      },
      {
        id: "c2",
        name: "Dom",
        color: "#a16207",
        hidden: false,
        is_system: false,
        position: 2,
        user_id: "u1",
        created_at: null,
      },
    ],
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
    sport: [],
  };
}

it("po „Usuń z Kalendarza” fokus wraca na pasek wyjazdu, a odmowa pokazuje komunikat serwera", async () => {
  setPointCalendar.mockResolvedValue({ ok: false, message: "Tego punktu już nie ma." });
  const data: CalendarData = { ...dane(), trips: { context: { timezone: "Europe/Warsaw", currency: "zł", clock: "24" }, trips: [lizbona()], skips: {} } };
  render(<CalendarView view="tydzien" date="2027-02-12" today="2026-11-17" nowMinutes={600} data={data} />);
  screen.getByRole("button", { name: /^Zameldowanie/ }).focus();
  await userEvent.keyboard("{Enter}");
  within(await screen.findByRole("dialog")).getByRole("button", { name: "Usuń z Kalendarza" }).focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("button", { name: /^Wyjazd Lizbona/ })).toHaveFocus());
  await waitFor(() => expect(toastError).toHaveBeenCalledWith("Tego punktu już nie ma."));
});

function wyrenderuj(data = dane()) {
  return render(
    <CalendarView
      view="tydzien"
      date="2026-11-18"
      today="2026-11-17"
      nowMinutes={600}
      data={data}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// Warstwy na webie to chipy ze Switch w wierszu narzędzi
const warstwa = (nazwa: string) => screen.getByRole("switch", { name: nazwa });

// Codzienny blok „Rutyna” 8:00 z nawykiem; dziś = wtorek 17.11
function daneZNawykiem(nawyk: Partial<Habit> = {}, dni: string[] = []): CalendarData {
  const h: Habit = {
    id: "h1",
    name: "Czytanie",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    countsReading: false,
    schedules: [{ validFrom: "2026-10-01", type: "daily", weekdays: [], timesPerWeek: null }],
    icon: "book",
    color: "szalwia",
    links: [{ blockId: "b1", from: "2026-10-01", to: null }],
    ...nawyk,
  };
  return {
    ...dane(),
    blocks: [{ ...blok("b1", "Rutyna", "c1"), start_local: "2026-10-01T08:00:00", recurrence: { freq: "daily" } }],
    habits: { habits: [h], checks: new Map([["h1", new Set(dni)]]), progress: [{ habitId: "h1", date: "2026-11-16", qty: 1.5 }] },
  };
}
const agenda = (data: CalendarData) => (
  <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={data} />
);
const wierszDnia = (dzien: string) =>
  within(screen.getByTestId(`agenda-${dzien}`)).getByRole("button", { name: /^Rutyna/, hidden: true });

describe("CalendarView: nawyki w blokach", () => {
  it("odhaczenie zapisuje się na dzień, na którym leży wystąpienie, i od razu zmienia postęp", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = daneZNawykiem();
    // Wtorkowe wystąpienie leży w poniedziałek, a poniedziałkowe jest usunięte
    const wyjatek = { user_id: "u1", block_id: "b1", new_duration_min: null, new_title: null, new_start_local: null, trip_id: null };
    d.exceptions = [
      { ...wyjatek, occurrence_date: "2026-11-16", kind: "cancelled" },
      { ...wyjatek, occurrence_date: "2026-11-17", kind: "modified", new_start_local: "2026-11-16T09:00:00" },
    ];
    render(agenda(d));
    expect(wierszDnia("2026-11-16")).toHaveTextContent("0/1");
    await userEvent.click(wierszDnia("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true);
    expect(toggleTask).not.toHaveBeenCalled();
    expect(wierszDnia("2026-11-16")).toHaveTextContent("1/1");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("dwa szybkie kliknięcia idą po kolei i zostaje stan po ostatnim, także gdy dane z pierwszego już przyszły", async () => {
    const koniec: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => koniec.push(r)));
    const { rerender } = render(agenda(daneZNawykiem()));
    await userEvent.click(wierszDnia("2026-11-17"));
    const pole = () => screen.getByRole("checkbox", { name: "Czytanie" });
    await userEvent.click(pole());
    await userEvent.click(pole());
    expect(pole()).not.toBeChecked();
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true]]);
    await act(async () => koniec[0]({ ok: true }));
    expect(setHabitCheck.mock.calls[1]).toEqual(["h1", "2026-11-17", false]);
    rerender(agenda(daneZNawykiem({}, ["2026-11-17"])));
    expect(pole()).not.toBeChecked();
    await act(async () => koniec[1]({ ok: true }));
    expect(pole()).not.toBeChecked();
  });

  it("trzy szybkie kliknięcia: środkowe nie idzie do serwera, a toast o błędzie mówi tylko o ostatnim", async () => {
    const koniec: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => koniec.push(r)));
    render(agenda(daneZNawykiem()));
    await userEvent.click(wierszDnia("2026-11-17"));
    const pole = () => screen.getByRole("checkbox", { name: "Czytanie" });
    for (let i = 0; i < 3; i++) await userEvent.click(pole());
    await act(async () => koniec[0]({ ok: false }));
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-17", true]]);
    expect(pole()).toBeChecked();
    expect(toastError).not.toHaveBeenCalled();
    await act(async () => koniec[1]({ ok: false }));
    expect(pole()).not.toBeChecked();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("błąd zapisu cofa odhaczenie i pokazuje toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    render(agenda(daneZNawykiem()));
    await userEvent.click(wierszDnia("2026-11-17"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("checkbox", { name: "Czytanie" })).not.toBeChecked();
  });

  it("„X razy w tygodniu”: odhaczenie spełniające cel zostaje w dymku, a znika z następnych dni", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    render(
      agenda(
        daneZNawykiem(
          { schedules: [{ validFrom: "2026-10-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 }] },
          ["2026-11-16"],
        ),
      ),
    );
    expect(wierszDnia("2026-11-19")).toHaveTextContent("0/1");
    await userEvent.click(wierszDnia("2026-11-17"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(screen.getByRole("checkbox", { name: "Czytanie" })).toBeChecked();
    expect(wierszDnia("2026-11-19")).not.toHaveTextContent("0/1");
  });

  it("nawyk ilościowy w minionym dniu: okienko z zapisaną ilością, zapis przez setHabitProgress", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(agenda(daneZNawykiem({ goalQty: 2, goalUnit: "l" })));
    await userEvent.click(wierszDnia("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie, 1,5 z 2 l" }));
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("1,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", 2);
    expect(screen.getByRole("checkbox", { name: "Czytanie, 2 z 2 l" })).toBeChecked();
  });

  it("czytanie: więcej minut niż cel zapisuje się w całości", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(agenda(daneZNawykiem({ goalQty: 20, goalUnit: "min" })));
    await userEvent.click(wierszDnia("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Czytanie/ }));
    const pole = screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.clear(pole);
    await userEvent.type(pole, "45{Enter}");
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", 45);
  });
});

describe("CalendarView", () => {
  it("web bez panelu kategorii i „Planu dnia”; pod siatką podpowiedź z makiety", () => {
    render(
      <CalendarView view="dzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} />,
    );
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("region", { name: "Kategorie" })).toBeNull();
    expect(
      screen.getByText(
        "Przeciągnij blok, żeby zmienić dzień lub godzinę (blok cykliczny zapyta o zakres). Kliknij puste pole, żeby dodać blok.",
      ),
    ).toBeInTheDocument();
  });

  it("?widok=agenda: zakładka „Agenda” aktualna, lista dni zamiast siatki, bez podpowiedzi przeciągania", async () => {
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} />,
    );
    expect(screen.getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("przewijanie")).toBeNull();
    expect(screen.queryByText(/^Przeciągnij blok/)).toBeNull();
    const sroda = screen.getByTestId("agenda-2026-11-18");
    expect(within(sroda).getByRole("heading", { name: "Środa" })).toBeInTheDocument();
    // Klik w wiersz otwiera ten sam dymek bloku co w tygodniu; ponowny klik zamyka
    const wiersz = within(sroda).getByRole("button", { name: /^Algebra/ });
    await userEvent.click(wiersz);
    expect(screen.getByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(wiersz).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(wiersz);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("klik w inny blok przy otwartym dymku: zostaje otwarty dymek nowego bloku", async () => {
    const d = dane();
    const algebra = d.blocks.find((b) => b.title === "Algebra")!;
    d.blocks = [algebra, { ...algebra, id: "drugi", title: "Fizyka", start_local: "2026-11-18T14:00:00" }];
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />);
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Fizyka/, hidden: true }));
    // Zamykany dymek oddaje fokus w następnym takcie; nie może zabrać go nowemu i go zamknąć
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole("heading", { name: "Fizyka" }),
    ).toBeInTheDocument();
  });

  it("agenda obejmuje 7 dni tygodnia z wybranej daty; bez wpisów pusty stan", () => {
    const d = dane();
    d.blocks = [
      { ...blok("b3", "Niedziela", "c1"), start_local: "2026-11-22T08:00:00" },
      { ...blok("b4", "Za daleko", "c1"), start_local: "2026-11-23T08:00:00" },
      { ...blok("b5", "Poniedzialek", "c1"), start_local: "2026-11-16T08:00:00" },
    ];
    const { unmount } = render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />,
    );
    expect(screen.getByRole("button", { name: /^Niedziela/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Poniedzialek/ })).toBeInTheDocument();
    expect(screen.queryByText("Za daleko")).toBeNull();
    unmount();
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={{ ...dane(), blocks: [] }} />,
    );
    expect(screen.getByText(/Brak bloków w tym tygodniu/)).toBeInTheDocument();
  });

  it("ukryte kategorie: pod siatką liczba i link do ustawień; bez ukrytych nic", () => {
    const d = dane();
    d.categories[1].hidden = true;
    const { unmount } = render(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />,
    );
    expect(screen.getByText(/Ukryte kategorie: 1/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pokaż w ustawieniach" })).toHaveAttribute("href", "/ustawienia/kalendarz");
    expect(screen.queryByText("Sprzątanie")).not.toBeInTheDocument();
    unmount();
    wyrenderuj();
    expect(screen.queryByText(/Ukryte kategorie/)).toBeNull();
  });

  it("klik w blok otwiera dymek, ponowny klik i Esc go zamykają", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(
      screen.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("klik w pusty slot 10:00 pokazuje „Nowy wpis” z 10:00; „Blok” otwiera okno z 10:00–11:00", async () => {
    wyrenderuj();
    // 20. półgodzina (24 px każda) = 10:00
    fireEvent.click(screen.getByTestId("kolumna-2026-11-19"), { clientY: 480 });
    const dymek = await screen.findByRole("dialog", { name: "Nowy wpis" });
    expect(within(dymek).getByText("cz 19.11 · 10:00")).toBeInTheDocument();
    await userEvent.click(within(dymek).getByRole("button", { name: /Blok/ }));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(
      within(okno).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("czw. 19 lis");
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(within(okno).getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    expect(
      screen.queryByRole("dialog", { name: "Nowy wpis" }),
    ).not.toBeInTheDocument();
  });

  it("ponowny klik w ten sam slot zamyka „Nowy wpis”", async () => {
    wyrenderuj();
    fireEvent.click(screen.getByTestId("kolumna-2026-11-19"), { clientY: 480 });
    await screen.findByRole("dialog", { name: "Nowy wpis" });
    fireEvent.click(screen.getByTestId("kolumna-2026-11-19"), { clientY: 480 });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("„Dodaj blok” z nagłówka bierze dziś i najbliższą pełną godzinę na 60 min", async () => {
    wyrenderuj();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    // today = 2026-11-17, nowMinutes = 600 (10:00) -> 11:00–12:00
    expect(
      within(okno).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("wt. 17 lis");
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent(
      "11:00",
    );
    expect(within(okno).getByRole("button", { name: "Do" })).toHaveTextContent(
      "12:00",
    );
  });

  it("„Cofnij” w toaście po dodaniu bloku usuwa go i od razu odświeża siatkę", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    await userEvent.type(within(okno).getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        expect.stringMatching(/^Dodano „Algebra”/),
        expect.anything(),
      ),
    );
    const opcje = toastShow.mock.calls.find((c) => String(c[0]).startsWith("Dodano"))![1];
    opcje.action.onClick();
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b9", scope: "all", delete: true }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("Anuluj i ✕ zamykają okno bloku bez zmiany adresu", async () => {
    wyrenderuj();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Anuluj" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Zamknij" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("„Edytuj” w dymku otwiera okno bloku z danymi wystąpienia", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole(
        "button",
        { name: "Edytuj" },
      ),
    );
    const okno = await screen.findByRole("dialog", { name: "Edytuj blok" });
    expect(within(okno).getByLabelText("Tytuł")).toHaveValue("Algebra");
    expect(
      within(okno).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("śr. 18 lis");
    expect(
      screen.queryByRole("dialog", { name: "Szczegóły bloku" }),
    ).not.toBeInTheDocument();
  });

  // Blok jednorazowy: „Usuń” w dymku usuwa od razu, bez okna potwierdzenia
  async function usunAlgebre() {
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole(
        "button",
        { name: "Usuń" },
      ),
    );
  }

  it("„Usuń” w dymku bloku jednorazowego: bez okna, blok znika od razu, akcja rusza dopiero po zamknięciu widoku (flush) albo po 5 s", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { unmount } = wyrenderuj();
    await usunAlgebre();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Algebra/ })).not.toBeInTheDocument();
    expect(toastShow).toHaveBeenCalledWith("Usunięto „Algebra”", expect.objectContaining({ duration: 5000 }));
    unmount();
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      delete: true,
    });
  });

  it("usunięcie bloku jednorazowego chowa „Cofnij” po jego wcześniejszej edycji", async () => {
    wyrenderuj();
    await usunAlgebre();
    expect(toastDismiss).toHaveBeenCalledWith("edycja-bloku-b1");
  });

  it("„Cofnij” w toaście przywraca blok z zadaniami i nie woła akcji", async () => {
    const zZadaniem = dane();
    zZadaniem.tasks = [
      { id: "t1", user_id: "u1", title: "Zadanie 7", done: false, done_at: null, due_date: "2026-11-18", block_id: "b1", occurrence_date: "2026-11-18", position: 0, created_at: null, project_task_id: null },
    ];
    const { unmount } = wyrenderuj(zZadaniem);
    await usunAlgebre();
    expect(screen.queryByRole("button", { name: /^Algebra/ })).toBeNull();
    act(() => toastShow.mock.calls[0][1].action.onClick());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole("checkbox", { name: "Zadanie 7" }),
    ).toBeInTheDocument();
    unmount();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });
});

describe("CalendarView — przeciąganie", () => {
  // jsdom nie liczy układu: kolumny tygodnia 2026-11-16… mają po 100 px szerokości od x=60,
  // godzina ma 48 px, a przewijana siatka zajmuje 0–800 × 0–2000
  const POCZATEK = "2026-11-16";
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.dataset.testid === "przewijanie") {
          return new DOMRect(0, 0, 800, 2000);
        }
        const dzien = this.dataset.kolumna;
        if (dzien) {
          const numer = Math.round(
            (Date.parse(dzien) - Date.parse(POCZATEK)) / 86_400_000,
          );
          return new DOMRect(60 + numer * 100, 0, 100, 1152);
        }
        return new DOMRect(0, 0, 0, 0);
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Środek kolumny dnia (środa 18.11 = indeks 2)
  const X_SRODA = 60 + 2 * 100 + 50;

  function przeciagnij(
    el: Element,
    od: { x: number; y: number },
    doPunktu: { x: number; y: number },
  ) {
    fireEvent.pointerDown(el, {
      clientX: od.x,
      clientY: od.y,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(el, {
      buttons: 1,
      clientX: doPunktu.x,
      clientY: doPunktu.y,
      pointerId: 1,
    });
    fireEvent.pointerUp(el, {
      clientX: doPunktu.x,
      clientY: doPunktu.y,
      pointerId: 1,
    });
  }

  function cykliczne(start: string, freq = "weekly") {
    const d = dane();
    d.blocks[0] = {
      ...d.blocks[0],
      start_local: `${start}T08:00:00`,
      recurrence: { freq },
    } as never;
    return d;
  }

  it("ruch o 2 px to klik: otwiera dymek i nie zapisuje", async () => {
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    przeciagnij(blok, { x: X_SRODA, y: 394 }, { x: X_SRODA + 1, y: 396 });
    fireEvent.click(blok);
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("przesunięcie bloku jednorazowego o godzinę zapisuje od razu z nowym startMin", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    przeciagnij(blok, { x: X_SRODA, y: 394 }, { x: X_SRODA, y: 394 + 48 });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { startMin: 540 },
    });
    // Blok od razu stoi na nowym miejscu (09:00 = 432 px)
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("432px");
    // Klik po puszczeniu nie otwiera dymku
    fireEvent.click(blok);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("przeciągnięcie bloku jednorazowego zapisuje termin i pokazuje toast z Cofnij, które przywraca poprzedni termin", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 + 48 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { date: "2026-11-19", startMin: 540 },
    });
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        "„Algebra” przeniesiony na czw. 09:00",
        expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
      ),
    );
    const opcje = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesiony"))![1];
    act(() => opcje.action.onClick());
    // Cofnij zapisuje stary termin tą samą akcją, a blok od razu wraca na miejsce (08:00 = 384 px)
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-19",
      scope: "all",
      patch: { date: "2026-11-18", startMin: 480 },
    });
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("Cofnij po odświeżeniu danych serwera nadal przywraca pierwotny termin", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 + 48 },
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalled());
    // router.refresh() przynosi nowe dane: blok stoi już na czw. 09:00
    const odswiezone = dane();
    odswiezone.blocks[0] = { ...odswiezone.blocks[0], start_local: "2026-11-19T09:00:00" };
    rerender(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={odswiezone} />,
    );
    const opcje = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesiony"))![1];
    act(() => opcje.action.onClick());
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-19",
      scope: "all",
      patch: { date: "2026-11-18", startMin: 480 },
    });
  });

  it("„Zrobione” blok jednorazowy przeciągnięty na inny dzień zachowuje status przed odświeżeniem", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const d = dane();
    d.statuses = [
      { blockId: "b1", date: "2026-11-18", status: "done", reason: null, moves: 0, movedAt: null, decidedAt: "2026-11-17T09:00:00Z" },
    ];
    wyrenderuj(d);
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 },
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalled());
    await userEvent.click(within(screen.getByTestId("blok-b1:2026-11-19")).getAllByRole("button")[0]);
    const dymek = screen.getByRole("dialog", { name: "Szczegóły bloku" });
    expect(within(dymek).getByText("Zrobione")).toBeInTheDocument();
    expect(within(dymek).queryByText("Do potwierdzenia")).not.toBeInTheDocument();
  });

  it("przesunięcie na inny dzień zmienia date w patchu", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { date: "2026-11-19" },
    });
  });

  it("błąd akcji cofa blok na stare miejsce i pokazuje toast", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok już nie istnieje." });
    wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 394 + 48 },
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Blok już nie istnieje."));
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("rozciąganie dolnym uchwytem zmienia durationMin", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    przeciagnij(
      screen.getByTestId("uchwyt-b1:2026-11-18"),
      { x: X_SRODA, y: 440 },
      { x: X_SRODA, y: 440 + 48 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { durationMin: 120 },
    });
  });

  it("rozciągnięcie bloku jednorazowego: toast z nową godziną końca, Cofnij przywraca czas trwania", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    przeciagnij(
      screen.getByTestId("uchwyt-b1:2026-11-18"),
      { x: X_SRODA, y: 440 },
      { x: X_SRODA, y: 440 + 48 },
    );
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        "„Algebra” do 10:00",
        expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
      ),
    );
    const opcje = toastShow.mock.calls.find((c) => c[0] === "„Algebra” do 10:00")![1];
    act(() => opcje.action.onClick());
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { durationMin: 60 },
    });
  });

  it("blok cykliczny: okno zakresu, „Anuluj” przywraca blok na stare miejsce", async () => {
    wyrenderuj(cykliczne("2026-11-11"));
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 394 + 48 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    // Podczas pytania blok stoi już na nowym miejscu
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("432px");
    await userEvent.click(within(okno).getByRole("button", { name: "Anuluj" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("blok cykliczny: wybór zakresu woła changeOccurrence z oryginalną datą", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj(cykliczne("2026-11-11"));
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 394 + 48 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(okno).getByRole("button", { name: "Przenieś" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "this",
      patch: { startMin: 540 },
    });
  });

  it("zmiana dnia nie-pierwszego wystąpienia wyłącza „To i następne”", async () => {
    wyrenderuj(cykliczne("2026-11-11"));
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(okno).getByRole("radio", { name: /To i następne/ }),
    ).toBeDisabled();
    expect(
      within(okno).getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("zmiana dnia w serii codziennej zostawia tylko „Tylko to wystąpienie”", async () => {
    wyrenderuj(cykliczne("2026-11-11", "daily"));
    przeciagnij(
      within(screen.getByTestId("blok-b1:2026-11-18")).getAllByRole(
        "button",
      )[0],
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(okno).getByRole("radio", { name: /Tylko to wystąpienie/ }),
    ).toBeEnabled();
    expect(
      within(okno).getByRole("radio", { name: /To i następne/ }),
    ).toBeDisabled();
    expect(
      within(okno).getByRole("radio", { name: /Wszystkie wystąpienia/ }),
    ).toBeDisabled();
    expect(
      within(okno).getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
      ),
    ).toBeInTheDocument();
  });

  it("zmiana dnia pierwszego wystąpienia zostawia „To i następne” dostępne", async () => {
    wyrenderuj(cykliczne("2026-11-18"));
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA + 100, y: 394 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(okno).getByRole("radio", { name: /To i następne/ }),
    ).toBeEnabled();
  });

  it("przeciągnięcie po pustej siatce otwiera „Nowy blok” z zakresem", async () => {
    wyrenderuj();
    // 10:00 (480 px) → 11:00 (528 px) w piątek 20.11
    const kolumna = screen.getByTestId("kolumna-2026-11-20");
    przeciagnij(
      kolumna,
      { x: 60 + 4 * 100 + 50, y: 480 },
      { x: 60 + 4 * 100 + 50, y: 528 },
    );
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(
      within(okno).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("pt. 20 lis");
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(within(okno).getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    expect(
      screen.queryByRole("dialog", { name: "Nowy wpis" }),
    ).not.toBeInTheDocument();
  });

  it("Esc w trakcie przeciągania anuluje zapis", async () => {
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(blok, {
      clientX: X_SRODA,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(blok, {
      buttons: 1,
      clientX: X_SRODA,
      clientY: 442,
      pointerId: 1,
    });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(blok, { clientX: X_SRODA, clientY: 442, pointerId: 1 });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("puszczenie poza siatką anuluje zapis", async () => {
    wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: 5000, y: 442 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("zgubiony pointerup: ruch bez wciśniętego przycisku kończy gest, a następny działa", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(blok, {
      clientX: X_SRODA,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(blok, {
      buttons: 1,
      clientX: X_SRODA,
      clientY: 442,
      pointerId: 1,
    });
    expect(screen.getByTestId("podglad-przeciagania")).toBeInTheDocument();
    fireEvent.pointerMove(blok, {
      buttons: 0,
      clientX: X_SRODA,
      clientY: 490,
      pointerId: 1,
    });
    expect(
      screen.queryByTestId("podglad-przeciagania"),
    ).not.toBeInTheDocument();
    expect(changeOccurrence).not.toHaveBeenCalled();
    przeciagnij(blok, { x: X_SRODA, y: 394 }, { x: X_SRODA, y: 442 });
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
  });

  it("blur okna anuluje gest", () => {
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(blok, {
      clientX: X_SRODA,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(blok, {
      buttons: 1,
      clientX: X_SRODA,
      clientY: 442,
      pointerId: 1,
    });
    fireEvent.blur(window);
    expect(
      screen.queryByTestId("podglad-przeciagania"),
    ).not.toBeInTheDocument();
    fireEvent.pointerUp(blok, { clientX: X_SRODA, clientY: 442, pointerId: 1 });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("dotyk nie przeciąga (przewijanie siatki zostaje)", () => {
    wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(blok, {
      clientX: X_SRODA,
      clientY: 394,
      button: 0,
      pointerId: 1,
      pointerType: "touch",
    });
    fireEvent.pointerMove(blok, {
      buttons: 1,
      clientX: X_SRODA,
      clientY: 442,
      pointerId: 1,
      pointerType: "touch",
    });
    expect(
      screen.queryByTestId("podglad-przeciagania"),
    ).not.toBeInTheDocument();
    fireEvent.pointerUp(blok, {
      clientX: X_SRODA,
      clientY: 442,
      pointerId: 1,
      pointerType: "touch",
    });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("odmontowanie w trakcie przeciągania zdejmuje słuchaczy okna", () => {
    const zdejmij = vi.spyOn(window, "removeEventListener");
    const { unmount } = wyrenderuj();
    const blok = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(blok, {
      clientX: X_SRODA,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    unmount();
    const typy = zdejmij.mock.calls.map((c) => c[0]);
    expect(typy).toEqual(
      expect.arrayContaining([
        "pointermove",
        "pointerup",
        "pointercancel",
        "keydown",
        "blur",
      ]),
    );
  });

  it("puszczenie nad gutterem z godzinami (przed pierwszą kolumną) anuluje", () => {
    wyrenderuj();
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: 30, y: 442 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("ruch bez pełnego kroku nie zmienia bloku spoza siatki 15 minut", () => {
    const d = dane();
    d.blocks[0] = { ...d.blocks[0], start_local: "2026-11-18T08:07:00" };
    wyrenderuj(d);
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 399 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("blok krótszy niż 30 min nie ma uchwytu rozciągania", () => {
    const d = dane();
    d.blocks[0] = { ...d.blocks[0], duration_min: 15 };
    wyrenderuj(d);
    expect(
      screen.queryByTestId("uchwyt-b1:2026-11-18"),
    ).not.toBeInTheDocument();
  });

  it("przesunięcie jednorazowego bloku zamyka otwarty „Nowy wpis”", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj();
    fireEvent.click(screen.getByTestId("kolumna-2026-11-19"), { clientY: 480 });
    await screen.findByRole("dialog", { name: "Nowy wpis" });
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 442 },
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Nowy wpis" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("podział serii („To i następne”): blok zostaje na nowym miejscu do nowych danych serwera", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = wyrenderuj(cykliczne("2026-11-11"));
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_SRODA, y: 394 },
      { x: X_SRODA, y: 442 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(okno).getByRole("radio", { name: /To i następne/ }),
    );
    await userEvent.click(
      within(okno).getByRole("button", { name: "Przenieś" }),
    );
    await waitFor(() => expect(changeOccurrence).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("432px");
    rerender(
      <CalendarView
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={cykliczne("2026-11-11")}
      />,
    );
    expect(screen.getByTestId("blok-b1:2026-11-18").style.top).toBe("384px");
  });

  it("przesunięte wcześniej wystąpienie da się przeciągnąć ponownie (data z klucza)", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const d = cykliczne("2026-11-11");
    d.exceptions = [
      {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-11-18",
        kind: "modified",
        new_start_local: "2026-11-19T09:00:00",
        new_duration_min: 60,
        new_title: null,
      },
    ] as never;
    wyrenderuj(d);
    const X_CZWARTEK = 60 + 3 * 100 + 50;
    przeciagnij(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: X_CZWARTEK, y: 442 },
      { x: X_CZWARTEK, y: 490 },
    );
    const okno = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(okno).getByRole("button", { name: "Przenieś" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "this",
      patch: { startMin: 600 },
    });
  });
});

describe("CalendarView — zegar", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("linia „teraz” startuje od wartości z serwera i przesuwa się co minutę", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    // 09:05 UTC = 10:05 w Warszawie; serwer podał 10:00 (600 min)
    vi.setSystemTime(new Date("2026-11-17T09:05:00Z"));
    wyrenderuj();
    expect(screen.getByTestId("linia-teraz").style.top).toBe("480px");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    // 10:06 → 606 min → 484,8 px
    expect(screen.getByTestId("linia-teraz").style.top).toBe("484.8px");
  });

  it("o północy „dziś” przechodzi na następny dzień", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    // 22:59:30 UTC = 23:59:30 w Warszawie
    vi.setSystemTime(new Date("2026-11-17T22:59:30Z"));
    render(
      <CalendarView
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={1439}
        data={dane()}
      />,
    );
    expect(
      within(screen.getByTestId("kolumna-2026-11-17")).getByTestId(
        "linia-teraz",
      ),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(
      within(screen.getByTestId("kolumna-2026-11-18")).getByTestId(
        "linia-teraz",
      ).style.top,
    ).toBe("0px");
    expect(
      within(screen.getByTestId("kolumna-2026-11-17")).queryByTestId(
        "linia-teraz",
      ),
    ).toBeNull();
  });
});

describe("CalendarView — miesiąc", () => {
  function miesiac(data = dane()) {
    return render(
      <CalendarView
        view="miesiac"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={data}
      />,
    );
  }

  it("klik w komórkę dnia otwiera „Nowy wpis” z tym dniem i 09:00", async () => {
    miesiac();
    fireEvent.click(screen.getByTestId("komorka-2026-11-19"));
    const dymek = await screen.findByRole("dialog", { name: "Nowy wpis" });
    expect(within(dymek).getByText("cz 19.11 · 09:00")).toBeInTheDocument();
    // Ponowny klik w tę samą komórkę zamyka dymek
    fireEvent.click(screen.getByTestId("komorka-2026-11-19"));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Nowy wpis" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("klik we wpis otwiera dymek bloku, ponowny klik go zamyka", async () => {
    miesiac();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      screen.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("CalendarView — podgląd treningów", () => {
  // Dane z systemową kategorią „Sport” (ukrytą albo nie) i dwoma treningami tygodnia
  function zeSportem(hidden: boolean | null): CalendarData {
    const d = dane();
    if (hidden !== null) {
      d.categories.push({
        id: "c-sport",
        name: "Sport",
        color: "#c2410c",
        hidden,
        is_system: true,
        position: 3,
        user_id: "u1",
        created_at: null,
      });
    }
    d.sport = [trening(), planZSzablonu()];
    return d;
  }

  it("tydzień i miesiąc pokazują bieg i plan z szablonu z linkiem do /sport", () => {
    const { unmount } = wyrenderuj(zeSportem(false));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=s:s1",
    );
    expect(screen.getByRole("link", { name: /Push/ })).toHaveAttribute(
      "data-planned",
      "true",
    );
    unmount();
    render(
      <CalendarView
        view="miesiac"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={zeSportem(false)}
      />,
    );
    expect(screen.getByRole("link", { name: /^Spokojny/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Push/ })).toBeInTheDocument();
  });

  it("warstwa „Treningi” chowa podgląd od razu; ukryta kategoria „Sport” go nie rusza", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    wyrenderuj(zeSportem(true));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toBeInTheDocument();
    await userEvent.click(warstwa("Treningi"));
    expect(screen.queryByRole("link", { name: /Spokojny/ })).not.toBeInTheDocument();
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showSport: false });
    expect(setCategoryHidden).not.toHaveBeenCalled();
  });

  it("bez kategorii „Sport” podgląd i tak jest widoczny", () => {
    wyrenderuj(zeSportem(null));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Push/ })).toBeInTheDocument();
  });

  it("klik w trening otwiera dymek z linkiem do Sportu", async () => {
    wyrenderuj(zeSportem(false));
    await userEvent.click(screen.getByRole("link", { name: /^Spokojny/ }));
    const dymek = await screen.findByRole("dialog", { name: "Trening Spokojny" });
    expect(within(dymek).getByRole("link", { name: "Przejdź do treningu" })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=s:s1",
    );
    expect(dymek).toHaveTextContent("Zrobione");
    // Esc zamyka dymek
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Trening Spokojny" })).toBeNull());
  });

  it("przejście z dymku bloku na trening zostawia otwarty nowy dymek", async () => {
    wyrenderuj(zeSportem(false));
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await screen.findByRole("dialog", { name: "Szczegóły bloku" });
    await userEvent.click(screen.getByRole("link", { name: /^Push/, hidden: true }));
    // Zamykany dymek oddaje fokus w następnym takcie; nie może zabrać go nowemu i go zamknąć
    await waitFor(() => {
      const dymek = screen.getByRole("dialog", { name: "Trening Push" });
      expect(dymek).toContainElement(document.activeElement as HTMLElement);
      expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    });
  });

  it("Ctrl + klik w trening zostaje zwykłym linkiem (bez dymku), zwykły klik jest przechwycony", () => {
    wyrenderuj(zeSportem(false));
    const wpis = screen.getByRole("link", { name: /^Spokojny/ });
    // fireEvent zwraca false, gdy ktoś zrobił preventDefault
    expect(fireEvent.click(wpis, { ctrlKey: true })).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Trening Spokojny" })).toBeNull();
    expect(fireEvent.click(wpis)).toBe(false);
  });

  it("miesiąc: klik w trening otwiera dymek z linkiem do Sportu", async () => {
    render(
      <CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={zeSportem(false)} />,
    );
    await userEvent.click(screen.getByRole("link", { name: /^Push/ }));
    const dymek = await screen.findByRole("dialog", { name: "Trening Push" });
    expect(within(dymek).getByRole("link", { name: "Przejdź do treningu" })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19",
    );
  });

  describe("?nowy=blok", () => {
    afterEach(() => window.history.replaceState(null, "", "/"));

    function zAdresem(rerender?: ReturnType<typeof render>["rerender"]) {
      const widok = (
        <CalendarView
          view="tydzien"
          date="2026-11-20"
          today="2026-11-17"
          nowMinutes={600}
          data={dane()}
          newBlock={{
            date: "2026-11-20",
            startMin: 18 * 60,
            title: "Nauka SQL",
          }}
        />
      );
      return rerender ? rerender(widok) : render(widok);
    }

    it("otwiera okno z datą, godziną i tytułem; zamknięcie czyści adres (widok i data zostają)", async () => {
      window.history.replaceState(
        null,
        "",
        "/kalendarz?widok=tydzien&nowy=blok&data=2026-11-20&godzina=18:00&tytul=Nauka%20SQL",
      );
      zAdresem();
      const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
      expect(within(okno).getByLabelText("Tytuł")).toHaveValue("Nauka SQL");
      expect(
        within(okno).getByRole("button", { name: "Dzień" }),
      ).toHaveTextContent("pt. 20 lis");
      expect(
        within(okno).getByRole("button", { name: "Od" }),
      ).toHaveTextContent("18:00");
      expect(
        within(okno).getByRole("button", { name: "Do" }),
      ).toHaveTextContent("19:00");

      await userEvent.click(
        within(okno).getByRole("button", { name: "Anuluj" }),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(replace).toHaveBeenCalledWith(
        "/kalendarz?widok=tydzien&data=2026-11-20",
        { scroll: false },
      );
    });

    it("ten sam adres nie otwiera okna drugi raz (np. nowe dane z serwera)", async () => {
      const { rerender } = zAdresem() as ReturnType<typeof render>;
      const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
      await userEvent.click(
        within(okno).getByRole("button", { name: "Anuluj" }),
      );
      zAdresem(rerender);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("zwykłe zamknięcie okna bez ?nowy=blok nie zmienia adresu", async () => {
      wyrenderuj();
      fireEvent.click(screen.getByTestId("kolumna-2026-11-19"), {
        clientY: 480,
      });
      const dymek = await screen.findByRole("dialog", { name: "Nowy wpis" });
      await userEvent.click(
        within(dymek).getByRole("button", { name: /Blok/ }),
      );
      const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
      await userEvent.click(
        within(okno).getByRole("button", { name: "Anuluj" }),
      );
      expect(replace).not.toHaveBeenCalled();
    });
  });
});

describe("CalendarView: projekt bloku", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  const zProjektem = (): CalendarData => ({
    ...dane(),
    projects: [{ id: "p1", title: "rhytm v3", status: "wip", color: 0 }],
    blockProjects: new Map([["b1", { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "series" }]]),
  });

  it.each([
    ["tydzien", false],
    ["miesiac", false],
    ["tydzien", true],
  ] as const)("dymek w widoku %s (agenda: %s) prowadzi do projektu; blok bez projektu nie ma odnośnika", async (view, agenda) => {
    render(<CalendarView view={view} agenda={agenda} date="2026-11-18" today="2026-11-17" nowMinutes={600} data={zProjektem()} />);
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("link", { name: "Projekt: rhytm v3" })).toHaveAttribute("href", "/projekty/p1");
    await userEvent.click(screen.getByRole("button", { name: /Sprzątanie/ }));
    await screen.findByRole("heading", { name: "Sprzątanie" });
    expect(screen.queryByRole("link", { name: /^Projekt: / })).not.toBeInTheDocument();
  });

  it("edycja z dymku otwiera okno z projektem bloku", async () => {
    wyrenderuj(zProjektem());
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edytuj" }));
    expect(await screen.findByRole("combobox", { name: "Projekt: rhytm v3" })).toBeInTheDocument();
  });

  it("?projekt=: okno otwiera się raz z projektem i kategorią, a zamknięcie czyści adres", async () => {
    window.history.replaceState(null, "", "/kalendarz?widok=tydzien&projekt=p1");
    const widok = (startMin: number) => (
      <CalendarView
        view="tydzien"
        date="2026-11-17"
        today="2026-11-17"
        nowMinutes={600}
        data={zProjektem()}
        newBlock={{
          date: "2026-11-18",
          startMin,
          title: "rhytm v3",
          categoryId: "c2",
          project: { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "project" },
        }}
      />
    );
    const { rerender } = render(widok(17 * 60));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(okno).getByLabelText("Tytuł")).toHaveValue("rhytm v3");
    expect(within(okno).getByRole("radio", { name: "Dom" })).toBeChecked();
    expect(within(okno).getByRole("combobox", { name: "Projekt: rhytm v3" })).toBeInTheDocument();
    // Dane z serwera po pełnej godzinie: proponowana godzina jest inna, ale okno zostaje, jak jest
    await userEvent.type(within(okno).getByLabelText("Tytuł"), " — UI");
    rerender(widok(18 * 60));
    expect(screen.getByLabelText("Tytuł")).toHaveValue("rhytm v3 — UI");
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenCalledWith("/kalendarz?widok=tydzien", { scroll: false });
    rerender(widok(18 * 60));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("CalendarView: odnowienia subskrypcji", () => {
  function odnowienia(shown = true): RenewalsData {
    return {
      items: [
        {
          key: "f-ren:r1:2026-11-21",
          fieldId: "f-ren",
          pageId: "p1",
          pageTitle: "Subscriptions",
          rowId: "r1",
          date: "2026-11-21",
          next: "2026-12-21",
          title: "Netflix",
          amount: 43,
          cycle: "month",
          categoryName: "Kategoria",
          categoryLabel: "Rozrywka",
        },
      ],
      sources: [
        {
          fieldId: "f-ren",
          pageId: "p1",
          config: { cycle_field_id: "f-kw", show_in_calendar: shown },
          name: "Subscriptions",
          shown,
        },
      ],
    };
  }

  function wyrenderujZOdnowieniem(
    view: "tydzien" | "dzien" | "miesiac" = "tydzien",
    date = "2026-11-18",
  ) {
    return render(
      <CalendarView
        view={view}
        date={date}
        today="2026-11-17"
        nowMinutes={600}
        data={dane()}
        renewals={odnowienia()}
      />,
    );
  }

  it("tydzień: wpis w sobotę, klik otwiera dymek z „Następne odnowienie 21 grudnia” i linkiem; Esc zamyka", async () => {
    wyrenderujZOdnowieniem();
    const wpis = within(screen.getByTestId("caly-dzien-2026-11-21")).getByRole(
      "button",
      { name: "Netflix · 43,00 zł" },
    );
    await userEvent.click(wpis);
    const dymek = await screen.findByRole("dialog", {
      name: "Odnowienie Netflix",
    });
    expect(dymek).toHaveTextContent("Następne odnowienie21 grudnia");
    expect(dymek).toHaveTextContent("sobota, 21 listopada");
    expect(
      within(dymek).getByRole("link", { name: "Otwórz w Subskrypcjach" }),
    ).toHaveAttribute("href", "/strony/p1");
    expect(wpis).toHaveAttribute("aria-expanded", "true");

    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Odnowienie Netflix" }),
      ).toBeNull(),
    );
  });

  it("otwarcie odnowienia zamyka dymek bloku i odwrotnie", async () => {
    wyrenderujZOdnowieniem();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Netflix · 43,00 zł" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toBeNull();
  });

  it("warstwa „Odnowienia” chowa wpisy i zapisuje się na koncie", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    wyrenderujZOdnowieniem();
    await userEvent.click(warstwa("Odnowienia"));
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: false });
    expect(screen.queryByText("Netflix · 43,00 zł")).toBeNull();
    expect(updateField).not.toHaveBeenCalled();
  });

  it("„Ukryj odnowienia” w dymku wyłącza warstwę, a „Cofnij” w toaście ją przywraca", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    wyrenderujZOdnowieniem();
    await userEvent.click(screen.getByRole("button", { name: "Netflix · 43,00 zł" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Odnowienie Netflix" })).getByRole("button", { name: "Ukryj odnowienia" }),
    );
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: false });
    expect(screen.queryByText("Netflix · 43,00 zł")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Odnowienie Netflix" })).toBeNull();
    expect(warstwa("Odnowienia")).toHaveAttribute("aria-checked", "false");
    expect(toastShow).toHaveBeenCalledWith("Ukryto warstwę „Odnowienia”", expect.anything());
    await act(async () => toastShow.mock.calls[0][1].action.onClick());
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showRenewals: true });
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toBeInTheDocument();
    expect(warstwa("Odnowienia")).toHaveAttribute("aria-checked", "true");
  });

  it("błąd zapisu warstwy cofa ukrycie i pokazuje komunikat", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: false, message: "x" });
    wyrenderujZOdnowieniem();
    await userEvent.click(warstwa("Odnowienia"));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toBeInTheDocument();
  });

  it("miesiąc: „Netflix · 43,00 zł” w komórce dnia otwiera ten sam dymek", async () => {
    wyrenderujZOdnowieniem("miesiac");
    const komorka = screen.getByTestId("komorka-2026-11-21");
    await userEvent.click(
      within(komorka).getByRole("button", { name: "Netflix · 43,00 zł" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toHaveTextContent("Kwota43,00 zł");
  });

  it("agenda: odnowienie jako wiersz „cały dzień” otwiera ten sam dymek", async () => {
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} renewals={odnowienia()} />,
    );
    const wiersz = within(screen.getByTestId("agenda-2026-11-21")).getByRole("button", { name: /Netflix · 43,00 zł/ });
    expect(wiersz).toHaveTextContent("cały dzień");
    await userEvent.click(wiersz);
    expect(await screen.findByRole("dialog", { name: "Odnowienie Netflix" })).toBeInTheDocument();
  });

  it("dzień: wpis w wierszu „cały dzień”", () => {
    wyrenderujZOdnowieniem("dzien", "2026-11-21");
    expect(
      within(screen.getByTestId("caly-dzien-2026-11-21")).getByRole("button", {
        name: "Netflix · 43,00 zł",
      }),
    ).toBeInTheDocument();
  });
});

describe("CalendarView: terminy kursów", () => {
  const termin = (id: string, name: string, over: Partial<TermItem> = {}): TermItem => ({
    key: `term:${id}`,
    id,
    courseId: "c1",
    courseTitle: "Sieci komputerowe",
    name,
    date: "2026-11-19",
    startMin: 17 * 60,
    done: false,
    ...over,
  });
  const TERMINY = [termin("t1", "Test modułu 7"), termin("t2", "Egzamin próbny")];

  it("warstwa „Odnowienia” wyłączona: termin zostaje na górze dnia", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} terms={TERMINY} />);
    await userEvent.click(warstwa("Odnowienia"));
    expect(within(screen.getByTestId("caly-dzien-2026-11-19")).getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
  });

  it("dwa terminy jednego dnia i przełączanie dymku jednym klikiem", async () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} terms={TERMINY} />);
    const dzien = within(screen.getByTestId("caly-dzien-2026-11-19"));
    await userEvent.click(dzien.getByRole("button", { name: "Test modułu 7" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeInTheDocument();
    await userEvent.click(dzien.getByRole("button", { name: "Egzamin próbny" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Egzamin próbny" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeNull();
  });

  it("termin zamyka dymek bloku, a blok zamyka dymek terminu", async () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} terms={TERMINY} />);
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Test modułu 7" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeNull();
  });

  it("miesiąc i agenda: termin jest, w agendzie z godziną albo „cały dzień”", async () => {
    const { unmount } = render(
      <CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} terms={TERMINY} />,
    );
    expect(within(screen.getByTestId("komorka-2026-11-19")).getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
    unmount();
    render(
      <CalendarView
        agenda
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={dane()}
        terms={[termin("t1", "Test modułu 7"), termin("t3", "Oddanie projektu", { startMin: null })]}
      />,
    );
    const agenda = within(screen.getByTestId("agenda-2026-11-19"));
    expect(agenda.getByRole("button", { name: /Test modułu 7/ })).toHaveTextContent("17:00");
    expect(agenda.getByRole("button", { name: /Oddanie projektu/ })).toHaveTextContent("cały dzień");
  });

  it("w miesiącu termin liczy się do limitu wpisów jak odnowienie", () => {
    const d = dane();
    d.blocks = ["a", "b", "c"].map((id, i) => ({ ...blok(id, `Blok ${id}`, "c1"), start_local: `2026-11-19T0${8 + i}:00:00` }));
    render(<CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} terms={[termin("t1", "Test modułu 7")]} />);
    expect(within(screen.getByTestId("komorka-2026-11-19")).getByText("+1 więcej")).toBeInTheDocument();
  });

  it("odhaczony termin jest nadal widoczny", () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} terms={[termin("t1", "Test modułu 7", { done: true })]} />);
    expect(screen.getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
  });
});

describe("CalendarView: daty ze Stron", () => {
  const data = (id: string, title: string): PageDate => ({
    key: `page:f1:${id}`, rowId: id, pageId: "p1", pageTitle: "Zakupy", fieldId: "f1", fieldName: "Termin", title, date: "2026-11-20",
  });
  const wyrenderuj = (props: Partial<Parameters<typeof CalendarView>[0]> = {}) =>
    render(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dane()} pageDates={[data("r1", "Krzesło")]} {...props} />,
    );

  it("„Ukryj daty ze Stron” chowa warstwę i zapisuje ją na koncie, a „Cofnij” przywraca", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    wyrenderuj();
    await userEvent.click(within(screen.getByTestId("caly-dzien-2026-11-20")).getByRole("button", { name: "Krzesło" }));
    const dymek = within(await screen.findByRole("dialog", { name: "Data ze Stron Krzesło" }));
    expect(dymek.getByRole("link", { name: "Otwórz w Stronach" })).toHaveAttribute("href", "/strony/p1?wiersz=r1");
    await userEvent.click(dymek.getByRole("button", { name: "Ukryj daty ze Stron" }));
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showPages: false });
    expect(screen.queryByRole("button", { name: "Krzesło" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Data ze Stron Krzesło" })).toBeNull();
    expect(warstwa("Strony")).toHaveAttribute("aria-checked", "false");
    expect(toastShow).toHaveBeenCalledWith("Ukryto warstwę „Strony”", expect.anything());
    await waitFor(() => expect(warstwa("Strony")).toHaveFocus());
    await act(async () => toastShow.mock.calls[0][1].action.onClick());
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showPages: true });
    expect(screen.getByRole("button", { name: "Krzesło" })).toBeInTheDocument();
  });

  it("agenda: wiersz „cały dzień” otwiera ten sam dymek", async () => {
    wyrenderuj({ agenda: true });
    const wiersz = within(screen.getByTestId("agenda-2026-11-20")).getByRole("button", { name: /Krzesło/ });
    expect(wiersz).toHaveTextContent("cały dzień");
    await userEvent.click(wiersz);
    expect(await screen.findByRole("dialog", { name: "Data ze Stron Krzesło" })).toHaveTextContent("KolumnaTermin");
  });

  it("miesiąc: nadmiar dat jednego dnia trafia do „+N więcej” razem z blokami", () => {
    const d = dane();
    d.blocks = ["a", "b", "c"].map((id, i) => ({ ...blok(id, `Blok ${id}`, "c1"), start_local: `2026-11-20T0${8 + i}:00:00` }));
    wyrenderuj({ view: "miesiac", data: d, pageDates: ["r1", "r2", "r3", "r4"].map((id) => data(id, `Wiersz ${id}`)) });
    const komorka = within(screen.getByTestId("komorka-2026-11-20"));
    expect(komorka.getAllByRole("button", { name: /^Wiersz/ })).toHaveLength(2);
    expect(komorka.getByText("+3 więcej")).toBeInTheDocument();
  });
});

describe("CalendarView — status w dymku bloku", () => {
  // Algebra 17.11 08:00–09:00, teraz 10:00: skończony i niepotwierdzony = „Do potwierdzenia”
  function doPotwierdzenia() {
    const d = dane();
    d.blocks = [{ ...blok("b1", "Algebra", "c1"), start_local: "2026-11-17T08:00:00" }];
    return d;
  }
  const cofnij = (tekst: string) =>
    toastShow.mock.calls.find((c) => String(c[0]).includes(tekst))![1].action.onClick;

  beforeEach(() => {
    setBlockStatus.mockResolvedValue({ ok: true });
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
  });

  it("„Do potwierdzenia”: Zrobione zapisuje status i Cofnij go zdejmuje", async () => {
    wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    const dymek = screen.getByRole("dialog", { name: "Szczegóły bloku" });
    expect(within(dymek).getByText("Do potwierdzenia")).toBeInTheDocument();
    await userEvent.click(within(dymek).getByRole("button", { name: "Zrobione" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", status: "done", reason: null });
    // Od razu na ekranie: odznaka „Zrobione”, przyciski potwierdzenia znikają
    expect(within(dymek).queryByRole("button", { name: "Niezrobione" })).not.toBeInTheDocument();
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith("„Algebra” — zrobione", expect.anything()));
    expect(refresh).toHaveBeenCalled();
    await act(async () => cofnij("zrobione")());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "b1", date: "2026-11-17", status: null, reason: null });
    expect(within(dymek).getByRole("button", { name: "Niezrobione" })).toBeInTheDocument();
  });

  it("„Niezrobione” otwiera okno przeniesienia; „Zostaw” zapisuje missed z powodem", async () => {
    wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const okno = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    expect(loadMoveBusy).toHaveBeenCalledWith("b1:2026-11-17");
    await userEvent.click(within(okno).getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    await userEvent.click(within(okno).getByRole("radio", { name: "Zmęczenie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", status: "missed", reason: "tired" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Algebra — niezrobione?" })).not.toBeInTheDocument());
    expect(toastShow).toHaveBeenCalledWith("„Algebra” niezrobione · zmęczenie", expect.anything());
  });

  it("przeniesienie z okna woła moveOccurrence i Cofnij przywraca termin", async () => {
    wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const okno = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", scope: "all" }),
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining("przeniesione na"), expect.anything()));
    await act(async () => cofnij("przeniesione na")());
    // Blok jednorazowy po przeniesieniu ma klucz z nową datą; wraca na 17.11 08:00 ze starym statusem
    const cel = moveOccurrence.mock.calls[0][0].to;
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: cel.date,
      to: { date: "2026-11-17", startMin: 480, durationMin: 60 },
      status: null,
    });
  });

  it("seria, zrobione część zadań: przeniesienie „Tylko niezrobione” woła moveOccurrence z zakresem rest i bez „Cofnij”", async () => {
    const d = doPotwierdzenia();
    d.blocks[0] = { ...d.blocks[0], start_local: "2026-11-10T08:00:00", recurrence: { freq: "weekly" } } as never;
    const zad = (id: string, done: boolean) => ({
      id, user_id: "u1", title: id, done, done_at: null, due_date: "2026-11-17", block_id: "b1",
      occurrence_date: "2026-11-17", position: 0, created_at: null,
      project_task_id: null,
    });
    d.tasks = [zad("Zrobione zadanie", true), zad("Otwarte zadanie", false)];
    wyrenderuj(d);
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const okno = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", scope: "rest" }),
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining("przeniesione na"), expect.anything()));
    const opcje = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesione na"))![1];
    expect(opcje.action).toBeUndefined();
  });

  it("propozycje omijają zajęte terminy z serwera (spoza widoku i z ukrytych kategorii)", async () => {
    // Bez zajętych: domyślna propozycja X
    const { unmount } = wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    let okno = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na/ }));
    const x = moveOccurrence.mock.calls[0][0].to;
    unmount();
    // Serwer zgłasza X jako zajęte (np. blok ukrytej kategorii albo poza widocznym tygodniem)
    loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ day: x.date, startMin: x.startMin, endMin: x.startMin + 60 }] });
    wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    okno = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence.mock.calls[1][0].to).not.toEqual(x);
  });

  it("błąd wczytania zajętych terminów: toast, okno się nie otwiera", async () => {
    loadMoveBusy.mockResolvedValue({ ok: false });
    wyrenderuj(doPotwierdzenia());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: "Algebra — niezrobione?" })).not.toBeInTheDocument();
  });
});
