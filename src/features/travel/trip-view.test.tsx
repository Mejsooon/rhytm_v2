import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, akcje } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  akcje: Object.fromEntries(
    [
      "addItem", "addTripExpense", "deleteBooking", "deletePoint", "deleteTripExpense", "findPlaces", "loadRoute", "lookupCity", "markPackingSeen", "movePoint", "payBooking", "refundBooking", "saveBooking", "savePoint",
      "setBookingCalendar", "setPointCalendar", "setTravel", "toggleItem", "uncheckItems", "undoTrip", "updateTrip",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { dayRoute, type TripData } from "./model";
import { placeLabels } from "./route-map";
import { kopenhaga, lizbona, tripPage } from "./test-data";
import { TripView, type TripEntry } from "./trip-view";

const ZAPISANE = { ok: true, undo: { trip: "przed" } };
// Cały ekran wyjazdu z wpisywaniem w formularze: przy równoległych testach 5 s bywa za mało
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue(ZAPISANE);
  akcje.findPlaces.mockResolvedValue([]);
  akcje.loadRoute.mockResolvedValue(null);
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

it("inny dzień i ponowne otwarcie tego samego nie gubią wpisanego tekstu", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium");
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: godzina" }), "930");
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("Oceanarium");
  // Przycisk w nagłówku otwiera pierwszy pusty dzień
  await user.click(przycisk("Dodaj punkt planu"));
  expect(screen.getByRole("textbox", { name: "Dzień 4: nowy punkt planu" })).toHaveValue("Oceanarium");
  expect(screen.getByRole("textbox", { name: "Dzień 4: godzina" })).toHaveValue("930");
  // „Anuluj” porzuca szkic
  await user.click(przycisk("Anuluj"));
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("");
});

it("błąd zapisu nie kasuje otwartego już następnego punktu, a pierwszy podaje w komunikacie", async () => {
  let odpowiedz!: (x: unknown) => void;
  akcje.savePoint.mockImplementation(() => new Promise((r) => (odpowiedz = r)));
  const { user } = pokaz();
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: godzina" }), "930");
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Oceanarium{Enter}");
  await user.click(przycisk("Dodaj punkt: Dzień 2"));
  await user.type(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }), "Muzeum");
  await act(async () => odpowiedz({ ok: false, message: "Brak połączenia" }));
  expect(screen.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" })).toHaveValue("Muzeum");
  expect(toast.error).toHaveBeenCalledWith("Nie zapisano punktu: Dzień 2 · 930 · Oceanarium", expect.anything());
});

