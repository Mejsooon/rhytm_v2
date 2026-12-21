import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const changes = vi.hoisted(() => ({ applyPlan: vi.fn(), declineChange: vi.fn(), undoChange: vi.fn() }));
vi.mock("./changes/change-actions", () => ({ applyChange: vi.fn(), applyFill: vi.fn(), applyMenu: vi.fn(), chooseChange: vi.fn(), redoChange: vi.fn(), refreshChange: vi.fn(), ...changes }));

import { ChangeCard } from "./change-card";
import type { ChangeView } from "./changes/change-store";
import type { PlanCard } from "./changes/plan";
import type { AssistantChat } from "./use-assistant-chat";

const slot = (date: string, startMin: number, durationMin = 90) => ({ date, startMin, durationMin });
const WEEK: PlanCard = {
  kind: "week",
  days: ["2026-11-23", "2026-11-24", "2026-11-25"],
  fixed: [360, 60, 0],
  items: [
    { name: "Nauka", detail: "rano kończysz najwięcej", slots: [slot("2026-11-23", 630), slot("2026-11-24", 900)] },
    { name: "Kod", detail: "", slots: [slot("2026-11-24", 540, 120)] },
  ],
};
const TRAINING: PlanCard = {
  kind: "training", sport: "run", unit: "km", from: "2026-11-23", fixed: [4, 0, 0, 0],
  items: [["2026-11-24", "2026-11-25"], ["2026-12-01", "2026-12-02"], ["2026-12-08", "2026-12-09"], ["2026-12-15", "2026-12-16"]].map(([date, other], i) => ({ name: "Bieg spokojny", detail: "", week: i + 1, load: 8 + i, slots: [slot(date, 960), slot(other, 870)] })),
};
const planChange = (card: PlanCard, o: Partial<ChangeView> = {}): ChangeView => ({
  id: "c1", kind: "proposal", state: "open", text: "", note: null, chosen: null, messageId: "a", createdAt: "2026-11-17T15:20:00Z", appliedAt: null, canUndo: false, isExpired: false,
  card: { type: "change", modules: ["calendar"], title: "Plan dodany", openTitle: "Plan", rows: [], link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } },
  plan: { card, picks: null }, ...o,
});
const say = vi.fn();

