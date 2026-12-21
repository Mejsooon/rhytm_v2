import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { actions, saveExercise, gym, router, toast } = vi.hoisted(() => ({
  actions: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    copyWorkout: vi.fn(),
    updateExercise: vi.fn(),
    saveSessionAsTemplate: vi.fn(),
  },
  saveExercise: vi.fn(),
  gym: { saveGymLog: vi.fn(), cancelGymLog: vi.fn(), switchDraftTemplate: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("./actions", () => actions);
vi.mock("./gym-actions", () => gym);
vi.mock("./exercise-actions", () => ({ saveExercise }));

import { workoutData, SESSION, TEMPLATE_PULL } from "./gym-test-data";
import { GymView } from "./gym-view";
import type { WorkoutData } from "./load-sport";
import { INTERRUPTED_CHANGE } from "./model";
import { DIPS, TEMPLATE_PUSH, BENCH_PRESS } from "./sport-test-data";

const BENCH_NAME = "Wyciskanie na ławce";
const field = (setNo: number | string, what: string) => screen.getByRole("textbox", { name: `${BENCH_NAME}, seria ${setNo}, ${what}` });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = (name: string) => screen.getByRole("dialog", { name });
const undo = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());

const planPush = [BENCH_PRESS, DIPS].map((exercise_id, i) => ({
  id: `i${i}`, user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id, position: i + 1, sets_count: 3, reps_text: "8", rest_s: 90,
}));
// `empty` = without any filled set
function draftData({ empty = false, ...changes }: Partial<WorkoutData> & { empty?: boolean } = {}): WorkoutData {
  const d = workoutData(changes);
  d.session = { ...d.session, draft: true, end_local: "2026-11-19T16:05:00", difficulty: 5, ...changes.session };
  if (empty) d.sets = d.sets.map((s) => ({ ...s, weight_kg: null, reps: null, done: false }));
  return d;
}
function finishedData(): WorkoutData {
  const d = workoutData();
  d.session = { ...d.session, completed: true, end_local: "2026-11-19T15:54:00", difficulty: 7, note: "dobra energia" };
  d.sets = d.sets.filter((s) => s.done);
  return d;
}
const openFinish = async () => {
  await userEvent.click(button("Zapisz trening"));
  return within(dialog("Zapisać trening?"));
};

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  for (const a of [...Object.values(actions), ...Object.values(gym), saveExercise]) a.mockResolvedValue({ ok: true, id: SESSION });
});

describe("schedule from the address", () => {
  const fromUrl = { date: "2026-11-18", start: "09:00" };
  const scheduleValues = () => ["Data", "Start"].map((n) => (screen.getByRole("textbox", { name: n }) as HTMLInputElement).value);

  it("a plan opened with a typed time shows it, and only saving sends it", async () => {
    const d = draftData();
    d.session = { ...d.session, draft: false };
    render(<GymView data={d} initial={fromUrl} />);
    expect(scheduleValues()).toEqual(["18.11.2026", "09:00"]);
    await userEvent.click((await openFinish()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining(fromUrl)));
  });

  it("editing a completed workout does not take the schedule from the address", async () => {
    render(<GymView data={finishedData()} initial={fromUrl} />);
    await userEvent.click(button("Edytuj"));
    expect(scheduleValues()[0]).toBe("19.11.2026");
  });
});

