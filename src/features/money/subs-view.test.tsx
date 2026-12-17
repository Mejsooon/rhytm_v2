import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { router, toast, akcje, restoreRow, updateField, saveCalendarSettings } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
    setSubscriptionActive: vi.fn(),
    setSubscriptionRemind: vi.fn(),
    undoSubscription: vi.fn(),
    deleteSubscription: vi.fn(),
    setTodayRenewals: vi.fn(),
    addSubscription: vi.fn(),
    updateSubscription: vi.fn(),
  },
  restoreRow: vi.fn(),
  updateField: vi.fn(),
  saveCalendarSettings: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./subscription-actions", () => akcje);
vi.mock("@/features/pages/actions", () => ({ restoreRow, updateField, importCsvRows: vi.fn() }));
vi.mock("@/features/calendar/settings-actions", () => ({ saveCalendarSettings }));

import { MonthSide } from "./month-side";
import { monthStats } from "./model";
import { SubsView } from "./subs-view";
import type { Subscription } from "./subscriptions";
import { moneyData } from "./test-data";

const undo = { rowId: "s1", at: "2026-11-17T12:00:00+00:00", values: { a: true }, remind: true, accountId: null };
beforeEach(() => {
  vi.resetAllMocks();
  for (const a of [...Object.values(akcje), restoreRow, updateField, saveCalendarSettings]) a.mockResolvedValue({ ok: true });
  akcje.setSubscriptionActive.mockResolvedValue({ ok: true, undo });
});

// Subskrypcje z makiety po poprawkach
function otworz(popraw: (s: Subscription) => Subscription = (s) => s) {
  const { subs } = moneyData();
  render(<SubsView data={moneyData("2026-11", { subs: { ...subs, subs: subs.subs.map(popraw) } })} initialView="tabela" />);
  return userEvent.setup();
}
const lista = () => screen.getByRole("region", { name: /Subskrypcje · 13/ });
const nazwy = () =>
  within(lista())
    .getAllByRole("button", { name: /^Akcje: / })
    .map((b) => b.getAttribute("aria-label")!.slice(7));
const tekst = () => lista().textContent!.replace(/\s/g, " ");
const zMenu = async (user: ReturnType<typeof userEvent.setup>, nazwa: string, pozycja: string) => {
  await user.click(screen.getByRole("button", { name: `Akcje: ${nazwa}` }));
  await user.click(screen.getByRole("menuitem", { name: pozycja }));
};
// „Cofnij” z ostatniego komunikatu
const cofnij = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());

it("w dniu odnowienia najbliższe płatności są takie same na obu ekranach", () => {
  const { subs } = moneyData();
  const data = moneyData("2026-11", {
    subs: { ...subs, subs: subs.subs.map((s) => (s.name === "Netflix" ? { ...s, anchor: "2026-11-17", next: "2026-11-17", days: 0 } : s)) },
  });
  render(<SubsView data={data} initialView="tabela" />);
  render(<MonthSide data={data} stats={monthStats(data)} />);
  const [subskrypcje, miesiac] = [/Najbliższe 30 dni/, /Najbliższe płatności/].map((name) => {
    const panel = screen.getByRole("region", { name });
    const wiersze = within(panel).getAllByRole("listitem").map((w) => w.textContent!);
    return {
      ile: wiersze.length,
      dzis: wiersze.filter((w) => w.includes("Netflix") && w.includes("dziś")).length,
      razem: /razem\s[\d\s]+,\d\d/.exec(panel.textContent!)?.[0].replace(/\s/g, " "),
    };
  });
  expect(subskrypcje).toEqual(miesiac);
  // Netflix dziś zamiast jutro, a za 30 dni jeszcze raz
  expect(miesiac).toEqual({ ile: 9, dzis: 1, razem: "razem 459,96" });
});

