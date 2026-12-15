import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { saveActivity, saveKindColor, type ActivityInput } from "./activity-actions";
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

  it("zrobiony trening z jutra jest odrzucony (dziś w strefie profilu), plan na jutro przechodzi", async () => {
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z")); // w Warszawie już 19.11
    expect(await saveActivity({ ...wejscie, date: "2026-11-20" })).toEqual({
      ok: false,
      message: "Zrobiony trening nie może być w przyszłości.",
      field: "date",
    });
    expect(tables.sport_sessions.insert).not.toHaveBeenCalled();
    expect(await saveActivity({ ...wejscie, date: "2026-11-19" })).toMatchObject({ ok: true });
    expect(await saveActivity({ ...wejscie, date: "2026-11-20", done: false })).toMatchObject({ ok: true });
  });

  it("saveKindColor dodaje albo zmienia kolor rodzaju z listy, a nieznany i zły kolor odrzuca", async () => {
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

  it("zapisuje sesję i dane: nazwa z rodzaju, kcal z wagi, bez dystansu dla rodzaju bez dystansu", async () => {
    expect(await saveActivity(wejscie)).toEqual({ ok: true, id: "s1" });
    expect(tables.sport_sessions.insert).toHaveBeenCalledWith(
      expect.objectContaining({ type: "other", title: "Tenis", completed: true, note: null }),
    );
    expect(tables.activities.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ session_id: "s1", kind: "Tenis", kcal: 570, distance_km: null }),
      { onConflict: "session_id" },
    );
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
  });

  it("koniec = start + czas trwania, bez czasu nie ma końca", async () => {
    await saveActivity(wejscie);
    expect(tables.sport_sessions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ end_local: "2026-11-17T17:15:00" }));
    await saveActivity({ ...wejscie, done: false, durationS: null });
    expect(tables.sport_sessions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ end_local: null }));
  });

  it("edycja notatki planu zachowuje 90 minut bloku; nowy dzień zdejmuje niezrobiony", async () => {
    const stara = { start_local: "2026-11-17T18:00:00", end_local: "2026-11-17T19:30:00", completed: false };
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: stara });
    tables.activities = fakeTable({ single: { kind: "Tenis", distance_km: null } });
    const plan = { ...wejscie, id: "a1000000-0000-4000-8000-000000000001", done: false, durationS: null, note: "korty" };
    expect(await saveActivity(plan)).toMatchObject({ ok: true });
    const zmiany = vi.mocked(tables.sport_sessions.update).mock.calls[0][0];
    expect(zmiany).toMatchObject({ start_local: "2026-11-17T16:00:00", end_local: "2026-11-17T17:30:00" });
    expect(zmiany).not.toHaveProperty("skipped_at");
    await saveActivity({ ...plan, date: "2026-11-18" });
    expect(tables.sport_sessions.update).toHaveBeenLastCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null }));
  });

  it("edycja zrobionego: ten sam sport i czas zostawia dawne kcal, inny czas liczy od nowa", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: { start_local: "2026-11-17T16:00:00", end_local: "2026-11-17T17:15:00", completed: true } });
    tables.activities = fakeTable({ single: { kind: "Tenis", distance_km: null, duration_s: 4500, kcal: 640 } });
    const edycja = { ...wejscie, id: "a1000000-0000-4000-8000-000000000001", note: "korty" };
    await saveActivity(edycja);
    expect(tables.activities.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ kcal: 640 }), expect.anything());
    await saveActivity({ ...edycja, durationS: 3600 });
    expect(tables.activities.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ kcal: 450 }), expect.anything());
  });

  it("edycja: gdy zapis danych padnie, sesja wraca do stanu sprzed edycji", async () => {
    const stara = { title: "Tenis", start_local: "2026-11-10T16:00:00", end_local: null, note: null, completed: false, show_in_calendar: true, skipped_at: null, skip_reason: null };
    tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: stara });
    tables.activities = fakeTable({ error: { message: "x" } });
    // Odczyt przed edycją się udaje, dopiero zapis pada
    let odczytane = false;
    const zapis = tables.activities;
    const odczyt = fakeTable({ single: { kind: "Tenis", distance_km: null } });
    Object.defineProperty(tables, "activities", { get: () => (odczytane ? zapis : ((odczytane = true), odczyt)) });
    expect((await saveActivity({ ...wejscie, id: "a1000000-0000-4000-8000-000000000001" })).ok).toBe(false);
    expect(tables.sport_sessions.update).toHaveBeenLastCalledWith(stara);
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
    const zapisz = async (a: ActivityInput) => {
      const wynik = await saveActivity(a);
      await new Promise((r) => setTimeout(r, 0));
      return wynik;
    };

    it("trasa dłuższa niż wcześniejsze maksimum tego rodzaju → rekord", async () => {
      loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis("s9", "Bieg w terenie", 50), wpis("s1", "Rower", 42)]);
      expect(await zapisz(rower)).toMatchObject({ ok: true });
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

    it("nazwa z wielką literą w środku albo skrót zostaje bez zmian; długa nazwa mieści się w refie", async () => {
      const dluga = "Jazda na rowerze szosowym po górach Alp"; // 39 znaków, limit schematu to 40
      loadSportAll.mockResolvedValue([wpis("s0", "CrossFit", 3), wpis("s1", "CrossFit", 5)]);
      await zapisz({ ...rower, kind: "CrossFit", distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({ p_title: "Nowy rekord: CrossFit · najdłuższa trasa" }));
      loadSportAll.mockResolvedValue([wpis("s0", "BJJ", 3), wpis("s1", "BJJ", 5)]);
      await zapisz({ ...rower, kind: "BJJ", distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({ p_title: "Nowy rekord: BJJ · najdłuższa trasa" }));
      loadSportAll.mockResolvedValue([wpis("s0", dluga, 3), wpis("s1", dluga, 5)]);
      await zapisz({ ...rower, kind: dluga, distanceKm: 5 });
      expect(rpc).toHaveBeenLastCalledWith("add_event_notification", expect.objectContaining({
        p_ref: `s1:o:${dluga}`,
        p_title: `Nowy rekord: jazda na rowerze szosowym po górach Alp · najdłuższa trasa`,
      }));
      // Najgorszy przypadek: identyfikator sesji (uuid, 36 znaków) i nazwa 40 znaków
      expect(`${"x".repeat(36)}:o:${"x".repeat(40)}`.length).toBeLessThanOrEqual(100);
    });

    describe("edycja", () => {
      const ID = "a1000000-0000-4000-8000-000000000001";
      const edycja = (stara: { kind: string; distance_km: number | null }, completed = true) => {
        tables.sport_sessions = fakeTable({ data: [{ id: "s1" }], single: { id: "s1", completed } });
        tables.activities = fakeTable({ single: stara });
      };

      it("bez poprawy dystansu → bez zdarzenia", async () => {
        edycja({ kind: "Rower", distance_km: 42 });
        loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis(ID, "Rower", 42)]);
        expect(await zapisz({ ...rower, id: ID, note: "x" })).toMatchObject({ ok: true });
        expect(rpc).not.toHaveBeenCalled();
      });

      it("dłuższa trasa niż przed edycją → zdarzenie", async () => {
        edycja({ kind: "Rower", distance_km: 35 });
        loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis(ID, "Rower", 42)]);
        await zapisz({ ...rower, id: ID });
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${ID}:o:Rower` }));
      });

      it("zmiana rodzaju rekordowej aktywności → bez zdarzenia dla nowego rodzaju bez historii", async () => {
        edycja({ kind: "Rower", distance_km: 42 });
        loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis(ID, "Gravel", 42)]);
        await zapisz({ ...rower, kind: "Gravel", id: ID });
        expect(rpc).not.toHaveBeenCalled();
      });

      it("wykonanie zaplanowanej → zdarzenie jak nowa", async () => {
        edycja({ kind: "Rower", distance_km: 42 }, false);
        loadSportAll.mockResolvedValue([wpis("s0", "Rower", 30), wpis(ID, "Rower", 42)]);
        await zapisz({ ...rower, id: ID });
        expect(rpc).toHaveBeenCalledTimes(1);
      });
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
      expect(await zapisz(rower)).toMatchObject({ ok: true });
      expect(blad).toHaveBeenCalled();
      blad.mockRestore();
    });
  });
});
