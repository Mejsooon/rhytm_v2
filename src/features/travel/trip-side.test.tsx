import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: Object.fromEntries(
    ["addItem", "addTripExpense", "deleteBooking", "deletePoint", "deleteTripExpense", "markPackingSeen", "movePoint", "payBooking", "refundBooking", "saveBooking", "savePoint", "setBookingCalendar", "setPointCalendar", "toggleItem", "uncheckItems", "undoTrip", "updateTrip"].map(
      (n) => [n, vi.fn()],
    ),
  ),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);

import { BookingDialog } from "./booking-dialog";
import { EditTripDialog } from "./edit-trip-dialog";
import { nextPayments, type TripData, type TripPage } from "./model";
import { lisbon, tripPage } from "./test-data";
import { TripSide, type TripPanel } from "./trip-side";
import { useTripSave } from "./use-trip-save";

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true, undo: { trip: "before" } });
});

function TripHarness({ initial, editing }: { initial: TripPage; editing: boolean }) {
  const save = useTripSave(initial);
  const page = { ...initial, data: save.data };
  const [booking, setBooking] = useState<string | null | undefined>(undefined);
  const [dialog, setDialog] = useState(editing);
  const [panel, setPanel] = useState<TripPanel | null>(null);
  return (
    <>
      <TripSide page={page} save={save} onBooking={setBooking} onEdit={() => setDialog(true)} panel={panel} onPanel={setPanel} />
      {booking !== undefined && <BookingDialog page={page} save={save} bookingId={booking} onClose={() => setBooking(undefined)} />}
      {dialog && <EditTripDialog page={page} save={save} onClose={() => setDialog(false)} />}
    </>
  );
}
function renderTrip({ modify, editing = false, ...over }: { modify?: (d: TripData) => void; editing?: boolean } & Partial<TripPage> = {}) {
  const d = lisbon();
  modify?.(d);
  render(<TripHarness initial={tripPage(d, over)} editing={editing} />);
  return userEvent.setup();
}
type User = ReturnType<typeof userEvent.setup>;
const field = (name: string | RegExp) => screen.getByRole("textbox", { name });
const clickOn = (u: User, role: "button" | "radio" | "menuitem" | "checkbox" | "switch", name: string | RegExp) => u.click(screen.getByRole(role, { name }));
function type(name: string | RegExp, text: string) {
  fireEvent.change(field(name), { target: { value: text } });
}
const openPanel = (u: User, name: RegExp) => clickOn(u, "button", name);
async function newBooking(u: User) {
  await openPanel(u, /^Rezerwacje/);
  await clickOn(u, "button", "Dodaj rezerwację");
}
async function menu(u: User, booking: string, item: string | RegExp) {
  if (!screen.queryByRole("button", { name: `Akcje: ${booking}` })) await openPanel(u, /^Rezerwacje/);
  await clickOn(u, "button", `Akcje: ${booking}`);
  await u.click(await screen.findByRole("menuitem", { name: item }));
}
const alerts = () => screen.queryAllByRole("alert").map((e) => e.textContent?.replace(/\s/g, " "));
const CASA = "Casa Alfama · 4 noce";
const LOT = "Lot WAW ⇄ LIS · TAP";
// The payments the server will count from the sent form
const afterSave = (id: string, gross: number) => {
  const pay = actions.saveBooking.mock.calls[0][1].pay;
  return nextPayments({ id, title: "X" }, lisbon().payments.filter((p) => p.bookingId === id), gross, pay, () => "new", "").map((p) => [p.id, p.amount, p.date, p.accountId]);
};

