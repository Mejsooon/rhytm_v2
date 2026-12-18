import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toast, actions } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  actions: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    updateExercise: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);
const { updateSet, addSet, deleteSets, addExercise } = actions;

import { workoutData, SESSION, workoutSet } from "./gym-test-data";
import type { WorkoutData } from "./load-sport";
import { DIPS, BENCH_PRESS } from "./sport-test-data";
import { useGymStore } from "./use-gym-store";

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
});

const undo = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());
// A server response that waits to be called
function deferredResult<T>() {
  let respond!: (v: T) => void;
  return { promise: new Promise<T>((r) => (respond = r)), respond: (v: T) => act(async () => respond(v)) };
}

const benchSets = (r: { current: ReturnType<typeof useGymStore> }) =>
  r.current.exercises.find((e) => e.id === BENCH_PRESS)?.sets ?? [];

describe("useGymStore", () => {
  it("exercises in the order of positions with names, counters and volume", () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    expect(result.current.exercises.map((e) => e.name)).toEqual([
      "Wyciskanie na ławce",
      "Pompki na poręczach",
    ]);
    expect(result.current.volume).toBe(1202.5);
    expect(result.current.doneCount).toBe(3);
    expect(result.current.totalCount).toBe(6);
  });

  it("bodyweight exercise: volume = (profile weight + added weight) × reps", () => {
    const base = workoutData();
    const d = workoutData({
      exercises: base.exercises.map((e) =>
        e.id === DIPS ? { ...e, bodyweight: true } : e,
      ),
      sets: base.sets.map((s) =>
        s.id === "p1"
          ? { ...s, reps: 12 }
          : s.id === "p2"
            ? { ...s, reps: 10, weight_kg: 5 }
            : s,
      ),
    });
    const { result } = renderHook(() => useGymStore(d));
    expect(
      result.current.exercises.find((e) => e.id === DIPS)?.bodyweight,
    ).toBe(true);
    expect(
      result.current.exercises.find((e) => e.id === BENCH_PRESS)?.bodyweight,
    ).toBe(false);
    // 1202.5 (bench press) + 72 × 12 + 77 × 10
    expect(result.current.volume).toBe(1202.5 + 864 + 770);
    // Without a weight in the profile, bodyweight sets do not count for volume
    const withoutWeight = { ...d, profile: { ...d.profile, weightKg: null } };
    const { result: r2 } = renderHook(() => useGymStore(withoutWeight));
    expect(r2.current.volume).toBe(1202.5);
  });

  it("a new library exercise added on the screen has the bodyweight flag", () => {
    addExercise.mockReturnValue(new Promise(() => {}));
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      void result.current.addExercise("Dipy");
    });
    expect(result.current.exercises.at(-1)).toMatchObject({
      name: "Dipy",
      bodyweight: true,
    });
  });

  it("a kg draft counts at once, and committing sends the number", async () => {
    updateSet.mockResolvedValue({ ok: true });
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w1", "kg", "80"));
    expect(result.current.volume).toBe(1262.5);
    expect(result.current.drafts.get("w1")?.kg).toBe("80");
    await act(async () => result.current.commitSet("w1"));
    expect(updateSet).toHaveBeenCalledWith("w1", { weight_kg: 80 });
    expect(result.current.drafts.has("w1")).toBe(false);
    expect(benchSets(result)[0].weight_kg).toBe(80);
  });

  it("an unchanged value sends no save", async () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w1", "reps", "6"));
    await act(async () => result.current.commitSet("w1"));
    expect(updateSet).not.toHaveBeenCalled();
  });

  it("new server data becomes the base, and changes in progress stay applied", async () => {
    let finish!: (v: { ok: true }) => void;
    updateSet.mockReturnValue(new Promise((r) => (finish = r)));
    let data: WorkoutData = workoutData();
    const { result, rerender } = renderHook(() => useGymStore(data));
    act(() => {
      result.current.copyPrevious("w4", workoutData().sets[0], "wr");
    });
    expect(result.current.doneCount).toBe(4);

    // The server added a set (such as from another tab)
    data = workoutData({
      sets: [
        ...workoutData().sets,
        workoutSet("w5", SESSION, BENCH_PRESS, 1, 5, 72.5, 3, true),
      ],
    });
    rerender();
    expect(result.current.totalCount).toBe(7);
    expect(result.current.doneCount).toBe(5);

    await act(async () => finish({ ok: true }));
    // A change confirmed after new data stays applied (no flash of the old value)…
    expect(result.current.doneCount).toBe(5);

    // …until the next server data (the refresh after this action already has it)
    const withoutW4 = workoutData().sets.concat(
      workoutSet("w5", SESSION, BENCH_PRESS, 1, 5, 72.5, 3, true),
    );
    data = workoutData({ sets: withoutW4 });
    rerender();
    expect(result.current.doneCount).toBe(4);
  });

  it("a confirmed \"+ Seria\" after new data does not duplicate the set from the server", async () => {
    let finish!: (v: { ok: true; id: string }) => void;
    addSet.mockReturnValue(new Promise((r) => (finish = r)));
    let data: WorkoutData = workoutData();
    const { result, rerender } = renderHook(() => useGymStore(data));
    act(() => {
      void result.current.addSet(BENCH_PRESS);
    });
    // The refresh after the action comes before its result and already has the set w5
    data = workoutData({
      sets: [
        ...workoutData().sets,
        workoutSet("w5", SESSION, BENCH_PRESS, 1, 5, 72.5, 4, false),
      ],
    });
    rerender();
    await act(async () => finish({ ok: true, id: "w5" }));
    expect(benchSets(result).map((s) => s.id)).toEqual([
      "w1",
      "w2",
      "w3",
      "w4",
      "w5",
    ]);
  });

  it("\"+ Seria\": a temporary set gets the id from the server", async () => {
    addSet.mockResolvedValue({ ok: true, id: "w5" });
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    let promise!: Promise<void>;
    act(() => {
      promise = result.current.addSet(BENCH_PRESS);
    });
    const temporary = benchSets(result)[4];
    expect(temporary.id.startsWith("tmp-")).toBe(true);
    expect(temporary).toMatchObject({ weight_kg: null, reps: null, done: false });
    await act(async () => promise);
    expect(benchSets(result)[4].id).toBe("w5");
  });

  it("a temporary set sends no changes until it has an id from the server", () => {
    addSet.mockReturnValue(new Promise(() => {}));
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      void result.current.addSet(BENCH_PRESS);
    });
    const id = benchSets(result)[4].id;
    act(() => {
      void result.current.commitSet(id, { reps: "5" });
      void result.current.deleteSet(id);
    });
    expect(updateSet).not.toHaveBeenCalled();
    expect(deleteSets).not.toHaveBeenCalled();
  });

  it("new exercise: 3 empty sets at the end, with the exercise id after success", async () => {
    addExercise.mockResolvedValue({ ok: true, id: "e-nowe" });
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    let promise!: Promise<void>;
    act(() => {
      promise = result.current.addExercise("Martwy ciąg");
    });
    const lastExercise = result.current.exercises.at(-1)!;
    expect(lastExercise.name).toBe("Martwy ciąg");
    expect(lastExercise.sets).toHaveLength(3);
    expect(
      lastExercise.sets.every((s) => s.weight_kg === null && s.reps === null),
    ).toBe(true);
    await act(async () => promise);
    expect(result.current.exercises.at(-1)).toMatchObject({
      id: "e-nowe",
      name: "Martwy ciąg",
    });
  });

  it("an exercise added when the new data already has it is not duplicated", () => {
    addExercise.mockReturnValue(new Promise(() => {}));
    let data: WorkoutData = workoutData();
    const { result, rerender } = renderHook(() => useGymStore(data));
    act(() => {
      void result.current.addExercise("martwy ciąg");
    });
    data = workoutData({
      exercises: [
        ...workoutData().exercises,
        {
          id: "e-nowe",
          user_id: "u1",
          name: "Martwy ciąg",
          muscle_group: "plecy",
          created_at: null,
          bodyweight: false,
          kind: null,
          equipment: null,
          note: null,
          rest_s: null,
          hidden: false,
        },
      ],
      sets: [
        ...workoutData().sets,
        workoutSet("m1", SESSION, "e-nowe", 3, 1, null, null, false),
      ],
    });
    rerender();
    expect(
      result.current.exercises.filter(
        (e) => e.name.toLowerCase() === "martwy ciąg",
      ),
    ).toHaveLength(1);
  });

  it("an exception in the action reverts the deletion of an empty set and shows a toast", async () => {
    deleteSets.mockRejectedValue(new Error("sieć"));
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w4"));
    expect(benchSets(result)).toHaveLength(4);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });
});

