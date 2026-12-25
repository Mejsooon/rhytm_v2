import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, actions } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  actions: Object.fromEntries(
    [
      "addItem", "addTripExpense", "deleteBooking", "deletePoint", "deleteTripExpense", "findPlaces", "loadRoute", "lookupCity", "markPackingSeen", "movePoint", "payBooking", "refundBooking", "saveBooking", "savePoint",
      "setBookingCalendar", "setPointCalendar", "setTravel", "toggleItem", "uncheckItems", "undoTrip", "updateTrip",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);

import { dayRoute, type TripData } from "./model";
import { placeLabels } from "./route-map";
import { copenhagen, lisbon, tripPage } from "./test-data";
import { TripView, type TripEntry } from "./trip-view";

const SAVED = { ok: true, undo: { trip: "before" } };
// The whole trip screen with typing into forms: 5 s can be too little when tests run in parallel
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue(SAVED);
  actions.findPlaces.mockResolvedValue([]);
  actions.loadRoute.mockResolvedValue(null);
});
const renderTrip = (data: TripData = lisbon(), entry: TripEntry | null = null) => ({ user: userEvent.setup(), ...render(<TripView page={tripPage(data)} entry={entry} />) });
const buttonNamed = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));
const savedPoint = (n = 0) => actions.savePoint.mock.calls[n][1];
const fado = () => {
  const d = lisbon();
  d.points.push({ ...d.points[3], id: "fado", title: "Fado w Alfamie", startMin: 1260, endMin: null, at: null, place: "", kind: "see", cost: 0, createdAt: "2026-11-15T10:00:00Z" });
  return d;
};

it("new point: a bad time and an end before the start do not save, and “930” is 09:30", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed("Dodaj plan dnia: Dzień 4"));
  const field = (n: string) => screen.getByRole("textbox", { name: `Dzień 4: ${n}` });
  expect(field("godzina")).toHaveFocus();
  await user.type(field("godzina"), "99{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Godzina 00:00–23:59");
  await user.clear(field("godzina"));
  await user.type(field("godzina"), "930");
  await user.type(field("do godziny"), "9{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("„Do” musi być po godzinie startu");
  await user.clear(field("do godziny"));
  await user.type(field("do godziny"), "11{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz, co planujesz.");
  await user.type(field("nowy punkt planu"), "Oceanarium");
  await user.type(field("koszt w zł"), "80,50{Enter}");
  expect(actions.savePoint).toHaveBeenCalledTimes(1);
  expect(savedPoint()).toMatchObject({ day: 4, startMin: 570, endMin: 660, title: "Oceanarium", cost: 8050, at: null, atStay: false });
  await waitFor(() => expect(toast.mock.calls[0][0]).toMatch(/^Dodano „Oceanarium” do dnia 4 · \+80,50\szł do budżetu$/));
});

it("when a point fails to save, the typed text returns to the form", async () => {
  actions.savePoint.mockResolvedValue({ ok: false, message: "Brak połączenia" });
  const { user } = renderTrip();
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium{Enter}");
  expect(await screen.findByDisplayValue("Oceanarium")).toBeInTheDocument();
  expect(toast.error).toHaveBeenCalledWith("Brak połączenia");
});

it("another day and reopening the same one keep the typed text", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium");
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: godzina" }), "930");
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("Oceanarium");
  // The header button opens the first empty day
  await user.click(buttonNamed("Dodaj punkt planu"));
  expect(screen.getByRole("textbox", { name: "Dzień 4: nowy punkt planu" })).toHaveValue("Oceanarium");
  expect(screen.getByRole("textbox", { name: "Dzień 4: godzina" })).toHaveValue("930");
  // Cancel drops the draft
  await user.click(buttonNamed("Anuluj"));
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("");
});

it("a save error does not clear the next point already open and reports the first one in a message", async () => {
  let respond!: (x: unknown) => void;
  actions.savePoint.mockImplementation(() => new Promise((r) => (respond = r)));
  const { user } = renderTrip();
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: godzina" }), "930");
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium{Enter}");
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Muzeum");
  await act(async () => respond({ ok: false, message: "Brak połączenia" }));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("Muzeum");
  expect(toast.error).toHaveBeenCalledWith("Nie zapisano punktu: Dzień 2 · 930 · Oceanarium", expect.anything());
});

