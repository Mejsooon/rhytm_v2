import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
  markMissed: vi.fn(),
  moveSession: vi.fn(),
  duplicateSession: vi.fn(),
  restoreToPlan: vi.fn(),
  extendRun: vi.fn(),
  undoSession: vi.fn(),
  openGymLog: vi.fn(),
  cancelGymLog: vi.fn(),
  deleteItems: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, replace: m.replace, refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./session-actions", () => ({
  markMissed: m.markMissed,
  moveSession: m.moveSession,
  duplicateSession: m.duplicateSession,
  restoreToPlan: m.restoreToPlan,
  extendRun: m.extendRun,
  undoSession: m.undoSession,
  deleteItems: m.deleteItems,
}));
vi.mock("./gym-actions", () => ({ openGymLog: m.openGymLog, cancelGymLog: m.cancelGymLog }));
vi.mock("./actions", () => ({
  planGymSession: vi.fn(),
  saveRun: vi.fn(),
}));
vi.mock("./activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({
  loadMoveBusy: vi.fn().mockResolvedValue({ ok: false }),
  loadSlotBusy: vi.fn().mockResolvedValue({ ok: true, busy: [] }),
}));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import { askSport } from "./link-request";
import type { SportData } from "./load-sport";
import type { SportItem } from "./model";
import { run, sportData, SESSION_PUSH, TEMPLATE_PUSH } from "./sport-test-data";
import { SportView } from "./sport-view";

const RUN_TODAY = "a1000000-0000-4000-8000-000000000017";
const LONG_RUN = "a1000000-0000-4000-8000-000000000021";
const BEFORE = { startLocal: "2026-11-17T16:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null };

// Tuesday 16:20: a 10 km run is live, Push from a template on Thursday, a long run of 14 km on Saturday (1 short of the
// 25 km goal)
function weekData(changes: Partial<SportData> = {}): SportData {
  const data = sportData({ nowMin: 16 * 60 + 20, ...changes });
  data.profile.weeklyWorkoutsGoal = 3;
  if (!changes.items)
    data.items = [
      ...data.items,
      run(LONG_RUN, "2026-11-21", { title: "Długi bieg", runKind: "long", startMin: 540, durationMin: 80, planned: true, distanceKm: 14 }),
    ];
  return data;
}
const renderView = (data = weekData(), props: Partial<Parameters<typeof SportView>[0]> = {}) =>
  render(<SportView data={data} selectedKey={null} newGym={null} {...props} />);

const card = () => screen.getByRole("region", { name: /Cel tygodnia|Tydzień/ });
// A block under a button beside the title
const panel = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
  return screen.getByRole("dialog", { name });
};
const tile = (name: RegExp) => within(card()).getByRole("button", { name });
const undo = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const lastToast = () => m.toast.mock.calls.at(-1)?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  const ok = { ok: true, id: "s1", before: BEFORE };
  for (const action of [m.markMissed, m.moveSession, m.restoreToPlan, m.extendRun]) action.mockResolvedValue(ok);
  m.duplicateSession.mockResolvedValue({ ok: true, id: "s2", before: null });
  for (const action of [m.undoSession, m.cancelGymLog, m.deleteItems]) action.mockResolvedValue({ ok: true });
  m.openGymLog.mockResolvedValue({ ok: true, id: "wpis" });
});
afterEach(() => vi.useRealTimers());

