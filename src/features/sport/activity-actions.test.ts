import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { saveActivity } from "./activity-actions";
import type { SportItem } from "./model";

let tables: Record<string, ReturnType<typeof fakeTable>>;
const { rpc, loadSportAll } = vi.hoisted(() => ({ rpc: vi.fn(), loadSportAll: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: (nazwa: string) => tables[nazwa],
    rpc,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("./load-sport", () => ({ loadSportAll }));

const wejscie = {
  kind: "tenis",
  color: "#65a30d",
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
    rpc.mockResolvedValue({ data: true, error: null });
    loadSportAll.mockResolvedValue([]);
    tables = {
      profiles: fakeTable({ single: { weight_kg: 72 } }),
      activity_kinds: fakeTable({ data: [] }),
      sport_sessions: fakeTable({ single: { id: "s1" } }),
      activities: fakeTable(),
    };
  });

  it("zapisuje sesję i dane: nazwa z rodzaju, kcal z wagi, bez dystansu dla rodzaju bez dystansu", async () => {
    expect(await saveActivity(wejscie)).toEqual({ ok: true });
    expect(tables.sport_sessions.insert).toHaveBeenCalledWith(
      expect.objectContaining({ type: "other", title: "Tenis", completed: true, note: null }),
    );
    expect(tables.activities.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ session_id: "s1", kind: "Tenis", kcal: 657, distance_km: null }),
      { onConflict: "session_id" },
    );
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
  });

  it("gdy zapis danych padnie, nowa sesja znika", async () => {
    tables.activities = fakeTable({ error: { message: "x" } });
    expect((await saveActivity(wejscie)).ok).toBe(false);
    expect(tables.sport_sessions.delete).toHaveBeenCalled();
  });

  it("wykonana bez czasu jest odrzucana", async () => {
    expect(await saveActivity({ ...wejscie, durationS: null })).toEqual({ ok: false, message: "Podaj czas trwania." });
  });

  describe("powiadomienie o rekordzie", () => {
    const wpis = (id: string, title: string, distanceKm: number | null) =>
      ({ key: `s:${id}`, kind: "other", title, date: "2026-11-10", planned: false, distanceKm, durationS: 3600 }) as SportItem;
    const rower = { ...wejscie, kind: "Rower", hasDistance: true, distanceKm: 42 };
    // Praca w after() nie jest awaitowana przez akcję — czekamy, aż dokończy
    const zapisz = async (a: typeof wejscie) => {
      const wynik = await saveActivity(a);
      await new Promise((r) => setTimeout(r, 0));
      return wynik;
    };

    it("trasa dłuższa niż wcześniejsze maksimum tego rodzaju → rekord", async () => {
      loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis("s9", "Bieg w terenie", 50), wpis("s1", "Rower", 42)]);
      expect(await zapisz(rower)).toEqual({ ok: true });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith("add_event_notification", {
        p_kind: "record",
        p_ref: "s1:o:Rower",
        p_title: "Nowy rekord: rower · najdłuższa trasa",
        p_body: "Sport · 42,0 km",
        p_url: "/sport",
      });
    });

    it("pierwsza trasa rodzaju albo krótsza → bez zdarzenia", async () => {
      loadSportAll.mockResolvedValue([wpis("s0", "Rower", 50), wpis("s1", "Rower", 42)]);
      await zapisz(rower);
      loadSportAll.mockResolvedValue([wpis("s1", "Rower", 42)]);
      await zapisz(rower);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("aktywność bez dystansu → bez zdarzenia i bez odczytu", async () => {
      await zapisz(wejscie);
      expect(loadSportAll).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });

    it("błąd RPC (stara baza) → zapis i tak ok", async () => {
      const blad = vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
      loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis("s1", "Rower", 42)]);
      expect(await zapisz(rower)).toEqual({ ok: true });
      expect(blad).toHaveBeenCalled();
      blad.mockRestore();
    });
  });
});
