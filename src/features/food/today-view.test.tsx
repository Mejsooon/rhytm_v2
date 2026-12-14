import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./entry-actions", () => akcje);

import type { FoodData, Training } from "./model";
import { entry, foodData } from "./test-data";
import { TodayView } from "./today-view";

const DZIS = "2026-11-17";
const WCZORAJ = "2026-11-16";
const UNDO = { upsert: [], remove: [] };
beforeEach(() => {
  vi.resetAllMocks();
  akcje.changeEntries.mockResolvedValue({ ok: true, undo: UNDO });
  akcje.undoEntries.mockResolvedValue({ ok: true });
  akcje.setShopping.mockResolvedValue({ ok: true, undo: {} });
});

const pokaz = (zmiany: Partial<FoodData> = {}, openAdd = false) => render(<TodayView data={foodData(zmiany)} openAdd={openAdd} />);
const ekran = (nazwa: string | RegExp) => within(screen.getByRole("region", { name: nazwa }));
const talerz = () => ekran(/Dziś na talerzu/);
const pole = (nazwa: string) => talerz().getByRole("checkbox", { name: nazwa });
const ops = () => akcje.changeEntries.mock.calls.map((c) => c[0]);
// Zapis, na który odpowiada test
function odroczony() {
  let koniec!: () => void;
  akcje.changeEntries.mockReturnValueOnce(new Promise((r) => (koniec = () => r({ ok: true, undo: UNDO }))));
  return () => act(async () => koniec());
}
const bieg = (z: Partial<Training> = {}): Training => ({ key: "s:1", title: "Bieg 10 km", kind: "run", kcal: 720, missing: null, status: "planned", startMin: 1080, durationMin: 60, href: "/sport?wybrany=s:1", ...z });

describe("Talerz", () => {
  it("„zjedz” zmienia ekran od razu, a „Cofnij” oddaje poprzedni stan", async () => {
    const user = userEvent.setup();
    const koniec = odroczony();
    pokaz();

    await user.click(pole("Zjedz: Kurczak teriyaki z ryżem"));
    expect(pole("Cofnij „zjedzone”: Kurczak teriyaki z ryżem")).toBeChecked();
    expect(screen.getByText(/^1 261 z 3 120 kcal/)).toBeInTheDocument();
    expect(ops()).toEqual([[expect.objectContaining({ op: "status", status: "eaten" })]]);

    await koniec();
    const [tekst, { action }] = toast.mock.calls[0];
    expect(tekst).toBe("„Kurczak teriyaki z ryżem” zjedzone · +630 kcal");
    await act(async () => action.onClick());
    expect(akcje.undoEntries).toHaveBeenCalledWith(UNDO);
  });

  it("dwa kliknięcia w jednej chwili zapisują raz, a drugie po odświeżeniu ekranu odwraca pierwsze", async () => {
    const user = userEvent.setup();
    const koniec = odroczony();
    pokaz();
    const p = pole("Zjedz: Kurczak teriyaki z ryżem");
    act(() => {
      p.click();
      p.click();
    });
    expect(ops()).toHaveLength(0);
    await waitFor(() => expect(ops()).toHaveLength(1));

    await user.click(pole("Cofnij „zjedzone”: Kurczak teriyaki z ryżem"));
    expect(pole("Zjedz: Kurczak teriyaki z ryżem")).not.toBeChecked();
    await koniec();
    // Zapisy idą po kolei: ostatni jest stanem końcowym
    await waitFor(() => expect(ops().map((o) => o[0].status)).toEqual(["eaten", "plan"]));
  });

  it("podpowiedź wstawia jedną porcję na pusty posiłek", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(talerz().getByRole("button", { name: "Wstaw na kolację: Bowl z łososiem" }));
    expect(ops()).toEqual([[expect.objectContaining({ op: "add", date: DZIS, meal: "di", recipeId: "bow", qty: 1 })]]);
    expect(toast).toHaveBeenCalledWith("„Bowl z łososiem” na kolację · zostanie 957 kcal", expect.anything());
  });

  it("konto bez przepisów i posiłków zachęca do pierwszego przepisu i nie liczy niczego z niczego", () => {
    const { container } = pokaz({ recipes: [], products: [], entries: [], trainings: {}, shopping: [], goals: [], weightKg: null });
    expect(talerz().getByRole("link", { name: /Dodaj przepis/ })).toHaveAttribute("href", "/odzywianie/przepisy?nowy=1");
    expect(screen.getByText("Nic do kupienia")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
  });
});