it("filtr rodzaju i zakładka łączą się", async () => {
  const user = otworz();
  await user.click(screen.getByRole("button", { name: "Rozrywka" }));
  expect(nazwy()).toEqual(["Netflix", "YouTube Premium", "Spotify", "Disney+"]);
  await user.click(screen.getByRole("tab", { name: /^Wstrzymane/ }));
  expect(nazwy()).toEqual(["Disney+"]);
  await user.click(screen.getByRole("tab", { name: /^W 7 dni/ }));
  await user.type(screen.getByRole("textbox", { name: "Szukaj subskrypcji" }), "you");
  expect(nazwy()).toEqual(["YouTube Premium"]);
  // Pole wyboru innego rodzaju: nic nie pasuje do obu
  await user.click(within(lista()).getAllByRole("button", { name: "Rodzaj" })[0]);
  await user.click(screen.getByRole("checkbox", { name: /Praca/ }));
  await user.click(screen.getByRole("button", { name: "Gotowe" }));
  expect(lista()).toHaveTextContent("Nic nie pasuje");
  await user.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
  expect(nazwy()).toHaveLength(13);
});

it("sortowanie po cenie, bez ceny na końcu", async () => {
  const user = otworz((s) => (s.name === "Spotify" ? { ...s, price: null } : s.name === "Netflix" ? { ...s, next: null, days: null } : s));
  // Domyślnie po dacie: bez daty na końcu
  expect(nazwy().at(-1)).toBe("Netflix");
  const cena = screen.getByRole("button", { name: /^Cena/ });
  await user.click(cena);
  expect([nazwy()[0], nazwy().at(-1)]).toEqual(["iCloud+", "Spotify"]);
  await user.click(cena);
  expect([nazwy()[0], nazwy().at(-1)]).toEqual(["Framer Mini", "Spotify"]);
});

it("jedna chmura: nie ma wniosku", async () => {
  otworz((s) => (s.name === "iCloud+" ? { ...s, active: false } : s));
  expect(screen.queryByRole("region", { name: /Wniosek/ })).toBeNull();
});

it("wniosek wstrzymuje tańszą chmurę i da się to cofnąć", async () => {
  // Roczna liczy się w przeliczeniu na miesiąc: 240 zł / rok to mniej niż 46,99 zł / mies.
  const user = otworz((s) => (s.name === "iCloud+" ? { ...s, price: 24000, cycle: "year" } : s));
  const wniosek = screen.getByRole("region", { name: /Wniosek · dwie chmury/ });
  expect(wniosek.textContent!.replace(/\s/g, " ")).toContain(
    "Dwie chmury kosztują razem 66,99 zł miesięcznie. Google One 2 TB pewnie wystarczy, iCloud+ możesz wstrzymać przed odnowieniem 15.12.",
  );
  await user.click(within(wniosek).getByRole("button", { name: "Pokaż w tabeli" }));
  expect(nazwy()).toEqual(["Google One 2 TB", "iCloud+"]);
  await user.click(within(wniosek).getByRole("button", { name: "Wstrzymaj iCloud+" }));
  expect(akcje.setSubscriptionActive).toHaveBeenCalledWith("s3", false);
  await cofnij();
  expect(akcje.undoSubscription).toHaveBeenCalledWith(undo);
});

it("suma w stopce liczy tylko aktywne z pokazanych", async () => {
  const user = otworz();
  expect(tekst()).toContain("13 z 13 · suma pokazanych 517,79 zł / mies.");
  await user.click(screen.getByRole("button", { name: "Rozrywka" }));
  expect(tekst()).toContain("4 z 13 · rodzaj Rozrywka · suma pokazanych 96,98 zł / mies.");
});

