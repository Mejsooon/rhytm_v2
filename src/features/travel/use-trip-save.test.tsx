import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: { toggleItem: vi.fn(), payBooking: vi.fn(), deletePoint: vi.fn(), updateTrip: vi.fn(), saveBooking: vi.fn(), undoTrip: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => ({
  addItem: vi.fn(), addTripExpense: vi.fn(), deleteBooking: vi.fn(), deleteTripExpense: vi.fn(), markPackingSeen: vi.fn(), movePoint: vi.fn(), refundBooking: vi.fn(), savePoint: vi.fn(),
  setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), uncheckItems: vi.fn(), ...akcje,
}));

import { tripBudget } from "./model";
import { lizbona, tripPage } from "./test-data";
import { useTripSave } from "./use-trip-save";

beforeEach(() => vi.resetAllMocks());

// Akcja, która czeka na zwolnienie
function wstrzymaj(akcja: ReturnType<typeof vi.fn>, wynik: unknown = { ok: true, undo: { trip: "przed" } }) {
  const zwolnij: (() => void)[] = [];
  akcja.mockImplementation(() => new Promise((ok) => zwolnij.push(() => ok(wynik))));
  return zwolnij;
}

it("zapłata widać od razu, a „Cofnij” przywraca stan sprzed niej", async () => {
  const zwolnij = wstrzymaj(akcje.payBooking);
  akcje.undoTrip.mockResolvedValue({ ok: true });
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => void result.current.payBooking("lis-casa", "Opłacone"));
  expect(tripBudget(result.current.data)).toMatchObject({ due: 20000, paid: 176900 + 62000, total: 297300 });
  await act(async () => zwolnij[0]());
  const [tekst, opcje] = toast.mock.calls[0];
  expect(tekst).toBe("Opłacone");
  await act(async () => opcje.action.onClick());
  expect(akcje.undoTrip).toHaveBeenCalledWith({ trip: "przed" });
});

it("drugie kliknięcie w to samo przepada, a zaznacz – odznacz – zaznacz zapisuje się po kolei", async () => {
  const zwolnij = wstrzymaj(akcje.toggleItem);
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => {
    for (const done of [true, true, false, true]) void result.current.toggleItem("lis-i5", done);
  });
  for (let i = 0; i < 3; i++) await act(async () => zwolnij[i]());
  expect(akcje.toggleItem.mock.calls.map((a) => a[2])).toEqual([true, false, true]);
});

it("nieudany zapis cofa zmianę na ekranie i mówi dlaczego", async () => {
  const zwolnij = wstrzymaj(akcje.deletePoint, { ok: false, message: "Nie ma już takiego punktu planu." });
  const { result } = renderHook(() => useTripSave(tripPage()));
  let wynik: Promise<boolean>;
  await act(async () => void (wynik = result.current.deletePoint("lis-p1", "Usunięto")));
  expect(result.current.data.points.some((p) => p.id === "lis-p1")).toBe(false);
  await act(async () => zwolnij[0]());
  expect(await wynik!).toBe(false);
  expect(toast.error).toHaveBeenCalledWith("Nie ma już takiego punktu planu.");
  expect(result.current.data.points.some((p) => p.id === "lis-p1")).toBe(true);
});

it("zmiana szablonu zostawia odhaczone, a skrócenie zabiera punkty z wyciętych dni", async () => {
  wstrzymaj(akcje.updateTrip);
  const { result } = renderHook(() => useTripSave(tripPage()));
  const { trip } = lizbona();
  await act(async () => void result.current.updateTrip({ ...trip, color: "#c2410c", end: "2027-02-14", template: "beach", dropPoints: true }, null));
  const tytuly = result.current.data.items.map((i) => i.title);
  expect(tytuly.filter((t) => t === "Paszport")).toHaveLength(1);
  expect([tytuly.includes("Wygodne buty"), tytuly.includes("Sweter"), tytuly.includes("Klapki")]).toEqual([true, false, true]);
  expect(Math.max(...result.current.data.points.map((p) => p.day))).toBe(3);
});

it("nowy zapis chowa poprzedni komunikat, a jego „Cofnij” nie skasuje nowszej zmiany", async () => {
  const zwolnij = wstrzymaj(akcje.payBooking);
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => void result.current.payBooking("lis-casa", "Pierwsza"));
  await act(async () => zwolnij[0]());
  const [, pierwszy] = toast.mock.calls[0];
  toast.dismiss.mockClear();
  await act(async () => void result.current.payBooking("lis-card", "Druga"));
  expect(toast.dismiss).toHaveBeenCalledWith(pierwszy.id);
  // Kliknięte w ostatniej chwili, zanim komunikat zniknął
  await act(async () => pierwszy.action.onClick());
  await act(async () => zwolnij[1]());
  expect(akcje.undoTrip).not.toHaveBeenCalled();
  const [tekst, drugi] = toast.mock.calls[1];
  expect([tekst, drugi.id === pierwszy.id]).toEqual(["Druga", false]);
  akcje.undoTrip.mockResolvedValue({ ok: true });
  await act(async () => drugi.action.onClick());
  expect(akcje.undoTrip).toHaveBeenCalledTimes(1);
});

it("nowa rezerwacja ma od razu id, pod którym zapisze ją baza", async () => {
  wstrzymaj(akcje.saveBooking);
  const { result } = renderHook(() => useTripSave(tripPage()));
  const pola = lizbona().bookings[1];
  const nowa = { ...pola, id: "z-przegladarki", pay: { mode: "paid" as const, date: "2026-11-17", accountId: "acc-karta", deposit: 0 } };
  await act(async () => void result.current.saveBooking(nowa, null));
  expect(result.current.data.bookings.at(-1)?.id).toBe("z-przegladarki");
  expect(result.current.data.payments.at(-1)?.bookingId).toBe("z-przegladarki");
  expect(akcje.saveBooking).toHaveBeenCalledWith("lis", nowa);
});