describe("missed workout", () => {
  it("a click on a live workout shows a choice; \"Niezrobione\" leads to \"Wybierz termin\" with the first free day", async () => {
    renderView();
    await userEvent.click(tile(/^Spokojny, wt\. 17\.11/));
    const popover = screen.getByRole("dialog", { name: "Spokojny" });
    expect(within(popover).getByRole("button", { name: "Oznacz jako zrobiony" })).toBeInTheDocument();
    await userEvent.click(within(popover).getByRole("button", { name: "Niezrobione" }));
    const dialog = screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Wybierz termin" }));
    const picker = screen.getByRole("dialog", { name: "Przenieś „Spokojny”" });
    expect(await within(picker).findByRole("button", { name: "Przenieś na śr. 18.11, 16:00" })).toBeInTheDocument();
    expect(m.markMissed).not.toHaveBeenCalled();
  });

  it("the live workout: \"Niezrobiony\" opens the same dialog, and \"Pomiń\" at the next one saves with \"Cofnij\"", async () => {
    renderView();
    await userEvent.click(screen.getByRole("button", { name: "Niezrobiony" }));
    expect(screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(await panel("Nadchodzące")).getByRole("button", { name: /^Pomiń: Push/ }));
    await waitFor(() => expect(m.markMissed).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, null));
    expect(lastToast()).toMatch(/^Pominięto „Push”/);
  });

  it("leaving it with a reason saves the reason, and \"Cofnij\" restores the workout", async () => {
    renderView();
    await userEvent.click(tile(/^Spokojny, wt\. 17\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const dialog = screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" });
    await userEvent.click(within(dialog).getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    await userEvent.click(within(dialog).getByRole("radio", { name: "Zmęczenie" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(m.markMissed).toHaveBeenCalledWith({ sessionId: RUN_TODAY }, "tired");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(lastToast()).toBe("„Spokojny” niezrobiony · zmęczenie"));
    m.refresh.mockClear();
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s1", BEFORE);
    expect(m.refresh).toHaveBeenCalled();
  });

  it("a move and \"Cofnij\" restore the schedule", async () => {
    renderView();
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
    const dialog = within(screen.getByRole("dialog", { name: "Przenieś „Push”" }));
    // In place there is nothing to save
    expect(dialog.getByRole("button", { name: "Przenieś" })).toBeDisabled();
    dialog.getByRole("button", { name: /^Push, czw\. 19\.11/ }).focus();
    await userEvent.keyboard("{ArrowLeft}{ArrowDown}");
    await userEvent.click(dialog.getByRole("button", { name: "Przenieś na śr. 18.11, 15:15" }));
    expect(m.moveSession).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, "2026-11-18", "15:15");
    await waitFor(() => expect(lastToast()).toBe("„Push” przeniesiony na śr. 18.11, 15:15"));
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s1", BEFORE);
  });

  it("\"Duplikuj\" plans a copy on the nearest free day, and \"Cofnij\" removes it", async () => {
    renderView();
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Duplikuj" }));
    const dialog = within(screen.getByRole("dialog", { name: "Duplikuj „Push”" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Duplikuj na pt. 20.11, 15:00" }));
    expect(m.duplicateSession).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, "2026-11-20", "15:00");
    await waitFor(() => expect(lastToast()).toBe("Skopiowano „Push” na pt. 20.11, 15:00"));
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s2", null);
  });

  it("\"Pomiń\" at a plan works at once and has \"Cofnij\"", async () => {
    let finish: (r: unknown) => void = () => {};
    m.markMissed.mockReturnValue(new Promise((r) => (finish = r)));
    renderView();
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    // The tile changes its state before the server responds
    expect(tile(/^Push, czw\. 19\.11, niezrobiony/)).toBeInTheDocument();
    expect(m.markMissed).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, null);
    await act(async () => finish({ ok: true, id: "s9", before: null }));
    await waitFor(() => expect(lastToast()).toBe("Pominięto „Push” · czw. 19.11"));
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s9", null);
  });

  it("a save error shows a message and restores the workout", async () => {
    m.markMissed.mockResolvedValue({ ok: false, message: "Masz niedokończony wpis tego treningu." });
    renderView();
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Masz niedokończony wpis tego treningu."));
    await waitFor(() => expect(tile(/^Push, czw\. 19\.11, w planie/)).toBeInTheDocument());
  });

  it("while saving, another change is blocked", async () => {
    m.markMissed.mockReturnValue(new Promise(() => {}));
    renderView();
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    await userEvent.click(tile(/^Długi bieg, sob\. 21\.11/));
    expect(screen.getByRole("button", { name: "Pomiń" })).toBeDisabled();
  });

  it("a past template day without a log asks about a move or a result and creates no log on its own", async () => {
    const data = weekData();
    const push = data.items.find((i) => i.sessionId === null)!;
    data.items = [...data.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-16`, date: "2026-11-16" }];
    renderView(data);
    await userEvent.click(tile(/^Push, pon\. 16\.11, niezrobiony/));
    expect(screen.getByRole("button", { name: "Przenieś" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-16", start: "15:00", templateId: TEMPLATE_PUSH, occurrenceDate: "2026-11-16" });
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/wpis"));
  });
});

describe("focus after the missed dialog", () => {
  async function openDialog() {
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
  }

  it("\"Anuluj\" gives focus back to the tile", async () => {
    renderView();
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    await waitFor(() => expect(tile(/^Push, czw\. 19\.11/)).toHaveFocus());
  });

  it("after a save that replaces the tile, the week card gets focus", async () => {
    renderView();
    await openDialog();
    screen.getByRole("button", { name: /^Push, czw\. 19\.11 .*Strzałki/ }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(screen.getByRole("button", { name: /^Przenieś na śr/ }));
    await waitFor(() => expect(card()).toHaveFocus());
  });
});

describe("workout missed through \"Pomiń\"", () => {
  const skippedData = (): SportData => {
    const data = weekData();
    const push = data.items.find((i) => i.sessionId === null)!;
    data.items = data.items.map((i) => (i === push ? { ...i, key: "s:p1", sessionId: "p1", templateDate: "2026-11-18", skippedAt: "2026-11-17T10:00:00Z", skipReason: "tired" as const } : i));
    return data;
  };

  it("\"Przywróć do planu\" restores the schedule and has \"Cofnij\"", async () => {
    renderView(skippedData());
    await userEvent.click(tile(/^Push, czw\. 19\.11, niezrobiony/));
    await userEvent.click(screen.getByRole("button", { name: "Przywróć do planu" }));
    expect(m.restoreToPlan).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(lastToast()).toBe("Przywrócono „Push”"));
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s1", BEFORE);
  });

  it("\"Zapisz wynik\" at a missed one opens its log and does not clear the skip", async () => {
    renderView(skippedData());
    await userEvent.click(tile(/^Push, czw\. 19\.11, niezrobiony/));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zapisz wynik" }));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/wpis"));
    expect(m.openGymLog).toHaveBeenCalledWith(expect.objectContaining({ templateId: TEMPLATE_PUSH, occurrenceDate: "2026-11-18" }));
    expect(m.restoreToPlan).not.toHaveBeenCalled();
  });
});

describe("week goal", () => {
  it("\"Wydłuż do 15 km\" saves the run and shows that the plan covers the goal", async () => {
    const data = weekData();
    const { rerender } = renderView(data);
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    expect(m.extendRun).toHaveBeenCalledWith(LONG_RUN, 15);
    await waitFor(() => expect(lastToast()).toBe("„Długi bieg” wydłużony do 15 km · plan pokrywa cel"));
    rerender(
      <SportView
        data={{ ...data, items: data.items.map((i) => (i.sessionId === LONG_RUN ? { ...i, distanceKm: 15 } : i)) }}
        selectedKey={null}
        newGym={null}
      />,
    );
    expect(screen.getByText("Plan na resztę tygodnia pokrywa cel.")).toBeInTheDocument();
    await undo();
    expect(m.undoSession).toHaveBeenCalledWith("s1", BEFORE);
  });
});

describe("unfinished log", () => {
  const draft = { id: "szkic", title: "Push", date: "2026-11-17" };

  it("an unfinished log has \"Dokończ\" and \"Odrzuć\"", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderView(weekData({ draft }));
    expect(screen.getByRole("link", { name: "Dokończ" })).toHaveAttribute("href", "/sport/trening/szkic");
    const discard = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole("button", { name: "Odrzuć" }));
    await discard();
    expect(screen.queryByRole("link", { name: "Dokończ" })).toBeNull();
    await undo();
    expect(screen.getByRole("link", { name: "Dokończ" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.cancelGymLog).not.toHaveBeenCalled();
    await discard();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.cancelGymLog).toHaveBeenCalledWith("szkic");
  });

  async function discardAndLog() {
    renderView(weekData({ draft }));
    await userEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Push" }));
  }

  it("\"Odrzuć\", then a new log: cancelGymLog finishes before openGymLog", async () => {
    let finish: (r: unknown) => void = () => {};
    m.cancelGymLog.mockReturnValue(new Promise((r) => (finish = r)));
    await discardAndLog();
    expect(m.cancelGymLog).toHaveBeenCalledTimes(1);
    expect(m.openGymLog).not.toHaveBeenCalled();
    await act(async () => finish({ ok: true }));
    expect(m.openGymLog).toHaveBeenCalledTimes(1);
  });

  it("a failed discard does not open a log", async () => {
    m.cancelGymLog.mockResolvedValue({ ok: false, message: "Błąd" });
    await discardAndLog();
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Błąd"));
    expect(m.openGymLog).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Dokończ" })).toBeInTheDocument();
  });

  it("\"Odrzuć\", then \"Pomiń\": the discard finishes before the workout changes", async () => {
    let finish: (r: unknown) => void = () => {};
    m.cancelGymLog.mockReturnValue(new Promise((r) => (finish = r)));
    renderView(weekData({ draft }));
    await userEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    await userEvent.click(tile(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(m.markMissed).not.toHaveBeenCalled();
    await act(async () => finish({ ok: true }));
    expect(m.markMissed).toHaveBeenCalledTimes(1);
  });
});

describe("address parameters", () => {
  it("`?usun=` hides the workout, clears the address and deletes only after the time for \"Cofnij\"", async () => {
    vi.useFakeTimers();
    askSport(`usun:t:${TEMPLATE_PUSH}:2026-11-19`);
    renderView(weekData(), { deleteKey: `t:${TEMPLATE_PUSH}:2026-11-19` });
    const push = () => within(card()).queryByRole("button", { name: /^Push, czw\. 19\.11/ });
    expect(push()).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    expect(m.deleteItems).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: [], occurrences: [{ templateId: TEMPLATE_PUSH, date: "2026-11-19" }] });
  });

  it("`?usun=` and \"Cofnij\" keep the workout", async () => {
    vi.useFakeTimers();
    const data = weekData();
    askSport(`usun:s:${RUN_TODAY}`);
    const { rerender } = renderView(data, { deleteKey: `s:${RUN_TODAY}` });
    await act(() => vi.advanceTimersByTimeAsync(10));
    rerender(<SportView data={data} selectedKey={null} newGym={null} />);
    await undo();
    expect(tile(/^Spokojny, wt\. 17\.11/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
  });

  it("`?nowy=silownia` opens the log once and goes to it", async () => {
    const data = weekData();
    const newGym = { date: "2026-11-17", start: "15:30" };
    askSport("silownia");
    const { rerender } = renderView(data, { newGym });
    rerender(<SportView data={data} selectedKey={null} newGym={{ ...newGym }} />);
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/sport/trening/wpis"));
    expect(m.openGymLog).toHaveBeenCalledTimes(1);
    expect(m.openGymLog).toHaveBeenCalledWith(newGym);
  });

  it("the same addresses opened from outside delete nothing and save nothing", async () => {
    sessionStorage.clear();
    vi.useFakeTimers();
    const data = weekData();
    const { rerender } = renderView(data, { deleteKey: `s:${RUN_TODAY}` });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    rerender(<SportView data={data} selectedKey={null} newGym={{ date: "2026-11-17", start: "15:30" }} />);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(tile(/^Spokojny, wt\. 17\.11/)).toBeInTheDocument();
    expect(m.deleteItems).not.toHaveBeenCalled();
    expect(m.openGymLog).not.toHaveBeenCalled();
  });

  it.each([
    ["later day", "2026-11-20", "18:30", /^pt\. 20\.11/],
    ["later today", "2026-11-17", "18:30", /^wt\. 17\.11/],
  ])("`?nowy=silownia` in the future (%s) opens the plan dialog and clears the address, without a log", async (_n, date, start, dateText) => {
    const data = weekData();
    const { rerender } = renderView(data, { newGym: { date, start } });
    const dialog = await screen.findByRole("dialog", { name: "Który trening?" });
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Push/ }));
    expect(within(dialog).getByRole("textbox", { name: "Od" })).toHaveValue(start);
    expect(within(dialog).getByRole("radio", { name: dateText })).toBeChecked();
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    rerender(<SportView data={data} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Kiedy?" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
  });

  it("`?bieg=` opens that run, and closing clears the address and keeps the month", async () => {
    renderView(weekData(), { runId: "a1000000-0000-4000-8000-000000000015" });
    expect(screen.getByRole("textbox", { name: "Dystans" })).toHaveValue("12");
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("`?bieg=` of a live plan opens the result dialog, and of a future one the editor", () => {
    const { unmount } = renderView(weekData(), { runId: RUN_TODAY });
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toBeInTheDocument();
    unmount();
    renderView(weekData(), { runId: LONG_RUN });
    expect(within(screen.getByRole("dialog", { name: "Edytuj bieg" })).getByRole("button", { name: "Data: sob. 21.11" })).toBeInTheDocument();
  });

  it("`?nowy=bieg` opens saving with the date and time from the address, and planning in the future", async () => {
    const { unmount } = renderView(weekData(), { newRun: { date: "2026-11-12", start: "07:30" } });
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "8");
    await userEvent.type(screen.getByRole("textbox", { name: "Czas" }), "45:52");
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("radio", { name: /^czw\. 12\.11/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Start" })).toHaveValue("07:30");
    unmount();
    renderView(weekData(), { newRun: { date: "2026-11-20", start: "07:30" } });
    expect(await screen.findByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("radio", { name: /^pt\. 20\.11/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Od" })).toHaveValue("07:30");
  });

  it("`wybrany` in the address opens the popover in the calendar view", async () => {
    const data = weekData();
    const { rerender } = renderView(data);
    rerender(<SportView data={{ ...data }} selectedKey={`s:${SESSION_PUSH}`} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Kalendarz" })).toBeChecked();
    // The address is cleared at once, and the popover stays when data without `wybrany` arrives
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    rerender(<SportView data={{ ...data }} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();
  });

  it("closing the popover from the address with a link or action does not replace their navigation", async () => {
    renderView(weekData(), { selectedKey: `s:${RUN_TODAY}` });
    m.replace.mockClear();
    const link = screen.getByRole("link", { name: "Następny miesiąc" });
    link.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(m.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /^Spokojny, 17 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Spokojny" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toBeInTheDocument();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it("`wybrany` from another month goes to the month of the workout", () => {
    renderView({ ...weekData(), month: "2026-10" }, { selectedKey: `s:${SESSION_PUSH}` });
    expect(m.replace).toHaveBeenCalledWith(`/sport?miesiac=2026-11&wybrany=s:${SESSION_PUSH}`, { scroll: false });
    expect(m.replace).toHaveBeenCalledTimes(1);
  });
});

describe("history", () => {
  const history = () => screen.getByRole("region", { name: /Treningi/ });
  const row = (name: RegExp) => within(history()).queryByRole("row", { name });
  const click = (el: HTMLElement) => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(el);
  const button = (name: RegExp | string) => within(history()).getByRole("button", { name });

  it("deleting from the table and \"Cofnij\" restores the row, the server is not called", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderView();
    await click(button(/^Usuń: Interwały/));
    expect(row(/Interwały/)).toBeNull();
    await undo();
    expect(row(/Interwały/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
  });

  it("deleting the selected ones undoes all at once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const data = weekData();
    const push = data.items.find((i) => i.sessionId === null)!;
    data.items = [...data.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-05`, date: "2026-11-05" }];
    renderView(data);
    const selectRows = async () => {
      await click(within(history()).getByRole("checkbox", { name: /^Zaznacz: Interwały/ }));
      await click(within(history()).getByRole("checkbox", { name: /^Zaznacz: Push, czw\. 5\.11/ }));
      await click(button("Usuń zaznaczone"));
    };
    await selectRows();
    expect(m.toast).toHaveBeenCalledTimes(1);
    expect(lastToast()).toBe("Usunięto 2 treningi");
    expect(row(/Interwały/)).toBeNull();
    await undo();
    expect(row(/Interwały/)).toBeInTheDocument();
    expect(row(/Push.*czw\. 05\.11/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
    // Without undo everything goes in one call
    await selectRows();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).toHaveBeenCalledTimes(1);
    expect(m.deleteItems).toHaveBeenCalledWith({
      sessionIds: ["a1000000-0000-4000-8000-000000000010"],
      occurrences: [{ templateId: TEMPLATE_PUSH, date: "2026-11-05" }],
    });
  });

  it("deleting a gym workout hides its record too and moves focus to the history", async () => {
    renderView();
    expect(within(await panel("Rekordy")).getByText(/Wyciskanie/i)).toHaveTextContent("84,5 kg");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(button(/^Usuń: Push, czw\. 12\.11/));
    expect(history()).toHaveFocus();
    expect(within(await panel("Rekordy")).getByText(/Wyciskanie/i)).not.toHaveTextContent("84,5 kg");
  });

  it("\"Otwórz\" at a missed template day shows the popover and creates no log", async () => {
    const data = weekData();
    const push = data.items.find((i) => i.sessionId === null)!;
    data.items = [...data.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-05`, date: "2026-11-05" }];
    renderView(data);
    await userEvent.click(button(/^Otwórz: Push, czw\. 5\.11/));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Przenieś" }));
    expect(screen.getByRole("dialog", { name: "Przenieś „Push”" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
    // A dialog opened from the calendar gives focus back to that workout
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button(/^Push, 5 listopada/)).toHaveFocus());
  });

  it("\"Otwórz\": gym leads to the workout, a run opens its own dialog", async () => {
    renderView();
    expect(within(history()).getByRole("link", { name: /^Otwórz: Push, czw\. 12\.11/ })).toHaveAttribute("href", `/sport/trening/${SESSION_PUSH}`);
    await userEvent.click(button(/^Otwórz: Interwały/));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("bieg=a1000000-0000-4000-8000-000000000010"), { scroll: false });
  });
});

describe("plan and result dialogs", () => {
  it("back from the template editor: the plan dialog with the new template and the same schedule, clean address", async () => {
    renderView(weekData(), { planBack: { date: "2026-11-20", start: "18:00", templateId: TEMPLATE_PUSH, itemKey: null } });
    const dialog = within(await screen.findByRole("dialog", { name: "Kiedy?" }));
    expect(dialog.getByRole("button", { name: "Zmień: Push" })).toBeInTheDocument();
    expect(dialog.getByRole("radio", { name: /^pt\. 20\.11/ })).toBeChecked();
    expect(dialog.getByRole("textbox", { name: "Od" })).toHaveValue("18:00");
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
  });

  it("P opens the plan dialog, but not in a text field, with a modifier or with an open dialog", async () => {
    renderView();
    const dialog = () => screen.queryByRole("dialog", { name: "Co planujesz?" });
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "p");
    await userEvent.click(document.body);
    await userEvent.keyboard("{Control>}p{/Control}");
    expect(dialog()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Niezrobiony" }));
    await userEvent.keyboard("p");
    expect(dialog()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("p");
    expect(dialog()).toBeInTheDocument();
  });

  it("\"Oznacz jako zrobiony\" at a live run opens the result dialog in that mode", async () => {
    renderView();
    await userEvent.click(tile(/^Spokojny, wt\. 17\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobiony" }));
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toHaveTextContent("oznacz jako zrobiony · krok 1 z 2");
  });

  it("\"Zapisz wynik\" of a future run opens the result dialog with today's date", async () => {
    renderView();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: /^Długi bieg, 21 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Długi bieg" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(within(screen.getByRole("dialog", { name: "Jaki wynik?" })).getByRole("button", { name: "Data: wt. 17.11" })).toBeInTheDocument();
  });

  it("\"Zapisz wynik\" of a future other sport has today's date", async () => {
    const data = weekData();
    data.items = [...data.items, run("tenis", "2026-11-20", { kind: "other", runKind: null, title: "Tenis", planned: true, startMin: 1080 })];
    renderView(data);
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: /^Tenis, 20 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tenis" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(screen.getByRole("button", { name: "Data: wt. 17.11" })).toBeInTheDocument();
  });

  it("back from the editor through \"Anuluj\" keeps \"Bez szablonu\"", async () => {
    renderView(weekData(), { planBack: { date: "2026-11-20", start: "18:00", templateId: "pusty", itemKey: null } });
    expect(within(await screen.findByRole("dialog", { name: "Kiedy?" })).getByRole("button", { name: "Zmień: Bez szablonu" })).toBeInTheDocument();
  });

  it("\"Edytuj\" and \"Usuń trening\" delete the occurrence with \"Cofnij\"", async () => {
    renderView();
    await userEvent.click(within(await panel("Nadchodzące")).getByRole("button", { name: /^Edytuj: Push/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Edytuj trening" })).getByRole("button", { name: "Usuń trening" }));
    expect(within(card()).queryByRole("button", { name: /^Push, czw\. 19\.11/ })).toBeNull();
    await undo();
    expect(tile(/^Push, czw\. 19\.11/)).toBeInTheDocument();
  });
});

describe("adding", () => {
  it("menu: an empty workout and a template open a log, a run the run dialog", async () => {
    renderView();
    const menu = () => userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: /pusty trening/ }));
    await waitFor(() => expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17" }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Push" }));
    await waitFor(() => expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17", templateId: TEMPLATE_PUSH }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: /^Bieg/ }));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg"), { scroll: false });
  });

  it("\"+\" on a past calendar day saves a workout with that date", async () => {
    renderView();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    const pick = async (kind: string) => {
      await userEvent.click(screen.getByRole("button", { name: "Zapisz trening: 12 listopada" }));
      await userEvent.click(screen.getByRole("menuitem", { name: kind }));
    };
    await pick("Siłownia");
    await waitFor(() => expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-12", start: expect.stringMatching(/^\d\d:\d\d$/) }));
    await pick("Bieg");
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg&data=2026-11-12"), { scroll: false });
    await pick("Inny sport");
    await userEvent.click(screen.getByRole("radio", { name: "Tenis" }));
    expect(screen.getByRole("radio", { name: /^czw\. 12\.11/ })).toBeChecked();
  });

  it("\"+\" on a future day opens a plan with that day and creates no log", async () => {
    renderView();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: "Zaplanuj trening: 25 listopada" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Siłownia" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Który trening?" })).getByRole("radio", { name: /^Push/ }));
    expect(screen.getByRole("button", { name: "Inny dzień: śr. 25.11" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
  });
});

describe("new account", () => {
  it("an empty account shows the start and opens the run dialog", async () => {
    renderView(weekData({ items: [], templates: [] }));
    expect(screen.getByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Odczyt tygodnia i miesiąca" })).toBeNull();
    expect(screen.getByRole("link", { name: /przygotuj szablony/ })).toHaveAttribute("href", "/sport/szablony");
    expect(screen.getByRole("link", { name: "Zmień cele" })).toHaveAttribute("href", "/ustawienia/ogolne");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg"), { scroll: false });
  });

  it("an account with only a template shows the regular screen", () => {
    renderView(weekData({ items: [] }));
    expect(screen.queryByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeNull();
    expect(screen.getByRole("region", { name: "Odczyt tygodnia i miesiąca" })).toBeInTheDocument();
  });

  it("an unfinished log also means it is not a new account", () => {
    renderView(weekData({ items: [], templates: [], draft: { id: "szkic", title: "Push", date: "2026-11-17" } }));
    expect(screen.queryByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeNull();
  });
});

describe("own sport", () => {
  const entry = (id: string, date: string, changes: Partial<SportItem> = {}) =>
    run(id, date, { kind: "other", title: "Pole dance", runKind: null, distanceKm: null, durationMin: 60, startMin: 19 * 60, ...changes });
  // Running and gym off, one own sport with a goal of 2 sessions: a session done on 12.11 (with a note) and a plan for
  // Thursday
  function ownData(): SportData {
    const data = weekData();
    data.profile.tracked = { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } };
    data.items = [
      ...data.items,
      entry("a1000000-0000-4000-8000-000000000051", "2026-11-12", { durationS: 3600, difficulty: 7, note: "Pierwszy raz bez pomocy." }),
      entry("a1000000-0000-4000-8000-000000000052", "2026-11-19", { planned: true }),
    ];
    return data;
  }

  it("without running and gym in the settings the goal is in sessions and there are no run stats", () => {
    renderView(ownData());
    expect(screen.getByRole("group", { name: "Pole dance w tym tygodniu" })).toHaveTextContent("0 z 2razem z planem 1");
    expect(screen.queryByRole("link", { name: /Statystyki biegu/ })).toBeNull();
    expect(screen.queryByRole("region", { name: /Czas wg sportu/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Twój sport: Pole dance" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zmień w Ustawieniach/ })).toHaveAttribute("href", "/ustawienia/ogolne");
    // Runs and gym workouts do not go into the week
    expect(within(card()).queryByRole("button", { name: /^Spokojny/ })).toBeNull();
  });

  it("the history shows only this sport by default, and \"Wszystkie\" brings back the rest", async () => {
    renderView(ownData());
    const history = screen.getByRole("region", { name: /Treningi/ });
    expect(within(history).queryByRole("row", { name: /Interwały/ })).toBeNull();
    expect(within(history).getByRole("row", { name: /Pole dance/ })).toBeInTheDocument();
    await userEvent.click(within(history).getByRole("tab", { name: /^Wszystkie/ }));
    expect(within(history).getByRole("row", { name: /Interwały/ })).toBeInTheDocument();
  });

  it("a run to confirm still shows in the week card although running is not tracked", () => {
    const data = ownData();
    data.items = [...data.items.filter((i) => i.sessionId !== RUN_TODAY), run("a1000000-0000-4000-8000-000000000054", "2026-11-17", { planned: true, distanceKm: 5, startMin: 8 * 60 })];
    renderView(data);
    expect(within(screen.getByRole("group", { name: "Teraz" })).getByRole("button", { name: "Zapisz wynik" })).toBeInTheDocument();
  });

  it("several tracked sports: the week and history have all, the goal only the first", async () => {
    const data = ownData();
    data.profile.tracked = { ...data.profile.tracked!, joga: { on: true, goal: null } };
    data.items = [...data.items, entry("a1000000-0000-4000-8000-000000000053", "2026-11-18", { title: "Joga", planned: true })];
    renderView(data);
    expect(screen.getByRole("group", { name: "Pole dance w tym tygodniu" })).toHaveTextContent("0 z 2razem z planem 1");
    expect(within(card()).getByRole("button", { name: /^Joga, śr\. 18\.11/ })).toBeInTheDocument();
    const history = screen.getByRole("region", { name: /Treningi/ });
    expect(within(history).getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, ""))).toEqual(["Pole dance", "Joga", "Wszystkie"]);
    await userEvent.click(within(history).getByRole("tab", { name: /^Joga/ }));
    expect(within(history).queryByRole("row", { name: /Pole dance/ })).toBeNull();
  });

  it("\"Zaplanuj sesję\" opens the plan dialog with this sport", async () => {
    const data = ownData();
    data.items = data.items.filter((i) => i.date !== "2026-11-19" || i.kind !== "other");
    renderView(data);
    await userEvent.click(screen.getByRole("button", { name: "Zaplanuj sesję" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: "Pole dance" })).toBeChecked();
  });
});
