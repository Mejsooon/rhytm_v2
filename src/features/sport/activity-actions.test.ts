import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { saveActivity, saveKindColor, type ActivityInput } from "./activity-actions";
import type { SportItem } from "./model";

let tables: Record<string, ReturnType<typeof fakeTable>>;
const { rpc, loadSportAll } = vi.hoisted(() => ({ rpc: vi.fn(), loadSportAll: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: (name: string) => tables[name],
    rpc,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("./load-sport", () => ({ loadSportAll }));

const input = {
  kind: "tenis",
  color: "#2f5fd0",
  hasDistance: false,
  done: true,
  date: "2026-11-17",
  start: "16:00",
  durationS: 4500,
  distanceKm: 3,
  difficulty: 6,
  note: " ",
  showInCalendar: true,
};

describe("saveActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    rpc.mockResolvedValue({ data: true, error: null });
    loadSportAll.mockResolvedValue([]);
    tables = {
      profiles: fakeTable({ single: { timezone: "Europe/Warsaw", weight_kg: 72 } }),
      activity_kinds: fakeTable({ data: [] }),
      sport_sessions: fakeTable({ single: { id: "s1" } }),
      activities: fakeTable(),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects a completed workout dated tomorrow (today in the profile time zone), accepts a plan for tomorrow", async () => {
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z")); // already 19.11 in Warsaw
    expect(await saveActivity({ ...input, date: "2026-11-20" })).toEqual({
      ok: false,
      message: "Zrobiony trening nie może być w przyszłości.",
      field: "date",
    });
    expect(tables.sport_sessions.insert).not.toHaveBeenCalled();
    expect(await saveActivity({ ...input, date: "2026-11-19" })).toMatchObject({ ok: true });
    expect(await saveActivity({ ...input, date: "2026-11-20", done: false })).toMatchObject({ ok: true });
  });

  it("saveKindColor adds or changes the color of a listed kind and rejects an unknown kind or a bad color", async () => {
    expect(await saveKindColor("rower", "#be185d")).toEqual({ ok: true });
    expect(tables.activity_kinds.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Rower", color: "#be185d", has_distance: true });
    tables.activity_kinds = fakeTable({ data: [{ id: "k1", name: "Rower", color: "#0e7490", has_distance: true }] });
    expect(await saveKindColor("Rower", "#be185d")).toEqual({ ok: true });
    expect(tables.activity_kinds.update).toHaveBeenCalledWith({ color: "#be185d" });
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
    expect(await saveKindColor("Nieznany", "#be185d")).toMatchObject({ ok: false });
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
    expect(await saveKindColor("Kalistenika", "#be185d", false)).toEqual({ ok: true });
    expect(tables.activity_kinds.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Kalistenika", color: "#be185d", has_distance: false });
    expect(await saveKindColor("Rower", "red")).toMatchObject({ ok: false });
  });

  it("saves the session and data: name from the kind, kcal from the weight, no distance for a kind without distance", async () => {
    expect(await saveActivity(input)).toEqual({ ok: true, id: "s1" });
    expect(tables.sport_sessions.insert).toHaveBeenCalledWith(
      expect.objectContaining({ type: "other", title: "Tenis", completed: true, note: null }),
    );
    expect(tables.activities.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ session_id: "s1", kind: "Tenis", kcal: 570, distance_km: null }),
      { onConflict: "session_id" },
    );
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
  });

  it("end = start + duration, no end without a duration", async () => {
    await saveActivity(input);
    expect(tables.sport_sessions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ end_local: "2026-11-17T17:15:00" }));
    await saveActivity({ ...input, done: false, durationS: null });
    expect(tables.sport_sessions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ end_local: null }));
  });

  it("editing the note of a plan keeps the 90 minute block; a new day clears the missed state", async () => {
    const oldSession = { start_local: "2026-11-17T18:00:00", end_local: "2026-11-17T19:30:00", completed: false };
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: oldSession });
    tables.activities = fakeTable({ single: { kind: "Tenis", distance_km: null } });
    const plan = { ...input, id: "a1000000-0000-4000-8000-000000000001", done: false, durationS: null, note: "korty" };
    expect(await saveActivity(plan)).toMatchObject({ ok: true });
    const changes = vi.mocked(tables.sport_sessions.update).mock.calls[0][0];
    expect(changes).toMatchObject({ start_local: "2026-11-17T16:00:00", end_local: "2026-11-17T17:30:00" });
    expect(changes).not.toHaveProperty("skipped_at");
    await saveActivity({ ...plan, date: "2026-11-18" });
    expect(tables.sport_sessions.update).toHaveBeenLastCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null }));
  });

  it("editing a completed one: the same sport and duration keep the old kcal, another duration counts them again", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: { start_local: "2026-11-17T16:00:00", end_local: "2026-11-17T17:15:00", completed: true } });
    tables.activities = fakeTable({ single: { kind: "Tenis", distance_km: null, duration_s: 4500, kcal: 640 } });
    const edit = { ...input, id: "a1000000-0000-4000-8000-000000000001", note: "korty" };
    await saveActivity(edit);
    expect(tables.activities.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ kcal: 640 }), expect.anything());
    await saveActivity({ ...edit, durationS: 3600 });
    expect(tables.activities.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ kcal: 450 }), expect.anything());
  });

  it("edit: when saving the data fails, the session goes back to the state before the edit", async () => {
    const oldSession = { title: "Tenis", start_local: "2026-11-10T16:00:00", end_local: null, note: null, completed: false, show_in_calendar: true, skipped_at: null, skip_reason: null };
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: oldSession });
    tables.activities = fakeTable({ error: { message: "x" } });
    // The read before the edit succeeds, only the write fails
    let readDone = false;
    const write = tables.activities;
    const read = fakeTable({ single: { kind: "Tenis", distance_km: null } });
    Object.defineProperty(tables, "activities", { get: () => (readDone ? write : ((readDone = true), read)) });
    expect((await saveActivity({ ...input, id: "a1000000-0000-4000-8000-000000000001" })).ok).toBe(false);
    expect(tables.sport_sessions.update).toHaveBeenLastCalledWith(oldSession);
  });

  it("when saving the data fails, the new session disappears", async () => {
    tables.activities = fakeTable({ error: { message: "x" } });
    expect((await saveActivity(input)).ok).toBe(false);
    expect(tables.sport_sessions.delete).toHaveBeenCalled();
  });

  it("rejects a completed one without a duration", async () => {
    expect(await saveActivity({ ...input, durationS: null })).toEqual({ ok: false, message: "Podaj czas trwania." });
  });

  describe("record notification", () => {
    const entry = (id: string, title: string, distanceKm: number | null) =>
      ({ key: `s:${id}`, kind: "other", title, date: "2026-11-10", planned: false, distanceKm, durationS: 3600 }) as SportItem;
    const cycling = { ...input, kind: "Rower", hasDistance: true, distanceKm: 42 };
    // The action does not await the work in after(), so wait until it finishes
    const save = async (a: ActivityInput) => {
      const result = await saveActivity(a);
      await new Promise((r) => setTimeout(r, 0));
      return result;
    };

    it("a route longer than the earlier maximum of that kind → record", async () => {
      loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry("s9", "Bieg w terenie", 50), entry("s1", "Rower", 42)]);
      expect(await save(cycling)).toMatchObject({ ok: true });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith("add_event_notification", {
        p_kind: "record",
        p_ref: "s1:o:Rower",
        p_title: "Nowy rekord: rower · najdłuższa trasa",
        p_body: "Sport · 42,0 km",
        p_url: "/sport",
      });
    });

    it("the first route of a kind or a shorter one → no event", async () => {
      loadSportAll.mockResolvedValue([entry("s0", "Rower", 50), entry("s1", "Rower", 42)]);
      await save(cycling);
      loadSportAll.mockResolvedValue([entry("s1", "Rower", 42)]);
      await save(cycling);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("a name with an inner capital or an acronym stays as it is; a long name fits in the ref", async () => {
      const longName = "Jazda na rowerze szosowym po górach Alp"; // 39 characters, the schema limit is 40
      loadSportAll.mockResolvedValue([entry("s0", "CrossFit", 3), entry("s1", "CrossFit", 5)]);
      await save({ ...cycling, kind: "CrossFit", distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({ p_title: "Nowy rekord: CrossFit · najdłuższa trasa" }));
      loadSportAll.mockResolvedValue([entry("s0", "BJJ", 3), entry("s1", "BJJ", 5)]);
      await save({ ...cycling, kind: "BJJ", distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({ p_title: "Nowy rekord: BJJ · najdłuższa trasa" }));
      loadSportAll.mockResolvedValue([entry("s0", longName, 3), entry("s1", longName, 5)]);
      await save({ ...cycling, kind: longName, distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({
        p_ref: `s1:o:${longName}`,
        p_title: `Nowy rekord: jazda na rowerze szosowym po górach Alp · najdłuższa trasa`,
      }));
      // The worst case: a session id (uuid, 36 characters) and a name of 40 characters
      expect(`${"x".repeat(36)}:o:${"x".repeat(40)}`.length).toBeLessThanOrEqual(100);
    });

    describe("edit", () => {
      const ID = "a1000000-0000-4000-8000-000000000001";
      const edit = (oldSession: { kind: string; distance_km: number | null }, completed = true) => {
        tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: { id: "s1", completed } });
        tables.activities = fakeTable({ single: oldSession });
      };

      it("no better distance → no event", async () => {
        edit({ kind: "Rower", distance_km: 42 });
        loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry(ID, "Rower", 42)]);
        expect(await save({ ...cycling, id: ID, note: "x" })).toMatchObject({ ok: true });
        expect(rpc).not.toHaveBeenCalled();
      });

      it("a longer route than before the edit → event", async () => {
        edit({ kind: "Rower", distance_km: 35 });
        loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry(ID, "Rower", 42)]);
        await save({ ...cycling, id: ID });
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${ID}:o:Rower` }));
      });

      it("changing the kind of a record activity → no event for a new kind without history", async () => {
        edit({ kind: "Rower", distance_km: 42 });
        loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry(ID, "Gravel", 42)]);
        await save({ ...cycling, kind: "Gravel", id: ID });
        expect(rpc).not.toHaveBeenCalled();
      });

      it("completing a planned one → event, like a new one", async () => {
        edit({ kind: "Rower", distance_km: 42 }, false);
        loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry(ID, "Rower", 42)]);
        await save({ ...cycling, id: ID });
        expect(rpc).toHaveBeenCalledTimes(1);
      });
    });

    it("an activity without distance → no event and no read", async () => {
      await save(input);
      expect(loadSportAll).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });

    it("RPC error (old database) → still saved", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
      loadSportAll.mockResolvedValue([entry("s0", "Rower", 30), entry("s1", "Rower", 42)]);
      expect(await save(cycling)).toMatchObject({ ok: true });
      expect(error).toHaveBeenCalled();
      error.mockRestore();
    });
  });
});
