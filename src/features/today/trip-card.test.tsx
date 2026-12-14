import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: { payBooking: vi.fn(), toggleItem: vi.fn(), addTripExpense: vi.fn(), undoTrip: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/travel/actions", () => ({
  addItem: vi.fn(), deleteBooking: vi.fn(), deletePoint: vi.fn(), deleteTripExpense: vi.fn(), markPackingSeen: vi.fn(), movePoint: vi.fn(), refundBooking: vi.fn(), saveBooking: vi.fn(), savePoint: vi.fn(),
  setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), uncheckItems: vi.fn(), updateTrip: vi.fn(), ...akcje,
}));

import { lizbona } from "@/features/travel/test-data";
import { todayTripData } from "./test-trip";
import { TripDayCard, TripSoonCard } from "./trip-card";

const TRZY_DNI_PRZED = "2027-02-09T15:20:00Z";
const WYLOT = "2027-02-12T04:10:00Z";
const W_TRAKCIE = "2027-02-14T11:20:00Z";
const BEZ_PLANU = "2027-02-15T11:20:00Z";
const zl = (t: string) => t.replace(/\s/g, "\\s");

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, undo: { trip: "przed" } });
});
const karta = (now: string, data = lizbona()) => {
  const trip = todayTripData(now, data)!;
  const Karta = trip.trip.mode === "soon" ? TripSoonCard : TripDayCard;
  return render(<Karta trip={trip} nowMin={trip.trip.nowMin} />);
};

it("przed wyjazdem: płatność z karty i „Cofnij”, reszta prowadzi do wyjazdu", async () => {
  // Zapis trwa, więc widać stan od razu po kliknięciu
  let zapisz!: () => void;
  akcje.payBooking.mockImplementation(() => new Promise((ok) => (zapisz = () => ok({ ok: true, undo: { trip: "przed" } }))));
  karta(TRZY_DNI_PRZED);
  expect(screen.getByText(/^wylot pt\. 12\.02 o 06:35 · 4 noce$/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Lista" })).toHaveAttribute("href", "/podroze/lis?okno=lista");
  expect(screen.getByRole("link", { name: "Zaplanuj" })).toHaveAttribute("href", "/podroze/lis?okno=punkt&dzien=4");

  await userEvent.click(screen.getByRole("button", { name: "Oznacz jako opłacone: Casa Alfama" }));
  expect(akcje.payBooking).toHaveBeenCalledWith("lis", "lis-casa");
  expect(screen.getByText(/^620\szł opłacone, w Pieniądzach$/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Opłacone: Casa Alfama" })).toHaveFocus();
  // Drugie kliknięcie nic nie robi: zapłatę cofa tylko „Cofnij”
  await userEvent.click(screen.getByRole("button", { name: "Opłacone: Casa Alfama" }));
  expect(akcje.payBooking).toHaveBeenCalledTimes(1);

  zapisz();
  await vi.waitFor(() => expect(toast).toHaveBeenCalled());
  const [tekst, opcje] = toast.mock.calls[0];
  expect(tekst).toMatch(/^Opłacone: Casa Alfama, 620\szł · w Pieniądzach z konta Karta$/);
  opcje.action.onClick();
  await vi.waitFor(() => expect(akcje.undoTrip).toHaveBeenCalledWith({ trip: "przed" }));
});

it("dzień wylotu: najbliższy lot z kodem i rzeczy do spakowania odhaczane na miejscu", async () => {
  let zapisz!: () => void;
  akcje.toggleItem.mockImplementation(() => new Promise((ok) => (zapisz = () => ok({ ok: true }))));
  const user = userEvent.setup();
  karta(WYLOT);
  expect(screen.getByText(/dziś wylot · dzień 1 z 5/)).toBeInTheDocument();
  expect(screen.getByText("za 1 h 25 min")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Kopiuj kod rezerwacji QX7R2M" }));
  expect(await navigator.clipboard.readText()).toBe("QX7R2M");

  // Płatność z terminem dziś i 6 rzeczy; bilety z przeszłym terminem też czekają na zapłatę
  expect(screen.getByText("zostało 8")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Odhacz: Spakuj: Ładowarka" }));
  expect(akcje.toggleItem).toHaveBeenCalledWith("lis", expect.any(String), true);
  expect(screen.getByText("zostało 7")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cofnij: Spakuj: Ładowarka" })).toHaveAttribute("aria-pressed", "true");
  zapisz();
});

it("w trakcie: wydatek z Entera od razu w sumie, a bez kwoty jest błąd zamiast zapisu", async () => {
  akcje.addTripExpense.mockImplementation(() => new Promise(() => {}));
  const user = userEvent.setup();
  karta(W_TRAKCIE);
  expect(screen.getByText("za 40 min")).toBeInTheDocument();
  expect(screen.queryByText(/Przed wyjściem/)).not.toBeInTheDocument();

  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" }), "Kawa{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz kwotę w złotych, np. 24,50.");
  expect(akcje.addTripExpense).not.toHaveBeenCalled();

  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: kwota" }), "12,50{Enter}");
  expect(akcje.addTripExpense).toHaveBeenCalledWith("lis", { id: expect.any(String), description: "Kawa", amount: 1250 });
  // 18 zł za pociąg z planu i kawa
  expect(screen.getByText(new RegExp(`^${zl("30,50 zł")}$`))).toBeInTheDocument();
});

it("nieudany wydatek wraca do pól", async () => {
  akcje.addTripExpense.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
  const user = userEvent.setup();
  karta(W_TRAKCIE);
  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" }), "Kawa");
  await user.type(screen.getByRole("textbox", { name: "Nowy wydatek: kwota" }), "12{Enter}");
  await vi.waitFor(() => expect(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" })).toHaveValue("Kawa"));
  expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
  // Ponowienie po zerwanej odpowiedzi ma to samo id
  await user.click(screen.getByRole("button", { name: "Dodaj" }));
  await vi.waitFor(() => expect(akcje.addTripExpense).toHaveBeenCalledTimes(2));
  const [a, b] = akcje.addTripExpense.mock.calls.map((x) => x[1].id);
  expect(b).toBe(a);
});

it("dzień bez planu prowadzi do dodania punktu tego dnia", () => {
  karta(BEZ_PLANU);
  expect(screen.getByText("Nic w planie")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Dodaj plan dnia" })).toHaveAttribute("href", "/podroze/lis?okno=punkt&dzien=4");
});

it("ponad budżet mówi o ile", () => {
  const d = lizbona();
  d.trip.budget = 200000;
  karta(W_TRAKCIE, d);
  expect(within(screen.getByRole("region")).getByText(/^ponad budżet o 973\szł$/)).toBeInTheDocument();
});
