import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { addSubscription: vi.fn(), undoAddSubscription: vi.fn(), updateSubscription: vi.fn(), undoSubscription: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./subscription-actions", () => akcje);

import { SubscriptionDialog } from "./subscription-dialog";
import type { Subscription } from "./subscriptions";
import { moneyData } from "./test-data";

const undo = { rowId: "s1", at: "2026-11-17T12:00:00+00:00", values: { n: "Netflix" }, remind: true, accountId: null };
const onClose = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  akcje.addSubscription.mockResolvedValue({ ok: true, id: "nowa" });
  akcje.updateSubscription.mockResolvedValue({ ok: true, undo });
  akcje.undoAddSubscription.mockResolvedValue({ ok: true });
  akcje.undoSubscription.mockResolvedValue({ ok: true });
});

// Nazwa z makiety = edycja tej subskrypcji, po zmianach; bez niej nowa
function otworz(nazwa?: string, zmiany: Partial<Subscription> = {}) {
  const data = moneyData();
  data.subs.subs = data.subs.subs.map((s) => (s.name === nazwa ? { ...s, ...zmiany } : s));
  render(<SubscriptionDialog data={data} edit={data.subs.subs.find((s) => s.name === nazwa)} onClose={onClose} />);
  return userEvent.setup();
}
const zapisz = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /^(Zapisz zmiany|Dodaj)$/ }));
const cofnij = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
const koszt = () => screen.getByRole("group", { name: "Koszt" }).textContent!.replace(/\s/g, " ");

it("edycja pokazuje następne odnowienie i bez zmian go nie wysyła", async () => {
  // Baza z 31. dnia: okno pokazuje 30.11, a niezmieniona data wraca taka sama, więc akcja nie rusza bazy
  const user = otworz("Netflix", { accountId: "osobiste", anchor: "2026-08-31", next: "2026-11-30", days: 13 });
  expect(screen.getByRole("button", { name: /^Data: .*30\.11/ })).toBeInTheDocument();
  const cena = screen.getByLabelText("Cena");
  await user.clear(cena);
  await user.type(cena, "49,99");
  await zapisz(user);
  expect(akcje.updateSubscription).toHaveBeenCalledWith("s1", {
    name: "Netflix", price: 4999, cycle: "month", next: "2026-11-30", kindId: "Rozrywka", remind: true, accountId: "osobiste",
  });
  expect(onClose).toHaveBeenCalled();
  await cofnij();
  expect(akcje.undoSubscription).toHaveBeenCalledWith(undo);
});

it("bez przypisanego konta widać domyślne, a zapisuje się dopiero po kliknięciu", async () => {
  const user = otworz("Netflix");
  const karta = screen.getByRole("radio", { name: "Karta" });
  expect(karta).toBeChecked();
  akcje.updateSubscription.mockResolvedValueOnce({ ok: false, message: "Błąd" });
  await zapisz(user);
  expect(akcje.updateSubscription).toHaveBeenLastCalledWith("s1", expect.objectContaining({ accountId: null }));
  await user.click(karta);
  await zapisz(user);
  expect(akcje.updateSubscription).toHaveBeenLastCalledWith("s1", expect.objectContaining({ accountId: "karta" }));
});

it("data dziś i wcześniejsza odrzucona", async () => {
  const user = otworz("Netflix", { next: "2026-11-17", days: 0 });
  await user.click(screen.getByRole("button", { name: /^Data: .*17\.11/ }));
  expect(screen.getByRole("button", { name: /17 listopada/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /16 listopada/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /18 listopada/ })).toBeEnabled();
  await user.keyboard("{Escape}");
  // Zmiana samego cyklu też liczy od nowej daty
  await user.click(screen.getByRole("radio", { name: "Rocznie" }));
  await zapisz(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Podaj datę od jutra, np. 17.12.2026.");
  expect(screen.getByRole("button", { name: /^Data: / })).toHaveAccessibleDescription("Podaj datę od jutra, np. 17.12.2026.");
  expect(akcje.updateSubscription).not.toHaveBeenCalled();
  // Bez zmiany cyklu i daty dzisiejsza płatność przechodzi
  await user.click(screen.getByRole("radio", { name: "Miesięcznie" }));
  await zapisz(user);
  expect(akcje.updateSubscription).toHaveBeenCalledWith("s1", expect.objectContaining({ next: "2026-11-17" }));
});

it("edycja bez daty i ceny prosi o obie", async () => {
  const user = otworz("Netflix", { price: null, anchor: null, next: null, days: null });
  await zapisz(user);
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
    "Podaj cenę większą od zera, np. 29,99.",
    "Podaj datę od jutra, np. 17.12.2026.",
  ]);
  expect(akcje.updateSubscription).not.toHaveBeenCalled();
});

it("dodanie: domyślne pola, sumy na żywo i Cofnij", async () => {
  const user = otworz();
  expect(koszt()).toBe("Miesięcznie—Rocznie—Wszystkie miesięcznie517,79 zł");
  await user.type(screen.getByLabelText("Nazwa"), "Notion Plus");
  await user.type(screen.getByLabelText("Cena"), "42");
  await user.click(screen.getByRole("radio", { name: "Za tydzień" }));
  await zapisz(user);
  expect(akcje.addSubscription).toHaveBeenCalledWith({
    name: "Notion Plus", price: 4200, cycle: "month", next: "2026-11-24", kindId: "Rozrywka", remind: true, accountId: "karta",
  });
  expect(toast.mock.lastCall![0].replace(/\s/g, " ")).toBe("Dodano „Notion Plus” · 42,00 zł / mies.");
  await cofnij();
  expect(akcje.undoAddSubscription).toHaveBeenCalledWith("nowa");
});

it("edycja wstrzymanej nie dolicza jej do sumy wszystkich", () => {
  otworz("Disney+");
  expect(koszt()).toBe("Miesięcznie37,99 złRocznie456 złWszystkie miesięcznie517,79 zł");
});

it("błąd serwera zostaje w oknie", async () => {
  akcje.updateSubscription.mockResolvedValue({ ok: false, message: "Wybierz aktywne konto." });
  const user = otworz("Netflix");
  await zapisz(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
  expect(onClose).not.toHaveBeenCalled();
});
