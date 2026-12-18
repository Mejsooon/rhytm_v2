import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { actions, changeOccurrence, toast, refresh } = vi.hoisted(() => ({
  actions: { movePoint: vi.fn(), restoreSkipped: vi.fn(), setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), undoTrip: vi.fn() },
  changeOccurrence: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  refresh: vi.fn(),
}));
vi.mock("@/features/travel/actions", () => actions);
vi.mock("./actions", () => ({ createBlock: vi.fn(), changeOccurrence, loadMoveBusy: vi.fn() }));
vi.mock("./settings-actions", () => ({ saveCalendarSettings: vi.fn() }));
vi.mock("@/features/categories/actions", () => ({ setCategoryHidden: vi.fn(), createCategory: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus: vi.fn(), moveOccurrence: vi.fn(), restoreOccurrence: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({ addTask: vi.fn(), toggleTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }) }));

import { skipPreview, type TripData } from "@/features/travel/model";
import { lisbon, schedule } from "@/features/travel/test-data";
import { CalendarView } from "./calendar-view";
import type { CalendarData } from "./load-calendar";

const FRIDAY = "2027-02-12";
const SUNDAY_READING = /^Czytanie, Niedziela/;

// The week from the mockup: a trip on 12–16 Feb, regular blocks and workouts skipped except "Czytanie"
function tripData(trip: TripData = lisbon()): CalendarData {
  const plan = schedule();
  const { items } = skipPreview(plan, { from: trip.trip.start, to: trip.trip.end, today: "2026-11-17", keep: trip.trip.keep, bookings: trip.bookings });
  return {
    projects: [],
    blockProjects: new Map(),
    statuses: [],
    statusSince: "2026-11-17",
    blocks: plan.blocks,
    exceptions: items.filter((i) => i.key.startsWith("b:")).map((i) => {
      const [, block_id, occurrence_date] = i.key.split(":");
      return { block_id, occurrence_date, user_id: "u1", kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: trip.trip.id };
    }),
    tasks: [],
    categories: [],
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
    sport: [],
    trips: { context: { timezone: "Europe/Warsaw", clock: "24", currency: "zł" }, trips: [trip], skips: { [trip.trip.id]: items } },
  };
}
const calendar = (data = tripData(), p: Partial<Parameters<typeof CalendarView>[0]> = {}) => <CalendarView view="tydzien" date={FRIDAY} today="2026-11-17" nowMinutes={600} data={data} {...p} />;
const entryButton = (name: RegExp) => screen.getByRole("button", { name });
const undoLast = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true, undo: { state: "before" } });
});

