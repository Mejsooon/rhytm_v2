import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./entry-actions", () => actions);
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => webAction }));

import type { EntryOp, FoodData } from "./model";
import { PlanView } from "./plan-view";
import { entry, foodData } from "./test-data";

beforeEach(() => {
  vi.resetAllMocks();
  actions.changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: ["x"] } });
  actions.undoEntries.mockResolvedValue({ ok: true });
  actions.setShopping.mockResolvedValue({ ok: true, undo: {} });
});

const show = (o: Partial<FoodData> = {}) => {
  const d = foodData(o);
  render(<PlanView data={d} />);
  return d;
};
const cell = (name: string) => within(screen.getByRole("gridcell", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const saved = () => actions.changeEntries.mock.calls.flatMap((c) => c[0] as EntryOp[]);
// Last week: breakfast and lunch on Monday, breakfast on Tuesday and on Sunday
const LAST_WEEK = () => [entry("2026-11-09", "lu", "mak", 1, "eaten"), entry("2026-11-10", "br", "jaj", 1, "eaten"), entry("2026-11-10", "di", "bow", 1.5, "eaten"), entry("2026-11-15", "br", "ow", 2, "eaten")];

describe("copying the previous week", () => {
  it("fills only empty meals from today and can be undone", async () => {
    const user = userEvent.setup();
    const baseEntries = foodData().entries;
    show({ entries: [...baseEntries, ...LAST_WEEK()] });

    await user.click(button("Uzupełnij z poprzedniego"));
    // Tuesday breakfast is taken, and Monday is over
    expect(saved()).toMatchObject([
      { op: "add", date: "2026-11-17", meal: "di", recipeId: "bow", qty: 1.5 },
      { op: "add", date: "2026-11-22", meal: "br", recipeId: "ow", qty: 2 },
    ]);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Skopiowano z 9–15.11: 2 posiłki", expect.anything()));
    await toast.mock.lastCall![1].action.onClick();
    expect(actions.undoEntries).toHaveBeenCalledExactlyOnceWith({ upsert: [], remove: ["x"] });
  });

  it("an empty Sunday takes the meals from last week", async () => {
    const user = userEvent.setup();
    show({ entries: [...foodData().entries, ...LAST_WEEK()] });
    await user.click(button("Uzupełnij jak w zeszłym tygodniu"));
    expect(saved()).toMatchObject([{ op: "add", date: "2026-11-22", meal: "br", recipeId: "ow", qty: 2 }]);
  });

  it("an empty next week is copied whole", async () => {
    const user = userEvent.setup();
    const d = show({ week: 1 });
    await user.click(button("Skopiuj poprzedni tydzień"));
    expect(saved()).toHaveLength(d.entries.length);
    expect(saved().every((o) => o.op === "add" && !o.eaten)).toBe(true);
  });
});

describe("meal card", () => {
  it("the menu moves it to next week", async () => {
    const user = userEvent.setup();
    const d = show();
    await user.click(button(/^Akcje: Makaron.*czw · Obiad$/));
    await user.click(button("Przenieś na wt 24.11 · Obiad"));
    const pasta = d.entries.find((e) => e.date === "2026-11-19" && e.recipeId === "mak")!;
    expect(saved()).toEqual([{ op: "move", id: pasta.id, date: "2026-11-24", meal: "lu" }]);
  });

  it("a click in the second card's menu keeps it open", async () => {
    const user = userEvent.setup();
    show();
    await user.click(button(/^Akcje: Makaron.*czw · Obiad$/));
    await user.click(button(/^Akcje: Sałatka.*śr · Kolacja$/));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole("dialog", { name: /Sałatka.*śr · Kolacja/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /Makaron/ })).not.toBeInTheDocument();
  });

  it("after a keyboard delete the focus stays in the cell", async () => {
    const user = userEvent.setup();
    // A save in progress keeps the change on the screen
    actions.changeEntries.mockReturnValue(new Promise(() => {}));
    show();
    button(/^Akcje: Makaron.*czw · Obiad$/).focus();
    await user.keyboard("{Enter}");
    button("Usuń z planu").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(button("Dodaj do: czw · Obiad")).toHaveFocus());
  });

  it("a dragged card lands on another day from today, but not on a past one", () => {
    show();
    const dataTransfer = { setData: vi.fn() };
    const card = cell("śr · Kolacja").getByRole("group", { name: /Sałatka/ });
    const drop = (name: string) => {
      fireEvent.dragStart(card, { dataTransfer });
      fireEvent.dragOver(screen.getByRole("gridcell", { name }), { dataTransfer });
      fireEvent.drop(screen.getByRole("gridcell", { name }), { dataTransfer });
    };
    drop("pn · Kolacja");
    expect(actions.changeEntries).not.toHaveBeenCalled();
    drop("wt · Kolacja");
    expect(cell("wt · Kolacja").getByRole("group", { name: /Sałatka/ })).toBeInTheDocument();
    expect(cell("śr · Kolacja").queryByRole("group", { name: /Sałatka/ })).not.toBeInTheDocument();
  });

  it("a past meal waits, then is eaten, skipped or in another amount", async () => {
    const user = userEvent.setup();
    const e = entry("2026-11-16", "lu", "kur", 1);
    show({ entries: [e, entry("2026-11-18", "br", "ow", 1)] });
    const menu = () => user.click(button(/^Akcje: Kurczak.*pn · Obiad$/));
    expect(screen.getByText("1 czeka")).toBeInTheDocument();

    await menu();
    expect(screen.queryByRole("button", { name: /^Przenieś na/ })).not.toBeInTheDocument();
    await user.click(button("Więcej"));
    await user.click(screen.getByRole("radio", { name: "Zjedzone" }));
    await menu();
    await user.click(screen.getByRole("radio", { name: "Pominięte" }));
    await waitFor(() =>
      expect(saved()).toEqual([
        { op: "qty", id: e.id, qty: 1.5, measureQty: null },
        { op: "status", id: e.id, status: "eaten" },
        { op: "status", id: e.id, status: "skipped" },
      ]),
    );
  });
});