it("Wstrzymaj w oknie usuwania nie usuwa", async () => {
  const user = otworz();
  await zMenu(user, "Netflix", "Usuń");
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Wstrzymaj" }));
  expect(akcje.setSubscriptionActive).toHaveBeenCalledWith("s1", false);
  expect(akcje.deleteSubscription).not.toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("Usuń: błąd zostaje w oknie, a Cofnij przywraca wiersz", async () => {
  akcje.deleteSubscription.mockResolvedValueOnce({ ok: false, message: "Nie znaleziono subskrypcji." });
  const user = otworz();
  await zMenu(user, "Netflix", "Usuń");
  const okno = within(screen.getByRole("alertdialog"));
  await user.click(okno.getByRole("button", { name: "Usuń" }));
  expect(okno.getByRole("alert")).toHaveTextContent("Nie znaleziono subskrypcji.");
  await user.click(okno.getByRole("button", { name: "Usuń" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await cofnij();
  expect(restoreRow).toHaveBeenCalledWith("s1");
});

it("bez stanu do cofnięcia toast nie ma Cofnij", async () => {
  akcje.setSubscriptionRemind.mockResolvedValue({ ok: true });
  const user = otworz();
  await zMenu(user, "Netflix", "Nie pokazuj w kalendarzu");
  expect(akcje.setSubscriptionRemind).toHaveBeenCalledWith("s1", false);
  expect(toast).toHaveBeenCalledWith("„Netflix”: usunięto z kalendarza", undefined);
});

it("przełącznik Kalendarza zmienia się od razu, a błąd go cofa", async () => {
  let odpowiedz: (w: object) => void = () => {};
  saveCalendarSettings.mockReturnValue(new Promise((r) => (odpowiedz = r)));
  const user = otworz();
  const przelacznik = screen.getByRole("switch", { name: "Odnowienia w kalendarzu" });
  await user.click(przelacznik);
  expect(przelacznik).not.toBeChecked();
  expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: false });
  expect(updateField).not.toHaveBeenCalled();
  await act(async () => odpowiedz({ ok: false, message: "Błąd" }));
  await waitFor(() => expect(przelacznik).toBeChecked());
  expect(toast.error).toHaveBeenCalledWith("Błąd");
});

it("włączenie odnowień w kalendarzu włącza też pole ukryte dawnym menu", async () => {
  const { subs } = moneyData();
  const fields = subs.fields.map((f) => (f.type === "renewal" ? { ...f, config: { ...f.config, show_in_calendar: false } } : f));
  render(<SubsView data={moneyData("2026-11", { showRenewals: false, subs: { ...subs, fields } })} initialView="tabela" />);
  const przelacznik = screen.getByRole("switch", { name: "Odnowienia w kalendarzu" });
  updateField.mockResolvedValueOnce({ ok: false, message: "Błąd pola" });
  await userEvent.click(przelacznik);
  expect(toast.error).toHaveBeenCalledWith("Błąd pola");
  expect(saveCalendarSettings).not.toHaveBeenCalled();
  await waitFor(() => expect(przelacznik).not.toBeChecked());

  await userEvent.click(przelacznik);
  expect(updateField).toHaveBeenLastCalledWith("r", { config: { system: true, cycle_field_id: "p", active_field_id: "a", show_in_calendar: true } });
  expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: true });
});

it("Edytuj otwiera okno z tą subskrypcją, a dodana wraca na zakładkę Wszystkie", async () => {
  akcje.addSubscription.mockResolvedValue({ ok: true, id: "nowa" });
  const user = otworz();
  await zMenu(user, "Spotify", "Edytuj");
  expect(screen.getByLabelText("Nazwa")).toHaveValue("Spotify");
  await user.click(screen.getByRole("button", { name: "Anuluj" }));
  await user.click(screen.getByRole("tab", { name: /^Wstrzymane/ }));
  await user.click(screen.getByRole("button", { name: "Dodaj subskrypcję" }));
  await user.type(screen.getByLabelText("Nazwa"), "HBO");
  await user.type(screen.getByLabelText("Cena"), "30{Enter}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(nazwy()).toHaveLength(13);
});
