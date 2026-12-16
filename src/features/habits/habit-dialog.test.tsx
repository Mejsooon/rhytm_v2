import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const akcje = vi.hoisted(() => ({
  createHabit: vi.fn(),
  discardHabit: vi.fn(),
  updateHabit: vi.fn(),
  undoHabitEdit: vi.fn(),
  setHabitArchived: vi.fn(),
  undoHabitArchive: vi.fn(),
}));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("./actions", () => akcje);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import type { BlockSeries } from "./block-items";
import { HabitDialog } from "./habit-dialog";
import type { Habit } from "./model";

const PORANEK: BlockSeries = { id: "b1", title: "Poranna rutyna", startMin: 420, durationMin: 30, color: null, weekdays: [1, 2, 3, 4, 5], until: null };
const WIECZOR: BlockSeries = { id: "b2", title: "Wieczór", startMin: 1260, durationMin: 60, color: null, weekdays: [1, 2, 3, 4, 5, 6, 7], until: null };

const NAWYK: Habit = {
  id: "h1",
  name: "Rozciąganie",
  remindAt: null,
  showOnToday: true,
  createdAt: "",
  countsReading: false,
  icon: "moon",
  color: "grafit",
  links: [{ blockId: "b1", from: "2026-11-01", to: null }],
  schedules: [{ validFrom: "2026-11-01", type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null }],
};

function wyrenderuj(props: Partial<Parameters<typeof HabitDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  render(
    <HabitDialog
      open
      onOpenChange={onOpenChange}
      weekStart="mon"
      clock="24"
      today="2026-11-17"
      series={[PORANEK, WIECZOR]}
      archived={[]}
      naDzisTeraz={0}
      {...props}
    />,
  );
  return { onOpenChange, u: userEvent.setup() };
}
// „Cofnij” z ostatniego toastu
const cofnij = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
});

