import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  planGymSession: vi.fn(),
  saveActivity: vi.fn(),
  undoSession: vi.fn(),
  loadMoveBusy: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/calendar/actions", () => ({ loadMoveBusy: m.loadMoveBusy }));
vi.mock("./actions", () => ({ saveRun: m.saveRun, planGymSession: m.planGymSession }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity }));
vi.mock("./session-actions", () => ({ undoSession: m.undoSession }));

import { hhmm, type SportItem } from "./model";
import { PlanDialog } from "./plan-dialog";
import { run, sportData, TEMPLATE_PUSH } from "./sport-test-data";

const data = sportData();
const BEFORE = { startLocal: "2026-11-21T09:00:00", endLocal: "2026-11-21T10:20:00", showInCalendar: true, skippedAt: null, skipReason: null };

function renderDialog(prefill: Parameters<typeof PlanDialog>[0]["prefill"]) {
  const calls = { onClose: vi.fn(), onDelete: vi.fn() };
  render(<PlanDialog prefill={prefill} data={data} {...calls} />);
  return calls;
}
const openEdit = (item: SportItem) => renderDialog({ kind: item.kind, item });
const field = (name: string) => screen.getByRole("textbox", { name });
async function fill(name: string, text: string) {
  await userEvent.clear(field(name));
  await userEvent.type(field(name), text);
}
const click = (name: string, role = "button") => userEvent.click(screen.getByRole(role, { name }));
const undo = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const longRun = (changes: Partial<SportItem> = {}) =>
  run("b1", "2026-11-21", { title: "Długi bieg", planned: true, distanceKm: 14, startMin: 540, durationMin: 80, endLocal: "2026-11-21T10:20:00", ...changes });

