import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, akcje } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  akcje: Object.fromEntries(
    [
      "addItem", "addTripExpense", "deleteBooking", "deletePoint", "deleteTripExpense", "findPlaces", "lookupCity", "markPackingSeen", "movePoint", "payBooking", "refundBooking", "saveBooking", "savePoint",
      "setBookingCalendar", "setPointCalendar", "toggleItem", "uncheckItems", "undoTrip", "updateTrip",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import type { TripData } from "./model";
import { placeLabels } from "./route-map";
import { kopenhaga, lizbona, tripPage } from "./test-data";
import { TripView, type TripEntry } from "./trip-view";

const ZAPISANE = { ok: true, undo: { trip: "przed" } };
beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue(ZAPISANE);
  akcje.findPlaces.mockResolvedValue([]);
});
const pokaz = (data: TripData = lizbona(), entry: TripEntry | null = null) => ({ user: userEvent.setup(), ...render(<TripView page={tripPage(data)} entry={entry} />) });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const okno = () => within(screen.getByRole("dialog"));
const punkt = (n = 0) => akcje.savePoint.mock.calls[n][1];
const fado = () => {
  const d = lizbona();
  d.points.push({ ...d.points[3], id: "fado", title: "Fado w Alfamie", startMin: 1260, endMin: null, at: null, place: "", kind: "see", cost: 0, createdAt: "2026-11-15T10:00:00Z" });
  return d;
};

it("nowy punkt: zła godzina i koniec przed startem nie zapisują, a „930” to 09:30", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Dodaj plan dnia: Dzień 4"));
  const pole = (n: string) => screen.getByRole("textbox", { name: `Dzień 4: ${n}` });
  expect(pole("godzina")).toHaveFocus();
  await user.type(pole("godzina"), "99{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Godzina 00:00–23:59");
  await user.clear(pole("godzina"));
  await user.type(pole("godzina"), "930");
  await user.type(pole("do godziny"), "9{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("„Do” musi być po godzinie startu");
  await user.clear(pole("do godziny"));
  await user.type(pole("do godziny"), "11{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz, co planujesz.");
  await user.type(pole("nowy punkt planu"), "Oceanarium");
  await user.type(pole("koszt w zł"), "80,50{Enter}");
  expect(akcje.savePoint).toHaveBeenCalledTimes(1);
  expect(punkt()).toMatchObject({ day: 4, startMin: 570, endMin: 660, title: "Oceanarium", cost: 8050, at: null, atStay: false });
  await waitFor(() => expect(toast.mock.calls[0][0]).toMatch(/^Dodano „Oceanarium” do dnia 4 · \+80,50\szł do budżetu$/));
});

it("gdy punkt się nie zapisze, wpisany tekst wraca do formularza", async () => {
  akcje.savePoint.mockResolvedValue({ ok: false, message: "Brak połączenia" });
  const { user } = pokaz();
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium{Enter}");
  expect(await screen.findByDisplayValue("Oceanarium")).toBeInTheDocument();
  expect(toast.error).toHaveBeenCalledWith("Brak połączenia");
});

it("zmiana dnia w oknie przenosi punkt i nie rusza miejsca", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Edytuj: Belém: klasztor Hieronimitów"));
  await user.click(okno().getByRole("radio", { name: /Dzień 4/ }));
  await user.click(okno().getByRole("button", { name: "Zapisz zmiany" }));
  expect(punkt()).toMatchObject({ id: "lis-p4", day: 4, startMin: 540, endMin: 690, cost: 3600, place: "Klasztor Hieronimitów", at: lizbona().points[3].at });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(toast.mock.calls[0][0]).toBe("Przeniesiono „Belém: klasztor Hieronimitów” na dzień 4");
});

it("usunięcie punktu ma „Cofnij”", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Usuń: Pastéis de Belém"));
  await waitFor(() => expect(toast).toHaveBeenCalled());
  expect(akcje.deletePoint).toHaveBeenCalledWith("lis", "lis-p5");
  await act(async () => toast.mock.calls[0][1].action.onClick());
  expect(akcje.undoTrip).toHaveBeenCalledWith({ trip: "przed" });
});