describe("HabitDialog", () => {
  it("pusta nazwa i brak dni blokują zapis z komunikatem", async () => {
    const { u } = wyrenderuj();
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/nazwę/);

    await u.type(screen.getByLabelText(/^Nazwa/), "Woda");
    await u.click(screen.getByRole("radio", { name: "Wybrane dni" }));
    for (const d of ["poniedziałek", "wtorek", "środa", "czwartek", "piątek"]) await u.click(screen.getByRole("button", { name: d }));
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/dzień/);
    expect(akcje.createHabit).not.toHaveBeenCalled();
  });

  it("zła godzina przypomnienia i pusta jednostka blokują zapis", async () => {
    const { u } = wyrenderuj({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    const godzina = screen.getByLabelText("Godzina przypomnienia");
    await u.clear(godzina);
    await u.type(godzina, "25:00");
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(godzina).toHaveFocus();

    await u.click(screen.getByRole("switch", { name: "Przypomnienie" }));
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    await u.clear(screen.getByLabelText("Jednostka"));
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(screen.getByLabelText("Jednostka")).toHaveFocus();
    expect(akcje.createHabit).not.toHaveBeenCalled();
  });

  it("dodany nawyk niesie ikonę, kolor, cel i blok, a „Cofnij” go usuwa", async () => {
    akcje.createHabit.mockResolvedValue({ ok: true, id: "nowy" });
    const { u, onOpenChange } = wyrenderuj({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    await u.clear(screen.getByLabelText("Ilość"));
    await u.type(screen.getByLabelText("Ilość"), "1,5");
    await u.clear(screen.getByLabelText("Jednostka"));
    await u.type(screen.getByLabelText("Jednostka"), "l");
    await u.click(screen.getByRole("radio", { name: /Zadanie w bloku/ }));
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    await u.clear(screen.getByLabelText("Godzina przypomnienia"));
    await u.type(screen.getByLabelText("Godzina przypomnienia"), "7:05");
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));

    expect(akcje.createHabit).toHaveBeenCalledWith({
      name: "Woda",
      schedule: { type: "daily", weekdays: [], timesPerWeek: null },
      remindAt: "07:05",
      showOnToday: true,
      goal: { qty: 1.5, unit: "l" },
      icon: "water",
      color: "lupek",
      blockId: "b2",
      countsReading: false,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await cofnij();
    expect(akcje.discardHabit).toHaveBeenCalledWith("nowy");
  });

  it("„Licz jako czytanie” tylko przy celu w minutach; zmiana jednostki na „stron” go wyłącza", async () => {
    const { u } = wyrenderuj({ preset: { name: "Czytanie", icon: "book", color: "szalwia" } });
    const czytanie = () => screen.queryByRole("switch", { name: "Licz jako czytanie" });
    expect(czytanie()).toBeNull();
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    expect(czytanie()).not.toBeChecked();
    await u.click(czytanie()!);
    expect(czytanie()).toBeChecked();
    await u.clear(screen.getByLabelText("Jednostka"));
    await u.type(screen.getByLabelText("Jednostka"), "stron");
    expect(czytanie()).toBeNull();
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(akcje.createHabit.mock.calls[0][0]).toMatchObject({ goal: { qty: 20, unit: "stron" }, countsReading: false });
  });

  it("zły cel blokuje zapis jednym komunikatem", async () => {
    const { u } = wyrenderuj({ preset: { name: "Czytanie", icon: "book", color: "szalwia", goal: { qty: 20, unit: "min" } } });
    await u.clear(screen.getByLabelText("Ilość"));
    await u.type(screen.getByLabelText("Ilość"), "0");
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz liczbę większą od zera i jednostkę.");
    expect(screen.getByLabelText("Ilość")).toHaveFocus();
    expect(akcje.createHabit).not.toHaveBeenCalled();
  });

  it("edycja nawyku czytania zachowuje przełącznik", async () => {
    const { u } = wyrenderuj({ habit: { ...NAWYK, goalQty: 20, goalUnit: "min", countsReading: true } });
    expect(screen.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.updateHabit.mock.calls[0][1].countsReading).toBe(true);
  });

  it("szósty nawyk nie włącza przełącznika Dziś", async () => {
    const { u } = wyrenderuj({ naDzisTeraz: 5, preset: { name: "Woda", icon: "water", color: "lupek" } });
    const dzis = screen.getByRole("switch", { name: "Pokazuj na ekranie Dziś" });
    await u.click(dzis);
    expect(dzis).not.toBeChecked();
    // Zablokowany nadal przyjmuje fokus i wyjaśnia dlaczego
    expect(dzis).toHaveFocus();
    expect(dzis).toHaveAccessibleDescription(/jest już 5 z 5/);
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(akcje.createHabit.mock.calls[0][0].showOnToday).toBe(false);
  });

  it("nawyk już pokazywany na Dziś można przy pełnej liście wyłączyć i włączyć z powrotem", async () => {
    const { u } = wyrenderuj({ habit: NAWYK, naDzisTeraz: 6 });
    const dzis = screen.getByRole("switch", { name: "Pokazuj na ekranie Dziś" });
    await u.click(dzis);
    await u.click(dzis);
    expect(dzis).toBeChecked();
  });

  it("nazwa z archiwum proponuje przywrócenie, a „Cofnij” oddaje stan sprzed niego", async () => {
    const undo = { day: "2026-11-17", schedules: [], showOnToday: true };
    akcje.setHabitArchived.mockResolvedValue({ ok: true, undo, hiddenFromToday: true });
    const { u, onOpenChange } = wyrenderuj({ archived: [{ id: "a1", name: "Medytacja", note: "78 odhaczeń" }] });
    await u.type(screen.getByLabelText(/^Nazwa/), " medyTACJA ");
    await u.click(screen.getByRole("button", { name: "Przywróć z historią" }));

    expect(akcje.setHabitArchived).toHaveBeenCalledWith("a1", false, { fitToday: true });
    expect(akcje.createHabit).not.toHaveBeenCalled();
    expect(toast.mock.lastCall?.[0]).toMatch(/na Dziś/);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await cofnij();
    expect(akcje.undoHabitArchive).toHaveBeenCalledWith("a1", undo);
  });

  it("edycja startuje z wartości nawyku, nie rusza niezmienionego bloku i daje się cofnąć", async () => {
    const undo = { input: {} };
    akcje.updateHabit.mockResolvedValue({ ok: true, undo });
    const { u } = wyrenderuj({ habit: NAWYK });
    expect(screen.getByRole("radio", { name: /Poranna rutyna/ })).toBeChecked();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

    const [id, dane] = akcje.updateHabit.mock.calls[0];
    expect(id).toBe("h1");
    expect(dane).toMatchObject({ icon: "moon", color: "grafit", remindAt: null, schedule: { type: "weekdays", weekdays: [1, 3, 5] } });
    expect(dane.blockId).toBeUndefined();
    await cofnij();
    expect(akcje.undoHabitEdit).toHaveBeenCalledWith("h1", undo);
  });

  it("odłączenie od bloku wysyła blockId null", async () => {
    const { u } = wyrenderuj({ habit: NAWYK });
    await u.click(screen.getByRole("radio", { name: /Osobno na liście/ }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.updateHabit.mock.calls[0][1].blockId).toBeNull();
  });

  it("powiązanie z zakończoną serią otwiera się na „Osobno na liście” z wyjaśnieniem", () => {
    wyrenderuj({ habit: NAWYK, series: [WIECZOR] });
    expect(screen.getByRole("radio", { name: /Osobno na liście/ })).toBeChecked();
    expect(screen.getByText(/już się skończył/)).toBeInTheDocument();
  });

  it("blok, który nie obejmuje wszystkich dni nawyku, wyjaśnia pozostałe dni", async () => {
    const { u } = wyrenderuj();
    await u.click(screen.getByRole("radio", { name: /Zadanie w bloku/ }));
    expect(screen.getByText(/W pozostałe dni/)).toBeInTheDocument();
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    expect(screen.queryByText(/W pozostałe dni/)).not.toBeInTheDocument();
  });

  it("bez serii bloków prowadzi do Kalendarza", () => {
    wyrenderuj({ series: [] });
    expect(screen.getByRole("radio", { name: /Zadanie w bloku/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: /Kalendarzu/ })).toHaveAttribute("href", "/kalendarz");
  });

  it("stare „7× w tygodniu” zostaje, dopóki nikt go nie zmieni", async () => {
    const { u } = wyrenderuj({
      habit: { ...NAWYK, schedules: [{ validFrom: "2026-11-01", type: "times_per_week", weekdays: [], timesPerWeek: 7 }] },
    });
    expect(screen.getByRole("button", { name: "Więcej" })).toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.updateHabit.mock.calls[0][1].schedule.timesPerWeek).toBe(7);
  });

  it("nawyk z archiwum: harmonogramu nie da się zmienić, a blok tak", async () => {
    const { u } = wyrenderuj({
      habit: { ...NAWYK, schedules: [...NAWYK.schedules, { validFrom: "2026-11-10", type: "paused", weekdays: [], timesPerWeek: null }] },
    });
    for (const d of [...screen.getAllByRole("button", { name: /^(poniedziałek|niedziela)$/ }), screen.getByRole("radio", { name: "Codziennie" })])
      expect(d).toBeDisabled();
    expect(screen.getByText(/po przywróceniu/)).toBeInTheDocument();
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.updateHabit.mock.calls[0][1]).toMatchObject({ schedule: { type: "weekdays", weekdays: [1, 3, 5] }, blockId: "b2" });
  });

  it("w trakcie zapisu nie da się zapisać drugi raz ani zamknąć, a błąd zostaje w oknie", async () => {
    let odpowiedz: (w: unknown) => void = () => {};
    akcje.createHabit.mockReturnValue(new Promise((r) => (odpowiedz = r)));
    const { u, onOpenChange } = wyrenderuj({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await u.dblClick(screen.getByRole("button", { name: "Dodaj nawyk" }));
    await u.keyboard("{Escape}");
    expect(akcje.createHabit).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    odpowiedz({ ok: false, message: "Brak połączenia" });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Brak połączenia"));
    expect(toast).not.toHaveBeenCalled();
  });
});
