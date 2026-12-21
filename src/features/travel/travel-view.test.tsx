import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import type { TravelData } from "./model";
import { gdansk, lisbon, tatras, travelData } from "./test-data";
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

// Toasts live outside the React tree
afterEach(() => void toast.dismiss());

function renderView(data: TravelData = travelData()) {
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
const remove = async (user: U, name: string) => {
  await user.click(screen.getByRole("button", { name: `Więcej: ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: "Usuń wyjazd" }));
};
const pickDate = async (user: U, field: string, months: number, day: RegExp) => {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${field}`) }));
  const dialog = within(await screen.findByRole("dialog", { name: "Wybierz datę" }));
  for (let i = 0; i < months; i++) await user.click(dialog.getByRole("button", { name: /next|nast/i }));
  await user.click(dialog.getByRole("button", { name: day }));
};

const fillFirstStep = async (user: U) => {
  await user.type(screen.getByLabelText("Dokąd"), "Kopenhaga");
  await pickDate(user, "Data wyjazdu", 5, /\b23 kwietnia/);
  await pickDate(user, "Data powrotu", 0, /\b26 kwietnia/);
  await user.click(screen.getByRole("button", { name: "Dalej" }));
};

describe("entry from Ctrl K (`?nowy=1`)", () => {
  it("opens the dialog once and cleans the address; the next entry opens it again", async () => {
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

describe("deleting a trip", () => {
  it("without payments it does not ask, and undo restores the trip", async () => {
    const user = renderView();
    await remove(user, "Tatry");
    expect(actions.deleteTrip).toHaveBeenCalledWith("tat", null);
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij" }));
    expect(actions.restoreTrip).toHaveBeenCalledWith("tat");
  });

  it("with payments it asks what to do with them; cancel deletes nothing", async () => {
    const user = renderView();
    await remove(user, "Lizbona");
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(actions.deleteTrip).not.toHaveBeenCalled();
    await remove(user, "Lizbona");
    await user.click(screen.getByRole("button", { name: /zostaw zapłaty/ }));
    expect(actions.deleteTrip).toHaveBeenCalledWith("lis", "keep");
    expect(await screen.findByText(/zapłaty zostają w Pieniądzach/)).toBeVisible();
  });

  it("after deleting by keyboard the focus moves to the next trip, and after the last one to the new trip button", async () => {
    actions.deleteTrip.mockImplementation(() => new Promise(() => {}));
    const user = renderView(travelData([tatras(), { ...gdansk(), payments: [], trip: { ...gdansk().trip, start: "2027-05-01", end: "2027-05-02" } }]));
    const removeByKeyboard = async (name: string) => {
      screen.getByRole("button", { name: `Więcej: ${name}` }).focus();
      await user.keyboard("{Enter}");
      (await screen.findByRole("menuitem", { name: "Usuń wyjazd" })).focus();
      await user.keyboard("{Enter}");
    };
    await removeByKeyboard("Tatry");
    await waitFor(() => expect(screen.getByRole("button", { name: "Więcej: Gdańsk" })).toHaveFocus());
    await removeByKeyboard("Gdańsk");
    await waitFor(() => expect(screen.getByRole("button", { name: "Nowy wyjazd" })).toHaveFocus());
  });

  it("does not ask about payments of a trip outside money", async () => {
    const outsideMoney = lisbon();
    outsideMoney.trip.inMoney = false;
    const user = renderView(travelData([outsideMoney, tatras()]));
    await remove(user, "Lizbona");
    expect(actions.deleteTrip).toHaveBeenCalledWith("lis", null);
  });
});

// Long tests: the date picker is clicked month by month, which is slow on a loaded computer
describe("new trip", { timeout: 15_000 }, () => {
  it("each step checks its own fields before the next one", async () => {
    const user = renderView(travelData([]));
    await user.click(screen.getByRole("button", { name: "Zaplanuj pierwszy wyjazd" }));
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    await fillFirstStep(user);
    await user.type(screen.getByLabelText("Budżet"), "0,50");
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Ile osób i za ile?" })).toBeVisible();
    expect(actions.createTrip).not.toHaveBeenCalled();
  });

  it("a return before the departure stops the first step", async () => {
    const user = renderView();
    await user.click(screen.getByRole("button", { name: "Nowy wyjazd" }));
    await user.type(screen.getByLabelText("Dokąd"), "Kopenhaga");
    await pickDate(user, "Data wyjazdu", 0, /\b20 listopada/);
    await pickDate(user, "Data powrotu", 0, /\b22 listopada/);
    await pickDate(user, "Data wyjazdu", 0, /\b25 listopada/);
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Powrót nie może być wcześniej niż wyjazd.");
    expect(screen.getByRole("dialog", { name: "Dokąd i kiedy?" })).toBeVisible();
  });

  it("saves also without a found city, with a choice for a one-off block, and opens the trip page", async () => {
    const user = renderView();
    await user.click(screen.getByRole("button", { name: "Nowy wyjazd" }));
    await fillFirstStep(user);
    await user.type(screen.getByLabelText("Budżet"), "2 500,50{Enter}");
    expect(await screen.findByText(/Miasta nie ma w bazie mapy/)).toBeVisible();
    await user.click(screen.getByRole("radio", { name: /Przenieś na 27\.04/ }));
    await user.click(screen.getByRole("button", { name: "Utwórz wyjazd" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/podroze/nowy"));
    expect(actions.createTrip).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Kopenhaga", start: "2027-04-23", end: "2027-04-26", budget: 250050, people: 2, inCalendar: true, inMoney: true, keep: ["Czytanie"], oneOff: [{ id: "b-raz", action: "move" }] }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij" }));
    expect(actions.undoCreateTrip).toHaveBeenCalledWith({ id: "nowy", blocks: [] });
  });
});

describe("choosing a trip", () => {
  it("a click on the marker of a past trip opens the past tab", async () => {
    const user = renderView();
    await user.click(screen.getByRole("button", { name: "Wybierz wyjazd: Gdańsk, minione" }));
    expect(screen.getByRole("tab", { name: /Minione/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("link", { name: "Gdańsk" })).toHaveAttribute("href", "/podroze/gdn");
  });

  it("a trip without coordinates is on the months and in the table, but has no marker", () => {
    const unplaced = gdansk();
    unplaced.trip.at = null;
    renderView(travelData([unplaced]));
    expect(screen.getByRole("link", { name: "Gdańsk" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Wybierz wyjazd: Gdańsk, 10–12.10.2026" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Wybierz wyjazd: Gdańsk, minione" })).toBeNull();
  });
});
