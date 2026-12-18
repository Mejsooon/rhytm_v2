import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  deleteItems: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./actions", () => ({ saveRun: m.saveRun }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems, undoSession: vi.fn() }));

import { RunSteps } from "./run-steps";
import { run, sportData } from "./sport-test-data";

const { profile, today } = sportData();
const items = [run("b1", "2026-11-12", { title: "Interwały" })];
const week = { from: "2026-11-16", km: 10, goal: 25 };

function renderDialog(changes: Partial<Parameters<typeof RunSteps>[0]> = {}) {
  const calls = { onClose: vi.fn(), onPlan: vi.fn() };
  render(<RunSteps date={today} start="07:30" today={today} profile={profile} items={items} week={week} avgPaceS={null} {...calls} {...changes} />);
  return calls;
}
const click = (name: string | RegExp, role = "button") => userEvent.click(screen.getByRole(role, { name }));
const fill = (field: string, text: string) => userEvent.type(screen.getByRole("textbox", { name: field }), text);
async function goToRating() {
  await fill("Dystans", "8");
  await fill("Czas", "45:52");
  await click("Dalej");
  await click("Dalej");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "nowy" });
  m.deleteItems.mockResolvedValue({ ok: true });
});

describe("Save a run in steps", () => {
  it("does not go on without a duration, and \"Zaplanuj ten bieg\" passes on the distance and kind", async () => {
    const { onPlan } = renderDialog();
    await click("Długi", "radio");
    await fill("Dystans", "12,5");
    await click("Dalej");
    expect(screen.getByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
    await click("Zaplanuj ten bieg");
    expect(onPlan).toHaveBeenCalledWith({ kind: "run", distanceText: "12,5", runKind: "long" });
    expect(m.saveRun).not.toHaveBeenCalled();
  });

  it("saving requires difficulty, sends the chosen day, and \"Cofnij\" removes the run", async () => {
    const { onClose } = renderDialog();
    await fill("Dystans", "8");
    await fill("Czas", "45:52");
    await click("Dalej");
    await click("czw. 12.11, zapisane: Interwały", "radio");
    await click("Dalej");
    await click("Zapisz bieg");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(m.saveRun).not.toHaveBeenCalled();
    await click("4", "radio");
    await click("Zapisz bieg");
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "easy", date: "2026-11-12", start: "07:30", distanceKm: 8, durationS: 2752, difficulty: 4, showInCalendar: true }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["nowy"], occurrences: [] });
  });

  it("going back to a step through a choice clears nothing", async () => {
    renderDialog();
    await goToRating();
    await click("7", "radio");
    await click("Zmień: Spokojny, 8 km · 45:52");
    expect(screen.getByRole("textbox", { name: "Czas" })).toHaveValue("45:52");
    await click("Dalej");
    await click("Dalej");
    expect(screen.getByRole("radio", { name: "7" })).toBeChecked();
  });

  it("the week after saving counts only a run from this week", async () => {
    renderDialog();
    await goToRating();
    expect(screen.getByText("18 z 25 km")).toBeInTheDocument();
    await click("Zmień: wt. 17.11, 07:30");
    await click(/^sob\. 14\.11/, "radio");
    await click("Dalej");
    expect(screen.queryByText(/Ten tydzień po zapisie/)).toBeNull();
  });

  it("while saving Escape does not close the dialog, and a server error stays visible", async () => {
    let finish: (r: unknown) => void = () => {};
    m.saveRun.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { onClose } = renderDialog();
    await goToRating();
    await click("5", "radio");
    await click("Zapisz bieg");
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => finish({ ok: false, message: "Brak sieci." }));
    expect(screen.getByRole("alert")).toHaveTextContent("Brak sieci.");
  });
});
