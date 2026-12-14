import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./entry-actions", () => akcje);
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => webAction }));

import type { EntryOp, FoodData } from "./model";
import { PlanView } from "./plan-view";
import { entry, foodData } from "./test-data";

beforeEach(() => {
  vi.resetAllMocks();
  akcje.changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: ["x"] } });
  akcje.undoEntries.mockResolvedValue({ ok: true });
  akcje.setShopping.mockResolvedValue({ ok: true, undo: {} });
});

const pokaz = (o: Partial<FoodData> = {}) => {
  const d = foodData(o);
  render(<PlanView data={d} />);
  return d;
};
const komorka = (nazwa: string) => within(screen.getByRole("gridcell", { name: nazwa }));
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const zapisane = () => akcje.changeEntries.mock.calls.flatMap((c) => c[0] as EntryOp[]);
// Zeszły tydzień: śniadanie i obiad w poniedziałek, śniadanie we wtorek i w niedzielę
const ZESZLY = () => [entry("2026-11-09", "lu", "mak", 1, "eaten"), entry("2026-11-10", "br", "jaj", 1, "eaten"), entry("2026-11-10", "di", "bow", 1.5, "eaten"), entry("2026-11-15", "br", "ow", 2, "eaten")];

describe("kopiowanie poprzedniego tygodnia", () => {
  it("wypełnia tylko puste posiłki od dziś i da się cofnąć", async () => {
    const user = userEvent.setup();
    const bazowe = foodData().entries;
    pokaz({ entries: [...bazowe, ...ZESZLY()] });

    await user.click(przycisk("Uzupełnij z poprzedniego"));
    // Wtorkowe śniadanie jest zajęte, a poniedziałek minął
    expect(zapisane()).toMatchObject([
      { op: "add", date: "2026-11-17", meal: "di", recipeId: "bow", qty: 1.5 },
      { op: "add", date: "2026-11-22", meal: "br", recipeId: "ow", qty: 2 },
    ]);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Skopiowano z 9–15.11: 2 posiłki", expect.anything()));
    await toast.mock.lastCall![1].action.onClick();
    expect(akcje.undoEntries).toHaveBeenCalledExactlyOnceWith({ upsert: [], remove: ["x"] });
  });

  it("pusta niedziela bierze posiłki z zeszłej", async () => {
    const user = userEvent.setup();
    pokaz({ entries: [...foodData().entries, ...ZESZLY()] });
    await user.click(przycisk("Uzupełnij jak w zeszłym tygodniu"));
    expect(zapisane()).toMatchObject([{ op: "add", date: "2026-11-22", meal: "br", recipeId: "ow", qty: 2 }]);
  });

  it("pusty następny tydzień kopiuje się cały", async () => {
    const user = userEvent.setup();
    const d = pokaz({ week: 1 });
    await user.click(przycisk("Skopiuj poprzedni tydzień"));
    expect(zapisane()).toHaveLength(d.entries.length);
    expect(zapisane().every((o) => o.op === "add" && !o.eaten)).toBe(true);
  });
});

describe("karta posiłku", () => {
  it("menu przenosi na następny tydzień", async () => {
    const user = userEvent.setup();
    const d = pokaz();
    await user.click(przycisk(/^Akcje: Makaron.*czw · Obiad$/));
    await user.click(przycisk("Przenieś na wt 24.11 · Obiad"));
    const makaron = d.entries.find((e) => e.date === "2026-11-19" && e.recipeId === "mak")!;
    expect(zapisane()).toEqual([{ op: "move", id: makaron.id, date: "2026-11-24", meal: "lu" }]);
  });

  it("klik w menu drugiej karty zostawia je otwarte", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk(/^Akcje: Makaron.*czw · Obiad$/));
    await user.click(przycisk(/^Akcje: Sałatka.*śr · Kolacja$/));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole("dialog", { name: /Sałatka.*śr · Kolacja/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /Makaron/ })).not.toBeInTheDocument();
  });

  it("po usunięciu klawiaturą fokus zostaje w komórce", async () => {
    const user = userEvent.setup();
    // Zapis w toku trzyma zmianę na ekranie
    akcje.changeEntries.mockReturnValue(new Promise(() => {}));
    pokaz();
    przycisk(/^Akcje: Makaron.*czw · Obiad$/).focus();
    await user.keyboard("{Enter}");
    przycisk("Usuń z planu").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(przycisk("Dodaj do: czw · Obiad")).toHaveFocus());
  });

  it("przeciągnięta trafia na inny dzień od dziś, a na miniony nie", () => {
    pokaz();
    const dataTransfer = { setData: vi.fn() };
    const karta = komorka("śr · Kolacja").getByRole("group", { name: /Sałatka/ });
    const upusc = (nazwa: string) => {
      fireEvent.dragStart(karta, { dataTransfer });
      fireEvent.dragOver(screen.getByRole("gridcell", { name: nazwa }), { dataTransfer });
      fireEvent.drop(screen.getByRole("gridcell", { name: nazwa }), { dataTransfer });
    };
    upusc("pn · Kolacja");
    expect(akcje.changeEntries).not.toHaveBeenCalled();
    upusc("wt · Kolacja");
    expect(komorka("wt · Kolacja").getByRole("group", { name: /Sałatka/ })).toBeInTheDocument();
    expect(komorka("śr · Kolacja").queryByRole("group", { name: /Sałatka/ })).not.toBeInTheDocument();
  });

  it("miniony posiłek czeka, a potem jest zjedzony, pominięty albo w innej ilości", async () => {
    const user = userEvent.setup();
    const e = entry("2026-11-16", "lu", "kur", 1);
    pokaz({ entries: [e, entry("2026-11-18", "br", "ow", 1)] });
    const menu = () => user.click(przycisk(/^Akcje: Kurczak.*pn · Obiad$/));
    expect(screen.getByText("1 czeka")).toBeInTheDocument();

    await menu();
    expect(screen.queryByRole("button", { name: /^Przenieś na/ })).not.toBeInTheDocument();
    await user.click(przycisk("Więcej"));
    await user.click(screen.getByRole("radio", { name: "Zjedzone" }));
    await menu();
    await user.click(screen.getByRole("radio", { name: "Pominięte" }));
    await waitFor(() =>
      expect(zapisane()).toEqual([
        { op: "qty", id: e.id, qty: 1.5, measureQty: null },
        { op: "status", id: e.id, status: "eaten" },
        { op: "status", id: e.id, status: "skipped" },
      ]),
    );
  });
});

