import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { saveActivity } = vi.hoisted(() => ({ saveActivity: vi.fn() }));
vi.mock("./activity-actions", () => ({ saveActivity }));

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { ActivityDialog } from "./activity-dialog";
import { daneSportu } from "./sport-test-data";

const dane = daneSportu();

beforeEach(() => {
  vi.clearAllMocks();
  saveActivity.mockResolvedValue({ ok: true });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const nowa = (data: string = dane.today, onClose = vi.fn()) =>
  render(<ActivityDialog item={null} date={data} start="00:00" profile={dane.profile} kinds={[]} recent={["Rower"]} onClose={onClose} />);
const sport = () => screen.getByRole("group", { name: "Sport" });

describe("nowa aktywność na telefonie (MNActivityForm)", () => {
  it("tytuł „Nowa aktywność”, kafle sportów (ostatnie pierwsze) i „Inny”", () => {
    nowa();
    expect(screen.getByRole("dialog", { name: "Nowa aktywność" })).toBeInTheDocument();
    const kafle = within(sport()).getAllByRole("button").map((b) => b.textContent);
    expect(kafle).toEqual(["TTenis", "RRower", "PPole dance", "JJoga", "PPływanie", "WWspinaczka", "Inny"]);
    expect(within(sport()).getByRole("button", { name: /Tenis/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("„Inny” otwiera listę rodzajów, wybór wraca do formularza", async () => {
    nowa();
    await userEvent.click(within(sport()).getByRole("button", { name: "Inny" }));
    expect(screen.getByRole("dialog", { name: "Wybierz rodzaj" })).toBeInTheDocument();
    expect(screen.getByText("Ostatnio")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Squash/ }));
    expect(within(sport()).getByRole("button", { name: /Squash/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("własny rodzaj: przycisk nieaktywny bez nazwy, potem zapis z tym rodzajem", async () => {
    const onClose = vi.fn();
    nowa(dane.today, onClose);
    await userEvent.click(within(sport()).getByRole("button", { name: "Inny" }));
    const dodaj = screen.getByRole("button", { name: "Dodaj własny rodzaj" });
    expect(dodaj).toBeDisabled();
    await userEvent.type(screen.getByRole("searchbox"), "xyz");
    expect(screen.getByText("Nie ma takiego rodzaju.")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Własny rodzaj" }), "Kalistenika");
    await userEvent.click(dodaj);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Kalistenika", done: true }));
  });

  it("kafle Czas i Kalorie: kcal na żywo, wysiłek z wiersza, zapis", async () => {
    nowa();
    await userEvent.type(screen.getByRole("textbox", { name: "Czas" }), "1:15");
    expect(screen.getByTestId("kcal")).toHaveTextContent("≈ 657");
    await userEvent.click(screen.getByRole("button", { name: /^Wysiłek/, expanded: false }));
    await userEvent.click(screen.getByRole("button", { name: "Wysiłek 6 z 10" }));
    expect(screen.getByRole("button", { name: /^Wysiłek/, expanded: true })).toHaveTextContent("6 / 10");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() =>
      expect(saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Tenis", durationS: 4500, difficulty: 6, done: true })),
    );
  });

  it("dzień w przyszłości zapisuje plan", async () => {
    nowa(addDays(todayIso(dane.profile.timezone), 2));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(saveActivity).toHaveBeenCalledWith(expect.objectContaining({ done: false })));
  });

  it("Rower ma kafel Dystans", async () => {
    nowa();
    expect(screen.queryByRole("textbox", { name: "Dystans (km)" })).not.toBeInTheDocument();
    await userEvent.click(within(sport()).getByRole("button", { name: /Rower/ }));
    expect(screen.getByRole("textbox", { name: "Dystans (km)" })).toBeInTheDocument();
  });

  it("edycja minionego planu: zostaje planem, dopóki nie włączysz „Zrobione”", async () => {
    const plan = { ...dane.items[1], kind: "other" as const, title: "Tenis", runKind: null, planned: true };
    const pokazPlan = () =>
      render(<ActivityDialog item={plan} date={plan.date} start="08:00" profile={dane.profile} kinds={[]} onClose={vi.fn()} />);
    const { unmount } = pokazPlan();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ done: false })));
    unmount();
    pokazPlan();
    await userEvent.click(screen.getByRole("switch", { name: "Zrobione" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ done: true })));
  });

  it("edycja: tytuł „Edytuj aktywność” i „Usuń aktywność”", async () => {
    const onDelete = vi.fn();
    const tenis = { ...dane.items[1], kind: "other" as const, title: "Tenis", runKind: null };
    render(<ActivityDialog item={tenis} date={tenis.date} start="18:00" profile={dane.profile} kinds={[]} onClose={vi.fn()} onDelete={onDelete} />);
    expect(screen.getByRole("dialog", { name: "Edytuj aktywność" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Usuń aktywność" }));
    expect(onDelete).toHaveBeenCalledWith(tenis);
  });
});
