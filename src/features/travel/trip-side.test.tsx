import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    ["addItem", "addTripExpense", "deleteBooking", "deletePoint", "deleteTripExpense", "markPackingSeen", "movePoint", "payBooking", "refundBooking", "saveBooking", "savePoint", "setBookingCalendar", "setPointCalendar", "toggleItem", "uncheckItems", "undoTrip", "updateTrip"].map(
      (n) => [n, vi.fn()],
    ),
  ),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { BookingDialog } from "./booking-dialog";
import { EditTripDialog } from "./edit-trip-dialog";
import { nextPayments, type TripData, type TripPage } from "./model";
import { lizbona, tripPage } from "./test-data";
import { TripSide } from "./trip-side";
import { useTripSave } from "./use-trip-save";

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, undo: { trip: "przed" } });
});

function Wyjazd({ strona, edycja }: { strona: TripPage; edycja: boolean }) {
  const save = useTripSave(strona);
  const page = { ...strona, data: save.data };
  const [rezerwacja, setRezerwacja] = useState<string | null | undefined>(undefined);
  const [okno, setOkno] = useState(edycja);
  return (
    <>
      <TripSide page={page} save={save} onBooking={setRezerwacja} onEdit={() => setOkno(true)} />
      {rezerwacja !== undefined && <BookingDialog page={page} save={save} bookingId={rezerwacja} onClose={() => setRezerwacja(undefined)} />}
      {okno && <EditTripDialog page={page} save={save} onClose={() => setOkno(false)} />}
    </>
  );
}
function pokaz({ zmien, edycja = false, ...over }: { zmien?: (d: TripData) => void; edycja?: boolean } & Partial<TripPage> = {}) {
  const d = lizbona();
  zmien?.(d);
  render(<Wyjazd strona={tripPage(d, over)} edycja={edycja} />);
  return userEvent.setup();
}
type Uzytkownik = ReturnType<typeof userEvent.setup>;
const pole = (nazwa: string | RegExp) => screen.getByRole("textbox", { name: nazwa });
const klik = (u: Uzytkownik, rola: "button" | "radio" | "menuitem" | "checkbox" | "switch", nazwa: string | RegExp) => u.click(screen.getByRole(rola, { name: nazwa }));
function wpisz(nazwa: string | RegExp, tekst: string) {
  fireEvent.change(pole(nazwa), { target: { value: tekst } });
}
async function menu(u: Uzytkownik, rezerwacja: string, pozycja: string | RegExp) {
  await klik(u, "button", `Akcje: ${rezerwacja}`);
  await u.click(await screen.findByRole("menuitem", { name: pozycja }));
}
const alerty = () => screen.queryAllByRole("alert").map((e) => e.textContent?.replace(/\s/g, " "));
const CASA = "Casa Alfama · 4 noce";
const LOT = "Lot WAW ⇄ LIS · TAP";
// Wpłaty, które serwer policzy z wysłanego okna
const poZapisie = (id: string, gross: number) => {
  const pay = akcje.saveBooking.mock.calls[0][1].pay;
  return nextPayments({ id, title: "X" }, lizbona().payments.filter((p) => p.bookingId === id), gross, pay, () => "nowa", "").map((p) => [p.id, p.amount, p.date, p.accountId]);
};