it("after deleting a point the focus moves to its neighbour, and in an empty day to the add plan button", async () => {
  const d = lisbon();
  d.points = d.points.filter((p) => p.day !== 2 || p.id === "lis-p4" || p.id === "lis-p5");
  actions.deletePoint.mockImplementation(() => new Promise(() => {}));
  const { user } = renderTrip(d);
  buttonNamed("Usuń: Belém: klasztor Hieronimitów").focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(buttonNamed("Usuń: Pastéis de Belém")).toHaveFocus());
  await user.keyboard("{Enter}");
  await waitFor(() => expect(buttonNamed("Dodaj plan dnia: Dzień 2")).toHaveFocus());
});

it("changing the day in the dialog moves the point and leaves the place alone", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed("Edytuj: Belém: klasztor Hieronimitów"));
  await user.click(dialog().getByRole("radio", { name: /Dzień 4/ }));
  await user.click(dialog().getByRole("button", { name: "Zapisz zmiany" }));
  expect(savedPoint()).toMatchObject({ id: "lis-p4", day: 4, startMin: 540, endMin: 690, cost: 3600, place: "Klasztor Hieronimitów", at: lisbon().points[3].at });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(toast.mock.calls[0][0]).toBe("Przeniesiono „Belém: klasztor Hieronimitów” na dzień 4");
});

it("deleting a point has undo", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed("Usuń: Pastéis de Belém"));
  await waitFor(() => expect(toast).toHaveBeenCalled());
  expect(actions.deletePoint).toHaveBeenCalledWith("lis", "lis-p5");
  await act(async () => toast.mock.calls[0][1].action.onClick());
  expect(actions.undoTrip).toHaveBeenCalledWith({ trip: "before" });
});

it("a place from the list: a late response is dropped, the nearest to the stay is first, arrow and Enter choose", async () => {
  const placeResult = (title: string, lat: number) => ({ title, address: "Ulica 1", lat, lon: -9.13, kind: "food" });
  let respondLate!: (x: unknown) => void;
  actions.findPlaces.mockImplementation((q: string) => (q === "Fado w Alfamie" ? new Promise((r) => (respondLate = r)) : Promise.resolve([placeResult("Dalekie", 38.8), placeResult("Clube de Fado", 38.7099)])));
  const { user } = renderTrip(fado());
  await user.click(buttonNamed("Dodaj miejsce: Fado w Alfamie"));
  const search = dialog().getByRole("combobox", { name: "Szukaj miejsca" });
  await waitFor(() => expect(actions.findPlaces).toHaveBeenCalledTimes(1));
  await user.clear(search);
  await user.type(search, "fado");
  expect((await dialog().findAllByRole("option")).map((o) => o.textContent)).toEqual([expect.stringContaining("Clube de Fado"), expect.stringContaining("Dalekie")]);
  await act(async () => respondLate([placeResult("Spóźnione", 38.71)]));
  expect(dialog().queryByText("Spóźnione")).not.toBeInTheDocument();
  // One request for the whole typed text
  expect(actions.findPlaces.mock.calls.map((c) => c[0])).toEqual(["Fado w Alfamie", "fado"]);
  await user.keyboard("{ArrowDown}{Enter}");
  await user.click(dialog().getByRole("button", { name: "Zapisz zmiany" }));
  expect(savedPoint()).toMatchObject({ id: "fado", place: "Clube de Fado", address: "Ulica 1", at: { lat: 38.7099, lon: -9.13 }, kind: "food", atStay: false });
});

it("the exact search starts only on Enter, not while typing", async () => {
  actions.findPlaces.mockImplementation(async (_q: string, _near: unknown, exact: boolean) => (exact ? [{ title: "Ukryty bar", address: "", lat: 38.71, lon: -9.13, kind: "food" }] : []));
  const { user } = renderTrip(fado());
  await user.click(buttonNamed("Dodaj miejsce: Fado w Alfamie"));
  expect(await dialog().findByText("Enter: szukaj dokładniej")).toBeInTheDocument();
  expect(actions.findPlaces.mock.calls.map((c) => c[2])).toEqual([false]);
  await user.click(dialog().getByRole("combobox", { name: "Szukaj miejsca" }));
  await user.keyboard("{Enter}");
  expect(await dialog().findByRole("option", { name: /Ukryty bar/ })).toBeInTheDocument();
  expect(actions.findPlaces.mock.calls.map((c) => [c[0], c[2]])).toEqual([["Fado w Alfamie", false], ["Fado w Alfamie", true]]);
});