describe("booking", () => {
  it("new: each step checks its own fields, then a paid one is saved with an uppercase code", async () => {
    const u = renderTrip();
    await newBooking(u);
    expect(alerts()).toEqual([]);
    await clickOn(u, "button", "Dalej");
    expect(alerts()).toEqual(["Wpisz nazwę rezerwacji."]);
    await waitFor(() => expect(field("Nazwa")).toHaveFocus());
    type("Nazwa", "Oceanarium");
    await clickOn(u, "button", "Dalej");

    type("Data", "15.03");
    expect(alerts()).toEqual([]);
    await clickOn(u, "button", "Dalej");
    expect(alerts()).toEqual(["Data w terminie wyjazdu (12–16.02), godzina 00:00–23:59."]);
    type("Data", "15.02");
    type("Od", "1730");
    type("Do", "16:00");
    expect(alerts()).toEqual(["„Do” musi być po godzinie startu."]);
    type("Do", "19:30");
    type("Kod", "oc-5521");
    await clickOn(u, "button", "Dalej");

    type("Cena", "40");
    expect(screen.getByText(/^budżet 3\s053 \/ 3\s000 zł · ponad o 53 zł$/)).toBeInTheDocument();
    await clickOn(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(actions.saveBooking).toHaveBeenCalledWith("lis", {
      id: expect.any(String), kind: "ticket", title: "Oceanarium", details: "", code: "OC-5521", price: 4000, per: "person", date: "2027-02-15", startMin: 1050, endMin: 1170, date2: null, start2: null, end2: null,
      inCalendar: true, dueDate: "2027-02-12", pay: { mode: "paid", date: "2026-11-17", accountId: "acc-karta", deposit: 0 },
    });
  });

  it("deposit and due date: an amount below the price, paid today at the latest, due from today", async () => {
    const u = renderTrip();
    await newBooking(u);
    type("Nazwa", "Hostel");
    await clickOn(u, "button", "Dalej");
    await clickOn(u, "button", "Dalej");
    type("Cena", "320");
    await clickOn(u, "radio", "za grupę");
    await clickOn(u, "radio", "Zaliczka");
    type("Kwota zaliczki", "320");
    await clickOn(u, "button", "Dodaj rezerwację");
    expect(alerts()).toEqual(["Zaliczka musi być większa od zera i mniejsza niż cena."]);
    type("Kwota zaliczki", "100");
    type("Data zaliczki", "18.11.2026");
    expect(alerts()).toEqual(["Data zapłaty: dd.mm.rrrr, najpóźniej dziś."]);
    type("Data zaliczki", "16.11.2026");
    type("Reszta do", "16.11.2026");
    expect(alerts()).toEqual(["Termin: dd.mm.rrrr, od dziś."]);
    expect(actions.saveBooking).not.toHaveBeenCalled();
    type("Reszta do", "1.02.2027");
    await clickOn(u, "radio", "Oszczędności");
    await clickOn(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(actions.saveBooking.mock.calls[0][1]).toMatchObject({ price: 32000, per: "group", dueDate: "2027-02-01", pay: { mode: "deposit", date: "2026-11-16", accountId: "acc-oszcz", deposit: 10000 } });
  });

  it("an unreadable return does not vanish silently", async () => {
    const u = renderTrip();
    await menu(u, LOT, "Edytuj");
    type("Data powrotu", "");
    type("Powrót: wylot", "25:70");
    type("Powrót: lądowanie", "");
    await clickOn(u, "button", "Zapisz zmiany");
    expect(alerts()).toEqual(["Powrót: podaj datę i godzinę wylotu."]);
    expect(actions.saveBooking).not.toHaveBeenCalled();
  });

  it("an unchanged edit of a paid booking keeps its payment, and a higher price adds the rest today", async () => {
    const u = renderTrip();
    await menu(u, LOT, "Edytuj");
    expect(field("Zapłacone dnia")).toHaveValue("14.11.2026");
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(afterSave("lis-lot", 138000)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"]]);

    actions.saveBooking.mockClear();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await menu(u, LOT, "Edytuj");
    type("Cena", "700");
    expect(screen.getByText(/zostaje, dojdzie reszta 20 zł/)).toBeInTheDocument();
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(afterSave("lis-lot", 140000)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"], ["new", 2000, "2026-11-17", "acc-oszcz"]]);
  });

  it("a lower price keeps the payments and announces an overpayment, also at price zero", async () => {
    const u = renderTrip();
    await menu(u, LOT, "Edytuj");
    type("Cena", "600");
    expect(screen.getByText(/będzie nadpłata/)).toBeInTheDocument();
    await clickOn(u, "radio", "Do opłacenia");
    type("Cena", "0");
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(afterSave("lis-lot", 0)).toEqual([["lis-t1", 138000, "2026-11-14", "acc-oszcz"]]);
  });

  it("switching a paid booking to unpaid says before saving that the payment will be removed", async () => {
    const u = renderTrip();
    await menu(u, LOT, "Edytuj");
    await clickOn(u, "radio", "Do opłacenia");
    expect(screen.getByText(/^Usunie zapisaną zapłatę \(1\s380 zł\), także z Pieniędzy\./)).toBeInTheDocument();
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(afterSave("lis-lot", 138000)).toEqual([]);
  });

  it("a new payment does not go to an archived account", async () => {
    const u = renderTrip({ accounts: [{ id: "acc-karta", name: "Karta", kind: "card" }] });
    await menu(u, CASA, "Edytuj");
    await clickOn(u, "radio", "Opłacona");
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalled());
    expect(afterSave("lis-casa", 92000)).toEqual([["lis-t2", 30000, "2026-11-14", "acc-oszcz"], ["new", 62000, "2026-11-17", "acc-karta"]]);
  });

  it("a failed save keeps the dialog with the typed data", async () => {
    actions.saveBooking.mockResolvedValue({ ok: false, message: "Błąd" });
    const u = renderTrip();
    await newBooking(u);
    type("Nazwa", "Auto");
    await clickOn(u, "button", "Dalej");
    await clickOn(u, "button", "Dalej");
    type("Cena", "50");
    await clickOn(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Błąd"));
    expect(field("Cena")).toHaveValue("50");
    // The retry uses the same id
    await clickOn(u, "button", "Dodaj rezerwację");
    await waitFor(() => expect(actions.saveBooking).toHaveBeenCalledTimes(2));
    expect(actions.saveBooking.mock.calls[1][1].id).toBe(actions.saveBooking.mock.calls[0][1].id);
  });

  it("a refund only within the payments", async () => {
    const u = renderTrip();
    await menu(u, CASA, "Zapisz zwrot…");
    expect(field("Kwota zwrotu")).toHaveValue("300");
    type("Kwota zwrotu", "300,01");
    await clickOn(u, "button", "Zapisz zwrot");
    expect(alerts()).toEqual(["Zwrot od 0,01 do 300 zł."]);
    type("Kwota zwrotu", "120,50");
    await clickOn(u, "button", "Zapisz zwrot");
    await waitFor(() => expect(actions.refundBooking).toHaveBeenCalledWith("lis", "lis-casa", { id: expect.any(String), amount: 12050, accountId: "acc-oszcz" }));
  });

  it("deleting a paid booking asks about the payment, an unpaid one does not", async () => {
    const u = renderTrip();
    await menu(u, "Lisboa Card 72 h", "Usuń");
    await waitFor(() => expect(actions.deleteBooking).toHaveBeenCalledWith("lis", "lis-card", false));
    await menu(u, CASA, "Usuń");
    expect(actions.deleteBooking).toHaveBeenCalledTimes(1);
    await clickOn(u, "button", /^Zostaw zapłatę w Pieniądzach/);
    await waitFor(() => expect(actions.deleteBooking).toHaveBeenCalledWith("lis", "lis-casa", true));
  });

  it("a fully refunded one asks too, so the payment and the refund do not vanish from money", async () => {
    const u = renderTrip({ modify: (d) => d.payments.push({ ...d.payments[1], id: "zwrot", amount: -30000 }) });
    await menu(u, CASA, "Usuń");
    expect(actions.deleteBooking).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Usunąć rezerwację?" })).toBeInTheDocument();
  });
});

describe("budget and packing", () => {
  it("other expense: name and amount, saved with Enter", async () => {
    const u = renderTrip();
    await openPanel(u, /^Budżet/);
    await u.type(field("Nowy wydatek: nazwa"), "Metro{Enter}");
    expect(alerts()).toEqual(["Wpisz nazwę i kwotę, np. 25 albo 12,50."]);
    expect(actions.addTripExpense).not.toHaveBeenCalled();
    await u.type(field("Nowy wydatek: kwota"), "12,50{Enter}");
    await waitFor(() => expect(actions.addTripExpense).toHaveBeenCalledWith("lis", { id: expect.any(String), description: "Metro", amount: 1250 }));
    expect(field("Nowy wydatek: nazwa")).toHaveValue("");
  });

  it("after deleting an expense the focus moves to its neighbour, and after the last one to the new expense field", async () => {
    actions.deleteTripExpense.mockImplementation(() => new Promise(() => {}));
    const user = renderTrip();
    await openPanel(user, /^Budżet/);
    screen.getByRole("button", { name: "Usuń wydatek: Karta SIM" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Usuń wydatek: Ubezpieczenie podróżne" })).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Nowy wydatek: nazwa" })).toHaveFocus());
  });

  it("a failed expense returns to the fields and is retried with the same id, the next one has a new id", async () => {
    actions.addTripExpense.mockResolvedValueOnce({ ok: false, message: "Błąd" });
    const u = renderTrip();
    await openPanel(u, /^Budżet/);
    await u.type(field("Nowy wydatek: nazwa"), "Metro");
    await u.type(field("Nowy wydatek: kwota"), "12{Enter}");
    await waitFor(() => expect(field("Nowy wydatek: nazwa")).toHaveValue("Metro"));
    await clickOn(u, "button", "Dodaj");
    await waitFor(() => expect(actions.addTripExpense).toHaveBeenCalledTimes(2));
    await u.type(field("Nowy wydatek: nazwa"), "Metro");
    await u.type(field("Nowy wydatek: kwota"), "12{Enter}");
    await waitFor(() => expect(actions.addTripExpense).toHaveBeenCalledTimes(3));
    const [a, b, c] = actions.addTripExpense.mock.calls.map((x) => x[1].id);
    expect([b === a, c === a]).toEqual([true, false]);
  });

  it("a failed expense returns also when the block was closed before the answer", async () => {
    let respond!: (x: unknown) => void;
    actions.addTripExpense.mockImplementation(() => new Promise((r) => (respond = r)));
    const u = renderTrip();
    await openPanel(u, /^Budżet/);
    await u.type(field("Nowy wydatek: nazwa"), "Metro");
    await u.type(field("Nowy wydatek: kwota"), "12{Enter}");
    await u.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    respond({ ok: false, message: "Błąd" });
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await openPanel(u, /^Budżet/);
    expect(field("Nowy wydatek: nazwa")).toHaveValue("Metro");
  });

  it("an item goes to the chosen group, a repeated one does not", async () => {
    const u = renderTrip();
    await openPanel(u, /^Do spakowania/);
    await u.type(field("Nowa rzecz do spakowania"), "paszport{Enter}");
    expect(toast).toHaveBeenCalledWith("„paszport” jest już na liście");
    type("Nowa rzecz do spakowania", "Aparat");
    await clickOn(u, "radio", "Elek.");
    await clickOn(u, "button", "Dodaj rzecz");
    await waitFor(() => expect(actions.addItem).toHaveBeenCalledWith("lis", expect.objectContaining({ grp: "Elektronika", title: "Aparat" })));
  });
});

describe("editing a trip", () => {
  const dialog = () => within(screen.getByRole("dialog", { name: "Edytuj wyjazd" }));

  it("shortening over planned points needs consent", async () => {
    const u = renderTrip({ editing: true });
    type("Data powrotu", "14.02.2027");
    await clickOn(u, "button", "Zapisz zmiany");
    expect(dialog().getByText("Zaznacz, żeby zapisać krótszy wyjazd.")).toBeInTheDocument();
    expect(actions.updateTrip).not.toHaveBeenCalled();
    await clickOn(u, "checkbox", "Usuń punkty z dnia 5");
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.updateTrip).toHaveBeenCalledWith("lis", expect.objectContaining({ start: "2027-02-12", end: "2027-02-14", dropPoints: true })));
  });

  it("bookings outside the new term only warn, and the save goes through", async () => {
    const u = renderTrip({ editing: true, modify: (d) => {
      d.points = [];
      d.bookings[1].date = "2027-02-13";
    } });
    expect(alerts()).toEqual([]);
    type("Data powrotu", "15.02.2027");
    expect(alerts()).toEqual(["1 rezerwacja ma datę poza nowym terminem. Popraw ją po zapisie."]);
    type("Data powrotu", "05.03.2027");
    type("Data wyjazdu", "01.03.2027");
    expect(alerts()).toEqual(["2 rezerwacje mają daty poza nowym terminem. Popraw je po zapisie."]);
    await clickOn(u, "button", "Zapisz zmiany");
    await waitFor(() => expect(actions.updateTrip).toHaveBeenCalledWith("lis", expect.objectContaining({ start: "2027-03-01", end: "2027-03-05" })));
  });

  it("bad dates and a bad budget do not save", async () => {
    const u = renderTrip({ editing: true });
    type("Data powrotu", "11.02.2027");
    type("Budżet", "0,50");
    await clickOn(u, "button", "Zapisz zmiany");
    expect(alerts()).toEqual(["Powrót nie może być przed wyjazdem.", "Budżet od 1 do 100 000 zł, np. 3500 albo 2999,99."]);
    type("Data powrotu", "31.02.2027");
    expect(alerts()[0]).toBe("Daty w formacie dd.mm.rrrr, np. 12.02.2027.");
    type("Data powrotu", "15.03.2027");
    expect(alerts()[0]).toBe("Wyjazd może mieć najwyżej 30 nocy.");
    expect(actions.updateTrip).not.toHaveBeenCalled();
  });

  it("changing dates recounts the regular activities, people recount the budget, and the switch says what happens to paid money", async () => {
    const u = renderTrip({ editing: true });
    expect(dialog().getByText("zostaje Czytanie · pomijamy 15 stałych bloków")).toBeInTheDocument();
    type("Data powrotu", "14.02.2027");
    expect(dialog().getByText("zostaje Czytanie · pomijamy 6 stałych bloków")).toBeInTheDocument();
    await clickOn(u, "button", "Więcej osób");
    // Flight 690 and card 100 per person
    expect(dialog().getByText(/^budżet 3\s763 \/ 3\s000 zł · ponad o 763 zł$/)).toBeInTheDocument();
    await clickOn(u, "switch", "Kategoria Podróże w Pieniądzach");
    expect(dialog().getByText(/^zapłacone 1\s769 zł zniknie z Pieniędzy/)).toBeInTheDocument();
  });
});