describe("rezerwacja", () => {
  it("nowa: błędy dopiero po próbie zapisu, potem opłacona trafia do zapisu z kodem wielkimi literami", async () => {
    const u = pokaz();
    await klik(u, "button", "rezerwacja");
    wpisz("Data", "15.03");
    wpisz("Cena", "40");
    expect(alerty()).toEqual([]);
    await klik(u, "button", "Dodaj rezerwację");
    expect(alerty()).toEqual(["Wpisz nazwę rezerwacji.", "Data w terminie wyjazdu (12–16.02), godzina 00:00–23:59."]);
    await waitFor(() => expect(pole("Nazwa")).toHaveFocus());

    wpisz("Nazwa", "Oceanarium");
    wpisz("Data", "15.02");
    wpisz("Od", "1730");
    wpisz("Do", "16:00");
    expect(alerty()).toEqual(["„Do” musi być po godzinie startu."]);
    wpisz("Do", "19:30");
    wpisz("Kod", "oc-5521");
    expect(screen.getByText(/^budżet 3\s053 \/ 3\s000 zł · ponad o 53 zł$/)).toBeInTheDocument();
    await klik(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(akcje.saveBooking).toHaveBeenCalledWith("lis", {
      id: expect.any(String), kind: "ticket", title: "Oceanarium", details: "", code: "OC-5521", price: 4000, per: "person", date: "2027-02-15", startMin: 1050, endMin: 1170, date2: null, start2: null, end2: null,
      inCalendar: true, dueDate: "2027-02-12", pay: { mode: "paid", date: "2026-11-17", accountId: "acc-karta", deposit: 0 },
    });
  });

  it("zaliczka i termin: kwota mniejsza niż cena, zapłata najpóźniej dziś, termin od dziś", async () => {
    const u = pokaz();
    await klik(u, "button", "rezerwacja");
    wpisz("Nazwa", "Hostel");
    wpisz("Cena", "320");
    await klik(u, "radio", "za grupę");
    await klik(u, "radio", "Zaliczka");
    wpisz("Kwota zaliczki", "320");
    await klik(u, "button", "Dodaj rezerwację");
    expect(alerty()).toEqual(["Zaliczka musi być większa od zera i mniejsza niż cena."]);
    wpisz("Kwota zaliczki", "100");
    wpisz("Data zaliczki", "18.11.2026");
    expect(alerty()).toEqual(["Data zapłaty: dd.mm.rrrr, najpóźniej dziś."]);
    wpisz("Data zaliczki", "16.11.2026");
    wpisz("Reszta do", "16.11.2026");
    expect(alerty()).toEqual(["Termin: dd.mm.rrrr, od dziś."]);
    expect(akcje.saveBooking).not.toHaveBeenCalled();
    wpisz("Reszta do", "1.02.2027");
    await klik(u, "radio", "Oszczędności");
    await klik(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(akcje.saveBooking.mock.calls[0][1]).toMatchObject({ price: 32000, per: "group", dueDate: "2027-02-01", pay: { mode: "deposit", date: "2026-11-16", accountId: "acc-oszcz", deposit: 10000 } });
  });

  it("nieczytelny powrót nie znika po cichu", async () => {
    const u = pokaz();
    await menu(u, LOT, "Edytuj");
    wpisz("Data powrotu", "");
    wpisz("Powrót: wylot", "25:70");
    wpisz("Powrót: lądowanie", "");
    await klik(u, "button", "Zapisz zmiany");
    expect(alerty()).toEqual(["Powrót: podaj datę i godzinę wylotu."]);
    expect(akcje.saveBooking).not.toHaveBeenCalled();
  });

  it("edycja opłaconej bez zmian zostawia jej zapłatę, a wyższa cena dopisuje resztę dziś", async () => {
    const u = pokaz();
    await menu(u, LOT, "Edytuj");
    expect(pole("Zapłacone dnia")).toHaveValue("14.11.2026");
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(poZapisie("lis-lot", 138000)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"]]);

    akcje.saveBooking.mockClear();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await menu(u, LOT, "Edytuj");
    wpisz("Cena", "700");
    expect(screen.getByText(/zostaje, dojdzie reszta 20 zł/)).toBeInTheDocument();
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(poZapisie("lis-lot", 140000)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"], ["nowa", 2000, "2026-11-17", "acc-oszcz"]]);
  });

  it("niższa cena zostawia wpłaty i zapowiada nadpłatę, także przy cenie zero", async () => {
    const u = pokaz();
    await menu(u, LOT, "Edytuj");
    wpisz("Cena", "600");
    expect(screen.getByText(/będzie nadpłata/)).toBeInTheDocument();
    await klik(u, "radio", "Do opłacenia");
    wpisz("Cena", "0");
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(poZapisie("lis-lot", 0)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"]]);
  });

  it("„Do opłacenia” przy opłaconej mówi przed zapisem, że usunie zapłatę", async () => {
    const u = pokaz();
    await menu(u, LOT, "Edytuj");
    await klik(u, "radio", "Do opłacenia");
    expect(screen.getByText(/^Usunie zapisaną zapłatę \(1\s380 zł\), także z Pieniędzy\./)).toBeInTheDocument();
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(poZapisie("lis-lot", 138000)).toEqual([]);
  });

  it("nowa wpłata nie idzie na konto z archiwum", async () => {
    const u = pokaz({ accounts: [{ id: "acc-karta", name: "Karta", kind: "card" }] });
    await menu(u, CASA, "Edytuj");
    await klik(u, "radio", "Opłacona");
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalled());
    expect(poZapisie("lis-casa", 92000)).toEqual([["lis-t2", 30000, "2026-11-14", "acc-oszcz"], ["nowa", 62000, "2026-11-17", "acc-karta"]]);
  });

  it("nieudany zapis zostawia okno z wpisanymi danymi", async () => {
    akcje.saveBooking.mockResolvedValue({ ok: false, message: "Błąd" });
    const u = pokaz();
    await klik(u, "button", "rezerwacja");
    wpisz("Nazwa", "Auto");
    await klik(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Błąd"));
    expect(pole("Nazwa")).toHaveValue("Auto");
    // Ponowienie idzie z tym samym id
    await klik(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(akcje.saveBooking).toHaveBeenCalledTimes(2));
    expect(akcje.saveBooking.mock.calls[1][1].id).toBe(akcje.saveBooking.mock.calls[0][1].id);
  });

  it("zwrot tylko w granicach wpłat", async () => {
    const u = pokaz();
    await menu(u, CASA, "Zapisz zwrot…");
    expect(pole("Kwota zwrotu")).toHaveValue("300");
    wpisz("Kwota zwrotu", "300,01");
    await klik(u, "button", "Zapisz zwrot");
    expect(alerty()).toEqual(["Zwrot od 0,01 do 300 zł."]);
    wpisz("Kwota zwrotu", "120,50");
    await klik(u, "button", "Zapisz zwrot");
    await waitFor(() => expect(akcje.refundBooking).toHaveBeenCalledWith("lis", "lis-casa", { id: expect.any(String), amount: 12050, accountId: "acc-oszcz" }));
  });

  it("usunięcie opłaconej pyta o zapłatę, nieopłaconej nie", async () => {
    const u = pokaz();
    await menu(u, "Lisboa Card 72 h", "Usuń");
    await waitFor(() => expect(akcje.deleteBooking).toHaveBeenCalledWith("lis", "lis-card", false));
    await menu(u, CASA, "Usuń");
    expect(akcje.deleteBooking).toHaveBeenCalledTimes(1);
    await klik(u, "button", /^Zostaw zapłatę w Pieniądzach/);
    await waitFor(() => expect(akcje.deleteBooking).toHaveBeenCalledWith("lis", "lis-casa", true));
  });

  it("w pełni zwrócona też pyta, żeby wpłata i zwrot nie zniknęły z Pieniędzy", async () => {
    const u = pokaz({ zmien: (d) => d.payments.push({ ...d.payments[1], id: "zwrot", amount: -30000 }) });
    await menu(u, CASA, "Usuń");
    expect(akcje.deleteBooking).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Usunąć rezerwację?" })).toBeInTheDocument();
  });
});

describe("budżet i pakowanie", () => {
  it("inny wydatek: nazwa i kwota, zapis Enterem", async () => {
    const u = pokaz();
    await u.type(pole("Nowy wydatek: nazwa"), "Metro{Enter}");
    expect(alerty()).toEqual(["Wpisz nazwę i kwotę, np. 25 albo 12,50."]);
    expect(akcje.addTripExpense).not.toHaveBeenCalled();
    await u.type(pole("Nowy wydatek: kwota"), "12,50{Enter}");
    await waitFor(() => expect(akcje.addTripExpense).toHaveBeenCalledWith("lis", { id: expect.any(String), description: "Metro", amount: 1250 }));
    expect(pole("Nowy wydatek: nazwa")).toHaveValue("");
  });

  it("po usunięciu wydatku fokus przechodzi na sąsiedni, a po ostatnim na pole nowego", async () => {
    akcje.deleteTripExpense.mockImplementation(() => new Promise(() => {}));
    const user = pokaz();
    screen.getByRole("button", { name: "Usuń wydatek: Karta SIM" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Usuń wydatek: Ubezpieczenie podróżne" })).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" })).toHaveFocus());
  });

  it("nieudany wydatek wraca do pól i ponawia się z tym samym id, następny ma nowe", async () => {
    akcje.addTripExpense.mockResolvedValueOnce({ ok: false, message: "Błąd" });
    const u = pokaz();
    await u.type(pole("Nowy wydatek: nazwa"), "Metro");
    await u.type(pole("Nowy wydatek: kwota"), "12{Enter}");
    await waitFor(() => expect(pole("Nowy wydatek: nazwa")).toHaveValue("Metro"));
    await klik(u, "button", "Dodaj");
    await waitFor(() => expect(akcje.addTripExpense).toHaveBeenCalledTimes(2));
    await u.type(pole("Nowy wydatek: nazwa"), "Metro");
    await u.type(pole("Nowy wydatek: kwota"), "12{Enter}");
    await waitFor(() => expect(akcje.addTripExpense).toHaveBeenCalledTimes(3));
    const [a, b, c] = akcje.addTripExpense.mock.calls.map((x) => x[1].id);
    expect([b === a, c === a]).toEqual([true, false]);
  });

  it("rzecz dodaje się do wybranej grupy, powtórzona nie", async () => {
    const u = pokaz();
    await u.type(pole("Nowa rzecz do spakowania"), "paszport{Enter}");
    expect(toast).toHaveBeenCalledWith("„paszport” jest już na liście");
    wpisz("Nowa rzecz do spakowania", "Aparat");
    await klik(u, "radio", "Elek.");
    await klik(u, "button", "Dodaj rzecz");
    await waitFor(() => expect(akcje.addItem).toHaveBeenCalledWith("lis", expect.objectContaining({ grp: "Elektronika", title: "Aparat" })));
  });
});

describe("edycja wyjazdu", () => {
  const okno = () => within(screen.getByRole("dialog", { name: "Edytuj wyjazd" }));

  it("skrócenie z punktami planu wymaga zgody", async () => {
    const u = pokaz({ edycja: true });
    wpisz("Data powrotu", "14.02.2027");
    await klik(u, "button", "Zapisz zmiany");
    expect(okno().getByText("Zaznacz, żeby zapisać krótszy wyjazd.")).toBeInTheDocument();
    expect(akcje.updateTrip).not.toHaveBeenCalled();
    await klik(u, "checkbox", "Usuń punkty z dnia 5");
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.updateTrip).toHaveBeenCalledWith("lis", expect.objectContaining({ start: "2027-02-12", end: "2027-02-14", dropPoints: true })));
  });

  it("rezerwacje poza nowym terminem tylko ostrzegają, a zapis przechodzi", async () => {
    const u = pokaz({ edycja: true, zmien: (d) => {
      d.points = [];
      d.bookings[1].date = "2027-02-13";
    } });
    expect(alerty()).toEqual([]);
    wpisz("Data powrotu", "15.02.2027");
    expect(alerty()).toEqual(["1 rezerwacja ma datę poza nowym terminem. Popraw ją po zapisie."]);
    wpisz("Data powrotu", "05.03.2027");
    wpisz("Data wyjazdu", "01.03.2027");
    expect(alerty()).toEqual(["2 rezerwacje mają daty poza nowym terminem. Popraw je po zapisie."]);
    await klik(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(akcje.updateTrip).toHaveBeenCalledWith("lis", expect.objectContaining({ start: "2027-03-01", end: "2027-03-05" })));
  });

  it("złe daty i budżet nie zapisują", async () => {
    const u = pokaz({ edycja: true });
    wpisz("Data powrotu", "11.02.2027");
    wpisz("Budżet", "0,50");
    await klik(u, "button", "Zapisz zmiany");
    expect(alerty()).toEqual(["Powrót nie może być przed wyjazdem.", "Budżet od 1 do 100 000 zł, np. 3500 albo 2999,99."]);
    wpisz("Data powrotu", "31.02.2027");
    expect(alerty()[0]).toBe("Daty w formacie dd.mm.rrrr, np. 12.02.2027.");
    wpisz("Data powrotu", "15.03.2027");
    expect(alerty()[0]).toBe("Wyjazd może mieć najwyżej 30 nocy.");
    expect(akcje.updateTrip).not.toHaveBeenCalled();
  });

  it("zmiana dat przelicza stałe zajęcia, osoby budżet, a przełącznik mówi, co z zapłaconym", async () => {
    const u = pokaz({ edycja: true });
    expect(okno().getByText("zostaje Czytanie · pomijamy 15 stałych bloków")).toBeInTheDocument();
    wpisz("Data powrotu", "14.02.2027");
    expect(okno().getByText("zostaje Czytanie · pomijamy 6 stałych bloków")).toBeInTheDocument();
    await klik(u, "button", "Więcej osób");
    // Lot 690 i karta 100 za osobę
    expect(okno().getByText(/^budżet 3\s763 \/ 3\s000 zł · ponad o 763 zł$/)).toBeInTheDocument();
    await klik(u, "switch", "Kategoria Podróże w Pieniądzach");
    expect(okno().getByText(/^zapłacone 1\s769 zł zniknie z Pieniędzy/)).toBeInTheDocument();
  });
});