it("Enter after typing a new name never confirms a place from the previous one", async () => {
  let respondNew!: (x: unknown) => void;
  const placeResult = (title: string) => ({ title, address: "Ulica 1", lat: 38.71, lon: -9.13, kind: "food" });
  actions.findPlaces.mockImplementation((q: string) => (q === "muzeum" ? new Promise((r) => (respondNew = r)) : Promise.resolve([placeResult("Stare miejsce")])));
  const { user } = renderTrip(fado());
  await user.click(buttonNamed("Dodaj miejsce: Fado w Alfamie"));
  await user.click(await dialog().findByRole("option", { name: /Stare miejsce/ }));
  const search = dialog().getByRole("combobox", { name: "Szukaj miejsca" });
  await user.clear(search);
  await user.type(search, "muzeum{Enter}{ArrowDown}{Enter}");
  // The dialog stays, and the old choice and results are gone
  expect(search).toBeInTheDocument();
  expect(dialog().queryByText("Stare miejsce")).not.toBeInTheDocument();
  await waitFor(() => expect(actions.findPlaces).toHaveBeenCalledWith("muzeum", expect.anything(), false));
  await act(async () => respondNew([{ ...placeResult("Muzeum Fado"), lat: 38.72 }]));
  await user.keyboard("{Enter}{Enter}");
  await user.click(dialog().getByRole("button", { name: "Zapisz zmiany" }));
  expect(savedPoint().place).toBe("Muzeum Fado");
});

it("Enter confirms a place pointed at on the map after typing, also without results", async () => {
  const { user } = renderTrip(fado());
  await user.click(buttonNamed("Dodaj miejsce: Fado w Alfamie"));
  await dialog().findByText("Enter: szukaj dokładniej");
  fireEvent.click(dialog().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" }), { clientX: 300, clientY: 200 });
  dialog().getByRole("combobox", { name: "Szukaj miejsca" }).focus();
  await user.keyboard("{Enter}");
  expect(actions.findPlaces).toHaveBeenCalledTimes(1);
  expect(dialog().getByRole("button", { name: "Zapisz zmiany" })).toBeInTheDocument();
});

it("without results a place can be pointed at on the map, and back changes nothing", async () => {
  actions.findPlaces.mockRejectedValue(new Error("brak sieci"));
  const { user } = renderTrip(fado());
  await user.click(buttonNamed("Dodaj miejsce: Fado w Alfamie"));
  expect(await dialog().findByText("Nic nie znaleźliśmy. Zmień nazwę albo kliknij miejsce na mapie.")).toBeInTheDocument();
  const map = dialog().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" });
  fireEvent.click(map, { clientX: 300, clientY: 200 });
  expect(dialog().getByText(/wskazane na mapie/)).toBeInTheDocument();
  await user.click(dialog().getByRole("button", { name: "Wróć" }));
  expect(dialog().getByText("Bez adresu")).toBeInTheDocument();

  await user.click(dialog().getByRole("button", { name: "Dodaj miejsce" }));
  fireEvent.click(dialog().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" }), { clientX: 300, clientY: 200 });
  await user.click(dialog().getByRole("button", { name: "Wybierz miejsce" }));
  await user.click(dialog().getByRole("button", { name: "Zapisz zmiany" }));
  expect(savedPoint().place).toBe("Fado w Alfamie");
  // The middle of the map is the stay
  expect(savedPoint().at.lat).toBeCloseTo(38.7118, 3);
  expect(savedPoint().at.lon).toBeCloseTo(-9.13, 3);
});

it("a point without a place saves, and a removed place goes together with its address", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed("Edytuj: Pałac Pena"));
  await user.click(dialog().getByRole("button", { name: "Usuń miejsce" }));
  await user.click(dialog().getByRole("button", { name: "Zapisz zmiany" }));
  expect(savedPoint()).toMatchObject({ id: "lis-p8", place: "", address: "", at: null, atStay: false });
});

it("a marker selects its plan row, and a day chosen on the map narrows the plan until all days are shown again", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed(/^Pałac Pena, Dzień 3/));
  expect(buttonNamed("Pałac Pena")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("radio", { name: "Dzień 2" }));
  expect(screen.queryByRole("group", { name: /^Dzień 3,/ })).not.toBeInTheDocument();
  await user.click(buttonNamed("Pastéis de Belém"));
  expect(buttonNamed(/^Pastéis de Belém, Dzień 2/)).toHaveAttribute("aria-pressed", "true");
  // The day with an open form stays although another day is chosen
  await user.click(buttonNamed("Dodaj punkt: Dzień 2"));
  await user.click(screen.getByRole("radio", { name: "Dzień 3" }));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toBeInTheDocument();
  await user.click(buttonNamed("Pokaż wszystkie dni"));
  expect(screen.getByRole("radio", { name: "Wszystkie" })).toBeChecked();
  expect(screen.getByRole("group", { name: /^Dzień 1,/ })).toBeInTheDocument();
});

