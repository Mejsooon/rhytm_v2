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

import { PlanSteps } from "./plan-steps";
import { sportData, TEMPLATE_PUSH } from "./sport-test-data";

const data = sportData();
function renderDialog(changes: Partial<Parameters<typeof PlanSteps>[0]> = {}) {
  const calls = { onClose: vi.fn(), onLogNow: vi.fn() };
  render(<PlanSteps prefill={{}} data={data} {...calls} {...changes} />);
  return calls;
}
const field = (name: string) => screen.getByRole("textbox", { name });
async function fill(name: string, text: string) {
  await userEvent.clear(field(name));
  await userEvent.type(field(name), text);
}
const click = (name: string | RegExp, role = "button") => userEvent.click(screen.getByRole(role, { name }));
const submitPlan = async () => userEvent.click(await screen.findByRole("button", { name: /^Zaplanuj na/ }));

beforeEach(() => {
  vi.clearAllMocks();
  m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
  m.saveRun.mockResolvedValue({ ok: true, id: "r1" });
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before: null });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("Plan a workout in steps", () => {
  it("gym from a template: tomorrow, the latest free slot and the template duration, with \"Cofnij\"", async () => {
    const { onClose } = renderDialog();
    await click(/^Siłownia/, "radio");
    await click(/^Push/, "radio");
    await submitPlan();
    expect(m.planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: TEMPLATE_PUSH, date: "2026-11-18", start: "17:30", end: "17:53", showInCalendar: true }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.undoSession).toHaveBeenCalledWith("g1", null);
  });

  it("\"Cofnij\" restores an unfinished log that the plan took over instead of deleting it", async () => {
    const before = { startLocal: "2026-11-17T10:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null, draft: true };
    m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before });
    renderDialog({ prefill: { kind: "gym", templateId: TEMPLATE_PUSH } });
    await submitPlan();
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.undoSession).toHaveBeenCalledWith("g1", before);
  });

  it("run: a bad distance stops, and 8 km at 5:45 sends 46 minutes", async () => {
    renderDialog({ prefill: { kind: "run", distanceText: "0", runKind: "race" } });
    await click("Dalej");
    expect(screen.getByRole("alert")).toHaveTextContent("Dystans musi być między 0,1 a 100 km.");
    await fill("Dystans", "8");
    await click("Dalej");
    await submitPlan();
    // Races are not planned
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "easy", distanceKm: 8, durationS: null, plannedMin: 46 }));
  });

  it("a manual time stays after a change of day and sport, and a suggestion replaces it", async () => {
    renderDialog({ prefill: { kind: "other" } });
    await click("Tenis", "radio");
    await fill("Od", "06:10");
    await click(/^pt\. 20\.11/, "radio");
    expect(field("Od")).toHaveValue("06:10");
    await click("Zmień: Tenis");
    await click("Rower", "radio");
    expect(field("Do")).toHaveValue("07:10");
    await userEvent.click(await screen.findByRole("radio", { name: /^rano/ }));
    expect(field("Od")).toHaveValue("07:00");
    await submitPlan();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", done: false, date: "2026-11-20", start: "07:00", durationS: 3600 }));
  });

  it("a typed \"Do\" changes the duration and stays when \"Od\" changes; an end before the start blocks saving", async () => {
    renderDialog({ prefill: { kind: "gym", templateId: null } });
    await screen.findByRole("button", { name: /^Zaplanuj na/ });
    await fill("Do", "19:00");
    await fill("Od", "16:00");
    expect(field("Do")).toHaveValue("17:30");
    await fill("Do", "15:00");
    expect(screen.getByRole("alert")).toHaveTextContent("Koniec musi być po początku.");
    await click("Zaplanuj");
    expect(m.planGymSession).not.toHaveBeenCalled();
  });

  it("a clash warns but allows saving; a full day and a calendar error ask for a time", async () => {
    m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ title: "Nauka", day: "2026-11-18", startMin: 360, endMin: 1400 }] });
    renderDialog({ prefill: { kind: "gym", templateId: null } });
    expect(await screen.findByText(/Tego dnia nie ma wolnego miejsca/)).toBeInTheDocument();
    await fill("Od", "18:00");
    expect(screen.getByText(/masz już „Nauka” \(06:00–23:20\)/)).toBeInTheDocument();
    await submitPlan();
    expect(m.planGymSession).toHaveBeenCalledWith(expect.objectContaining({ start: "18:00", end: "19:00" }));
    cleanup();
    m.loadMoveBusy.mockRejectedValue(new Error("sieć"));
    renderDialog({ prefill: { kind: "gym", templateId: null } });
    expect(await screen.findByText(/Nie udało się sprawdzić Kalendarza/)).toBeInTheDocument();
  });

  it("\"Powtórz ostatni\" goes straight to the schedule with the same run", async () => {
    renderDialog();
    await click(/^Długi bieg · 12 km/);
    expect(screen.getByRole("dialog", { name: "Kiedy?" })).toBeInTheDocument();
    await submitPlan();
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "long", distanceKm: 12 }));
  });

  it("\"Wpisz teraz\" only for gym today", async () => {
    const { onLogNow } = renderDialog({ prefill: { kind: "gym", templateId: TEMPLATE_PUSH } });
    expect(screen.queryByRole("button", { name: "Wpisz teraz" })).toBeNull();
    await click(/^wt\. 17\.11/, "radio");
    await click("Wpisz teraz");
    expect(onLogNow).toHaveBeenCalledWith(TEMPLATE_PUSH);
    expect(m.planGymSession).not.toHaveBeenCalled();
  });

  it("\"Utwórz szablon\" takes the day and time along", async () => {
    const { onClose } = renderDialog({ prefill: { kind: "gym", date: "2026-11-20", start: "18:00" } });
    const link = screen.getByRole("link", { name: /^Utwórz szablon/ });
    const plan = new URLSearchParams(new URL(link.getAttribute("href")!, "http://x").searchParams.get("plan")!);
    expect(Object.fromEntries(plan)).toEqual({ miesiac: "2026-11", plan: "2026-11-20", od: "18:00", szablon: "pusty" });
    await userEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it("a server error stays in the dialog", async () => {
    m.planGymSession.mockResolvedValue({ ok: false, message: "Nie znaleziono szablonu." });
    const { onClose } = renderDialog({ prefill: { kind: "gym", templateId: null } });
    await submitPlan();
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie znaleziono szablonu.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