describe("saving sets", () => {
  it("quick corrections of the same set go one by one and the last value stays", async () => {
    const first = deferredResult<{ ok: true }>();
    updateSet.mockReturnValueOnce(first.promise);
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    for (const kg of ["80", "90", "80"]) {
      act(() => result.current.setDraft("w1", "kg", kg));
      await act(async () => void result.current.commitSet("w1"));
    }
    expect(updateSet).toHaveBeenCalledTimes(1);
    await first.respond({ ok: true });
    expect(updateSet.mock.calls).toEqual([
      ["w1", { weight_kg: 80 }],
      ["w1", { weight_kg: 90 }],
      ["w1", { weight_kg: 80 }],
    ]);
    expect(benchSets(result)[0].weight_kg).toBe(80);
    expect(result.current.drafts.has("w1")).toBe(false);
  });

  it("flush sends an uncommitted field and waits for the save in progress", async () => {
    const write = deferredResult<{ ok: true }>();
    updateSet.mockReturnValue(write.promise);
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    const settled = vi.fn();
    await act(async () => void result.current.flush().then(settled));
    expect(updateSet).toHaveBeenCalledWith("w4", { reps: 5 });
    expect(settled).not.toHaveBeenCalled();
    await write.respond({ ok: true });
    expect(settled).toHaveBeenCalledWith(true);
  });

  it("a save that fails during the wait gives false; the text stays, and the next flush sends it again", async () => {
    const write = deferredResult<{ ok: false; message: string }>();
    updateSet.mockReturnValueOnce(write.promise);
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    await act(async () => void result.current.commitSet("w4"));
    const settled = vi.fn();
    await act(async () => void result.current.flush().then(settled));
    // The same value is already on its way, so flush does not send it again
    expect(updateSet).toHaveBeenCalledTimes(1);
    await write.respond({ ok: false, message: "x" });
    expect(settled).toHaveBeenCalledWith(false);
    expect(result.current.drafts.get("w4")).toEqual({ reps: "5" });
    expect(result.current.failed.has("w4")).toBe(true);

    let second: boolean | undefined;
    await act(async () => void (second = await result.current.flush()));
    expect(second).toBe(true);
    expect(updateSet).toHaveBeenCalledTimes(2);
    expect(result.current.failed.has("w4")).toBe(false);
  });

  it("an unreadable value stays in the field and holds flush back", async () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "pięć"));
    await act(async () => void result.current.commitSet("w4"));
    expect(updateSet).not.toHaveBeenCalled();
    expect(result.current.isInvalid("w4", "reps")).toBe(true);
    let flushed: boolean | undefined;
    await act(async () => void (flushed = await result.current.flush()));
    expect(flushed).toBe(false);
  });

  it("the time of a distance exercise is sent together with the saved distance", async () => {
    const base = workoutData();
    const d = workoutData({ sets: base.sets.map((s) => (s.id === "w4" ? { ...s, distance_km: 2.5, duration_s: 600 } : s)) });
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "time", ""));
    await act(async () => void result.current.commitSet("w4"));
    expect(updateSet).toHaveBeenCalledWith("w4", { duration_s: null, distance_km: 2.5 });
  });

  it("leaving the screen and hiding the tab send an uncommitted field", async () => {
    const d = workoutData();
    const { result, unmount } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    const view = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    view.mockRestore();
    expect(updateSet).toHaveBeenLastCalledWith("w4", { reps: 5 });
    act(() => result.current.setDraft("w4", "reps", "6"));
    unmount();
    await act(async () => {});
    expect(updateSet).toHaveBeenLastCalledWith("w4", { reps: 6 });
  });

  it("going back to the old value after an error is sent too, because the lost save may have reached the database", async () => {
    updateSet.mockRejectedValueOnce(new Error("sieć"));
    actions.updateExercise.mockRejectedValueOnce(new Error("sieć"));
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      result.current.setDraft("w1", "kg", "80");
      result.current.setNote(BENCH_PRESS, "łopatki");
    });
    await act(async () => void (await result.current.flush()));
    expect([...result.current.failed].sort()).toEqual([BENCH_PRESS, "w1"].sort());
    act(() => {
      result.current.setDraft("w1", "kg", "70");
      result.current.setNote(BENCH_PRESS, "");
    });
    await act(async () => {
      void result.current.commitSet("w1");
      void result.current.commitNote(BENCH_PRESS);
    });
    expect(updateSet).toHaveBeenLastCalledWith("w1", { weight_kg: 70 });
    expect(actions.updateExercise).toHaveBeenLastCalledWith(BENCH_PRESS, { note: "" });
    expect(result.current.failed.size).toBe(0);
  });

  it("a note stays after an error and flush sends it again", async () => {
    actions.updateExercise.mockResolvedValueOnce({ ok: false, message: "x" });
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setNote(BENCH_PRESS, "łopatki"));
    await act(async () => void result.current.commitNote(BENCH_PRESS));
    expect(result.current.failed.has(BENCH_PRESS)).toBe(true);
    await act(async () => void (await result.current.flush()));
    expect(actions.updateExercise).toHaveBeenCalledTimes(2);
    expect(result.current.noteOf(BENCH_PRESS)).toBe("łopatki");
    expect(result.current.failed.size).toBe(0);
  });
});

