import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: { toggleItem: vi.fn(), payBooking: vi.fn(), deletePoint: vi.fn(), updateTrip: vi.fn(), saveBooking: vi.fn(), undoTrip: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => ({
  addItem: vi.fn(), addTripExpense: vi.fn(), deleteBooking: vi.fn(), deleteTripExpense: vi.fn(), markPackingSeen: vi.fn(), movePoint: vi.fn(), refundBooking: vi.fn(), savePoint: vi.fn(),
  setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), uncheckItems: vi.fn(), ...actions,
}));

import { LIMIT_EVENT } from "@/features/plan/limits";
import { tripBudget } from "./model";
import { lisbon, tripPage } from "./test-data";
import { useTripSave } from "./use-trip-save";

beforeEach(() => vi.resetAllMocks());

function holdBack(action: ReturnType<typeof vi.fn>, result: unknown = { ok: true, undo: { trip: "before" } }) {
  const release: (() => void)[] = [];
  action.mockImplementation(() => new Promise((ok) => release.push(() => ok(result))));
  return release;
}

it("a payment shows at once, and undo restores the state before it", async () => {
  const release = holdBack(actions.payBooking);
  actions.undoTrip.mockResolvedValue({ ok: true });
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => void result.current.payBooking("lis-casa", "Opłacone"));
  expect(tripBudget(result.current.data)).toMatchObject({ due: 20000, paid: 176900 + 62000, total: 297300 });
  await act(async () => release[0]());
  const [text, options] = toast.mock.calls[0];
  expect(text).toBe("Opłacone");
  await act(async () => options.action.onClick());
  expect(actions.undoTrip).toHaveBeenCalledWith({ trip: "before" });
});

it("a second click on the same thing is dropped, and check – uncheck – check are saved in order", async () => {
  const release = holdBack(actions.toggleItem);
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => {
    for (const done of [true, true, false, true]) void result.current.toggleItem("lis-i5", done);
  });
  for (let i = 0; i < 3; i++) await act(async () => release[i]());
  expect(actions.toggleItem.mock.calls.map((a) => a[2])).toEqual([true, false, true]);
});

it("a failed save reverts the change on screen and says why", async () => {
  const release = holdBack(actions.deletePoint, { ok: false, message: "Nie ma już takiego punktu planu." });
  const { result } = renderHook(() => useTripSave(tripPage()));
  let saving: Promise<boolean>;
  await act(async () => void (saving = result.current.deletePoint("lis-p1", "Usunięto")));
  expect(result.current.data.points.some((p) => p.id === "lis-p1")).toBe(false);
  await act(async () => release[0]());
  expect(await saving!).toBe(false);
  expect(toast.error).toHaveBeenCalledWith("Nie ma już takiego punktu planu.");
  expect(result.current.data.points.some((p) => p.id === "lis-p1")).toBe(true);
});

it("the Free plan limit opens the shared dialog instead of a toast, also after undo", async () => {
  const limit = { ok: false, message: "Masz już 3 z 3 zaplanowanych podróży", limit: "trips" };
  const opened = vi.fn();
  const onLimit = (e: Event) => opened((e as CustomEvent).detail);
  window.addEventListener(LIMIT_EVENT, onLimit);
  const { result } = renderHook(() => useTripSave(tripPage()));
  const { trip } = lisbon();

  actions.updateTrip.mockResolvedValueOnce(limit).mockResolvedValueOnce({ ok: true, undo: { trip: "before" } });
  await act(async () => void result.current.updateTrip({ ...trip, color: "#c2410c", end: "2027-02-20", template: null, dropPoints: false }, "Zapisano"));
  expect(opened).toHaveBeenCalledExactlyOnceWith("trips");

  actions.undoTrip.mockResolvedValue(limit);
  await act(async () => void result.current.updateTrip({ ...trip, color: "#c2410c", end: "2027-02-21", template: null, dropPoints: false }, "Zapisano"));
  await act(async () => toast.mock.calls[0][1].action.onClick());
  expect(opened).toHaveBeenCalledTimes(2);
  expect(toast.error).not.toHaveBeenCalled();
  window.removeEventListener(LIMIT_EVENT, onLimit);
});

it("changing the template keeps checked items, and shortening takes the points of the cut days", async () => {
  holdBack(actions.updateTrip);
  const { result } = renderHook(() => useTripSave(tripPage()));
  const { trip } = lisbon();
  await act(async () => void result.current.updateTrip({ ...trip, color: "#c2410c", end: "2027-02-14", template: "beach", dropPoints: true }, null));
  const titles = result.current.data.items.map((i) => i.title);
  expect(titles.filter((t) => t === "Paszport")).toHaveLength(1);
  expect([titles.includes("Wygodne buty"), titles.includes("Sweter"), titles.includes("Klapki")]).toEqual([true, false, true]);
  expect(Math.max(...result.current.data.points.map((p) => p.day))).toBe(3);
});

it("a new save hides the previous toast, and its undo does not wipe the newer change", async () => {
  const release = holdBack(actions.payBooking);
  const { result } = renderHook(() => useTripSave(tripPage()));
  await act(async () => void result.current.payBooking("lis-casa", "Pierwsza"));
  await act(async () => release[0]());
  const [, first] = toast.mock.calls[0];
  toast.dismiss.mockClear();
  await act(async () => void result.current.payBooking("lis-card", "Druga"));
  expect(toast.dismiss).toHaveBeenCalledWith(first.id);
  // Clicked at the last moment, before the toast was gone
  await act(async () => first.action.onClick());
  await act(async () => release[1]());
  expect(actions.undoTrip).not.toHaveBeenCalled();
  const [text, second] = toast.mock.calls[1];
  expect([text, second.id === first.id]).toEqual(["Druga", false]);
  actions.undoTrip.mockResolvedValue({ ok: true });
  await act(async () => second.action.onClick());
  expect(actions.undoTrip).toHaveBeenCalledTimes(1);
});

it("a new booking has the id the database will save it under from the start", async () => {
  holdBack(actions.saveBooking);
  const { result } = renderHook(() => useTripSave(tripPage()));
  const base = lisbon().bookings[1];
  const newBooking = { ...base, id: "from-browser", pay: { mode: "paid" as const, date: "2026-11-17", accountId: "acc-karta", deposit: 0 } };
  await act(async () => void result.current.saveBooking(newBooking, null));
  expect(result.current.data.bookings.at(-1)?.id).toBe("from-browser");
  expect(result.current.data.payments.at(-1)?.bookingId).toBe("from-browser");
  expect(actions.saveBooking).toHaveBeenCalledWith("lis", newBooking);
});
