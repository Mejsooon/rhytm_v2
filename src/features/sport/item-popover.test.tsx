import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Popover } from "@/components/ui/popover";
import { ItemPopover } from "./item-popover";
import type { SportItem } from "./model";
import { sportData, SESSION_PUSH, TEMPLATE_PUSH } from "./sport-test-data";

const PLAN = `t:${TEMPLATE_PUSH}:2026-11-19`;
const RUN_TODAY = "s:a1000000-0000-4000-8000-000000000017";

// Tuesday 17.11, 16:20: the 16:00 run is live
function openPopover(key: string, changes: Partial<SportItem> = {}) {
  const data = sportData();
  const item = { ...data.items.find((i) => i.key === key)!, ...changes };
  const actions = {
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    onResult: vi.fn(),
    onReschedule: vi.fn(),
    onSkip: vi.fn(),
    onMissed: vi.fn(),
    onMove: vi.fn(),
    onRestore: vi.fn(),
  };
  const onClose = vi.fn();
  const { unmount } = render(
    <Popover open>
      <ItemPopover item={item} data={data} clock={{ today: data.today, nowMin: 16 * 60 + 20 }} record={false} busy={false} onClose={onClose} {...actions} />
    </Popover>,
  );
  const dialog = screen.getByRole("dialog", { name: item.title });
  return { item, unmount, onClose, ...actions, click: (name: string) => userEvent.click(within(dialog).getByRole("button", { name })), dialog };
}

describe("workout popover", () => {
  it("a missed one with a future date has \"Przywróć do planu\", with a past date \"Przenieś na inny dzień\"", async () => {
    const skipped = { sessionId: "p1", skippedAt: "2026-11-17T10:00:00Z" };
    const upcoming = openPopover(PLAN, skipped);
    expect(within(upcoming.dialog).queryByRole("button", { name: "Przenieś na inny dzień" })).toBeNull();
    await upcoming.click("Przywróć do planu");
    expect(upcoming.onRestore).toHaveBeenCalledWith(upcoming.item);
    upcoming.unmount();

    const past = openPopover(PLAN, { ...skipped, date: "2026-11-05" });
    expect(within(past.dialog).queryByRole("button", { name: "Przywróć do planu" })).toBeNull();
    await past.click("Przenieś na inny dzień");
    expect(past.onMove).toHaveBeenCalledWith(past.item);
  });

  it("a past template day without a log can only be moved or logged", () => {
    const { dialog } = openPopover(PLAN, { date: "2026-11-05" });
    expect(within(dialog).queryByRole("button", { name: "Przywróć do planu" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Przenieś na inny dzień" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Zapisz wynik" })).toBeInTheDocument();
  });

  it("live: completed, result or missed", async () => {
    const d = openPopover(RUN_TODAY);
    await d.click("Oznacz jako zrobiony");
    expect(d.onResult).toHaveBeenLastCalledWith(d.item, "done");
    await d.click("Zapisz wynik");
    expect(d.onResult).toHaveBeenLastCalledWith(d.item, "save");
    await d.click("Niezrobione");
    expect(d.onMissed).toHaveBeenCalledWith(d.item);
    expect(d.onClose).toHaveBeenCalledTimes(3);
  });

  it("planned: start, schedule and skip", async () => {
    const d = openPopover(PLAN);
    await d.click("Zacznij trening");
    expect(d.onResult).toHaveBeenCalledWith(d.item, "save");
    await d.click("Edytuj");
    expect(d.onReschedule).toHaveBeenCalledWith(d.item);
    await d.click("Pomiń");
    expect(d.onSkip).toHaveBeenCalledWith(d.item);
  });

  it("completed: gym leads to the summary, \"Usuń\" deletes", async () => {
    const d = openPopover(`s:${SESSION_PUSH}`);
    expect(within(d.dialog).getByRole("link", { name: "Podsumowanie" })).toHaveAttribute("href", `/sport/trening/${SESSION_PUSH}`);
    await d.click("Usuń");
    expect(d.onDelete).toHaveBeenCalledWith([d.item]);
  });

  it("kcal: a template plan from its exercises, a completed one from its result, asks for a duration when it is missing", () => {
    const kcal = (key: string, changes?: Partial<SportItem>) => {
      const d = openPopover(key, changes);
      const text = within(d.dialog).getByText("Kcal").nextSibling?.textContent;
      d.unmount();
      return text;
    };
    // 5 + 4 × 2.75 + 3 × 2.25 = 23 min, not the 90 min of the block
    expect(kcal(PLAN)).toBe("plan ≈ 110");
    expect(kcal(RUN_TODAY)).toBe("—");
    expect(kcal(RUN_TODAY, { date: "2026-11-18" })).toBe("plan ≈ 720");
    expect(kcal(`s:${SESSION_PUSH}`, { kcal: 370 })).toBe("≈ 370");
    expect(kcal(`s:${SESSION_PUSH}`)).toBe("uzupełnij czas");
    expect(kcal(`s:${SESSION_PUSH}`, { endLocal: "2026-11-12T17:30:00" })).toBe("≈ 540");
  });
});
