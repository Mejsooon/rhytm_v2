import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import type { TravelData } from "./model";
import { gdansk, lizbona, tatry, travelData } from "./test-data";
import { TravelView } from "./travel-view";

const { actions, push, router } = vi.hoisted(() => {
  const push = vi.fn();
  return {
    actions: { createTrip: vi.fn(), undoCreateTrip: vi.fn(), lookupCity: vi.fn(), deleteTrip: vi.fn(), restoreTrip: vi.fn() },
    push,
    router: { push, replace: vi.fn(), refresh: vi.fn() },
  };
});
vi.mock("./actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/podroze" }));

beforeEach(() => {
  vi.clearAllMocks();
  actions.createTrip.mockResolvedValue({ ok: true, id: "nowy", undo: { id: "nowy", blocks: [] } });
  actions.undoCreateTrip.mockResolvedValue({ ok: true });
  actions.lookupCity.mockResolvedValue(null);
  actions.deleteTrip.mockResolvedValue({ ok: true });
  actions.restoreTrip.mockResolvedValue({ ok: true });
});

// Komunikaty żyją poza drzewem Reacta
afterEach(() => void toast.dismiss());

function ekran(data: TravelData = travelData()) {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(
    <>
      <TravelView data={data} />
      <Toaster />
    </>,
  );
  return user;
}
type U = ReturnType<typeof userEvent.setup>;
const usun = async (user: U, nazwa: string) => {
  await user.click(screen.getByRole("button", { name: `Więcej: ${nazwa}` }));
  await user.click(await screen.findByRole("menuitem", { name: "Usuń wyjazd" }));
};
const data = async (user: U, pole: string, miesiecy: number, dzien: RegExp) => {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${pole}`) }));
  const okno = within(await screen.findByRole("dialog", { name: "Wybierz datę" }));
  for (let i = 0; i < miesiecy; i++) await user.click(okno.getByRole("button", { name: /next|nast/i }));
  await user.click(okno.getByRole("button", { name: dzien }));
};

describe("wejście z Ctrl K (?nowy=1)", () => {
  it("otwiera okno raz i sprząta adres; kolejne wejście otwiera je znowu", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { rerender } = render(<TravelView data={travelData()} openNew />);
    expect(await screen.findByRole("dialog")).toBeVisible();
    expect(router.replace).toHaveBeenCalledWith("/podroze", { scroll: false });
    rerender(<TravelView data={travelData()} />);
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    rerender(<TravelView data={travelData()} openNew />);
    expect(await screen.findByRole("dialog")).toBeVisible();
  });
});

describe("usuwanie wyjazdu", () => {
  it("bez zapłat nie pyta, a „Cofnij” przywraca wyjazd", async () => {
    const user = ekran();
    await usun(user, "Tatry");
    expect(actions.deleteTrip).toHaveBeenCalledWith("tat", null);
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij" }));
    expect(actions.restoreTrip).toHaveBeenCalledWith("tat");
  });

  it("z zapłatami pyta, co z nimi; „Anuluj” niczego nie usuwa", async () => {
    const user = ekran();
    await usun(user, "Lizbona");
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(actions.deleteTrip).not.toHaveBeenCalled();
    await usun(user, "Lizbona");
    await user.click(screen.getByRole("button", { name: /zostaw zapłaty/ }));
    expect(actions.deleteTrip).toHaveBeenCalledWith("lis", "keep");
    expect(await screen.findByText(/zapłaty zostają w Pieniądzach/)).toBeVisible();
  });

  it("po usunięciu z klawiatury fokus przechodzi na następny wyjazd, a po ostatnim na „Nowy wyjazd”", async () => {
    actions.deleteTrip.mockImplementation(() => new Promise(() => {}));
    const user = ekran(travelData([tatry(), { ...gdansk(), payments: [], trip: { ...gdansk().trip, start: "2027-05-01", end: "2027-05-02" } }]));
    const usunKlawiatura = async (nazwa: string) => {
      screen.getByRole("button", { name: `Więcej: ${nazwa}` }).focus();
      await user.keyboard("{Enter}");
      (await screen.findByRole("menuitem", { name: "Usuń wyjazd" })).focus();
      await user.keyboard("{Enter}");
    };
    await usunKlawiatura("Tatry");
    await waitFor(() => expect(screen.getByRole("button", { name: "Więcej: Gdańsk" })).toHaveFocus());
    await usunKlawiatura("Gdańsk");
    await waitFor(() => expect(screen.getByRole("button", { name: "Nowy wyjazd" })).toHaveFocus());
  });

  it("nie pyta o zapłaty wyjazdu poza Pieniędzmi", async () => {
    const poza = lizbona();
    poza.trip.inMoney = false;
    const user = ekran(travelData([poza, tatry()]));
    await usun(user, "Lizbona");
    expect(actions.deleteTrip).toHaveBeenCalledWith("lis", null);
  });
});

describe("nowy wyjazd", () => {
  it("bez danych pokazuje błędy i nie zapisuje", async () => {
    const user = ekran(travelData([]));
    await user.click(screen.getByRole("button", { name: "Zaplanuj pierwszy wyjazd" }));
    await user.type(screen.getByLabelText("Budżet"), "0,50");
    await user.click(screen.getByRole("button", { name: "Utwórz wyjazd" }));
    expect(screen.getAllByRole("alert")).toHaveLength(3);
    expect(actions.createTrip).not.toHaveBeenCalled();
  });

  it("powrót przed wyjazdem zatrzymuje zapis", async () => {
    const user = ekran();
    await user.click(screen.getByRole("button", { name: "Nowy wyjazd" }));
    await user.type(screen.getByLabelText("Dokąd"), "Kopenhaga");
    await user.type(screen.getByLabelText("Budżet"), "2500");
    await data(user, "Data wyjazdu", 0, /\b20 listopada/);
    await data(user, "Data powrotu", 0, /\b22 listopada/);
    await data(user, "Data wyjazdu", 0, /\b25 listopada/);
    await user.click(screen.getByRole("button", { name: "Utwórz wyjazd" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Powrót nie może być wcześniej niż wyjazd.");
    expect(actions.createTrip).not.toHaveBeenCalled();
  });

  it("zapisuje także bez znalezionego miasta, z wyborem dla bloku jednorazowego, i otwiera stronę wyjazdu", async () => {
    const user = ekran();
    await user.click(screen.getByRole("button", { name: "Nowy wyjazd" }));
    await user.type(screen.getByLabelText("Dokąd"), "Kopenhaga");
    await user.tab();
    expect(await screen.findByText(/Miasta nie ma w bazie mapy/)).toBeVisible();
    await user.type(screen.getByLabelText("Budżet"), "2 500,50");
    await data(user, "Data wyjazdu", 5, /\b23 kwietnia/);
    await data(user, "Data powrotu", 0, /\b26 kwietnia/);
    await user.click(screen.getByRole("radio", { name: /Przenieś na 27\.04/ }));
    await user.click(screen.getByRole("button", { name: "Utwórz wyjazd" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/podroze/nowy"));
    expect(actions.createTrip).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Kopenhaga", start: "2027-04-23", end: "2027-04-26", budget: 250050, people: 2, keep: ["Czytanie"], oneOff: [{ id: "b-raz", action: "move" }] }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij" }));
    expect(actions.undoCreateTrip).toHaveBeenCalledWith({ id: "nowy", blocks: [] });
  });
});

describe("wybór wyjazdu", () => {
  it("klik w znacznik minionego otwiera zakładkę „Minione”", async () => {
    const user = ekran();
    await user.click(screen.getByRole("button", { name: "Wybierz wyjazd: Gdańsk, minione" }));
    expect(screen.getByRole("tab", { name: /Minione/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("link", { name: "Gdańsk" })).toHaveAttribute("href", "/podroze/gdn");
  });

  it("wyjazd bez współrzędnych jest na liście i w tabeli, ale bez znacznika", () => {
    const bez = gdansk();
    bez.trip.at = null;
    ekran(travelData([bez]));
    expect(screen.getByRole("link", { name: "Gdańsk" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Wybierz wyjazd: Gdańsk" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Wybierz wyjazd: Gdańsk, minione" })).toBeNull();
  });
});