describe("sets", () => {
  it("saving waits for a set in progress and does not lose it", async () => {
    let respond!: (v: { ok: true }) => void;
    actions.updateSet.mockReturnValue(new Promise((r) => (respond = r)));
    render(<GymView data={draftData()} />);
    await userEvent.type(field(4, "ciężar"), "72,5");
    await userEvent.type(field(4, "powtórzenia"), "4");
    const o = await openFinish();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(actions.updateSet).toHaveBeenCalledTimes(1);
    expect(gym.saveGymLog).not.toHaveBeenCalled();
    await act(async () => respond({ ok: true }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledTimes(1));
    expect(actions.updateSet).toHaveBeenLastCalledWith("w4", { weight_kg: 72.5, reps: 4 });
  });

  it("a failed set save stops the workout save, the value stays in the field", async () => {
    actions.updateSet.mockRejectedValue(new Error("sieć"));
    render(<GymView data={draftData()} />);
    await userEvent.type(field(4, "powtórzenia"), "4{Enter}");
    expect(await screen.findByText("Ta seria się nie zapisała.")).toBeInTheDocument();
    const o = await openFinish();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(await o.findByRole("alert")).toBeInTheDocument();
    expect(gym.saveGymLog).not.toHaveBeenCalled();

    // The network is back: the same button sends the set again and saves the workout
    actions.updateSet.mockResolvedValue({ ok: true });
    await userEvent.click(o.getByRole("button", { name: "Wróć do edycji" }));
    expect(field(4, "powtórzenia")).toHaveValue("4");
    await userEvent.click((await openFinish()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalled());
    expect(actions.updateSet).toHaveBeenLastCalledWith("w4", { reps: 4 });
  });

  it("\"Poprzednio\" copies the weight and reps", async () => {
    render(<GymView data={draftData({ empty: true })} />);
    await userEvent.click(button(/^Wpisz poprzedni wynik 70 × 5/));
    expect(field(2, "ciężar")).toHaveValue("70");
    expect(field(2, "powtórzenia")).toHaveValue("5");
    expect(actions.updateSet).toHaveBeenCalledWith("w2", { weight_kg: 70, reps: 5 });
  });

  it("the set type changes 1 → R → D → F → 1", async () => {
    render(<GymView data={draftData()} />);
    const row = () => within(screen.getByRole("region", { name: BENCH_NAME })).getAllByRole("row")[1];
    const type = () => within(row()).getByRole("button", { name: /kliknij, żeby zmienić/ });
    const texts = [type().textContent];
    for (let i = 0; i < 4; i++) {
      await userEvent.click(type());
      texts.push(type().textContent);
    }
    expect(texts).toEqual(["1", "R", "D", "F", "1"]);
    expect(actions.updateSet.mock.calls.map(([, p]) => p.set_type)).toEqual(["W", "D", "F", "N"]);
  });

  it("a removed exercise comes back with its sets after \"Cofnij\"", async () => {
    render(<GymView data={draftData()} />);
    await userEvent.click(button(`Opcje ćwiczenia ${BENCH_NAME}`));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń z treningu" }));
    expect(screen.queryByRole("region", { name: BENCH_NAME })).toBeNull();
    await undo();
    expect(field(3, "ciężar")).toHaveValue("72,5");
    expect(actions.deleteSets).not.toHaveBeenCalled();
  });

  it("a removed exercise leaves the database before the workout is saved", async () => {
    const d = draftData();
    d.sets = d.sets.map((s) => (s.exercise_id === DIPS ? { ...s, reps: 10 } : s));
    render(<GymView data={d} />);
    await userEvent.click(button(`Opcje ćwiczenia ${BENCH_NAME}`));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń z treningu" }));
    await userEvent.click((await openFinish()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalled());
    expect(actions.deleteSets).toHaveBeenCalledWith(["w1", "w2", "w3", "w4"]);
    expect(actions.deleteSets.mock.invocationCallOrder[0]).toBeLessThan(gym.saveGymLog.mock.invocationCallOrder[0]);
  });

  it("a timed exercise saves seconds", async () => {
    const d = draftData({ empty: true });
    d.exercises = d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, kind: "dur" } : e));
    render(<GymView data={d} />);
    await userEvent.type(field(1, "czas"), "1:30{Enter}");
    expect(actions.updateSet).toHaveBeenCalledWith("w1", { duration_s: 90 });
    expect(screen.queryByRole("textbox", { name: `${BENCH_NAME}, seria 1, ciężar` })).toBeNull();
  });

  it("adding exercises: those in the workout are blocked, and a new one joins together with the selected ones", async () => {
    render(<GymView data={draftData()} />);
    await userEvent.click(button("Dodaj ćwiczenie"));
    const o = within(dialog("Dodaj ćwiczenie"));
    await userEvent.click(o.getByRole("checkbox", { name: new RegExp(BENCH_NAME) }));
    await userEvent.click(o.getByRole("checkbox", { name: /Martwy ciąg rumuński/ }));
    await userEvent.click(o.getByRole("radio", { name: "Plecy" }));
    await userEvent.type(o.getByRole("searchbox", { name: "Szukaj ćwiczenia" }), "Wioślarz");
    await userEvent.click(o.getByRole("button", { name: /^Utwórz „Wioślarz”/ }));
    await userEvent.click(within(dialog("Jakie to ćwiczenie?")).getByRole("button", { name: "Dalej" }));
    const form = within(dialog("Jak mierzysz serię?"));
    await userEvent.click(form.getByRole("radio", { name: /Dystans i czas/ }));
    await userEvent.click(form.getByRole("button", { name: "Dodaj do treningu" }));
    expect(saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Wioślarz", kind: "dist", group: "Plecy" }));
    await waitFor(() => expect(actions.addExercise.mock.calls).toEqual([[SESSION, "Martwy ciąg rumuński"], [SESSION, "Wioślarz"]]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a custom exercise with a completed set has its measurement locked", async () => {
    const d = draftData();
    d.exercises = d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, name: "Wypychanie" } : e));
    render(<GymView data={d} />);
    await userEvent.click(button("Opcje ćwiczenia Wypychanie"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Edytuj ćwiczenie" }));
    const form = within(dialog("Edytuj ćwiczenie"));
    expect(form.getByText(/więc sposobu mierzenia nie zmienisz/)).toBeInTheDocument();
    expect(form.queryByRole("radio", { name: /^Czas/ })).toBeNull();
  });
});

describe("saving and leaving", () => {
  it("without a difficulty rating the workout is not saved", async () => {
    const d = draftData();
    d.session = { ...d.session, difficulty: null };
    render(<GymView data={d} />);
    const o = await openFinish();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(o.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(gym.saveGymLog).not.toHaveBeenCalled();
    await userEvent.click(o.getByRole("radio", { name: "8" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining({ difficulty: 8 })));
  });

  it("saves the schedule, difficulty and note", async () => {
    render(<GymView data={draftData()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Data" }), { target: { value: "18.11.2026" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Czas trwania" }), { target: { value: "0:50" } });
    const o = await openFinish();
    await userEvent.click(o.getByRole("radio", { name: "7" }));
    await userEvent.type(o.getByRole("textbox", { name: /Notatka/ }), "ok");
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() =>
      expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, { date: "2026-11-18", start: "15:00", durationMin: 50, difficulty: 7, note: "ok", updateTemplate: false }),
    );
  });

  it("a future date and a bad duration stop the save, and a plan for later gets today's date", async () => {
    const d = workoutData();
    d.session = { ...d.session, start_local: "2026-11-21T18:00:00", end_local: "2026-11-21T19:00:00" };
    render(<GymView data={d} />);
    const dateField = screen.getByRole("textbox", { name: "Data" });
    expect(dateField).toHaveValue("19.11.2026");
    expect(screen.queryByRole("radiogroup", { name: "Szablon" })).toBeNull();
    fireEvent.change(dateField, { target: { value: "20.11.2026" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    await userEvent.click(button("Zapisz trening"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(dateField, { target: { value: "31.02.2026" } });
    await userEvent.click(button("Zapisz trening"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("without a completed set \"Zapisz trening\" is disabled", async () => {
    render(<GymView data={draftData({ empty: true })} />);
    expect(button("Zapisz trening")).toBeDisabled();
    await userEvent.type(field(1, "ciężar"), "60");
    expect(button("Zapisz trening")).toBeDisabled();
    await userEvent.type(field(1, "powtórzenia"), "5");
    expect(button("Zapisz trening")).toBeEnabled();
  });

  it("a saved workout with a template error: retry from the same dialog, without \"Anuluj\"", async () => {
    gym.saveGymLog.mockResolvedValueOnce({ ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." });
    const d = draftData();
    const { rerender } = render(<GymView data={d} />);
    const o = await openFinish();
    await userEvent.click(o.getByRole("switch", { name: "Zaktualizuj szablon Push" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    // Refreshed data already says the workout is completed, and the dialog stays
    rerender(<GymView data={{ ...d, session: { ...d.session, draft: false, completed: true, kcal: 999 } }} />);
    expect(await o.findByRole("alert")).toHaveTextContent("Trening jest zapisany");
    // The saved kcal stays until the time or difficulty changes
    expect(o.getByText("≈ 999")).toBeInTheDocument();
    await userEvent.click(o.getByRole("radio", { name: "9" }));
    expect(o.getByText("≈ 390")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anuluj", hidden: true })).toBeNull();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledTimes(2));
    expect(gym.saveGymLog).toHaveBeenLastCalledWith(SESSION, expect.objectContaining({ updateTemplate: true }));
    expect(await screen.findByRole("button", { name: "Edytuj" })).toBeInTheDocument();
  });

  it("without a template the switch saves a new template after the workout", async () => {
    const d = draftData({ templateName: null });
    d.session = { ...d.session, template_id: null, title: "Trening siłowy" };
    render(<GymView data={d} />);
    const o = await openFinish();
    await userEvent.click(o.getByRole("switch", { name: "Zapisz jako szablon" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(actions.saveSessionAsTemplate).toHaveBeenCalledWith(SESSION, "Trening siłowy"));
    expect(gym.saveGymLog.mock.invocationCallOrder[0]).toBeLessThan(actions.saveSessionAsTemplate.mock.invocationCallOrder[0]);
  });

  it("\"Anuluj\" leaves without a question when there are no sets, otherwise asks", async () => {
    const { unmount } = render(<GymView data={draftData({ empty: true })} />);
    await userEvent.click(button("Anuluj"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11"));
    expect(gym.cancelGymLog).toHaveBeenCalledWith(SESSION);
    unmount();

    gym.cancelGymLog.mockClear();
    render(<GymView data={draftData()} />);
    await userEvent.click(button("Anuluj"));
    const question = within(screen.getByRole("alertdialog", { name: "Odrzucić trening?" }));
    expect(gym.cancelGymLog).not.toHaveBeenCalled();
    await userEvent.click(question.getByRole("button", { name: "Odrzuć trening" }));
    await waitFor(() => expect(gym.cancelGymLog).toHaveBeenCalledWith(SESSION));
  });

  it("a failed cancellation stays on the screen", async () => {
    gym.cancelGymLog.mockResolvedValue({ ok: false, message: "Ups." });
    render(<GymView data={draftData({ empty: true })} />);
    await userEvent.click(button("Anuluj"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ups."));
    expect(router.replace).not.toHaveBeenCalled();
    expect(button("Anuluj")).toBeEnabled();
  });

  it("asks before changing the template when sets are filled", async () => {
    const { unmount } = render(<GymView data={draftData()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pull" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).getByRole("button", { name: "Zmień szablon" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenCalledWith(SESSION, TEMPLATE_PULL));
    unmount();

    render(<GymView data={draftData({ empty: true, templateItems: planPush })} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pusty" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenLastCalledWith(SESSION, null));
  });

  it("a click on the selected template does nothing, only an interrupted change runs it again", async () => {
    render(<GymView data={draftData({ empty: true, templateItems: planPush })} />);
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    gym.switchDraftTemplate.mockResolvedValueOnce({ ok: false, message: INTERRUPTED_CHANGE });
    await userEvent.click(screen.getByRole("radio", { name: "Pull" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(INTERRUPTED_CHANGE));
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenLastCalledWith(SESSION, TEMPLATE_PUSH));
    // A successful change ends the exception
    gym.switchDraftTemplate.mockClear();
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
  });

  it("an empty log with added exercises and no sets asks before changing the template", async () => {
    const d = draftData({ empty: true, templateName: null });
    d.session = { ...d.session, template_id: null };
    render(<GymView data={d} />);
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).toBeInTheDocument();
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
  });

  it("the duration follows the template unless the user typed their own", async () => {
    const d = draftData({ empty: true });
    const { rerender } = render(<GymView data={d} />);
    const durationField = screen.getByRole("textbox", { name: "Czas trwania" });
    const afterChange = (end: string) => rerender(<GymView data={{ ...d, session: { ...d.session, end_local: end } }} />);
    afterChange("2026-11-19T15:40:00");
    expect(durationField).toHaveValue("0:40");
    fireEvent.change(durationField, { target: { value: "0:55" } });
    afterChange("2026-11-19T16:10:00");
    expect(durationField).toHaveValue("0:55");
  });

  it("the set fields are locked while saving", async () => {
    let respond!: (v: { ok: true }) => void;
    const d = finishedData();
    render(<GymView data={d} />);
    await userEvent.click(button("Edytuj"));
    gym.saveGymLog.mockReturnValue(new Promise((r) => (respond = r)));
    fireEvent.change(screen.getByRole("textbox", { name: "Start" }), { target: { value: "14:30" } });
    await userEvent.click(button("Gotowe"));
    expect(field(1, "ciężar")).toBeDisabled();
    expect(button(`Opcje ćwiczenia ${BENCH_NAME}`)).toBeDisabled();
    await act(async () => respond({ ok: true }));
  });

  it("discarding a plan without a template says that deleted sets will not come back", async () => {
    const d = workoutData({ templateName: null });
    d.session = { ...d.session, template_id: null };
    render(<GymView data={d} />);
    await userEvent.click(button("Anuluj"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("usunięte ćwiczenia i serie nie wrócą");
  });

  it("editing a finished workout has \"Gotowe\", without \"Anuluj\"", async () => {
    render(<GymView data={finishedData()} />);
    await userEvent.click(button("Edytuj"));
    expect(screen.queryByRole("button", { name: "Anuluj" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Zapisz trening" })).toBeNull();
    await userEvent.click(button("Gotowe"));
    expect(await screen.findByRole("button", { name: "Edytuj" })).toBeInTheDocument();
    expect(gym.saveGymLog).not.toHaveBeenCalled();

    // The changed schedule is saved with the current difficulty and note
    await userEvent.click(button("Edytuj"));
    fireEvent.change(screen.getByRole("textbox", { name: "Start" }), { target: { value: "14:30" } });
    await userEvent.click(button("Gotowe"));
    await waitFor(() =>
      expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, { date: "2026-11-19", start: "14:30", durationMin: 54, difficulty: 7, note: "dobra energia", updateTemplate: false }),
    );
  });
});

describe("draft after reloading the tab", () => {
  const values = () => ["Data", "Start", "Czas trwania"].map((n) => (screen.getByRole("textbox", { name: n }) as HTMLInputElement).value);
  const fill = (name: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

  it("date, start, duration, difficulty and note come back, and disappear after saving", async () => {
    const data = draftData();
    const { unmount } = render(<GymView data={data} />);
    fill("Data", "17.11.2026");
    fill("Start", "18:30");
    fill("Czas trwania", "1:20");
    const finish = await openFinish();
    fireEvent.change(finish.getByRole("textbox"), { target: { value: "ciężko, ale poszło" } });
    unmount();

    render(<GymView data={data} />);
    await waitFor(() => expect(values()).toEqual(["17.11.2026", "18:30", "1:20"]));
    const second = await openFinish();
    expect((second.getByRole("textbox") as HTMLTextAreaElement).value).toBe("ciężko, ale poszło");
    expect(sessionStorage).toHaveLength(1);
    gym.saveGymLog.mockResolvedValue({ ok: true });
    await userEvent.click(second.getByRole("button", { name: /Zapisz trening/ }));
    expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining({ date: "2026-11-17", start: "18:30", durationMin: 80, note: "ciężko, ale poszło" }));
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
  });

  it("does not come back for a workout saved elsewhere in the meantime", async () => {
    const { unmount } = render(<GymView data={draftData()} />);
    fill("Start", "18:30");
    unmount();
    const data = finishedData();
    render(<GymView data={data} />);
    await userEvent.click(button("Edytuj"));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(values()[1]).toBe(data.session.start_local.slice(11, 16));
  });
});
