import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, from, revalidatePath, remove, refreshGoalAfterWeight } = vi.hoisted(() => ({
  refreshGoalAfterWeight: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from,
    storage: { from: () => ({ remove }) },
  }),
}));
vi.mock("@/features/food/goal-actions", () => ({ refreshGoalAfterWeight }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { fakeTable } from "@/test-utils/fake-supabase";
import { removeAvatar, saveAvatar, saveClock, saveGoals, saveProfile, saveTrackedSports } from "./actions";

const profile = {
  display_name: "  Ala  ",
  timezone: "Europe/Warsaw",
  weight_kg: 72.5,
  height_cm: "",
};
const goals = {
  sleep_goal_min: 480,
  workouts_goal_on: true,
  km_goal_on: true,
  weekly_workouts_goal: 3,
  weekly_km_goal: 25,
  currency: "PLN" as const,
  week_start: "mon" as const,
};

describe("settings: actions", () => {
  const update = vi.fn();
  const eq = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    from.mockReturnValue(Object.assign(fakeTable({ data: null, single: { weight_kg: 72.5 } }), { update }));
    update.mockReturnValue({ eq });
    eq.mockResolvedValue({ error: null });
  });

  it("saveProfile with weight 20 gives a field error, no update", async () => {
    const result = await saveProfile({ ...profile, weight_kg: 20 });
    expect(result).toEqual({
      ok: false,
      message: "Podaj liczbę 30–250.",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("saveProfile with valid data updates with the trimmed name and refreshes the layout", async () => {
    const result = await saveProfile(profile);
    expect(result).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(update).toHaveBeenCalledWith({
      display_name: "Ala",
      timezone: "Europe/Warsaw",
      weight_kg: 72.5,
      height_cm: null,
    });
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("saveClock saves the time format and refreshes the layout", async () => {
    expect(await saveClock("12")).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(update).toHaveBeenCalledWith({ clock: "12" });
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("saveClock with an unknown format gives a validation error, no update", async () => {
    const result = await saveClock("13" as never);
    expect(result.ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it("saveClock: a database error gives ok: false", async () => {
    eq.mockResolvedValue({ error: { message: "x" } });
    expect(await saveClock("24")).toEqual({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("saveProfile: a changed weight recomputes macro goals, the same one does not; a failed recompute restores the old weight", async () => {
    refreshGoalAfterWeight.mockResolvedValue({ ok: true });
    from.mockReturnValue(Object.assign(fakeTable({ data: null, single: { weight_kg: 72.5 } }), { update }));
    expect(await saveProfile(profile)).toEqual({ ok: true });
    expect(refreshGoalAfterWeight).not.toHaveBeenCalled();
    expect(await saveProfile({ ...profile, weight_kg: 80 })).toEqual({ ok: true });
    expect(refreshGoalAfterWeight).toHaveBeenCalledOnce();

    refreshGoalAfterWeight.mockResolvedValue({ ok: false, message: "x" });
    expect((await saveProfile({ ...profile, weight_kg: 80 })).ok).toBe(false);
    expect(update).toHaveBeenLastCalledWith({ weight_kg: 72.5 });
  });

  it("saveProfile without a session redirects to sign-in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveProfile(profile)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("saveProfile: a database error gives ok: false with a general message", async () => {
    eq.mockResolvedValue({ error: { message: "x" } });
    const result = await saveProfile(profile);
    expect(result).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("saveGoals with 0 km gives a field error, no update", async () => {
    const result = await saveGoals({ ...goals, weekly_km_goal: 0 });
    expect(result).toEqual({
      ok: false,
      message: "Podaj liczbę 1–300.",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("saveGoals with 15 workouts gives a field error, no update", async () => {
    const result = await saveGoals({ ...goals, weekly_workouts_goal: 15 });
    expect(result).toEqual({
      ok: false,
      message: "Podaj liczbę 1–14.",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("saveGoals saves only the given fields and turns km with a comma into a number", async () => {
    expect(await saveGoals({ weekly_km_goal: "22,5" })).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ weekly_km_goal: 22.5 });
    expect(await saveGoals({ sleep_bedtime: "22:30" })).toEqual({ ok: true });
    expect(update).toHaveBeenLastCalledWith({ sleep_bedtime: "22:30" });
  });

  it("saveGoals: an unknown field is refused, and missing both goals explains the database reason", async () => {
    expect((await saveGoals({ plan: "pro" } as never)).ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
    eq.mockResolvedValue({ error: { message: 'violates check constraint "profiles_training_goal_on_check"' } });
    expect(await saveGoals({ km_goal_on: false })).toEqual({ ok: false, message: "Zostaw cel treningów albo kilometrów biegu." });
  });

  it("saveGoals saves the learning goal when given", async () => {
    expect(await saveGoals({ ...goals, learn_goal_hours: 7 })).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ ...goals, learn_goal_hours: 7 });
  });

  it("saveGoals with valid data updates the goals", async () => {
    const result = await saveGoals(goals);
    expect(result).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith(goals);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  describe("profile photo", () => {
    const select = vi.fn();
    const selectEq = vi.fn();
    const maybeSingle = vi.fn();

    beforeEach(() => {
      // from("profiles"): select("avatar_path").eq().maybeSingle() and update().eq()
      from.mockReturnValue({ select, update });
      select.mockReturnValue({ eq: selectEq });
      selectEq.mockReturnValue({ maybeSingle });
      maybeSingle.mockResolvedValue({
        data: { avatar_path: null },
        error: null,
      });
      remove.mockResolvedValue({ error: null });
    });

    it("saveAvatar: a foreign path or traversal gives an error, nothing saved or removed", async () => {
      const bad = [
        "u2/avatar.png",
        "u1/../u2/avatar.png",
        "u1/avatar.gif",
        "u1/x/avatar.png",
        "../u1/avatar.png",
      ];
      for (const pathname of bad) {
        const result = await saveAvatar(pathname);
        expect(result).toEqual({
          ok: false,
          error: "Nie udało się wgrać zdjęcia.",
        });
      }
      expect(update).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });

    it("saveAvatar: a valid path updates avatar_path and refreshes the layout", async () => {
      const result = await saveAvatar("u1/avatar.png");
      expect(result).toEqual({ ok: true });
      expect(update).toHaveBeenCalledWith({ avatar_path: "u1/avatar.png" });
      expect(eq).toHaveBeenCalledWith("user_id", "u1");
      expect(remove).not.toHaveBeenCalled();
      expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    });

    it("saveAvatar: the same extension as before keeps the file", async () => {
      maybeSingle.mockResolvedValue({
        data: { avatar_path: "u1/avatar.png" },
        error: null,
      });
      await saveAvatar("u1/avatar.png");
      expect(remove).not.toHaveBeenCalled();
    });

    it("saveAvatar: another extension than before removes the old file", async () => {
      maybeSingle.mockResolvedValue({
        data: { avatar_path: "u1/avatar.png" },
        error: null,
      });
      const result = await saveAvatar("u1/avatar.jpg");
      expect(result).toEqual({ ok: true });
      expect(remove).toHaveBeenCalledWith(["u1/avatar.png"]);
      expect(update).toHaveBeenCalledWith({ avatar_path: "u1/avatar.jpg" });
    });

    it("saveAvatar: a database error gives ok: false, no refresh", async () => {
      eq.mockResolvedValue({ error: { message: "x" } });
      const result = await saveAvatar("u1/avatar.png");
      expect(result).toEqual({
        ok: false,
        error: "Nie udało się wgrać zdjęcia.",
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("saveAvatar without a session redirects to sign-in", async () => {
      getUser.mockResolvedValue({ data: { user: null } });
      await expect(saveAvatar("u1/avatar.png")).rejects.toThrow(
        "REDIRECT:/logowanie",
      );
    });

    it("removeAvatar: removes the file from the bucket and clears avatar_path", async () => {
      maybeSingle.mockResolvedValue({
        data: { avatar_path: "u1/avatar.webp" },
        error: null,
      });
      const result = await removeAvatar();
      expect(result).toEqual({ ok: true });
      expect(remove).toHaveBeenCalledWith(["u1/avatar.webp"]);
      expect(update).toHaveBeenCalledWith({ avatar_path: null });
      expect(eq).toHaveBeenCalledWith("user_id", "u1");
      expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    });

    it("removeAvatar: a failed file removal gives ok: false, avatar_path unchanged", async () => {
      maybeSingle.mockResolvedValue({
        data: { avatar_path: "u1/avatar.webp" },
        error: null,
      });
      remove.mockResolvedValue({ error: { message: "x" } });
      const result = await removeAvatar();
      expect(result).toEqual({
        ok: false,
        error: "Nie udało się usunąć zdjęcia.",
      });
      expect(update).not.toHaveBeenCalled();
    });

    it("removeAvatar without a session redirects to sign-in", async () => {
      getUser.mockResolvedValue({ data: { user: null } });
      await expect(removeAvatar()).rejects.toThrow("REDIRECT:/logowanie");
    });
  });
});

describe("saveTrackedSports", () => {
  const update = vi.fn();
  const eq = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    from.mockReturnValue({ update });
    update.mockReturnValue({ eq });
    eq.mockResolvedValue({ error: null });
  });

  it("saves tracked sports and refreshes the layout", async () => {
    const sports = { run: { on: true, goal: null }, "pole dance": { on: true, goal: 2 } };
    expect(await saveTrackedSports(sports)).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(update).toHaveBeenCalledWith({ tracked_sports: sports });
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("refuses a selection without any sport", async () => {
    const result = await saveTrackedSports({ run: { on: false, goal: null }, gym: { on: false, goal: null } });
    expect(result).toEqual({ ok: false, message: "Zaznacz co najmniej jeden sport." });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses goals 0 and 15", async () => {
    for (const goal of [0, 15]) {
      const result = await saveTrackedSports({ tenis: { on: true, goal } });
      expect(result.ok).toBe(false);
    }
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a sport name that is too long", async () => {
    const result = await saveTrackedSports({ ["x".repeat(41)]: { on: true, goal: null } });
    expect(result.ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