describe("trip entries", () => {
  it("\"Usuń z Kalendarza\" hides the point, and Undo restores the trip", async () => {
    const user = userEvent.setup();
    render(calendar());
    await user.click(entryButton(/^Pałac Pena/));
    const popover = screen.getByRole("dialog", { name: "Pałac Pena" });
    expect(within(popover).getByRole("link", { name: "Otwórz wyjazd" })).toHaveAttribute("href", "/podroze/lis");
    await user.click(within(popover).getByRole("button", { name: "Usuń z Kalendarza" }));
    expect(screen.queryByRole("button", { name: /^Pałac Pena/ })).toBeNull();
    expect(actions.setPointCalendar).toHaveBeenCalledWith("lis", "lis-p8", false);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await undoLast();
    expect(actions.undoTrip).toHaveBeenCalledWith({ state: "before" });
  });

  it("a failed save keeps the point in the calendar", async () => {
    const user = userEvent.setup();
    actions.setPointCalendar.mockResolvedValue({ ok: false, message: "x" });
    render(calendar());
    await user.click(entryButton(/^Pałac Pena/));
    await user.click(screen.getByRole("button", { name: "Usuń z Kalendarza" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(entryButton(/^Pałac Pena/)).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("an overnight flight at the edge of the view: the second part has the full popover", async () => {
    const user = userEvent.setup();
    render(calendar(tripData(), { view: "dzien", date: "2027-02-17" }));
    await user.click(entryButton(/^Lot LIS → WAW/));
    expect(screen.getByRole("dialog")).toHaveTextContent("Wt. 16 lutego 19:40 – śr. 00:35");
  });

  it("the month shows an overnight flight once, and a click on the entry opens its popover in the week", async () => {
    const { rerender } = render(calendar(tripData(), { view: "miesiac" }));
    expect(screen.getAllByRole("link", { name: /^Lot LIS → WAW/ })).toHaveLength(1);
    const link = screen.getByRole("link", { name: /^Pociąg do Sintry/ });
    expect(link).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2027-02-14");
    fireEvent.click(link);
    rerender(calendar(tripData(), { date: "2027-02-14" }));
    expect(await screen.findByRole("dialog", { name: "Pociąg do Sintry" })).toBeInTheDocument();
  });

  it("the agenda has the trip on every day and opens only the clicked row", async () => {
    const user = userEvent.setup();
    render(calendar(tripData(), { agenda: true }));
    const [friday, saturday] = ["2027-02-12", "2027-02-13"].map((d) => within(screen.getByTestId(`agenda-${d}`)).getByRole("button", { name: /Lizbona/ }));
    await user.click(saturday);
    expect(screen.getByRole("dialog", { name: "Lizbona" })).toBeInTheDocument();
    expect(saturday).toHaveAttribute("aria-expanded", "true");
    expect(friday).toHaveAttribute("aria-expanded", "false");
  });

  it("without trips the calendar works as before", () => {
    render(calendar({ ...tripData(), trips: undefined }));
    expect(entryButton(SUNDAY_READING)).toBeInTheDocument();
  });
});

describe("skipped items", () => {
  it("are shown from the bar popover; \"Przywróć\" saves and can be undone", async () => {
    const user = userEvent.setup();
    render(calendar());
    expect(entryButton(SUNDAY_READING)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Siłownia — klatka/ })).toBeNull();
    await user.click(entryButton(/^Wyjazd Lizbona/));
    await user.click(screen.getByRole("button", { name: "Pokaż pominięte" }));
    await user.click(entryButton(/^Siłownia — klatka.*Pominięty/));
    await user.click(screen.getByRole("button", { name: "Przywróć" }));
    expect(actions.restoreSkipped).toHaveBeenCalledWith("lis", `t:t-klatka:${FRIDAY}`);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("„Siłownia — klatka” wraca do planu · pt. 12.02", expect.anything()));
    await undoLast();
    expect(actions.undoTrip).toHaveBeenCalled();
    await user.click(entryButton(/^Wyjazd Lizbona/));
    await user.click(screen.getByRole("button", { name: "Ukryj pominięte" }));
    expect(screen.queryByRole("button", { name: /Pominięty/ })).toBeNull();
  });
});

describe("dragging", () => {
  // Columns of 100 px from x = 60, an hour = 48 px
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === "grid-scroll") return new DOMRect(0, 0, 800, 2000);
      const day = this.dataset.column;
      return day ? new DOMRect(60 + ((Date.parse(day) - Date.parse("2027-02-08")) / 864e5) * 100, 0, 100, 1152) : new DOMRect(0, 0, 0, 0);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const pointAt = (day: number, min: number) => ({ clientX: 110 + day * 100, clientY: (min / 60) * 48, pointerId: 1 });
  function dragTo(el: Element, from: [number, number], to: [number, number]) {
    fireEvent.pointerDown(el, { ...pointAt(...from), button: 0 });
    fireEvent.pointerMove(el, { ...pointAt(...to), buttons: 1 });
    fireEvent.pointerUp(el, pointAt(...to));
  }

  it("a dragged point saves the day and times in the plan and is in the new place at once", async () => {
    render(calendar());
    dragTo(entryButton(/^Pałac Pena/), [6, 740], [5, 800]);
    expect(entryButton(/^Pałac Pena, Sobota 13:00–16:00/)).toBeInTheDocument();
    await waitFor(() => expect(actions.movePoint).toHaveBeenCalledWith("lis", "lis-p8", { day: 2, startMin: 780, endMin: 960 }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("„Pałac Pena” · sob. 13:00–16:00 · w planie wyjazdu też", expect.anything()));
    await undoLast();
    expect(actions.undoTrip).toHaveBeenCalledWith({ state: "before" });
  });

  it("the bottom edge changes the duration of a point", async () => {
    render(calendar());
    dragTo(screen.getByTestId("resize-handle-point:lis-p8"), [6, 900], [6, 960]);
    await waitFor(() => expect(actions.movePoint).toHaveBeenCalledWith("lis", "lis-p8", { day: 3, startMin: 720, endMin: 960 }));
  });

  it("a point cannot leave the trip days, and a flight does not move at all", () => {
    render(calendar());
    dragTo(entryButton(/^Pałac Pena/), [6, 740], [3, 740]);
    expect(toast).toHaveBeenLastCalledWith("Punkt planu musi zostać w dniach wyjazdu, 12–16 lutego.");
    dragTo(entryButton(/^Lot WAW → LIS/), [4, 420], [5, 420]);
    expect(toast).toHaveBeenLastCalledWith("Godziny lotu zmienisz w rezerwacji.");
    expect(screen.queryByTestId("resize-handle-flight:lis-lot:1")).toBeNull();
    expect(actions.movePoint).not.toHaveBeenCalled();
  });

  it("dragging a skipped item changes nothing", async () => {
    render(calendar());
    fireEvent.click(entryButton(/^Wyjazd Lizbona/));
    fireEvent.click(screen.getByRole("button", { name: "Pokaż pominięte" }));
    dragTo(entryButton(/^Siłownia — klatka.*Pominięty/), [4, 1030], [3, 1100]);
    expect(entryButton(/^Siłownia — klatka, Piątek 17:00/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Nowy blok" })).toBeNull();
    expect(actions.restoreSkipped).not.toHaveBeenCalled();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });
});