function Host({ first, isOld }: { first: ChangeView; isOld?: boolean }) {
  const [change, setChange] = useState(first);
  const chat = { putChanges: setChange, reloadChanges: async () => {}, say } as unknown as AssistantChat;
  return <ChangeCard change={change} above="" chat={chat} clock={{ timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" }} isOld={isOld} />;
}
const open = (change: ChangeView) => render(<Host first={change} />);
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const tick = (name: string) => userEvent.click(screen.getByRole("checkbox", { name }));

beforeEach(() => vi.resetAllMocks());

describe("a made week", () => {
  it("a swap moves the block to its other day with its hours, keeps the focus, and is saved with what was unticked", async () => {
    open(planChange(WEEK));
    const box = screen.getByRole("group", { name: "Tydzień 23–25.11" });
    expect(within(screen.getByRole("list", { name: "pon. 23.11" })).getByText("10:30–12:00")).toBeInTheDocument();
    expect(box).toHaveTextContent("7,5 h");
    expect(box).toHaveTextContent("Razem 3,5 h nowych bloków.");
    // No second time, so nothing to swap to
    expect(screen.getByRole("button", { name: "Zamień: Kod" })).toBeDisabled();

    await click("Zamień: Nauka");
    expect(within(screen.getByRole("list", { name: "wt. 24.11" })).getByText("15:00–16:30")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "pon. 23.11" })).toBeNull();
    expect(box).toHaveTextContent("4,5 h");
    expect(screen.getByRole("button", { name: "Zamień: Nauka" })).toHaveFocus();
    expect(say).toHaveBeenCalledWith("Zamienione: Nauka, wt. 24.11, 15:00–16:30");

    await tick("Pomiń: Kod");
    expect(box).toHaveTextContent("Razem 1,5 h nowych bloków.");
    expect(changes.applyPlan).not.toHaveBeenCalled();
    const picks = { off: [1], swaps: { "0": 1 } };
    changes.applyPlan.mockResolvedValue({ ok: true, change: planChange(WEEK, { state: "applied", canUndo: true, plan: { card: WEEK, picks } }) });
    await click("Dodaj wybrane (1)");
    expect(changes.applyPlan).toHaveBeenCalledExactlyOnceWith("c1", picks);
    expect(box).toHaveTextContent("dodane: 1 blok");
    expect(screen.getByRole("link", { name: "Pokaż w Kalendarzu" })).toHaveAttribute("href", "/kalendarz");
    expect(screen.getByRole("checkbox", { name: "Dodaj: Kod" })).toBeDisabled();
  });

  it("is undone as a whole and comes back as a draft", async () => {
    open(planChange(WEEK, { state: "applied", canUndo: true, plan: { card: WEEK, picks: { off: [1], swaps: {} } } }));
    changes.undoChange.mockResolvedValue({ ok: true, change: planChange(WEEK, { state: "undone", plan: { card: WEEK, picks: { off: [1], swaps: {} } } }) });
    await click("Cofnij wszystko");
    expect(screen.getByRole("group")).toHaveTextContent("cofnięte");
    await click("Wróć do szkicu");
    expect(screen.getByRole("group")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Dodaj wybrane (1)" })).toBeEnabled();
    await click("Nie teraz");
    expect(screen.getByRole("group")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Wróć do szkicu" })).toBeEnabled();
    expect(changes.declineChange).not.toHaveBeenCalled();
  });

  it("an older draft that was opened again stays open when the save fails, and closes when it is saved", async () => {
    render(<Host first={planChange(WEEK)} isOld />);
    await click("Wróć do szkicu");
    changes.applyPlan.mockResolvedValue({ ok: false, message: "W tym czasie jest już „Nogi”.", change: planChange(WEEK) });
    await click("Dodaj wybrane (2)");
    expect(screen.getByRole("alert")).toHaveTextContent("W tym czasie jest już „Nogi”.");
    expect(screen.getByRole("button", { name: "Zamień: Nauka" })).toBeEnabled();

    const picks = { off: [], swaps: {} };
    changes.applyPlan.mockResolvedValue({ ok: true, change: planChange(WEEK, { state: "applied", canUndo: true, plan: { card: WEEK, picks } }) });
    await click("Dodaj wybrane (2)");
    changes.undoChange.mockResolvedValue({ ok: true, change: planChange(WEEK, { state: "undone", plan: { card: WEEK, picks } }) });
    await click("Cofnij wszystko");
    expect(screen.getByRole("button", { name: "Wróć do szkicu" })).toBeEnabled();
  });

  it("put aside says that nothing was added, and without any block cannot be saved", async () => {
    open(planChange(WEEK));
    await tick("Pomiń: Nauka");
    await tick("Pomiń: Kod");
    expect(screen.getByRole("button", { name: "Dodaj wybrane (0)" })).toBeDisabled();
    changes.declineChange.mockResolvedValue({ ok: true, change: planChange(WEEK, { state: "declined" }) });
    await click("Nie teraz");
    expect(screen.getByRole("group")).toHaveTextContent("nic nie dodane");
  });
});

describe("made training", () => {
  it("shows the workouts of the pressed week, and the button counts all four", async () => {
    open(planChange(TRAINING));
    expect(screen.getByRole("group", { name: "Bieganie 23.11–20.12" })).toHaveTextContent("Kilometry w tygodniu");
    expect(screen.getByRole("button", { name: /^Tydzień 1/, pressed: true })).toHaveTextContent("12 km");
    expect(within(screen.getByRole("list", { name: "23–29.11" })).getByText("wt. 16:00")).toBeInTheDocument();

    await click(/^Tydzień 2/);
    expect(screen.getByRole("list", { name: "30.11–6.12" })).toHaveTextContent("Bieg spokojny 9 km");
    expect(screen.queryByText("Bieg spokojny 8 km")).toBeNull();
    await tick("Pomiń: Bieg spokojny 9 km");
    expect(screen.getByRole("button", { name: /^Tydzień 2/ })).toHaveTextContent("0 km");
    await click(/^Tydzień 1/);
    await click("Zamień: Bieg spokojny 8 km");
    expect(screen.getByText("śr. 14:30")).toBeInTheDocument();
    changes.applyPlan.mockResolvedValue({ ok: false, message: "W tym czasie jest już „Nogi”.", change: planChange(TRAINING) });
    await click("Dodaj wybrane (3)");
    expect(changes.applyPlan).toHaveBeenCalledExactlyOnceWith("c1", { off: [1], swaps: { "0": 1 } });
    expect(screen.getByRole("alert")).toHaveTextContent("W tym czasie jest już „Nogi”.");
  });

  it("the gym is told in kilograms, or in sets without weights", () => {
    const gym = { ...TRAINING, sport: "gym" as const, fixed: [0, 0, 0, 0], items: TRAINING.items.map((i) => ({ ...i, name: "Push", load: 3120 })) };
    const { unmount } = open(planChange({ ...gym, unit: "kg" }));
    expect(screen.getByRole("group", { name: "Siłownia 23.11–20.12" })).toHaveTextContent("Kilogramy w tygodniu");
    expect(screen.getByRole("button", { name: /^Tydzień 1/ })).toHaveTextContent("3 120 kg");
    expect(screen.getByRole("checkbox", { name: "Pomiń: Push" })).toBeChecked();
    unmount();
    open(planChange({ ...gym, unit: "sets", items: gym.items.map((i) => ({ ...i, load: 12 })) }));
    expect(screen.getByRole("group")).toHaveTextContent("Serie w tygodniu");
    expect(screen.getByRole("button", { name: /^Tydzień 1/ })).toHaveTextContent("12 serii");
  });
});