beforeEach(() => {
  vi.clearAllMocks();
  m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
  m.saveRun.mockResolvedValue({ ok: true, id: "r1" });
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before: null });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("Edit a workout", () => {
  it("run: kind, distance, pace and day go together, and \"Cofnij\" saves the data from before the change", async () => {
    openEdit(longRun({ runKind: "long", note: "spokojnie", difficulty: 4 }));
    expect(field("Dystans")).toHaveValue("14");
    expect(field("Tempo docelowe")).toHaveValue("5:43");
    await click("Interwały", "radio");
    await fill("Dystans", "6");
    await fill("Tempo docelowe", "5:00");
    expect(field("Do")).toHaveValue("09:30");
    await click("Jutro", "radio");
    await click("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", kind: "intervals", date: "2026-11-18", start: "09:00", distanceKm: 6, durationS: null, plannedMin: 30, note: "spokojnie", difficulty: 4 }),
    );
    await waitFor(() => expect(m.toast.mock.calls.at(-1)?.[0]).toBe("Zapisano „Interwały” · śr. 18.11 · 09:00–09:30"));
    await undo();
    expect(m.saveRun).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1", kind: "long", date: "2026-11-21", distanceKm: 14, plannedMin: 80 }));
    expect(m.undoSession).toHaveBeenCalledWith("b1", BEFORE);
  });

  it("another sport: change of sport and time, the note stays, \"Cofnij\" restores it", async () => {
    openEdit(longRun({ kind: "other", title: "Tenis", color: "#2f5fd0", runKind: null, distanceKm: null, note: "kort 3" }));
    await click("Rower", "radio");
    await fill("Od", "10:00");
    await click("Zapisz zmiany");
    expect(m.saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", kind: "Rower", done: false, date: "2026-11-21", start: "10:00", durationS: 4800, distanceKm: null, note: "kort 3" }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    await undo();
    expect(m.saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1", kind: "Tenis", start: "09:00", durationS: 4800 }));
    expect(m.undoSession).toHaveBeenCalledWith("b1", BEFORE);
  });

  it("an older plan without an end and distance: a change of day makes nothing up, 60 min saves an end", async () => {
    openEdit(longRun({ endLocal: null, durationMin: 60, distanceKm: null }));
    await click("Jutro", "radio");
    await click("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", distanceKm: null, plannedMin: null }));
    cleanup();
    openEdit(longRun({ endLocal: null, durationMin: 60, distanceKm: null }));
    await fill("Do", "10:00");
    await click("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenLastCalledWith(expect.objectContaining({ plannedMin: 60 }));
  });

  it("gym without a template keeps its own title in the message", async () => {
    openEdit(longRun({ kind: "gym", title: "Mobilność", runKind: null, distanceKm: null }));
    await click("Zapisz zmiany");
    await waitFor(() => expect(m.toast.mock.calls.at(-1)?.[0]).toBe("Zapisano „Mobilność” · sob. 21.11 · 09:00–10:20"));
  });

  it("a workout past midnight keeps its duration", async () => {
    openEdit(longRun({ startMin: 1410, durationMin: 60, endLocal: "2026-11-22T00:30:00" }));
    await click("Jutro", "radio");
    await click("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "23:30", plannedMin: 60 }));
  });

  it("a template occurrence plans a session with the plan day; another template goes separately and without \"Cofnij\"", async () => {
    const push = data.items.find((i) => i.sessionId === null)!;
    openEdit(push);
    await click("Jutro", "radio");
    await userEvent.click(screen.getByRole("radio", { name: /^Pusty/ }));
    await click("Zapisz zmiany");
    expect(m.planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: TEMPLATE_PUSH, newTemplateId: null, originalDate: "2026-11-19", date: "2026-11-18", start: "15:00" }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][1]).toBeUndefined();
  });

  it("\"Usuń trening\" closes the dialog and hands the workout over for deletion with \"Cofnij\"", async () => {
    const item = longRun();
    const { onDelete, onClose } = openEdit(item);
    await click("Usuń trening");
    expect(onDelete).toHaveBeenCalledWith(item);
    expect(onClose).toHaveBeenCalled();
  });

  it("changing \"Do\" recalculates the pace, and an end before the start blocks saving", async () => {
    openEdit(longRun({ distanceKm: 8, startMin: 1050, durationMin: 46, endLocal: "2026-11-21T18:16:00" }));
    await fill("Do", "18:10");
    expect(field("Tempo docelowe")).toHaveValue("5:00");
    await fill("Tempo docelowe", "6:00");
    expect(field("Do")).toHaveValue("18:18");
    await fill("Do", "17:00");
    expect(screen.getByRole("alert")).toHaveTextContent("Koniec musi być po początku.");
    expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeDisabled();
    // An earlier start repairs the schedule without touching the end
    await fill("Od", "16:20");
    expect(field("Do")).toHaveValue("17:00");
    expect(field("Tempo docelowe")).toHaveValue("5:00");
  });

  it("a clash with another block warns but allows saving", async () => {
    m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ title: "Nauka", day: "2026-11-21", startMin: 600, endMin: 660 }] });
    const item = longRun();
    openEdit(item);
    expect(await screen.findByText(/masz już „Nauka” \(10:00–11:00\)/)).toBeInTheDocument();
    expect(m.loadMoveBusy).toHaveBeenCalledWith(item.key, "2026-11-21");
    await click("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalled();
  });

  it("\"Utwórz szablon\" takes the workout and schedule along, and coming back keeps the plan duration", async () => {
    const push = data.items.find((i) => i.sessionId === null)!;
    const { onClose } = openEdit(push);
    const link = screen.getByRole("link", { name: /^Utwórz szablon/ });
    const plan = new URLSearchParams(new URL(link.getAttribute("href")!, "http://x").searchParams.get("plan")!);
    expect(Object.fromEntries(plan)).toMatchObject({ plan: push.date, od: hhmm(push.startMin), szablon: TEMPLATE_PUSH, trening: push.key });
    await userEvent.click(link);
    expect(onClose).toHaveBeenCalled();
    cleanup();

    renderDialog({ kind: "gym", date: "2026-11-20", start: "18:00", end: "19:15", templateId: TEMPLATE_PUSH, item: push });
    await click("Zapisz zmiany");
    expect(m.planGymSession).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-20", start: "18:00", end: "19:15" }));
  });
});