describe("adding", () => {
  it("adds an eaten meal to a past day, and a day older than 8 days is closed", async () => {
    const user = userEvent.setup();
    // Last week 9–15.11; today is Tuesday 17.11, so 7 days back is Tuesday 10.11
    show({ week: -1, entries: LAST_WEEK() });
    expect(cell("pn · Obiad").queryByRole("button")).not.toBeInTheDocument();
    await user.click(button("Dodaj do: wt · Obiad"));
    await user.click(button(/^Makaron z tuńczykiem/));
    expect(saved()).toMatchObject([{ op: "add", date: "2026-11-10", meal: "lu", recipeId: "mak", qty: 1, eaten: true }]);
  });

  it("an account without recipes invites the first one and lets you plan a product", async () => {
    const user = userEvent.setup();
    show({ recipes: [], entries: [] });
    await user.click(button("Dodaj do: śr · Śniadanie"));
    expect(screen.getByRole("link", { name: "Dodaj pierwszy przepis" })).toHaveAttribute("href", "/odzywianie/przepisy?nowy=1");
    await user.click(button("Produkt…"));
    await user.type(screen.getByRole("searchbox"), "ryz jas");
    await user.click(button(/^Ryż jaśminowy/));
    const amount = screen.getByRole("textbox", { name: "Ilość: Ryż jaśminowy" });
    await user.clear(amount);
    expect(button("Dodaj")).toBeDisabled();
    await user.type(amount, "80{Enter}");
    expect(saved()).toMatchObject([{ op: "add", date: "2026-11-18", meal: "br", productId: "p-ryz", qty: 80 }]);
  });
});

it("arrows change the week in the address and stop at the fourth", async () => {
  const user = userEvent.setup();
  show({ week: 3 });
  await user.click(button("Następny tydzień"));
  expect(router.push).toHaveBeenLastCalledWith("/odzywianie/plan?tydzien=4", { scroll: false });
  await user.click(button("Ten tydzień"));
  expect(router.push).toHaveBeenLastCalledWith("/odzywianie/plan", { scroll: false });
});

it("the fourth week has no further", async () => {
  const user = userEvent.setup();
  show({ week: 4 });
  await user.click(button("Następny tydzień"));
  expect(router.push).not.toHaveBeenCalled();
});

describe("shopping list", () => {
  const list = () => within(screen.getByRole("region", { name: /Lista zakupów/ }));

  it("the period changes the list, and \"Kupione\" saves the needed amount", async () => {
    const user = userEvent.setup();
    show({ entries: [entry("2026-11-18", "br", "p-ryz", 100), entry("2026-11-24", "br", "p-ryz", 60), entry("2026-11-23", "br", "p-mle", 250)] });
    expect(list().getByText("100 g")).toBeInTheDocument();
    expect(list().queryByText("Mleko 2%")).not.toBeInTheDocument();
    await user.click(list().getByRole("radio", { name: "Następny tydzień" }));
    expect(list().getByText("60 g")).toBeInTheDocument();
    // 17–23.11
    await user.click(list().getByRole("radio", { name: "7 dni od dziś" }));
    expect(list().getByText("250 ml")).toBeInTheDocument();
    await user.click(list().getByRole("checkbox", { name: "Kupione: Ryż jaśminowy" }));
    expect(actions.setShopping).toHaveBeenCalledExactlyOnceWith("p-ryz", { boughtQty: 100 });
    expect(list().getByRole("checkbox", { name: "Kupione: Ryż jaśminowy" })).toBeChecked();
  });

  it("buying too little shows the rest, and the copied list goes to the clipboard", async () => {
    const user = userEvent.setup();
    const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    show({
      entries: [entry("2026-11-18", "br", "p-ryz", 100), entry("2026-11-18", "lu", "p-ban", 360, "plan", 3), entry("2026-11-19", "lu", "p-mio", 20)],
      shopping: [
        { productId: "p-ryz", atHome: false, boughtQty: 40, boughtAt: "2026-11-16T10:00:00Z" },
        { productId: "p-mio", atHome: true, boughtQty: 0, boughtAt: null },
      ],
    });
    expect(list().getByText("jeszcze 60 g")).toBeInTheDocument();
    await user.click(list().getByRole("button", { name: "Kopiuj listę" }));
    expect(clipboard).toHaveBeenCalledExactlyOnceWith("Warzywa i owoce:\n- Banan 3 szt. · 360 g\nZboża:\n- Ryż jaśminowy jeszcze 60 g");
    await user.click(list().getByRole("button", { name: "Wróć na listę: Miód" }));
    expect(actions.setShopping).toHaveBeenCalledExactlyOnceWith("p-mio", { atHome: false });
  });
});