it("miejsce z listy: spóźniona odpowiedź przepada, najbliższe noclegu jest pierwsze, strzałka i Enter wybierają", async () => {
  const miejsce = (title: string, lat: number) => ({ title, address: "Ulica 1", lat, lon: -9.13, kind: "food" });
  let spozniona!: (x: unknown) => void;
  akcje.findPlaces.mockImplementation((q: string) => (q === "Fado w Alfamie" ? new Promise((r) => (spozniona = r)) : Promise.resolve([miejsce("Dalekie", 38.8), miejsce("Clube de Fado", 38.7099)])));
  const { user } = pokaz(fado());
  await user.click(przycisk("Dodaj miejsce: Fado w Alfamie"));
  const szukaj = okno().getByRole("combobox", { name: "Szukaj miejsca" });
  await waitFor(() => expect(akcje.findPlaces).toHaveBeenCalledTimes(1));
  await user.clear(szukaj);
  await user.type(szukaj, "fado");
  expect((await okno().findAllByRole("option")).map((o) => o.textContent)).toEqual([expect.stringContaining("Clube de Fado"), expect.stringContaining("Dalekie")]);
  await act(async () => spozniona([miejsce("Spóźnione", 38.71)]));
  expect(okno().queryByText("Spóźnione")).not.toBeInTheDocument();
  // Jedno zapytanie na cały wpisany tekst
  expect(akcje.findPlaces.mock.calls.map((c) => c[0])).toEqual(["Fado w Alfamie", "fado"]);
  await user.keyboard("{ArrowDown}{Enter}");
  await user.click(okno().getByRole("button", { name: "Zapisz zmiany" }));
  expect(punkt()).toMatchObject({ id: "fado", place: "Clube de Fado", address: "Ulica 1", at: { lat: 38.7099, lon: -9.13 }, kind: "food", atStay: false });
});

it("dokładniejsze szukanie rusza dopiero po Enterze, a nie w trakcie pisania", async () => {
  akcje.findPlaces.mockImplementation(async (_q: string, _near: unknown, exact: boolean) => (exact ? [{ title: "Ukryty bar", address: "", lat: 38.71, lon: -9.13, kind: "food" }] : []));
  const { user } = pokaz(fado());
  await user.click(przycisk("Dodaj miejsce: Fado w Alfamie"));
  expect(await okno().findByText("Enter: szukaj dokładniej")).toBeInTheDocument();
  expect(akcje.findPlaces.mock.calls.map((c) => c[2])).toEqual([false]);
  await user.click(okno().getByRole("combobox", { name: "Szukaj miejsca" }));
  await user.keyboard("{Enter}");
  expect(await okno().findByRole("option", { name: /Ukryty bar/ })).toBeInTheDocument();
  expect(akcje.findPlaces.mock.calls.map((c) => [c[0], c[2]])).toEqual([["Fado w Alfamie", false], ["Fado w Alfamie", true]]);
});

it("bez wyników można wskazać miejsce na mapie, a „Wróć” niczego nie zmienia", async () => {
  akcje.findPlaces.mockRejectedValue(new Error("brak sieci"));
  const { user } = pokaz(fado());
  await user.click(przycisk("Dodaj miejsce: Fado w Alfamie"));
  expect(await okno().findByText("Nic nie znaleźliśmy. Zmień nazwę albo kliknij miejsce na mapie.")).toBeInTheDocument();
  const mapa = okno().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" });
  fireEvent.click(mapa, { clientX: 300, clientY: 200 });
  expect(okno().getByText(/wskazane na mapie/)).toBeInTheDocument();
  await user.click(okno().getByRole("button", { name: "Wróć" }));
  expect(okno().getByText("Bez adresu")).toBeInTheDocument();

  await user.click(okno().getByRole("button", { name: "Dodaj miejsce" }));
  fireEvent.click(okno().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" }), { clientX: 300, clientY: 200 });
  await user.click(okno().getByRole("button", { name: "Wybierz miejsce" }));
  await user.click(okno().getByRole("button", { name: "Zapisz zmiany" }));
  expect(punkt().place).toBe("Fado w Alfamie");
  // Środek mapy to nocleg
  expect(punkt().at.lat).toBeCloseTo(38.7118, 3);
  expect(punkt().at.lon).toBeCloseTo(-9.13, 3);
});

it("punkt bez miejsca zapisuje się, a usunięte miejsce znika razem z adresem", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Edytuj: Pałac Pena"));
  await user.click(okno().getByRole("button", { name: "Usuń miejsce" }));
  await user.click(okno().getByRole("button", { name: "Zapisz zmiany" }));
  expect(punkt()).toMatchObject({ id: "lis-p8", place: "", address: "", at: null, atStay: false });
});