describe("deleting and order", () => {
  it("a filled set disappears with \"Cofnij\", and flush finishes the deletion", async () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w3"));
    expect(benchSets(result).map((s) => s.id)).toEqual(["w1", "w2", "w4"]);
    expect(deleteSets).not.toHaveBeenCalled();
    await undo();
    expect(benchSets(result)[2]).toMatchObject({ id: "w3", reps: 5 });

    await act(async () => result.current.deleteSet("w3"));
    await act(async () => void (await result.current.flush()));
    expect(deleteSets).toHaveBeenCalledWith(["w3"]);
  });

  const undoInToast = (text: RegExp) =>
    act(async () => toast.mock.calls.find(([t]) => text.test(t))![1].action.onClick());
  const twoSets = () => workoutData({ sets: workoutData().sets.filter((s) => ["w1", "w2", "p1", "p2"].includes(s.id)) });

  it("\"Cofnij\" of one set after deleting the last one: the restored one stays, only the second disappears", async () => {
    const d = twoSets();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w1"));
    await act(async () => result.current.deleteSet("w2"));
    expect(benchSets(result)).toHaveLength(0);
    await undoInToast(/^Usunięto serię 1/);
    act(() => result.current.setDraft("w1", "reps", "9"));
    let succeeded: boolean | undefined;
    await act(async () => void (succeeded = await result.current.flush()));
    expect(succeeded).toBe(true);
    expect(deleteSets.mock.calls).toEqual([[["w2"]]]);
    expect(updateSet).toHaveBeenCalledWith("w1", { reps: 9 });
    expect(benchSets(result)).toMatchObject([{ id: "w1", weight_kg: 70, reps: 9 }]);
  });

  it("\"Cofnij\" of a set after \"Usuń z treningu\" restores only that set", async () => {
    const d = twoSets();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w1"));
    await act(async () => result.current.removeExercise(result.current.exercises[0]));
    await undoInToast(/^Usunięto serię 1/);
    await act(async () => void (await result.current.flush()));
    expect(deleteSets.mock.calls).toEqual([[["w2"]]]);
    expect(benchSets(result).map((s) => s.id)).toEqual(["w1"]);
  });

  it("an exercise removed and added right away: the removal goes first, and the exercise is visible", async () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.removeExercise(result.current.exercises[0]));
    await act(async () => result.current.addExercise("Wyciskanie na ławce"));
    expect(deleteSets.mock.invocationCallOrder[0]).toBeLessThan(addExercise.mock.invocationCallOrder[0]);
    expect(result.current.exercises.at(-1)).toMatchObject({ name: "Wyciskanie na ławce" });
    expect(result.current.exercises.at(-1)!.sets).toHaveLength(3);
  });

  it("\"Przesuń wyżej\" changes the order at once, and an error reverts it", async () => {
    const d = workoutData();
    const { result } = renderHook(() => useGymStore(d));
    const names = () => result.current.exercises.map((e) => e.id);
    await act(async () => result.current.moveUp(DIPS));
    expect(actions.moveExercise).toHaveBeenCalledWith(SESSION, DIPS, BENCH_PRESS);
    expect(names()).toEqual([DIPS, BENCH_PRESS]);
    actions.moveExercise.mockResolvedValue({ ok: false, message: "x" });
    await act(async () => result.current.moveUp(BENCH_PRESS));
    expect(names()).toEqual([DIPS, BENCH_PRESS]);
    expect(toast.error).toHaveBeenCalledWith("x");
  });

  it("a change of the whole workout waits for the save in progress, and abandoned text does not return to the database", async () => {
    const write = deferredResult<{ ok: true }>();
    updateSet.mockReturnValueOnce(write.promise);
    const d = workoutData();
    const { result, unmount } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    await act(async () => void result.current.commitSet("w4"));
    act(() => result.current.setDraft("w3", "reps", "9"));
    const action = vi.fn().mockResolvedValue({ ok: true });
    let finished!: Promise<unknown>;
    await act(async () => void (finished = result.current.replaceAll(action).then(unmount)));
    expect(action).not.toHaveBeenCalled();
    await write.respond({ ok: true });
    await act(async () => void (await finished));
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(updateSet).toHaveBeenCalledTimes(1);
  });
});