it("the calendar button of a point removes its block with undo, and a point outside the calendar only says where to add it", async () => {
  const { user } = renderTrip();
  await user.click(screen.getByRole("switch", { name: /^Nie ma w Kalendarzu: Pastéis de Belém/ }));
  expect(actions.setPointCalendar).not.toHaveBeenCalled();
  await user.click(screen.getByRole("switch", { name: "W Kalendarzu: Pałac Pena" }));
  expect(actions.setPointCalendar).toHaveBeenCalledWith("lis", "lis-p8", false);
  await waitFor(() => expect(toast.mock.calls[0][1].action.label).toBe("Cofnij"));
});

it("a trip outside the calendar shows no point as being in it", () => {
  const d = lisbon();
  d.trip.inCalendar = false;
  renderTrip(d);
  for (const button of screen.getAllByRole("switch")) expect(button).not.toBeChecked();
});

it("a link from the list of trips opens its block, and without bookings the dialog that adds one", async () => {
  window.history.replaceState(null, "", "/podroze/lis#tp-pack");
  const { unmount } = renderTrip();
  expect(await screen.findByRole("textbox", { name: "Nowa rzecz do spakowania" })).toBeInTheDocument();
  expect(window.location.hash).toBe("");
  unmount();
  window.history.replaceState(null, "", "/podroze/cph#tp-book");
  renderTrip(copenhagen());
  expect(await screen.findByRole("dialog", { name: "Co rezerwujesz?" })).toBeInTheDocument();
});

it("a flight is read-only: the pencil opens the booking, and the calendar button says where to turn it off", async () => {
  const { user } = renderTrip();
  await user.click(screen.getByRole("switch", { name: "W Kalendarzu: Lot WAW → LIS" }));
  expect(toast).toHaveBeenCalledWith("Ten lot jest w Kalendarzu z rezerwacji. Wyłączysz go tam.");
  expect(actions.setBookingCalendar).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Usuń: Lot WAW → LIS" })).not.toBeInTheDocument();
  await user.click(buttonNamed("Edytuj rezerwację: Lot WAW → LIS"));
  expect(dialog().getByDisplayValue("Lot WAW ⇄ LIS · TAP")).toBeInTheDocument();
});

it("the first steps card is gone after three steps, also after a reload", async () => {
  const d = copenhagen();
  const { user, unmount } = renderTrip(d);
  expect(screen.getByRole("region", { name: /Od czego zacząć/ })).toHaveTextContent("0 z 3");
  expect(screen.getByText("Mapa czeka na pierwsze miejsce")).toBeInTheDocument();
  await user.click(buttonNamed("Zobacz listę"));
  expect(actions.markPackingSeen).toHaveBeenCalledWith("cph");
  expect(screen.getByRole("textbox", { name: "Nowa rzecz do spakowania" })).toBeInTheDocument();
  unmount();
  const completed = { ...d, trip: { ...d.trip, packingSeen: true }, points: [lisbon().points[0]], bookings: [lisbon().bookings[1]] };
  renderTrip(completed);
  expect(screen.queryByRole("region", { name: /Od czego zacząć/ })).not.toBeInTheDocument();
});

it("entry from the address opens the dialog once and cleans the address", async () => {
  window.history.replaceState(null, "", "/podroze/lis?okno=punkt&dzien=9");
  const entry: TripEntry = { dialog: "punkt", day: 9 };
  const { user, rerender } = renderTrip(lisbon(), entry);
  // A day outside the trip = the last one
  expect(await screen.findByRole("textbox", { name: "Dzień 5: godzina" })).toBeInTheDocument();
  expect(window.location.search).toBe("");
  await user.click(buttonNamed("Anuluj"));
  rerender(<TripView page={tripPage()} entry={entry} />);
  await act(() => new Promise((r) => setTimeout(r, 5)));
  expect(screen.queryByRole("textbox", { name: "Dzień 5: godzina" })).not.toBeInTheDocument();
  rerender(<TripView page={tripPage()} entry={{ dialog: "edycja", day: null }} />);
  expect(await screen.findByRole("dialog", { name: "Edytuj wyjazd" })).toBeInTheDocument();
});

