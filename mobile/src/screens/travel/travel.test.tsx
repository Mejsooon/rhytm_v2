import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneTravel } from "@/features/phone/contract";
import { gdansk, lisbon, tatras, travelData } from "@/features/travel/test-data";

import { ToastProvider } from "~/components/toast";

import { BookingScreen } from "./booking";
import { BookingsScreen } from "./bookings";
import { BudgetScreen } from "./budget";
import { TravelScreen } from "./index";
import { PackingScreen } from "./packing";
import { PlanScreen } from "./plan";
import { TravelProvider } from "./provider";
import { TripScreen } from "./trip";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: PhoneTravel;
let mockParams: object = {};
let mockPath = "/moduly/podroze";
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo, back: mockGo, canGoBack: () => false }), usePathname: () => mockPath, useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "new-id" }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
const lisbonDay = (now: string) => jest.setSystemTime(new Date(now));
async function show(body: React.ReactNode, params: object = {}) {
  mockParams = params;
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <TravelProvider>{body}</TravelProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
type Role = "button" | "radio" | "checkbox" | "switch";
const last = async (role: Role, name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const type = async (label: string, text: string) => {
  await fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text);
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const LISBON = { id: "lis" };

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-11-17T15:20:00Z") });
  jest.clearAllMocks();
  mockData = { ...travelData([lisbon(), tatras(), gdansk()]), plan: "pro" };
  mockPath = "/moduly/podroze";
  mockRefresh.mockImplementation(async () => {});
  answers = { lookupCity: { ok: true, result: null }, loadRoute: { ok: true, result: null }, findPlaces: { ok: true, result: [] } };
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new", undo: { id: "undo" } }));
});

it("adds a trip and opens it", async () => {
  mockData = { ...travelData([]), plan: "free" };
  await show(<TravelScreen />);
  await press("Dodaj wyjazd");
  await type("Cel wyjazdu", "Praga");
  await press(/^Wyjazd/);
  await press(/28\.11/);
  await press(/30\.11/);
  await type("Budżet w złotych", "1500");
  await press("Bez listy", "radio");
  let finish = () => {};
  mockRefresh.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
  await press("Dodaj wyjazd");
  await act(async () => finish());
  const [input] = calls("createTrip")[0];
  expect(input).toMatchObject({ title: "Praga", start: "2026-11-28", end: "2026-11-30", template: null });
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/podroze/wyjazd/[id]", params: { id: "new" } });
});

it("shows the limit of the free plan in place of the form", async () => {
  const third = { ...tatras(), trip: { ...tatras().trip, id: "third" } };
  mockData = { ...travelData([lisbon(), tatras(), third]), plan: "free" };
  await show(<TravelScreen />);
  await press("Dodaj wyjazd");
  expect(screen.getByText(/^Tyle mieści plan Free/)).toBeTruthy();
  expect(screen.queryByLabelText("Cel wyjazdu")).toBeNull();
});

it("pays a booking from the list of things to do and takes it back", async () => {
  await show(<TravelScreen />);
  await press(/Lisboa Card/);
  await press("Oszczędności", "radio");
  await press(/^Zapłacone 200/);
  expect(calls("payBooking")).toEqual([["lis", "lis-card", "acc-oszcz"]]);
  await press("Cofnij");
  expect(mockRun.mock.calls.some(([name]) => /undo/i.test(name))).toBe(true);
});

it("never sends a booking without a name", async () => {
  await show(<BookingsScreen />, LISBON);
  await press("Dodaj rezerwację");
  await press("Bilet", "radio");
  await press(/^Wpisz/);
  expect(calls("saveBooking")).toEqual([]);
  await type("Nazwa", "Oceanarium");
  await type("Cena w złotych", "120");
  await press("Później", "radio");
  await press("Dodaj rezerwację");
  const [tripId, input] = calls("saveBooking")[0];
  expect(tripId).toBe("lis");
  expect(input).toMatchObject({ kind: "ticket", title: "Oceanarium", price: 12000 });
});

it("asks about the payments before a paid booking is deleted", async () => {
  await show(<BookingScreen />, { id: "lis-casa" });
  await press("Edytuj");
  await press("Usuń rezerwację");
  expect(calls("deleteBooking")).toEqual([]);
  await press(/^Usuń też zapłaty/, "radio");
  await press("Usuń rezerwację");
  expect(calls("deleteBooking")).toHaveLength(1);
});

it("adds a point to the shown day", async () => {
  await show(<PlanScreen />, { id: "lis", day: "4" });
  await press("Dodaj punkt");
  await type("Co planujesz", "Muzeum azulejos");
  await press("Dodaj do planu");
  expect(calls("savePoint")[0][1]).toMatchObject({ day: 4, title: "Muzeum azulejos" });
});

it("asks for one route a second and stops after two failures", async () => {
  await show(<PlanScreen />, { id: "lis", day: "2" });
  await act(async () => jest.advanceTimersByTime(100));
  expect(calls("loadRoute")).toHaveLength(1);
  await act(async () => jest.advanceTimersByTime(1000));
  await act(async () => jest.advanceTimersByTime(5000));
  expect(calls("loadRoute")).toHaveLength(2);
});

it("checks an item at once and gives it back when it was not saved", async () => {
  answers.toggleItem = { ok: false };
  await show(<PackingScreen />, LISBON);
  const [item] = mockData.trips.find(({ trip }) => trip.id === "lis")!.items.filter(({ done }) => !done);
  await press(item.title, "checkbox");
  expect(calls("toggleItem")).toEqual([["lis", item.id, true]]);
  expect((await last("checkbox", item.title)).props.accessibilityState.checked).toBe(false);
});

it("starts the list of things from a template", async () => {
  const empty = { ...tatras(), items: [] };
  mockData = { ...travelData([empty]), plan: "free" };
  await show(<PackingScreen />, { id: "tat" });
  await press(/^Góry/);
  expect(calls("updateTrip")).toEqual([["tat", expect.objectContaining({ title: "Tatry", template: "mountain" })]]);
});

it("saves an expense of the trip that is on", async () => {
  mockData = { ...travelData([lisbon()], { today: "2027-02-13" }), plan: "free" };
  lisbonDay("2027-02-13T12:20:00Z");
  await show(<TravelScreen />);
  expect(screen.getByText(/^Dzień 2 z 5/)).toBeTruthy();
  await press("Dodaj wydatek");
  await type("Kwota w złotych", "24,50");
  await type("Na co", "Taksówka");
  await press("Dodaj wydatek");
  expect(calls("addTripExpense")[0]).toEqual(["lis", expect.objectContaining({ amount: 2450, description: "Taksówka" })]);
});

it("says so when the trip is gone", async () => {
  await show(<TripScreen />, { id: "other" });
  expect(screen.getByText("Tego wyjazdu już nie ma.")).toBeTruthy();
});

it("opens an old expense for a change", async () => {
  await show(<BudgetScreen />, LISBON);
  await press(/Karta SIM/);
  expect(screen.getByLabelText("Kwota w złotych").props.value).toBe("39");
  await type("Kwota w złotych", "0");
  expect(await last("button", "Wpisz kwotę")).toBeDisabled();
});