describe("Wczoraj", () => {
  const czeka = () => ({ entries: [entry(WCZORAJ, "sn", "shk", 1), entry(WCZORAJ, "di", "bow", 1), entry("2026-11-15", "di", "mak", 1)] });

  it("pokazuje tylko wczorajsze posiłki i potwierdza każdy osobno", async () => {
    const user = userEvent.setup();
    pokaz(czeka());
    const pasek = ekran("Wczoraj 2 posiłki czekają na potwierdzenie");
    expect(pasek.getAllByRole("listitem")).toHaveLength(2);
    odroczony();
    await user.click(pasek.getByRole("button", { name: "Pominięte: Shake potreningowy" }));
    expect(ops()[0]).toEqual([expect.objectContaining({ status: "skipped" })]);
    expect(screen.getByRole("region", { name: "Wczoraj 1 posiłek czeka na potwierdzenie" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wszystkie zjedzone" })).not.toBeInTheDocument();
  });

  it("„Wszystkie zjedzone” to jeden zapis, a dzień do potwierdzenia jest poza sumą tygodnia", async () => {
    const user = userEvent.setup();
    pokaz(czeka());
    expect(ekran(/Tydzień/).getByText(/z 6 dni/)).toBeInTheDocument();
    odroczony();
    await user.click(screen.getByRole("button", { name: "Wszystkie zjedzone" }));
    expect(ops()).toHaveLength(1);
    expect(ops()[0].map((o: { status: string }) => o.status)).toEqual(["eaten", "eaten"]);
    expect(ekran(/Tydzień/).queryByText(/z 6 dni/)).not.toBeInTheDocument();
  });
});

describe("Cele i trening", () => {
  it("bez wagi makro nie ma celów, a trening prosi o wagę w Ustawieniach", () => {
    pokaz({ weightKg: null, goals: [], trainings: { [DZIS]: [bieg({ kcal: 0, missing: "weight" })] } });
    expect(ekran(/Bilans dnia/).getByRole("link", { name: "podaj wagę" })).toHaveAttribute("href", "/ustawienia");
    expect(ekran(/Trening dziś/).getByRole("link", { name: /Otwórz Ustawienia/ })).toHaveAttribute("href", "/ustawienia");
    expect(screen.getByText(/^631 z 2 400 kcal/)).toBeInTheDocument();
  });

  it("kilka treningów się sumuje, a ten bez czasu prowadzi do siebie", () => {
    pokaz({ trainings: { [DZIS]: [bieg(), bieg({ key: "s:2", title: "Push", kind: "gym", kcal: 0, missing: "time", status: "done", href: "/sport?wybrany=s:2" })] } });
    const karta = ekran(/Trening dziś/);
    expect(karta.getByText("Bieg 10 km")).toBeInTheDocument();
    expect(karta.getByRole("link", { name: /Uzupełnij w Sporcie/ })).toHaveAttribute("href", "/sport?wybrany=s:2");
    expect(screen.getByText(/^631 z 3 120 kcal/)).toBeInTheDocument();
  });
});

describe("Zakupy na dziś", () => {
  it("zaznaczenie kupuje potrzebną ilość, odznaczenie przywraca produkt na listę", async () => {
    const user = userEvent.setup();
    pokaz();
    const lista = ekran(/Zakupy na dziś/);
    await user.click(lista.getByRole("checkbox", { name: "Pierś z kurczaka" }));
    expect(akcje.setShopping).toHaveBeenLastCalledWith("p-kur", { boughtQty: 150 });
    expect(lista.getByRole("checkbox", { name: "Sezam" })).toBeChecked();
    await user.click(lista.getByRole("checkbox", { name: "Sezam" }));
    expect(akcje.setShopping).toHaveBeenLastCalledWith("p-sez", { atHome: false });
  });
});

describe("Okno „Dodaj posiłek”", () => {
  const okno = () => within(screen.getByRole("dialog"));

  it("?dodaj=1 otwiera okno na pierwszy wolny posiłek; bez wyboru nie zapisuje, a nadwyżkę zapowiada", async () => {
    const user = userEvent.setup();
    pokaz({}, true);
    await user.click(okno().getByRole("button", { name: "Dodaj na kolację" }));
    expect(okno().getByRole("alert")).toHaveTextContent("Wybierz przepis z listy.");
    expect(ops()).toHaveLength(0);

    await user.click(okno().getByRole("radio", { name: "Bowl z łososiem" }));
    expect(okno().getByText("Po dodaniu zostanie 957 kcal z 3 120.")).toBeInTheDocument();
    const porcje = okno().getByRole("textbox", { name: "Porcje" });
    await user.clear(porcje);
    await user.type(porcje, "3");
    expect(okno().getByText("Przekroczysz zapotrzebowanie o 227 kcal.")).toBeInTheDocument();
    await user.clear(porcje);
    await user.type(porcje, "0,7");
    await user.click(okno().getByRole("button", { name: "Dodaj na kolację" }));
    expect(ops()).toHaveLength(0);

    await user.clear(porcje);
    await user.type(porcje, "1,5");
    await user.click(okno().getByRole("button", { name: "Dodaj na kolację" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith("/odzywianie", { scroll: false });
    await waitFor(() => expect(ops()).toEqual([[expect.objectContaining({ op: "add", date: DZIS, meal: "di", recipeId: "bow", qty: 1.5 })]]));
  });

  it("produkt z miarą zapisuje gramy i miarę, a szukanie nie patrzy na polskie znaki", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("button", { name: "Dodaj produkt: Śniadanie" }));
    const szukaj = (value: string) => fireEvent.change(okno().getByRole("textbox", { name: "Szukaj produktu" }), { target: { value } });
    szukaj("qqq");
    expect(await okno().findByText("Nic nie pasuje do „qqq”.")).toBeInTheDocument();
    szukaj("ogorek");
    await user.click(await okno().findByRole("radio", { name: "Ogórek" }));
    await user.click(okno().getByRole("button", { name: "2 szt." }));
    await user.click(okno().getByRole("button", { name: "Dodaj na śniadanie" }));
    await waitFor(() => expect(ops()).toEqual([[expect.objectContaining({ op: "add", meal: "br", productId: "p-ogo", qty: 400, measureQty: 2 })]]));
  });
});