it("labels on the map do not overlap each other, the markers or the edge", () => {
  const m = (x: number, y: number, label = "Miejsce") => ({ x, y, label, half: 12 });
  const size = { w: 600, h: 400 };
  expect(placeLabels([m(300, 200)], size)).toEqual(["right"]);
  expect(placeLabels([m(590, 200)], size)).toEqual(["left"]);
  // The second marker stands where the label would be
  expect(placeLabels([m(300, 200), m(330, 200)], size)).toEqual(["left", "right"]);
  // In a crowd the labels on both sides stay and the rest hide
  expect(placeLabels([m(300, 200), m(302, 203), m(298, 197)], size)).toEqual([null, "right", "left"]);
});

it("routes are fetched one by one, and when the server is silent straight lines stay after two tries", async () => {
  actions.loadRoute.mockImplementation(async (_: string, id: string) => {
    const leg = [1, 2, 3].flatMap((n) => dayRoute(lisbon(), n).legs).find((l) => l.pointId === id);
    return id === "lis-p2" ? { key: leg!.key, km: 9.9, min: 14, line: "_p~iF~ps|U_ulLnnqC" } : null;
  });
  renderTrip();
  expect(await screen.findByRole("button", { name: /^Dojazd do: Zameldowanie, spacer po Alfamie\. Samochodem 14 min · 9,9\skm\. Zmień sposób$/ })).toBeVisible();
  await waitFor(() => expect(actions.loadRoute).toHaveBeenCalledTimes(3), { timeout: 6000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(actions.loadRoute).toHaveBeenCalledTimes(3);
});

it("the travel mode changes at a leg and for the whole day at once", async () => {
  const { user } = renderTrip();
  await user.click(buttonNamed(/^Dojazd do: Pastéis de Belém\. Pieszo/));
  await user.click(await screen.findByRole("menuitemradio", { name: "Samochodem" }));
  expect(actions.setTravel).toHaveBeenLastCalledWith("lis", ["lis-p5"], "car");
  await user.click(screen.getByRole("radio", { name: "Dzień 2" }));
  await user.click(within(screen.getByRole("radiogroup", { name: "Jak się poruszasz: dzień 2" })).getByRole("radio", { name: "Pieszo" }));
  expect(actions.setTravel).toHaveBeenLastCalledWith("lis", ["lis-p4", "lis-p5", "lis-p6"], "walk");
});

it("the last step done on screen does not hide the first steps card, so the page does not jump", () => {
  const trip = lisbon();
  trip.items = trip.items.map((i) => ({ ...i, done: false }));
  const { rerender, unmount } = renderTrip(trip);
  const stepsCard = () => screen.queryByRole("region", { name: /Od czego zacząć/ });
  expect(stepsCard()).toHaveTextContent("2 z 3");
  rerender(<TripView page={tripPage(lisbon())} />);
  expect(stepsCard()).toHaveTextContent("3 z 3");
  unmount();
  renderTrip(lisbon());
  expect(stepsCard()).not.toBeInTheDocument();
});

it("a stay from a booking is in the plan of the day and leads to the map, the booking and the address", async () => {
  const d = { ...lisbon(), points: [] };
  const { user, unmount } = renderTrip(d);
  const plan = () => within(screen.getByRole("group", { name: /^Dzień 1,/ }));
  await user.click(plan().getByRole("button", { name: "Zameldowanie: Casa Alfama" }));
  expect(plan().getByRole("button", { name: "Zameldowanie: Casa Alfama" })).toHaveAttribute("aria-pressed", "true");
  expect(plan().queryByRole("button", { name: /adres:/ })).not.toBeInTheDocument();
  await user.click(plan().getByRole("button", { name: "Edytuj rezerwację: Zameldowanie: Casa Alfama" }));
  expect(dialog().getByDisplayValue("Casa Alfama · 4 noce")).toBeInTheDocument();
  unmount();

  renderTrip({ ...d, trip: { ...d.trip, stayAddress: "", stayAt: null } });
  await user.click(plan().getByRole("button", { name: "Dodaj adres: Zameldowanie: Casa Alfama" }));
  expect(dialog().getByRole("textbox", { name: "Adres noclegu" })).toBeInTheDocument();
});