it("po usunięciu punktu fokus przechodzi na sąsiedni, a w pustym dniu na „Dodaj plan dnia”", async () => {
  const d = lizbona();
  d.points = d.points.filter((p) => p.day !== 2 || p.id === "lis-p4" || p.id === "lis-p5");
  akcje.deletePoint.mockImplementation(() => new Promise(() => {}));
  const { user } = pokaz(d);
  przycisk("Usuń: Belém: klasztor Hieronimitów").focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(przycisk("Usuń: Pastéis de Belém")).toHaveFocus());
  await user.keyboard("{Enter}");
  await waitFor(() => expect(przycisk("Dodaj plan dnia: Dzień 2")).toHaveFocus());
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

it("Enter po wpisaniu nowej nazwy nigdy nie zatwierdza miejsca z poprzedniej", async () => {
  let nowe!: (x: unknown) => void;
  const miejsce = (title: string) => ({ title, address: "Ulica 1", lat: 38.71, lon: -9.13, kind: "food" });
  akcje.findPlaces.mockImplementation((q: string) => (q === "muzeum" ? new Promise((r) => (nowe = r)) : Promise.resolve([miejsce("Stare miejsce")])));
  const { user } = pokaz(fado());
  await user.click(przycisk("Dodaj miejsce: Fado w Alfamie"));
  await user.click(await okno().findByRole("option", { name: /Stare miejsce/ }));
  const szukaj = okno().getByRole("combobox", { name: "Szukaj miejsca" });
  await user.clear(szukaj);
  await user.type(szukaj, "muzeum{Enter}{ArrowDown}{Enter}");
  // Okno zostaje, a stary wybór i stare wyniki znikają
  expect(szukaj).toBeInTheDocument();
  expect(okno().queryByText("Stare miejsce")).not.toBeInTheDocument();
  await waitFor(() => expect(akcje.findPlaces).toHaveBeenCalledWith("muzeum", expect.anything(), false));
  await act(async () => nowe([{ ...miejsce("Muzeum Fado"), lat: 38.72 }]));
  await user.keyboard("{Enter}{Enter}");
  await user.click(okno().getByRole("button", { name: "Zapisz zmiany" }));
  expect(punkt().place).toBe("Muzeum Fado");
});

it("miejsce wskazane na mapie po wpisaniu zatwierdza Enter, także bez wyników", async () => {
  const { user } = pokaz(fado());
  await user.click(przycisk("Dodaj miejsce: Fado w Alfamie"));
  await okno().findByText("Enter: szukaj dokładniej");
  fireEvent.click(okno().getByRole("group", { name: "Mapa: kliknij, żeby wskazać miejsce" }), { clientX: 300, clientY: 200 });
  okno().getByRole("combobox", { name: "Szukaj miejsca" }).focus();
  await user.keyboard("{Enter}");
  expect(akcje.findPlaces).toHaveBeenCalledTimes(1);
  expect(okno().getByRole("button", { name: "Zapisz zmiany" })).toBeInTheDocument();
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

it("trasy dociągają się po jednej, a gdy serwer milczy, po dwóch próbach zostają proste linie", async () => {
  akcje.loadRoute.mockImplementation(async (_: string, id: string) => {
    const leg = [1, 2, 3].flatMap((n) => dayRoute(lizbona(), n).legs).find((l) => l.pointId === id);
    return id === "lis-p2" ? { key: leg!.key, km: 9.9, min: 14, line: "_p~iF~ps|U_ulLnnqC" } : null;
  });
  pokaz();
  expect(await screen.findByRole("button", { name: /^Dojazd do: Zameldowanie, spacer po Alfamie\. Samochodem 14 min · 9,9\skm\. Zmień sposób$/ })).toBeVisible();
  await waitFor(() => expect(akcje.loadRoute).toHaveBeenCalledTimes(3), { timeout: 6000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(akcje.loadRoute).toHaveBeenCalledTimes(3);
});

it("sposób dojazdu zmienia się przy odcinku i dla całego dnia naraz", async () => {
  const { user } = pokaz();
  await user.click(przycisk(/^Dojazd do: Pastéis de Belém\. Pieszo/));
  await user.click(await screen.findByRole("menuitemradio", { name: "Samochodem" }));
  expect(akcje.setTravel).toHaveBeenLastCalledWith("lis", ["lis-p5"], "car");
  await user.click(screen.getByRole("radio", { name: "Dzień 2" }));
  await user.click(within(screen.getByRole("radiogroup", { name: "Jak się poruszasz: dzień 2" })).getByRole("radio", { name: "Pieszo" }));
  expect(akcje.setTravel).toHaveBeenLastCalledWith("lis", ["lis-p4", "lis-p5", "lis-p6"], "walk");
});

it("ostatni krok zrobiony na ekranie nie chowa karty „Od czego zacząć”, więc strona nie skacze", () => {
  const przed = lizbona();
  przed.items = przed.items.map((i) => ({ ...i, done: false }));
  const { rerender, unmount } = pokaz(przed);
  const karta = () => screen.queryByRole("region", { name: /Od czego zacząć/ });
  expect(karta()).toHaveTextContent("2 z 3");
  rerender(<TripView page={tripPage(lizbona())} />);
  expect(karta()).toHaveTextContent("3 z 3");
  unmount();
  pokaz(lizbona());
  expect(karta()).not.toBeInTheDocument();
});
