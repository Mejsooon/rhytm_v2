import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: { payBooking: vi.fn(), toggleItem: vi.fn(), addTripExpense: vi.fn(), undoTrip: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/travel/actions", () => ({
  addItem: vi.fn(), deleteBooking: vi.fn(), deletePoint: vi.fn(), deleteTripExpense: vi.fn(), markPackingSeen: vi.fn(), movePoint: vi.fn(), refundBooking: vi.fn(), saveBooking: vi.fn(), savePoint: vi.fn(),
  setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), uncheckItems: vi.fn(), updateTrip: vi.fn(), ...actions,
}));

import { lisbon } from "@/features/travel/test-data";
import { todayTripData } from "./test-trip";
import { TripDayCard, TripSoonPanel } from "./trip-card";

const THREE_DAYS_BEFORE = "2027-02-09T15:20:00Z";
const DEPARTURE = "2027-02-12T04:10:00Z";
const DURING = "2027-02-14T11:20:00Z";
const NO_PLAN = "2027-02-15T11:20:00Z";
const spaced = (t: string) => t.replace(/\s/g, "\\s");

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true, undo: { trip: "before" } });
});
const renderCard = (now: string, data = lisbon()) => {
  const trip = todayTripData(now, data)!;
  const Card = trip.trip.mode === "soon" ? TripSoonPanel : TripDayCard;
  return render(<Card trip={trip} nowMin={trip.trip.nowMin} />);
};

it("before the trip: payment from the card and \"Cofnij\", the rest leads to the trip", async () => {
  // The save is in progress, so the state right after the click is visible
  let finishSave!: () => void;
  actions.payBooking.mockImplementation(() => new Promise((ok) => (finishSave = () => ok({ ok: true, undo: { trip: "before" } }))));
  renderCard(THREE_DAYS_BEFORE);
  const panelButton = screen.getByRole("button", { name: "Lizbona za 3 dni" });
  await userEvent.click(panelButton);
  expect(screen.getByText(/^wylot pt\. 12\.02 o 06:35 · 4 noce$/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Lista" })).toHaveAttribute("href", "/podroze/lis?okno=lista");
  expect(screen.getByRole("link", { name: "Zaplanuj" })).toHaveAttribute("href", "/podroze/lis?okno=punkt&dzien=4");

  await userEvent.click(screen.getByRole("button", { name: "Oznacz jako opłacone: Casa Alfama" }));
  expect(actions.payBooking).toHaveBeenCalledWith("lis", "lis-casa");
  expect(screen.getByText(/^620\szł opłacone, w Pieniądzach$/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Opłacone: Casa Alfama" })).toHaveFocus();
  // A second click does nothing: only "Cofnij" reverts the payment
  await userEvent.click(screen.getByRole("button", { name: "Opłacone: Casa Alfama" }));
  expect(actions.payBooking).toHaveBeenCalledTimes(1);
  // The paid row stays after the block is closed and opened again
  await userEvent.click(panelButton);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await userEvent.click(panelButton);
  expect(screen.getByRole("button", { name: "Opłacone: Casa Alfama" })).toBeInTheDocument();

  finishSave();
  await vi.waitFor(() => expect(toast).toHaveBeenCalled());
  const [message, options] = toast.mock.calls[0];
  expect(message).toMatch(/^Opłacone: Casa Alfama, 620\szł · w Pieniądzach z konta Karta$/);
  options.action.onClick();
  await vi.waitFor(() => expect(actions.undoTrip).toHaveBeenCalledWith({ trip: "before" }));
});

it("departure day: the nearest flight with its code, and items to pack checked in place", async () => {
  let finishSave!: () => void;
  actions.toggleItem.mockImplementation(() => new Promise((ok) => (finishSave = () => ok({ ok: true }))));
  const user = userEvent.setup();
  renderCard(DEPARTURE);
  expect(screen.getByText(/dziś wylot · dzień 1 z 5/)).toBeInTheDocument();
  expect(screen.getByText("za 1 h 25 min")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Kopiuj kod rezerwacji QX7R2M" }));
  expect(await navigator.clipboard.readText()).toBe("QX7R2M");

  // A payment due today and 6 items; tickets with a past due date also wait for payment
  expect(screen.getByText("zostało 8")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Odhacz: Spakuj: Ładowarka" }));
  expect(actions.toggleItem).toHaveBeenCalledWith("lis", expect.any(String), true);
  expect(screen.getByText("zostało 7")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cofnij: Spakuj: Ładowarka" })).toHaveAttribute("aria-pressed", "true");
  finishSave();
});

it("during the trip: an expense by Enter is in the total at once, and without an amount there is an error instead of a save", async () => {
  actions.addTripExpense.mockImplementation(() => new Promise(() => {}));
  const user = userEvent.setup();
  renderCard(DURING);
  expect(screen.getByText("za 40 min")).toBeInTheDocument();
  expect(screen.queryByText(/Przed wyjściem/)).not.toBeInTheDocument();

  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" }), "Kawa{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz kwotę w złotych, np. 24,50.");
  expect(actions.addTripExpense).not.toHaveBeenCalled();

  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: kwota" }), "12,50{Enter}");
  expect(actions.addTripExpense).toHaveBeenCalledWith("lis", { id: expect.any(String), description: "Kawa", amount: 1250 });
  // PLN 18 for the planned train and a coffee
  expect(screen.getByText(new RegExp(`^${spaced("30,50 zł")}$`))).toBeInTheDocument();
});

it("a failed expense returns to the fields", async () => {
  actions.addTripExpense.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
  const user = userEvent.setup();
  renderCard(DURING);
  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" }), "Kawa");
  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: kwota" }), "12{Enter}");
  await vi.waitFor(() => expect(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" })).toHaveValue("Kawa"));
  expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
  // A retry after a broken response has the same id
  await user.click(screen.getByRole("button", { name: "Dodaj" }));
  await vi.waitFor(() => expect(actions.addTripExpense).toHaveBeenCalledTimes(2));
  const [a, b] = actions.addTripExpense.mock.calls.map((x) => x[1].id);
  expect(b).toBe(a);
});

it("a day without a plan leads to adding a point on that day", () => {
  renderCard(NO_PLAN);
  expect(screen.getByText("Nic w planie")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Dodaj plan dnia" })).toHaveAttribute("href", "/podroze/lis?okno=punkt&dzien=4");
});

it("over the budget says by how much", () => {
  const d = lisbon();
  d.trip.budget = 200000;
  renderCard(DURING, d);
  expect(within(screen.getByRole("region")).getByText(/^ponad budżet o 973\szł$/)).toBeInTheDocument();
});