it("znacznik i pozycja planu zaznaczają się nawzajem, a punkt z innego dnia przełącza mapę", async () => {
  const { user } = pokaz();
  await user.click(przycisk(/^Pałac Pena, Dzień 3/));
  expect(przycisk("Pałac Pena")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("radio", { name: "Dzień 1" }));
  expect(screen.queryByRole("button", { name: /^Pałac Pena, Dzień 3/ })).not.toBeInTheDocument();
  await user.click(przycisk("Pastéis de Belém"));
  expect(screen.getByRole("radio", { name: "Dzień 2" })).toBeChecked();
  expect(przycisk(/^Pastéis de Belém, Dzień 2/)).toHaveAttribute("aria-pressed", "true");
});

it("lot jest tylko do odczytu: ołówek otwiera rezerwację, a kalendarz mówi, gdzie go wyłączyć", async () => {
  const { user } = pokaz();
  await user.click(screen.getAllByRole("switch", { name: "W Kalendarzu z rezerwacji lotu" })[0]);
  expect(toast).toHaveBeenCalledWith("Ten lot jest w Kalendarzu z rezerwacji. Wyłączysz go tam.");
  expect(akcje.setBookingCalendar).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Usuń: Lot WAW → LIS" })).not.toBeInTheDocument();
  await user.click(przycisk("Edytuj rezerwację: Lot WAW → LIS"));
  expect(okno().getByDisplayValue("Lot WAW ⇄ LIS · TAP")).toBeInTheDocument();
});

it("„Od czego zacząć” znika po trzech krokach, także po odświeżeniu", async () => {
  const d = kopenhaga();
  const { user, unmount } = pokaz(d);
  expect(screen.getByRole("region", { name: /Od czego zacząć/ })).toHaveTextContent("0 z 3");
  expect(screen.getByText("Mapa czeka na pierwsze miejsce")).toBeInTheDocument();
  await user.click(przycisk("Zobacz listę"));
  expect(akcje.markPackingSeen).toHaveBeenCalledWith("cph");
  unmount();
  const gotowy = { ...d, trip: { ...d.trip, packingSeen: true }, points: [lizbona().points[0]], bookings: [lizbona().bookings[1]] };
  pokaz(gotowy);
  expect(screen.queryByRole("region", { name: /Od czego zacząć/ })).not.toBeInTheDocument();
});

it("wejście z adresu otwiera okno raz i sprząta adres", async () => {
  window.history.replaceState(null, "", "/podroze/lis?okno=punkt&dzien=9");
  const entry: TripEntry = { okno: "punkt", dzien: 9 };
  const { user, rerender } = pokaz(lizbona(), entry);
  // Dzień spoza wyjazdu = ostatni
  expect(await screen.findByRole("textbox", { name: "Dzień 5: godzina" })).toBeInTheDocument();
  expect(window.location.search).toBe("");
  await user.click(przycisk("Anuluj"));
  rerender(<TripView page={tripPage()} entry={entry} />);
  await act(() => new Promise((r) => setTimeout(r, 5)));
  expect(screen.queryByRole("textbox", { name: "Dzień 5: godzina" })).not.toBeInTheDocument();
  rerender(<TripView page={tripPage()} entry={{ okno: "edycja", dzien: null }} />);
  expect(await screen.findByRole("dialog", { name: "Edytuj wyjazd" })).toBeInTheDocument();
});

it("opisy na mapie nie nachodzą na siebie, na znaczniki ani na krawędź", () => {
  const m = (x: number, y: number, label = "Miejsce") => ({ x, y, label, half: 12 });
  const size = { w: 600, h: 400 };
  expect(placeLabels([m(300, 200)], size)).toEqual(["right"]);
  expect(placeLabels([m(590, 200)], size)).toEqual(["left"]);
  // Drugi znacznik stoi na miejscu opisu
  expect(placeLabels([m(300, 200), m(330, 200)], size)).toEqual(["left", "right"]);
  // W tłoku zostają opisy po obu stronach, reszta się chowa
  expect(placeLabels([m(300, 200), m(302, 203), m(298, 197)], size)).toEqual([null, "right", "left"]);
});
