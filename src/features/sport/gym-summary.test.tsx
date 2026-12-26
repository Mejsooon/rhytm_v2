import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { actions, gym, sessions, router, toast } = vi.hoisted(() => ({
  actions: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    copyWorkout: vi.fn(),
    saveExercise: vi.fn(),
    updateExercise: vi.fn(),
    saveSessionAsTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
  },
  gym: { openGymLog: vi.fn(), saveGymLog: vi.fn(), cancelGymLog: vi.fn(), switchDraftTemplate: vi.fn() },
  sessions: { undoSession: vi.fn(), deleteItems: vi.fn(), duplicateSession: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("./actions", () => actions);
vi.mock("./gym-actions", () => gym);
vi.mock("./session-actions", () => sessions);
vi.mock("@/features/calendar/actions", () => ({ loadSlotBusy: vi.fn(async () => ({ ok: true, busy: [] })) }));

import { workoutData, workoutSet, SESSION, TEMPLATE_PULL } from "./gym-test-data";
import { GymSummary } from "./gym-summary";
import { GymView } from "./gym-view";
import type { WorkoutData } from "./load-sport";
import type { SportItem } from "./model";
import { TEMPLATE_PUSH, BENCH_PRESS } from "./sport-test-data";

const NEW = "a1000000-0000-4000-8000-000000000099";
const button = (name: string | RegExp) => screen.getByRole("button", { name });

// Push on Thu 19.11 (15:00–16:02): bench press 70×6, 70×6, 72.5×5; earlier 12.11 max 70 kg → record +2.5 kg
function finishedData(changes: Partial<WorkoutData> = {}): WorkoutData {
  const d = workoutData();
  d.session = { ...d.session, completed: true, end_local: "2026-11-19T16:02:00", difficulty: 7, note: "dobra energia" };
  d.sets = d.sets.filter((s) => s.done);
  d.history = d.history.map((h) => (h.sessionId === SESSION ? { ...h, completed: true, sets: d.sets } : h));
  return { ...d, ...changes };
}
// The first workout in the history: nothing to compare with
function firstWorkout(): WorkoutData {
  const d = finishedData();
  return { ...d, history: d.history.filter((h) => h.sessionId === SESSION) };
}
const pickInMenu = async (item: RegExp) => {
  await userEvent.click(button("Więcej"));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of [...Object.values(actions), ...Object.values(gym), ...Object.values(sessions)]) a.mockResolvedValue({ ok: true, id: NEW });
});

describe("workout summary", () => {
  // The undo lives on the Sport screen (sport-view.test), so here it is only leaving with the address
  it("\"Usuń trening\" goes to the Sport screen with the workout key, without a server call", async () => {
    render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    await pickInMenu(/Usuń trening/);
    expect(router.push).toHaveBeenCalledWith(`/sport?miesiac=2026-11&usun=s:${SESSION}`);
    expect(sessions.deleteItems).not.toHaveBeenCalled();
  });

  it("\"Duplikuj\" plans a copy at the chosen day and time", async () => {
    render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    await pickInMenu(/Duplikuj/);
    const dialog = within(screen.getByRole("dialog", { name: "Duplikuj „Push”" }));
    const time = dialog.getByRole("textbox", { name: "Godzina startu" });
    await waitFor(() => expect(time).toBeEnabled());
    await userEvent.clear(time);
    await userEvent.type(time, "18:30");
    await userEvent.click(dialog.getByRole("button", { name: /^Duplikuj na .*18:30$/ }));
    expect(sessions.duplicateSession).toHaveBeenCalledWith({ sessionId: SESSION }, expect.any(String), "18:30");
    expect(router.push).not.toHaveBeenCalled();
    expect(toast.mock.calls.at(-1)![0]).toContain("Skopiowano „Push” na");
    await act(async () => toast.mock.calls.at(-1)![1].action.onClick());
    expect(sessions.undoSession).toHaveBeenCalledWith(NEW, null);
  });

  it("the first workout has no comparison and no badge", () => {
    const { unmount } = render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    expect(screen.getByRole("img", { name: /więcej niż poprzedni Push/ })).toBeInTheDocument();
    expect(screen.getByText(/poprzedni Push \(12\.11\)/)).toBeInTheDocument();
    unmount();

    render(<GymSummary data={firstWorkout()} onEdit={() => {}} />);
    expect(screen.queryByText(/poprzedni/i)).toBeNull();
    expect(screen.queryByRole("img", { name: /niż poprzedni/ })).toBeNull();
    expect(screen.getAllByText("dziś").length).toBeGreaterThan(0);
  });

  it("a previous workout without volume gives no badge and is not \"pierwszy taki trening\"", () => {
    const d = finishedData();
    d.history = d.history.map((h) => (h.sessionId === SESSION ? h : { ...h, sets: h.sets.map((s) => ({ ...s, weight_kg: null })) }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.getByText("poprzedni Push bez ciężarów")).toBeInTheDocument();
    expect(screen.queryByText(/pierwszy taki trening/)).toBeNull();
    expect(screen.queryByRole("img", { name: /niż poprzedni/ })).toBeNull();
  });

  it("a previous workout from another template is not compared", () => {
    const d = finishedData();
    d.history = d.history.map((h) => (h.sessionId === SESSION ? h : { ...h, templateId: TEMPLATE_PULL }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.queryByText(/poprzedni/i)).toBeNull();
    expect(screen.getByText("pierwszy taki trening")).toBeInTheDocument();
  });

  it("without a template compares by name", () => {
    const d = finishedData({ templateName: null });
    d.session = { ...d.session, template_id: null };
    d.history = d.history.map((h) => ({ ...h, templateId: null }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.getByRole("img", { name: /więcej niż poprzedni Push/ })).toBeInTheDocument();
  });

  it("an exercise without a row has a fallback name", () => {
    render(<GymSummary data={finishedData({ exercises: [] })} onEdit={() => {}} />);
    expect(screen.getAllByText("Usunięte ćwiczenie").length).toBeGreaterThan(0);
  });

  it("the first result of an exercise is not a record, and the next one shows a gain", async () => {
    const { unmount } = render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    await userEvent.click(button(/^Rekordy/));
    expect(screen.getByText("+2,5 kg")).toBeInTheDocument();
    unmount();

    render(<GymSummary data={firstWorkout()} onEdit={() => {}} />);
    expect(button(/^Rekordy/)).toBeDisabled();
    expect(screen.queryByText("rekord")).toBeNull();
  });

  it("sets without values are not shown", () => {
    const d = finishedData();
    d.sets = [...d.sets, workoutSet("puste", SESSION, BENCH_PRESS, 1, 4, null, null, false)];
    render(<GymSummary data={d} onEdit={() => {}} />);
    const row = within(screen.getByRole("row", { name: /Wyciskanie na ławce/ }));
    expect(row.getAllByText(/×/)).toHaveLength(3);
  });

  it("an exercise expands with details from the data", async () => {
    const d = finishedData({ templateItems: [{ id: "i1", user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id: BENCH_PRESS, position: 1, sets_count: 3, reps_text: "5–6", rest_s: 150 }] });
    render(<GymSummary data={d} onEdit={() => {}} />);
    await userEvent.click(button("Szczegóły: Wyciskanie na ławce"));
    expect(screen.getByText(/szac\. 1RM 84,5 kg · przerwy 2:30/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /historia i rekordy/ })).toHaveAttribute("href", expect.stringContaining(BENCH_PRESS));
  });

  it("\"Następny\" shows the target from the last set, and is disabled without a next workout", async () => {
    const items = [{ id: "i1", user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id: BENCH_PRESS, position: 1, sets_count: 3, reps_text: "8", rest_s: 90 }];
    const next = { key: `t:${TEMPLATE_PUSH}:2026-11-26`, date: "2026-11-26", title: "Push" } as SportItem;
    const { unmount } = render(<GymSummary data={finishedData({ templateItems: items, next })} onEdit={() => {}} />);
    await userEvent.click(button("Następny Push"));
    expect(screen.getByText("72,5 × 6")).toBeInTheDocument();
    unmount();

    render(<GymSummary data={finishedData({ templateItems: items })} onEdit={() => {}} />);
    expect(button("Następny Push")).toBeDisabled();
  });

  it("\"Zapisz kolejny trening\" opens a new log from the same template", async () => {
    gym.openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    await userEvent.click(button("Zapisz kolejny trening"));
    expect(gym.openGymLog).toHaveBeenCalledWith({ date: "2026-11-19", templateId: TEMPLATE_PUSH });
    expect(router.push).toHaveBeenCalledWith("/sport/trening/nowy");
  });

  it("\"Zapisz jako szablon\" saves a template and can be undone", async () => {
    render(<GymSummary data={finishedData()} onEdit={() => {}} />);
    await pickInMenu(/Zapisz jako szablon/);
    expect(actions.saveSessionAsTemplate).toHaveBeenCalledWith(SESSION, "Push (19.11)");
    await act(async () => toast.mock.calls.at(-1)![1].action.onClick());
    expect(actions.deleteTemplate).toHaveBeenCalledWith(NEW);
  });

  it("\"Edytuj\" opens the log of a finished workout", async () => {
    render(<GymView data={finishedData()} />);
    await userEvent.click(button("Edytuj"));
    expect(await screen.findByRole("button", { name: "Gotowe" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edytuj" })).toBeNull();
  });
});
