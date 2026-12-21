import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { addSubscription: vi.fn(), undoAddSubscription: vi.fn(), updateSubscription: vi.fn(), undoSubscription: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./subscription-actions", () => actions);

import { SubscriptionDialog } from "./subscription-dialog";
import type { Subscription } from "./subscriptions";
import { moneyData } from "./test-data";

const undo = { rowId: "s1", at: "2026-11-17T12:00:00+00:00", values: { n: "Netflix" }, remind: true, accountId: null };
const onClose = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  actions.addSubscription.mockResolvedValue({ ok: true, id: "new" });
  actions.updateSubscription.mockResolvedValue({ ok: true, undo });
  actions.undoAddSubscription.mockResolvedValue({ ok: true });
  actions.undoSubscription.mockResolvedValue({ ok: true });
});

function openDialog(name?: string, changes: Partial<Subscription> = {}) {
  const data = moneyData();
  data.subs.subs = data.subs.subs.map((s) => (s.name === name ? { ...s, ...changes } : s));
  render(<SubscriptionDialog data={data} edit={data.subs.subs.find((s) => s.name === name)} onClose={onClose} />);
  return userEvent.setup();
}
const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /^(Zapisz zmiany|Dodaj)$/ }));
const clickUndo = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
const cost = () => screen.getByRole("group", { name: "Koszt" }).textContent!.replace(/\s/g, " ");

it("an edit shows the next renewal and does not send it unchanged", async () => {
  // An anchor on the 31st: the dialog shows 30.11, and an unchanged date comes back the same, so the action leaves the
  // anchor alone
  const user = openDialog("Netflix", { accountId: "personal", anchor: "2026-08-31", next: "2026-11-30", days: 13 });
  expect(screen.getByRole("button", { name: /^Data: .*30\.11/ })).toBeInTheDocument();
  const price = screen.getByLabelText("Cena");
  await user.clear(price);
  await user.type(price, "49,99");
  await save(user);
  expect(actions.updateSubscription).toHaveBeenCalledWith("s1", {
    name: "Netflix", price: 4999, cycle: "month", next: "2026-11-30", kindId: "Rozrywka", remind: true, accountId: "personal",
  });
  expect(onClose).toHaveBeenCalled();
  await clickUndo();
  expect(actions.undoSubscription).toHaveBeenCalledWith(undo);
});

it("without an assigned account the default one shows, and it is saved only after a click", async () => {
  const user = openDialog("Netflix");
  const cardRadio = screen.getByRole("radio", { name: "Karta" });
  expect(cardRadio).toBeChecked();
  actions.updateSubscription.mockResolvedValueOnce({ ok: false, message: "Błąd" });
  await save(user);
  expect(actions.updateSubscription).toHaveBeenLastCalledWith("s1", expect.objectContaining({ accountId: null }));
  await user.click(cardRadio);
  await save(user);
  expect(actions.updateSubscription).toHaveBeenLastCalledWith("s1", expect.objectContaining({ accountId: "card" }));
});

it("rejects today's date and an earlier one", async () => {
  const user = openDialog("Netflix", { next: "2026-11-17", days: 0 });
  await user.click(screen.getByRole("button", { name: /^Data: .*17\.11/ }));
  expect(screen.getByRole("button", { name: /17 listopada/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /16 listopada/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /18 listopada/ })).toBeEnabled();
  await user.keyboard("{Escape}");
  // A cycle change alone also counts from the new date
  await user.click(screen.getByRole("radio", { name: "Rocznie" }));
  await save(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Podaj datę od jutra, np. 17.12.2026.");
  expect(screen.getByRole("button", { name: /^Data: / })).toHaveAccessibleDescription("Podaj datę od jutra, np. 17.12.2026.");
  expect(actions.updateSubscription).not.toHaveBeenCalled();
  // Without a cycle or date change today's payment passes
  await user.click(screen.getByRole("radio", { name: "Miesięcznie" }));
  await save(user);
  expect(actions.updateSubscription).toHaveBeenCalledWith("s1", expect.objectContaining({ next: "2026-11-17" }));
});

it("an edit without a date and a price asks for both", async () => {
  const user = openDialog("Netflix", { price: null, anchor: null, next: null, days: null });
  await save(user);
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
    "Podaj cenę większą od zera, np. 29,99.",
    "Podaj datę od jutra, np. 17.12.2026.",
  ]);
  expect(actions.updateSubscription).not.toHaveBeenCalled();
});

it("adding in three steps: each step checks only its fields, default fields, live sums and \"Cofnij\"", async () => {
  const user = openDialog();
  const next = () => user.click(screen.getByRole("button", { name: "Dalej" }));
  await next();
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Podaj nazwę subskrypcji.", "Podaj cenę większą od zera, np. 29,99."]);
  await user.type(screen.getByLabelText("Nazwa"), "Notion Plus");
  await user.type(screen.getByLabelText("Cena"), "42{Enter}");
  expect(screen.getByRole("dialog", { name: "Kiedy następna płatność?" })).toBeInTheDocument();
  await user.click(screen.getByRole("radio", { name: "Za tydzień" }));
  await next();
  expect(screen.getByRole("dialog", { name: "Z czego płacisz?" })).toBeInTheDocument();
  expect(cost()).toBe("Miesięcznie42,00 złRocznie504 złWszystkie miesięcznie559,79 zł");
  await save(user);
  expect(actions.addSubscription).toHaveBeenCalledWith({
    name: "Notion Plus", price: 4200, cycle: "month", next: "2026-11-24", kindId: "Rozrywka", remind: true, accountId: "card",
  });
  expect(toast.mock.lastCall![0].replace(/\s/g, " ")).toBe("Dodano „Notion Plus” · 42,00 zł / mies.");
  await clickUndo();
  expect(actions.undoAddSubscription).toHaveBeenCalledWith("new");
});

it("editing a paused one does not add it to the total", () => {
  openDialog("Disney+");
  expect(cost()).toBe("Miesięcznie37,99 złRocznie456 złWszystkie miesięcznie517,79 zł");
});

it("a server error stays in the dialog", async () => {
  actions.updateSubscription.mockResolvedValue({ ok: false, message: "Wybierz aktywne konto." });
  const user = openDialog("Netflix");
  await save(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
  expect(onClose).not.toHaveBeenCalled();
});