describe("dodawanie", () => {
  it("do minionego dnia dopisuje zjedzony posiłek, a dzień sprzed 8 dni jest zamknięty", async () => {
    const user = userEvent.setup();
    // Zeszły tydzień 9–15.11; dziś wtorek 17.11, więc 7 dni wstecz to wtorek 10.11
    pokaz({ week: -1, entries: ZESZLY() });
    expect(komorka("pn · Obiad").queryByRole("button")).not.toBeInTheDocument();
    await user.click(przycisk("Dodaj do: wt · Obiad"));
    await user.click(przycisk(/^Makaron z tuńczykiem/));
    expect(zapisane()).toMatchObject([{ op: "add", date: "2026-11-10", meal: "lu", recipeId: "mak", qty: 1, eaten: true }]);
  });

  it("konto bez przepisów zachęca do pierwszego i pozwala zaplanować produkt", async () => {
    const user = userEvent.setup();
    pokaz({ recipes: [], entries: [] });
    await user.click(przycisk("Dodaj do: śr · Śniadanie"));
    expect(screen.getByRole("link", { name: "Dodaj pierwszy przepis" })).toHaveAttribute("href", "/odzywianie/przepisy?nowy=1");
    await user.click(przycisk("Produkt…"));
    await user.type(screen.getByRole("searchbox"), "ryz jas");
    await user.click(przycisk(/^Ryż jaśminowy/));
    const ilosc = screen.getByRole("textbox", { name: "Ilość: Ryż jaśminowy" });
    await user.clear(ilosc);
    expect(przycisk("Dodaj")).toBeDisabled();
    await user.type(ilosc, "80{Enter}");
    expect(zapisane()).toMatchObject([{ op: "add", date: "2026-11-18", meal: "br", productId: "p-ryz", qty: 80 }]);
  });
});

it("strzałki zmieniają tydzień w adresie i stają na czwartym", async () => {
  const user = userEvent.setup();
  pokaz({ week: 3 });
  await user.click(przycisk("Następny tydzień"));
  expect(router.push).toHaveBeenLastCalledWith("/odzywianie/plan?tydzien=4", { scroll: false });
  await user.click(przycisk("Ten tydzień"));
  expect(router.push).toHaveBeenLastCalledWith("/odzywianie/plan", { scroll: false });
});

it("w czwartym tygodniu nie ma dalej", async () => {
  const user = userEvent.setup();
  pokaz({ week: 4 });
  await user.click(przycisk("Następny tydzień"));
  expect(router.push).not.toHaveBeenCalled();
});

describe("lista zakupów", () => {
  const lista = () => within(screen.getByRole("region", { name: /Lista zakupów/ }));

  it("okres zmienia listę, a „Kupione” zapisuje potrzebną ilość", async () => {
    const user = userEvent.setup();
    pokaz({ entries: [entry("2026-11-18", "br", "p-ryz", 100), entry("2026-11-24", "br", "p-ryz", 60), entry("2026-11-23", "br", "p-mle", 250)] });
    expect(lista().getByText("100 g")).toBeInTheDocument();
    expect(lista().queryByText("Mleko 2%")).not.toBeInTheDocument();
    await user.click(lista().getByRole("radio", { name: "Następny tydzień" }));
    expect(lista().getByText("60 g")).toBeInTheDocument();
    // 17–23.11
    await user.click(lista().getByRole("radio", { name: "7 dni od dziś" }));
    expect(lista().getByText("250 ml")).toBeInTheDocument();
    await user.click(lista().getByRole("checkbox", { name: "Kupione: Ryż jaśminowy" }));
    expect(akcje.setShopping).toHaveBeenCalledExactlyOnceWith("p-ryz", { boughtQty: 100 });
    expect(lista().getByRole("checkbox", { name: "Kupione: Ryż jaśminowy" })).toBeChecked();
  });

  it("kupione za mało pokazuje resztę, a kopia listy trafia do schowka", async () => {
    const user = userEvent.setup();
    const schowek = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    pokaz({
      entries: [entry("2026-11-18", "br", "p-ryz", 100), entry("2026-11-18", "lu", "p-ban", 360, "plan", 3), entry("2026-11-19", "lu", "p-mio", 20)],
      shopping: [
        { productId: "p-ryz", atHome: false, boughtQty: 40, boughtAt: "2026-11-16T10:00:00Z" },
        { productId: "p-mio", atHome: true, boughtQty: 0, boughtAt: null },
      ],
    });
    expect(lista().getByText("jeszcze 60 g")).toBeInTheDocument();
    await user.click(lista().getByRole("button", { name: "Kopiuj listę" }));
    expect(schowek).toHaveBeenCalledExactlyOnceWith("Warzywa i owoce:\n- Banan 3 szt. · 360 g\nZboża:\n- Ryż jaśminowy jeszcze 60 g");
    await user.click(lista().getByRole("button", { name: "Wróć na listę: Miód" }));
    expect(akcje.setShopping).toHaveBeenCalledExactlyOnceWith("p-mio", { atHome: false });
  });
});
