import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { runKcal, type SportItem } from "./model";

const { getUser, from, rpc, revalidatePath, loadSportAll } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadSportAll: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("./load-sport", async (oryginal) => ({ ...(await oryginal<typeof import("./load-sport")>()), loadSportAll }));

import {
  addExercise,
  addSet,
  createGymSession,
  deleteSession,
  deleteSet,
  deleteTemplate,
  finishWorkout,
  planGymSession,
  removeExercise,
  renameExercise,
  saveRun,
  saveSessionAsTemplate,
  saveTemplate,
  setExerciseBodyweight,
  skipTemplateOccurrence,
  updateSet,
  copyWorkout,
  discardWorkout,
  saveExercise,
  startWorkout,
  updateExercise,
} from "./actions";
import { moveSession } from "./session-actions";

const SESJA = "b1000000-0000-4000-8000-000000000001";
const SZABLON = "c1000000-0000-4000-8000-000000000001";
const PRZYSIAD = "d1000000-0000-4000-8000-000000000001";
const MARTWY = "d1000000-0000-4000-8000-000000000002";
const LAWKA = "d1000000-0000-4000-8000-000000000003";
const SERIA = "e1000000-0000-4000-8000-000000000001";

type Fake = ReturnType<typeof fakeTable>;
// Tabela może mieć kolejkę atrap: kolejne from(nazwa) dostają kolejne atrapy (ostatnia zostaje)
let tables: Record<string, Fake | Fake[]>;

const bieg = {
  kind: "easy" as const,
  date: "2026-11-18",
  start: "07:00",
  distanceKm: 10,
  durationS: null as number | null,
  difficulty: null as number | null,
  note: "",
  showInCalendar: true,
  plannedMin: null as number | null,
  feeling: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // 11:00 w Warszawie
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  loadSportAll.mockResolvedValue([]);
  tables = {
    profiles: fakeTable({
      single: { timezone: "Europe/Warsaw", weight_kg: 70 },
    }),
    sport_sessions: fakeTable({ data: [{ id: SESJA }], single: { id: SESJA } }),
    runs: fakeTable(),
    exercises: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    workout_templates: fakeTable({ single: { id: SZABLON } }),
    workout_template_items: fakeTable({ data: [] }),
    template_skips: fakeTable(),
  };
  from.mockImplementation((nazwa: string) => {
    const t = tables[nazwa];
    if (!Array.isArray(t)) return t;
    return t.length > 1 ? t.shift() : t[0];
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("bez sesji", () => {
  it.each([
    ["saveRun", () => saveRun(bieg)],
    ["deleteSession", () => deleteSession(SESJA)],
    [
      "skipTemplateOccurrence",
      () => skipTemplateOccurrence(SZABLON, "2026-11-20"),
    ],
    [
      "createGymSession",
      () => createGymSession({ date: "2026-11-18", start: "17:00" }),
    ],
    ["addExercise", () => addExercise(SESJA, "Przysiad")],
    ["updateSet", () => updateSet(SERIA, { done: true })],
    ["addSet", () => addSet(SESJA, PRZYSIAD)],
    ["deleteSet", () => deleteSet(SERIA)],
    ["removeExercise", () => removeExercise(SESJA, PRZYSIAD)],
    ["finishWorkout", () => finishWorkout(SESJA)],
    ["startWorkout", () => startWorkout(SESJA)],
    ["discardWorkout", () => discardWorkout(SESJA)],
    ["copyWorkout", () => copyWorkout(SESJA)],
    ["saveExercise", () => saveExercise({ name: "Plank", kind: "dur", group: "", equipment: "" })],
    ["updateExercise", () => updateExercise(PRZYSIAD, { rest_s: 60 })],
    [
      "saveTemplate",
      () =>
        saveTemplate({
          name: "Push",
          weekdays: [],
          startTime: "17:00",
          items: [],
        }),
    ],
    ["deleteTemplate", () => deleteTemplate(SZABLON)],
    ["saveSessionAsTemplate", () => saveSessionAsTemplate(SESJA, "Push")],
    ["renameExercise", () => renameExercise(PRZYSIAD, "Przysiad")],
    ["setExerciseBodyweight", () => setExerciseBodyweight(PRZYSIAD, true)],
  ])("%s przekierowuje na /logowanie", async (_nazwa, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("saveRun", () => {
  it("bez czasu zapisuje plan: duration_s i kcal null", async () => {
    const w = await saveRun(bieg);
    expect(w).toEqual({ ok: true, id: SESJA });
    const sesje = tables.sport_sessions as Fake;
    expect(sesje.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        type: "run",
        title: "Spokojny",
        start_local: "2026-11-18T07:00:00",
        completed: false,
        show_in_calendar: true,
        note: null,
      }),
    );
    expect((tables.runs as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESJA,
        kind: "easy",
        distance_km: 10,
        duration_s: null,
        kcal: null,
        weight_kg_snapshot: null,
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
    expect(revalidatePath).toHaveBeenCalledWith("/kalendarz");
  });

  it("z czasem liczy kcal z wagi profilu i zapisuje weight_kg_snapshot", async () => {
    await saveRun({ ...bieg, durationS: 3000, kind: "tempo" });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Tempo", completed: true }),
    );
    expect((tables.runs as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        duration_s: 3000,
        kcal: runKcal(10, 3000, 70),
        weight_kg_snapshot: 70,
      }),
    );
  });

  it("dystans 0 przy czasie → błąd pola distanceKm, bez zapisu", async () => {
    const w = await saveRun({ ...bieg, distanceKm: 0, durationS: 3000 });
    expect(w).toMatchObject({ ok: false, field: "distanceKm" });
    expect((tables.sport_sessions as Fake).insert).not.toHaveBeenCalled();
  });

  it("brak dystansu przy czasie → błąd pola distanceKm", async () => {
    const w = await saveRun({ ...bieg, distanceKm: null, durationS: 3000 });
    expect(w).toMatchObject({ ok: false, field: "distanceKm" });
  });

  it("plan bez dystansu jest dozwolony", async () => {
    const w = await saveRun({ ...bieg, distanceKm: null });
    expect(w.ok).toBe(true);
  });

  it("edycja zachowuje wagę z chwili biegu", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 65 } });
    const w = await saveRun({ ...bieg, id: SESJA, durationS: 3000 });
    expect(w).toEqual({ ok: true, id: SESJA });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalled();
    expect((tables.runs as Fake).upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESJA,
        weight_kg_snapshot: 65,
        kcal: runKcal(10, 3000, 65),
      }),
      { onConflict: "session_id" },
    );
  });
});

describe("saveRun — koniec, samopoczucie i nieudany zapis", () => {
  it("wynik biegu ze startem po końcu planu zapisuje nowy koniec", async () => {
    await saveRun({ ...bieg, id: SESJA, start: "19:30", durationS: 3000, feeling: "great" });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-11-18T19:30:00", end_local: "2026-11-18T20:20:00", skipped_at: null, skip_reason: null }),
    );
    expect((tables.runs as Fake).upsert).toHaveBeenCalledWith(expect.objectContaining({ feeling: "great" }), expect.anything());
  });

  it("plan 8 km w 5:45 ma koniec po 46 minutach", async () => {
    await saveRun({ ...bieg, distanceKm: 8, plannedMin: 46 });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(expect.objectContaining({ end_local: "2026-11-18T07:46:00" }));
  });

  it("plan bez czasu nie ma końca i nie rusza niezrobionego", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA }], single: { start_local: "2026-11-18T07:00:00", end_local: null, completed: false } });
    await saveRun({ ...bieg, id: SESJA });
    const zmiany = vi.mocked((tables.sport_sessions as Fake).update).mock.calls[0][0];
    expect(zmiany.end_local).toBeNull();
    expect(zmiany).not.toHaveProperty("skipped_at");
  });

  it("edycja notatki planu zachowuje długość bloku; nowy dzień zdejmuje niezrobiony", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESJA }],
      single: { start_local: "2026-11-18T18:00:00", end_local: "2026-11-18T19:30:00", completed: false },
    });
    await saveRun({ ...bieg, id: SESJA, note: "las" });
    const t = tables.sport_sessions as Fake;
    expect(t.update).toHaveBeenLastCalledWith(expect.objectContaining({ start_local: "2026-11-18T07:00:00", end_local: "2026-11-18T08:30:00" }));
    expect(vi.mocked(t.update).mock.calls[0][0]).not.toHaveProperty("skipped_at");
    await saveRun({ ...bieg, id: SESJA, date: "2026-11-19" });
    expect(t.update).toHaveBeenLastCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null }));
  });

  it("edycja: gdy wynik się nie zapisze, sesja wraca do planu", async () => {
    const stara = { title: "Spokojny", start_local: "2026-11-18T07:00:00", end_local: null, note: null, completed: false, show_in_calendar: true, skipped_at: null, skip_reason: null };
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA }], single: stara });
    tables.runs = [fakeTable({ single: null }), fakeTable({ error: { message: "x" } })];
    expect(await saveRun({ ...bieg, id: SESJA, durationS: 3000 })).toMatchObject({ ok: false });
    expect((tables.sport_sessions as Fake).update).toHaveBeenLastCalledWith(stara);
  });
});

describe("saveRun — powiadomienie o rekordzie", () => {
  // Wpis przeglądu Sportu — tylko pola, które czyta runRecords
  const wpis = (id: string, distanceKm: number | null, durationS: number | null, p: Partial<SportItem> = {}) =>
    ({ key: `s:${id}`, kind: "run", title: "Spokojny", date: "2026-11-10", planned: false, distanceKm, durationS, ...p }) as SportItem;
  const STARY = "b1000000-0000-4000-8000-000000000002";
  // Praca w after() nie jest awaitowana przez akcję — czekamy, aż dokończy
  const zapisz = async (b: Parameters<typeof saveRun>[0]) => {
    const wynik = await saveRun(b);
    await new Promise((r) => setTimeout(r, 0));
    return wynik;
  };

  it("10 km szybciej niż dotychczas → rekord 10 km", async () => {
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    expect(await zapisz({ ...bieg, durationS: 2900 })).toEqual({ ok: true, id: SESJA });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESJA}:km10`,
      p_title: "Nowy rekord: 10 km",
      p_body: "Sport · 48:20",
      p_url: "/sport",
    });
  });

  it("dwa rekordy naraz → dwa zdarzenia (10 km i najdłuższy bieg)", async () => {
    loadSportAll.mockResolvedValue([wpis(STARY, 9.9, 3000), wpis(SESJA, 10.2, 2900)]);
    await zapisz({ ...bieg, distanceKm: 10.2, durationS: 2900 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESJA}:km10`, p_title: "Nowy rekord: 10 km" }));
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESJA}:long`,
      p_title: "Nowy rekord: najdłuższy bieg",
      p_body: "Sport · 10,2 km",
      p_url: "/sport",
    });
  });

  it("pierwszy wynik danego klucza → bez zdarzenia", async () => {
    loadSportAll.mockResolvedValue([wpis(STARY, 5, 1500), wpis(SESJA, 10, 2900)]);
    await zapisz({ ...bieg, durationS: 2900 });
    // najdłuższy bieg miał wcześniejszy wynik (5 km), 10 km — nie
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESJA}:long` }));
  });

  it("wynik równy albo gorszy → bez zdarzenia", async () => {
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 2900), wpis(SESJA, 10, 2900)]);
    await zapisz({ ...bieg, durationS: 2900 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("edycja rekordowego biegu bez poprawy wyniku → bez zdarzenia", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 70, distance_km: 10, duration_s: 2900 } });
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    expect(await zapisz({ ...bieg, id: SESJA, durationS: 2900, note: "nowa notatka" })).toEqual({ ok: true, id: SESJA });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("edycja poprawiająca własny wynik → zdarzenie", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 70, distance_km: 10, duration_s: 2950 } });
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    await zapisz({ ...bieg, id: SESJA, durationS: 2900 });
    // najdłuższy bieg bez zmiany (10 km), więc tylko 10 km
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESJA}:km10` }));
  });

  it("uzupełnienie zaplanowanego biegu → zdarzenie jak nowy bieg", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: null, distance_km: 10, duration_s: null } });
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    await zapisz({ ...bieg, id: SESJA, durationS: 2900 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESJA}:km10` }));
  });

  it("bieg zaplanowany (bez czasu) → bez zdarzenia i bez odczytu", async () => {
    await zapisz(bieg);
    expect(loadSportAll).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd RPC (stara baza) → zapis i tak ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    expect(await zapisz({ ...bieg, durationS: 2900 })).toEqual({ ok: true, id: SESJA });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("błąd odczytu → zapis i tak ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    loadSportAll.mockRejectedValue(new Error("sieć"));
    expect(await zapisz({ ...bieg, durationS: 2900 })).toEqual({ ok: true, id: SESJA });
    expect(rpc).not.toHaveBeenCalled();
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("RPC zwraca false → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    loadSportAll.mockResolvedValue([wpis(STARY, 10, 3000), wpis(SESJA, 10, 2900)]);
    expect(await zapisz({ ...bieg, durationS: 2900 })).toEqual({ ok: true, id: SESJA });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("createGymSession", () => {
  const szablon = {
    id: SZABLON,
    user_id: "u1",
    name: "Push",
    weekdays: [3],
    start_time: "17:00:00",
    last_used_at: null,
    created_at: null,
  };
  const pozycje = [
    {
      id: "p1",
      user_id: "u1",
      template_id: SZABLON,
      exercise_id: PRZYSIAD,
      position: 1,
      sets_count: 3,
      reps_text: "8–10",
      rest_s: 120,
    },
  ];

  it("pusty trening: tytuł „Trening siłowy”, bez szablonu", async () => {
    const w = await createGymSession({ date: "2026-11-18", start: "17:15" });
    expect(w).toEqual({ ok: true, id: SESJA, created: true });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "gym",
        title: "Trening siłowy",
        start_local: "2026-11-18T17:15:00",
        template_id: null,
        template_date: null,
      }),
    );
  });

  it("dwa razy ten sam szablon i data → ten sam id (23505 → istniejąca sesja)", async () => {
    tables.workout_templates = fakeTable({ single: szablon });
    tables.workout_template_items = fakeTable({ data: pozycje });

    // Pierwsze kliknięcie tworzy sesję
    tables.sport_sessions = [
      fakeTable({ single: { id: SESJA } }),
      fakeTable({ data: [] }),
    ];
    const pierwsza = await createGymSession({
      date: "2026-11-20",
      start: "17:00",
      templateId: SZABLON,
    });

    // Drugie trafia na unikalność (template_id, template_date) i czyta istniejącą
    const konflikt = fakeTable({ error: { code: "23505", message: "dup" } });
    const odczyt = fakeTable({ single: { id: SESJA } });
    tables.sport_sessions = [konflikt, odczyt];
    vi.mocked((tables.gym_sets as Fake).insert).mockClear();
    const druga = await createGymSession({
      date: "2026-11-20",
      start: "17:00",
      templateId: SZABLON,
    });

    expect(pierwsza).toEqual({ ok: true, id: SESJA, created: true });
    expect(druga).toEqual({ ok: true, id: SESJA, created: false });
    expect(odczyt.eq).toHaveBeenCalledWith("template_id", SZABLON);
    expect(odczyt.eq).toHaveBeenCalledWith("template_date", "2026-11-20");
    // Drugie kliknięcie nie dokłada serii
    expect((tables.gym_sets as Fake).insert).not.toHaveBeenCalled();
  });

  it("z szablonu: start z godziny szablonu, puste serie, przerwa i last_used_at", async () => {
    tables.workout_templates = fakeTable({ single: szablon });
    tables.workout_template_items = fakeTable({ data: pozycje });
    const wstawienie = fakeTable({ single: { id: SESJA } });
    tables.sport_sessions = [wstawienie];

    const w = await createGymSession({
      date: "2026-11-20",
      start: "09:00",
      templateId: SZABLON,
    });
    expect(w).toEqual({ ok: true, id: SESJA, created: true });
    expect(wstawienie.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Push",
        start_local: "2026-11-20T17:00:00",
        template_id: SZABLON,
        template_date: "2026-11-20",
      }),
    );
    expect((tables.gym_sets as Fake).insert).toHaveBeenCalledWith(
      [1, 2, 3].map((nr) =>
        expect.objectContaining({
          session_id: SESJA,
          exercise_id: PRZYSIAD,
          set_no: nr,
          weight_kg: null,
          reps: null,
          done: false,
        }),
      ),
    );
    expect((tables.exercises as Fake).update).toHaveBeenCalledWith({ rest_s: 120 });
    expect((tables.workout_templates as Fake).update).toHaveBeenCalledWith({
      last_used_at: "2026-11-18T10:00:00.000Z",
    });
  });

  it("dziś po godzinie szablonu start = teraz", async () => {
    tables.workout_templates = fakeTable({
      single: { ...szablon, start_time: "08:00:00" },
    });
    const wstawienie = fakeTable({ single: { id: SESJA } });
    tables.sport_sessions = [wstawienie, fakeTable({ data: [] })];
    await createGymSession({
      date: "2026-11-18",
      start: "08:00",
      templateId: SZABLON,
    });
    expect(wstawienie.insert).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-11-18T11:00:00" }),
    );
  });

});

describe("serie", () => {
  it("updateSet zapisuje tylko podane pola", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: SERIA }] });
    const w = await updateSet(SERIA, { weight_kg: 72.5, done: true });
    expect(w).toEqual({ ok: true });
    expect((tables.gym_sets as Fake).update).toHaveBeenCalledWith({
      weight_kg: 72.5,
      done: true,
    });
    expect((tables.gym_sets as Fake).eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("powtórzenia 0 albo puste zdejmują done, sam ciężar go nie zmienia", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: SERIA }] });
    for (const [patch, done] of [
      [{ reps: 8 }, true],
      [{ reps: 0 }, false],
      [{ reps: null, done: true }, false],
      [{ duration_s: 600, distance_km: null }, true],
      [{ duration_s: null, distance_km: 2.5 }, true],
      [{ duration_s: null }, false],
    ] as const) {
      await updateSet(SERIA, patch);
      expect((tables.gym_sets as Fake).update).toHaveBeenLastCalledWith({ ...patch, done });
    }
    await updateSet(SERIA, { weight_kg: 70 });
    expect((tables.gym_sets as Fake).update).toHaveBeenLastCalledWith({ weight_kg: 70 });
  });

  it("addSet dokłada pustą serię na końcu ćwiczenia", async () => {
    tables.gym_sets = fakeTable({
      data: [
        { exercise_position: 2, set_no: 1, weight_kg: 60, reps: 8 },
        { exercise_position: 2, set_no: 2, weight_kg: 62.5, reps: 6 },
      ],
      single: { id: SERIA },
    });
    const w = await addSet(SESJA, PRZYSIAD);
    expect(w).toEqual({ ok: true, id: SERIA });
    expect((tables.gym_sets as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESJA,
        exercise_id: PRZYSIAD,
        exercise_position: 2,
        set_no: 3,
        weight_kg: null,
        reps: null,
        done: false,
      }),
    );
  });
});

describe("serie — wyścig numeru serii (23505)", () => {
  it("addSet przy zajętym numerze czyta serie ponownie i wstawia z kolejnym numerem", async () => {
    const odczyt1 = fakeTable({
      data: [{ exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 }],
    });
    const zajete = fakeTable({ error: { code: "23505", message: "dup" } });
    const odczyt2 = fakeTable({
      data: [
        { exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 },
        { exercise_position: 1, set_no: 2, weight_kg: 60, reps: 8 },
      ],
    });
    const wstawienie = fakeTable({ single: { id: SERIA } });
    tables.gym_sets = [odczyt1, zajete, odczyt2, wstawienie];

    const w = await addSet(SESJA, PRZYSIAD);
    expect(w).toEqual({ ok: true, id: SERIA });
    expect(zajete.insert).toHaveBeenCalledWith(
      expect.objectContaining({ set_no: 2 }),
    );
    expect(wstawienie.insert).toHaveBeenCalledWith(
      expect.objectContaining({ set_no: 3 }),
    );
  });

  it("addSet: drugi 23505 z rzędu → błąd zapisu", async () => {
    const odczyt = fakeTable({
      data: [{ exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 }],
    });
    const zajete = fakeTable({ error: { code: "23505", message: "dup" } });
    tables.gym_sets = [odczyt, zajete, odczyt, zajete];
    const w = await addSet(SESJA, PRZYSIAD);
    expect(w).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });

  it("addExercise: 23505, bo to samo ćwiczenie dodano równolegle → zwraca je bez drugiego wstawienia", async () => {
    tables.exercises = fakeTable({
      data: [{ id: PRZYSIAD, name: "Przysiad" }],
    });
    const zajete = fakeTable({ error: { code: "23505", message: "dup" } });
    const ponownie = fakeTable({
      data: [{ exercise_id: PRZYSIAD, exercise_position: 1 }],
    });
    tables.gym_sets = [fakeTable({ data: [] }), zajete, ponownie];
    const w = await addExercise(SESJA, "Przysiad");
    expect(w).toEqual({ ok: true, id: PRZYSIAD });
    expect(ponownie.insert).not.toHaveBeenCalled();
  });

  it("addExercise: 23505 bez tego ćwiczenia w treningu → jedna ponowna próba z nową pozycją", async () => {
    tables.exercises = fakeTable({
      data: [{ id: PRZYSIAD, name: "Przysiad" }],
    });
    const zajete = fakeTable({ error: { code: "23505", message: "dup" } });
    const ponownie = fakeTable({
      data: [{ exercise_id: MARTWY, exercise_position: 1 }],
    });
    const wstawienie = fakeTable();
    tables.gym_sets = [fakeTable({ data: [] }), zajete, ponownie, wstawienie];
    const w = await addExercise(SESJA, "Przysiad");
    expect(w).toEqual({ ok: true, id: PRZYSIAD });
    expect(wstawienie.insert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ exercise_position: 2, set_no: 1 }),
      ]),
    );
  });
});

describe("finishWorkout", () => {
  beforeEach(() => {
    tables.gym_sets = fakeTable({ data: [{ id: SERIA }] });
  });
  const sesja = (start_local: string, started_at: string | null = null) =>
    fakeTable({ data: [{ id: SESJA }], single: { id: SESJA, start_local, started_at } });

  it("usuwa nieodhaczone serie, oznacza wykonany i ustawia koniec = teraz w strefie profilu", async () => {
    tables.sport_sessions = sesja("2026-11-18T09:30:00");
    expect(await finishWorkout(SESJA)).toEqual({ ok: true });
    expect((tables.gym_sets as Fake).delete).toHaveBeenCalled();
    expect((tables.gym_sets as Fake).eq).toHaveBeenCalledWith("done", false);
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      completed: true,
      end_local: "2026-11-18T11:00:00",
    });
  });

  it("zapisuje trudność i notatkę", async () => {
    tables.sport_sessions = sesja("2026-11-18T09:30:00");
    await finishWorkout(SESJA, { difficulty: 7, note: "dobra energia" });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      completed: true,
      end_local: "2026-11-18T11:00:00",
      difficulty: 7,
      note: "dobra energia",
    });
  });

  it("trudność spoza 1–10 → błąd, bez zapisu", async () => {
    const w = await finishWorkout(SESJA, { difficulty: 11 });
    expect(w.ok).toBe(false);
    expect((tables.sport_sessions as Fake).update).not.toHaveBeenCalled();
  });

  it("bez zrobionej serii nic nie usuwa i nie kończy", async () => {
    tables.gym_sets = fakeTable({ data: [] });
    tables.sport_sessions = sesja("2026-11-18T09:30:00");
    expect((await finishWorkout(SESJA)).ok).toBe(false);
    expect((tables.gym_sets as Fake).delete).not.toHaveBeenCalled();
    expect((tables.sport_sessions as Fake).update).not.toHaveBeenCalled();
  });

  it("z licznikiem koniec = start + czas licznika", async () => {
    tables.sport_sessions = sesja("2026-11-18T10:00:00", "2026-11-18T09:15:00.000Z");
    await finishWorkout(SESJA);
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      completed: true,
      end_local: "2026-11-18T10:45:00",
    });
  });

  it("dziś, ale start jeszcze nie minął → koniec = start + 90 min", async () => {
    tables.sport_sessions = sesja("2026-11-18T17:00:00");
    await finishWorkout(SESJA);
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      completed: true,
      end_local: "2026-11-18T18:30:00",
    });
  });

  it("trening z innego dnia → koniec = start + 90 min (także przez północ)", async () => {
    tables.sport_sessions = sesja("2026-11-15T23:00:00");
    await finishWorkout(SESJA);
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      completed: true,
      end_local: "2026-11-16T00:30:00",
    });
  });
});

describe("finishWorkout — powiadomienie o rekordzie", () => {
  const WCZESNIEJ = "b1000000-0000-4000-8000-000000000002";
  const seria = (id: string, session_id: string, exercise_id: string, weight_kg: number, reps: number) => ({
    id, session_id, exercise_id, weight_kg, reps, set_no: 1, exercise_position: 0, done: true, set_type: "N",
    duration_s: null, distance_km: null,
  });
  const S1 = "e1000000-0000-4000-8000-000000000011";
  const S2 = "e1000000-0000-4000-8000-000000000012";
  const S3 = "e1000000-0000-4000-8000-000000000013";
  const S4 = "e1000000-0000-4000-8000-000000000014";
  // Praca w after() nie jest awaitowana przez akcję — czekamy, aż dokończy
  const zakoncz = async () => {
    const wynik = await finishWorkout(SESJA);
    await new Promise((r) => setTimeout(r, 0));
    return wynik;
  };
  const trening = (serie: unknown[], completed = false) => {
    tables.gym_sets = fakeTable({ data: serie });
    tables.sport_sessions = fakeTable({
      data: [
        { id: WCZESNIEJ, start_local: "2026-11-10T17:00:00", title: "Push", completed: true },
        { id: SESJA, start_local: "2026-11-18T09:30:00", title: "Push", completed: true },
      ],
      single: { id: SESJA, start_local: "2026-11-18T09:30:00", started_at: null, completed },
    });
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad", kind: null, bodyweight: false },
        { id: LAWKA, name: "Wyciskanie na ławce", kind: null, bodyweight: false },
      ],
    });
  };

  it("seria cięższa niż wcześniejsze maksimum → jedno zdarzenie na ćwiczenie", async () => {
    trening([
      seria(S1, WCZESNIEJ, PRZYSIAD, 75, 5),
      seria(S2, SESJA, PRZYSIAD, 80.5, 3),
      seria(S3, WCZESNIEJ, LAWKA, 60, 5),
      seria(S4, SESJA, LAWKA, 60, 8), // równy ciężar to nie rekord
    ]);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESJA}:${PRZYSIAD}`,
      p_title: "Nowy rekord: przysiad",
      p_body: "Sport · szacowany 1RM 88,5 kg",
      p_url: "/sport",
    });
  });

  it("pierwsza sesja ćwiczenia → bez zdarzenia", async () => {
    trening([seria(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("trening już zakończony (ponowne zakończenie) → bez zdarzenia", async () => {
    trening([seria(S1, WCZESNIEJ, PRZYSIAD, 75, 5), seria(S2, SESJA, PRZYSIAD, 80, 3)], true);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd RPC (stara baza) → zakończenie i tak ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    trening([seria(S1, WCZESNIEJ, PRZYSIAD, 75, 5), seria(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("RPC rzuca wyjątek → zakończenie i tak ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockRejectedValue(new Error("sieć"));
    trening([seria(S1, WCZESNIEJ, PRZYSIAD, 75, 5), seria(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("RPC zwraca false → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    trening([seria(S1, WCZESNIEJ, PRZYSIAD, 75, 5), seria(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("saveTemplate", () => {
  const wzor = {
    name: "Push",
    weekdays: [3, 1],
    startTime: "17:00",
    items: [
      { exerciseName: "Martwy ciąg", setsCount: 3, repsText: "5", restS: 180 },
      { exerciseName: "przysiad", setsCount: 4, repsText: "8–10", restS: 120 },
      {
        exerciseName: "Wyciskanie na ławce",
        setsCount: 3,
        repsText: "8",
        restS: 120,
      },
    ],
  };

  const zapisany = { id: SZABLON, user_id: "u1", name: "Push", weekdays: [1, 3], start_time: "17:00:00", plan_since: "2026-11-09", last_used_at: null, created_at: null };
  const cwiczenia = [
    { id: PRZYSIAD, name: "Przysiad" },
    { id: MARTWY, name: "Martwy ciąg" },
    { id: LAWKA, name: "Wyciskanie na ławce" },
  ];

  // Pn 9.11 ma sesję, śr 11.11 jest pominięta, pn 16.11 niezrobiony; śr 18.11 to dziś
  it("zmiana dni szablonu zapisuje minione niezrobione i przesuwa plan_since", async () => {
    tables.exercises = fakeTable({ data: cwiczenia });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    tables.template_skips = fakeTable({ data: [{ template_id: SZABLON, date: "2026-11-11" }] });
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA, template_id: SZABLON, template_date: "2026-11-09", draft: false }] });
    expect(await saveTemplate({ ...wzor, id: SZABLON, weekdays: [2] })).toEqual({ ok: true, id: SZABLON });
    expect((tables.sport_sessions as Fake).upsert).toHaveBeenCalledWith(
      [
        {
          user_id: "u1",
          type: "gym",
          title: "Push",
          start_local: "2026-11-16T17:00:00",
          end_local: "2026-11-16T18:30:00",
          template_id: SZABLON,
          template_date: "2026-11-16",
          skipped_at: "2026-11-18T10:00:00.000Z",
        },
      ],
      { onConflict: "template_id,template_date", ignoreDuplicates: true },
    );
    expect((tables.workout_templates as Fake).update).toHaveBeenCalledWith({ name: "Push", weekdays: [2], start_time: "17:00", plan_since: "2026-11-18" });
  });

  it("zmiana samej nazwy szablonu nie rusza plan_since", async () => {
    tables.exercises = fakeTable({ data: cwiczenia });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    expect(await saveTemplate({ ...wzor, id: SZABLON, name: "Push A" })).toMatchObject({ ok: true });
    expect((tables.workout_templates as Fake).update).toHaveBeenCalledWith({ name: "Push A", weekdays: [1, 3], start_time: "17:00" });
    expect((tables.sport_sessions as Fake).upsert).not.toHaveBeenCalled();
  });

  it("błąd zapisu niezrobionych przerywa zmianę dni", async () => {
    tables.exercises = fakeTable({ data: cwiczenia });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
    expect(await saveTemplate({ ...wzor, id: SZABLON, weekdays: [2] })).toMatchObject({ ok: false });
    expect((tables.workout_templates as Fake).update).not.toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).delete).not.toHaveBeenCalled();
  });

  it("zmiana dni: pusty szkic ustępuje niezrobionemu, szkic z seriami zostaje", async () => {
    const PELNY = "b1000000-0000-4000-8000-000000000002";
    tables.exercises = fakeTable({ data: cwiczenia });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    const odczyt = fakeTable({
      data: [
        { id: SESJA, template_id: SZABLON, template_date: "2026-11-09", draft: true },
        { id: PELNY, template_id: SZABLON, template_date: "2026-11-11", draft: true },
      ],
    });
    const kasowanie = fakeTable();
    const zapis = fakeTable();
    tables.sport_sessions = [odczyt, kasowanie, zapis];
    tables.gym_sets = fakeTable({ data: [{ session_id: PELNY, done: false, weight_kg: null, reps: 8, duration_s: null, distance_km: null }] });
    expect(await saveTemplate({ ...wzor, id: SZABLON, weekdays: [2] })).toMatchObject({ ok: true });
    expect(kasowanie.in).toHaveBeenCalledWith("id", [SESJA]);
    expect(kasowanie.eq).toHaveBeenCalledWith("draft", true);
    expect(vi.mocked(zapis.upsert).mock.calls[0][0].map((s: { template_date: string }) => s.template_date)).toEqual(["2026-11-09", "2026-11-16"]);
  });

  it("bez nazwy → błąd, bez zapisu", async () => {
    const w = await saveTemplate({ ...wzor, name: "  " });
    expect(w).toEqual({ ok: false, message: "Podaj nazwę." });
    expect((tables.workout_templates as Fake).insert).not.toHaveBeenCalled();
  });

  it("bez ćwiczeń → błąd, bez zapisu", async () => {
    const w = await saveTemplate({ ...wzor, items: [] });
    expect(w.ok).toBe(false);
    expect((tables.workout_templates as Fake).insert).not.toHaveBeenCalled();
  });

  it("zachowuje kolejność pozycji i używa istniejących ćwiczeń bez wielkości liter", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad" },
        { id: MARTWY, name: "Martwy ciąg" },
        { id: LAWKA, name: "Wyciskanie na ławce" },
      ],
    });
    const w = await saveTemplate(wzor);
    expect(w).toEqual({ ok: true, id: SZABLON });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith({
      user_id: "u1",
      name: "Push",
      weekdays: [1, 3],
      start_time: "17:00",
      plan_since: "2026-11-18",
    });
    expect((tables.exercises as Fake).insert).not.toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          template_id: SZABLON,
          exercise_id: MARTWY,
          position: 1,
          sets_count: 3,
          reps_text: "5",
          rest_s: 180,
        }),
        expect.objectContaining({
          exercise_id: PRZYSIAD,
          position: 2,
          sets_count: 4,
        }),
        expect.objectContaining({ exercise_id: LAWKA, position: 3 }),
      ],
    );
  });

  it("edycja podmienia pozycje", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad" },
        { id: MARTWY, name: "Martwy ciąg" },
        { id: LAWKA, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    const w = await saveTemplate({ ...wzor, id: SZABLON });
    expect(w).toEqual({ ok: true, id: SZABLON });
    expect((tables.workout_template_items as Fake).delete).toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalled();
  });
  it("edycja: błąd zapisu nowych pozycji przywraca stare", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad" },
        { id: MARTWY, name: "Martwy ciąg" },
        { id: LAWKA, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    const stare = [
      {
        id: "p1",
        user_id: "u1",
        template_id: SZABLON,
        exercise_id: PRZYSIAD,
        position: 1,
        sets_count: 3,
        reps_text: "8–10",
        rest_s: 120,
      },
    ];
    const odczyt = fakeTable({ data: stare });
    const usuniecie = fakeTable();
    const nieudane = fakeTable({ error: { message: "x" } });
    const przywrocenie = fakeTable();
    tables.workout_template_items = [odczyt, usuniecie, nieudane, przywrocenie];

    const w = await saveTemplate({ ...wzor, id: SZABLON });
    expect(w).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(usuniecie.delete).toHaveBeenCalled();
    expect(przywrocenie.insert).toHaveBeenCalledWith(stare);
  });

  it("edycja: nieudane także przywrócenie starych pozycji → wyraźny błąd", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad" },
        { id: MARTWY, name: "Martwy ciąg" },
        { id: LAWKA, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: zapisany });
    const stare = [
      {
        id: "p1",
        user_id: "u1",
        template_id: SZABLON,
        exercise_id: PRZYSIAD,
        position: 1,
        sets_count: 3,
        reps_text: "8–10",
        rest_s: 120,
      },
    ];
    tables.workout_template_items = [
      fakeTable({ data: stare }),
      fakeTable(),
      fakeTable({ error: { message: "x" } }),
      fakeTable({ error: { message: "y" } }),
    ];

    const w = await saveTemplate({ ...wzor, id: SZABLON });
    expect(w).toEqual({
      ok: false,
      message:
        "Nie udało się zapisać ćwiczeń szablonu ani przywrócić poprzednich. Dodaj je ponownie.",
    });
  });

  it("dni tygodnia bez powtórzeń i rosnąco", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: PRZYSIAD, name: "Przysiad" },
        { id: MARTWY, name: "Martwy ciąg" },
        { id: LAWKA, name: "Wyciskanie na ławce" },
      ],
    });
    await saveTemplate({ ...wzor, weekdays: [5, 3, 5, 1, 3] });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ weekdays: [1, 3, 5] }),
    );
  });
});

describe("saveSessionAsTemplate", () => {
  it("serie grupuje po ćwiczeniu w kolejności treningu", async () => {
    tables.sport_sessions = fakeTable({
      single: { id: SESJA, start_local: "2026-11-18T17:30:00" },
    });
    tables.gym_sets = fakeTable({
      data: [
        { exercise_id: MARTWY, exercise_position: 1, set_no: 1, reps: 5 },
        { exercise_id: MARTWY, exercise_position: 1, set_no: 2, reps: 5 },
        { exercise_id: PRZYSIAD, exercise_position: 2, set_no: 1, reps: null },
      ],
    });
    const w = await saveSessionAsTemplate(SESJA, "Nogi");
    expect(w).toEqual({ ok: true, id: SZABLON });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith({
      user_id: "u1",
      name: "Nogi",
      weekdays: [],
      start_time: "17:30",
      plan_since: "2026-11-18",
    });
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          exercise_id: MARTWY,
          position: 1,
          sets_count: 2,
          reps_text: "5",
        }),
        expect.objectContaining({
          exercise_id: PRZYSIAD,
          position: 2,
          sets_count: 1,
          reps_text: "8–10",
        }),
      ],
    );
  });
});

describe("renameExercise", () => {
  it("zajęta nazwa → „Masz już ćwiczenie o tej nazwie.”", async () => {
    tables.exercises = fakeTable({
      error: { code: "23505", message: "duplicate key" },
    });
    const w = await renameExercise(PRZYSIAD, "Martwy ciąg");
    expect(w).toEqual({
      ok: false,
      message: "Masz już ćwiczenie o tej nazwie.",
    });
  });

  it("zmienia nazwę", async () => {
    tables.exercises = fakeTable({ data: [{ id: PRZYSIAD }] });
    const w = await renameExercise(PRZYSIAD, " Przysiad tylny ");
    expect(w).toEqual({ ok: true });
    expect((tables.exercises as Fake).update).toHaveBeenCalledWith({
      name: "Przysiad tylny",
    });
    expect((tables.exercises as Fake).eq).toHaveBeenCalledWith("user_id", "u1");
  });
});

describe("setExerciseBodyweight", () => {
  it("zapisuje flagę własnego ćwiczenia i odświeża widoki sportu", async () => {
    tables.exercises = fakeTable({ data: [{ id: PRZYSIAD }] });
    const w = await setExerciseBodyweight(PRZYSIAD, true);
    expect(w).toEqual({ ok: true });
    expect((tables.exercises as Fake).update).toHaveBeenCalledWith({
      bodyweight: true,
      kind: "wbw",
    });
    expect((tables.exercises as Fake).eq).toHaveBeenCalledWith("id", PRZYSIAD);
    expect((tables.exercises as Fake).eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
    expect(revalidatePath).toHaveBeenCalledWith(
      "/sport/cwiczenia/[id]",
      "page",
    );
  });

  it("cudze albo nieistniejące ćwiczenie → błąd", async () => {
    tables.exercises = fakeTable({ data: [] });
    const w = await setExerciseBodyweight(PRZYSIAD, false);
    expect(w).toEqual({ ok: false, message: "Nie znaleziono ćwiczenia." });
  });

  it("zły identyfikator albo błąd bazy → „Nie udało się zapisać”", async () => {
    expect(await setExerciseBodyweight("x", true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    tables.exercises = fakeTable({ error: { code: "500", message: "x" } });
    expect(await setExerciseBodyweight(PRZYSIAD, true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });
});

describe("usuwanie i pominięcia", () => {
  it("usunięcie szablonu zostawia niezrobione w historii", async () => {
    const szablon = { id: SZABLON, name: "Push", weekdays: [1], start_time: "17:00:00", plan_since: "2026-11-09" };
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: szablon });
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await deleteTemplate(SZABLON)).toEqual({ ok: true });
    expect((tables.sport_sessions as Fake).upsert).toHaveBeenCalledWith(
      [expect.objectContaining({ template_date: "2026-11-09" }), expect.objectContaining({ template_date: "2026-11-16" })],
      expect.anything(),
    );
    expect((tables.workout_templates as Fake).delete).toHaveBeenCalled();

    // Bez zapisanej historii szablon zostaje
    tables.workout_templates = fakeTable({ data: [{ id: SZABLON }], single: szablon });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
    expect(await deleteTemplate(SZABLON)).toMatchObject({ ok: false });
    expect((tables.workout_templates as Fake).delete).not.toHaveBeenCalled();
  });

  it("deleteSession usuwa własną sesję i odświeża Dziś", async () => {
    const w = await deleteSession(SESJA);
    expect(w).toEqual({ ok: true });
    expect((tables.sport_sessions as Fake).delete).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("deleteSession sesji z szablonu zapisuje pominięcie dnia", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESJA, template_id: SZABLON, template_date: "2026-11-20" }],
    });
    const w = await deleteSession(SESJA);
    expect(w).toEqual({ ok: true });
    expect((tables.sport_sessions as Fake).eq).toHaveBeenCalledWith(
      "user_id",
      "u1",
    );
    expect((tables.template_skips as Fake).upsert).toHaveBeenCalledWith(
      { template_id: SZABLON, user_id: "u1", date: "2026-11-20" },
      { onConflict: "template_id,date", ignoreDuplicates: true },
    );
  });

  it("deleteSession bez szablonu nie zapisuje pominięcia", async () => {
    await deleteSession(SESJA);
    expect((tables.template_skips as Fake).upsert).not.toHaveBeenCalled();
  });

  it("deleteSession cudzej / nieistniejącej → komunikat", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    const w = await deleteSession(SESJA);
    expect(w).toEqual({ ok: false, message: "Nie znaleziono treningu." });
  });

  it("skipTemplateOccurrence zapisuje pominięcie", async () => {
    const w = await skipTemplateOccurrence(SZABLON, "2026-11-20");
    expect(w).toEqual({ ok: true });
    expect((tables.template_skips as Fake).upsert).toHaveBeenCalledWith(
      { template_id: SZABLON, user_id: "u1", date: "2026-11-20" },
      { onConflict: "template_id,date", ignoreDuplicates: true },
    );
  });
});

describe("start, kopia i ćwiczenia", () => {
  it("startWorkout: trening z dziś zaczyna się teraz i rusza licznik", async () => {
    tables.sport_sessions = fakeTable({ single: { start_local: "2026-11-18T17:00:00", started_at: null, completed: false } });
    expect(await startWorkout(SESJA)).toEqual({ ok: true });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      started_at: "2026-11-18T10:00:00.000Z",
      start_local: "2026-11-18T11:00:00",
      end_local: null,
    });
  });

  it("startWorkout: drugi raz nie przestawia licznika", async () => {
    tables.sport_sessions = fakeTable({ single: { start_local: "2026-11-18T09:00:00", started_at: "2026-11-18T08:00:00Z", completed: false } });
    await startWorkout(SESJA);
    expect((tables.sport_sessions as Fake).update).not.toHaveBeenCalled();
  });

  it("kopia treningu nie ma wpisanych wartości", async () => {
    tables.sport_sessions = fakeTable({ single: { id: SESJA, title: "Push", start_local: "2026-11-11T17:00:00" } });
    tables.gym_sets = fakeTable({ data: [{ exercise_id: PRZYSIAD, exercise_position: 1, set_no: 1, weight_kg: 60, reps: 5, set_type: "W", done: true }] });
    expect(await copyWorkout(SESJA, "2026-11-25")).toEqual({ ok: true, id: SESJA });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Push", start_local: "2026-11-25T17:00:00" }),
    );
    expect((tables.gym_sets as Fake).insert).toHaveBeenCalledWith([
      {
        user_id: "u1",
        session_id: SESJA,
        exercise_id: PRZYSIAD,
        exercise_position: 1,
        set_no: 1,
        set_type: "W",
        weight_kg: null,
        reps: null,
        duration_s: null,
        distance_km: null,
        done: false,
      },
    ]);
  });

  it("saveExercise: zmiana rodzaju czyści serie tego treningu", async () => {
    tables.exercises = fakeTable({ single: { kind: null, bodyweight: false } });
    await saveExercise({ id: PRZYSIAD, name: "Przysiad", kind: "dur", group: "nogi", equipment: "" }, SESJA);
    expect((tables.gym_sets as Fake).update).toHaveBeenCalledWith({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false });
  });

  it("saveExercise: ten sam rodzaj nie rusza serii; zajęta nazwa ma komunikat", async () => {
    tables.exercises = fakeTable({ single: { kind: "wr", bodyweight: false } });
    await saveExercise({ id: PRZYSIAD, name: "Przysiad 2", kind: "wr", group: "", equipment: "" }, SESJA);
    expect((tables.gym_sets as Fake).update).not.toHaveBeenCalled();
    tables.exercises = fakeTable({ error: { code: "23505", message: "dup" } });
    expect(await saveExercise({ name: "Przysiad", kind: "wr", group: "", equipment: "" })).toEqual({ ok: false, message: "Masz już ćwiczenie o tej nazwie." });
  });
});

describe("moveSession na wystąpieniu (przez prawdziwe planGymSession)", () => {
  const cel = { templateId: SZABLON, date: "2026-11-16" };
  const szablon = { id: SZABLON, name: "Push", start_time: "17:00:00" };
  const sesja = {
    id: SESJA,
    template_id: SZABLON,
    start_local: "2026-11-16T18:00:00",
    end_local: "2026-11-16T19:00:00",
    show_in_calendar: false,
    skipped_at: null,
    skip_reason: null,
    draft: false,
  };
  const brak = () => fakeTable({ single: null });
  beforeEach(() => {
    tables.workout_templates = fakeTable({ single: szablon });
  });

  it("nowa sesja: before null i termin z godziną szablonu", async () => {
    const zapis = fakeTable({ single: { id: SESJA } });
    tables.sport_sessions = [brak(), zapis];
    expect(await moveSession(cel, "2026-11-20")).toEqual({ ok: true, id: SESJA, before: null });
    expect(zapis.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Push",
        start_local: "2026-11-20T17:00:00",
        end_local: "2026-11-20T18:30:00",
        template_id: SZABLON,
        template_date: "2026-11-16",
        draft: false,
      }),
    );
    // Planowanie to nie użycie szablonu
    expect((tables.workout_templates as Fake).update).not.toHaveBeenCalled();
  });

  it("gdy serie nowego planu się nie zapiszą, świeżo utworzona sesja znika", async () => {
    const kasowanie = fakeTable();
    tables.sport_sessions = [brak(), fakeTable({ single: { id: SESJA } }), kasowanie];
    tables.workout_template_items = fakeTable({ error: { message: "x" } });
    expect(await moveSession(cel, "2026-11-20")).toMatchObject({ ok: false });
    expect(kasowanie.delete).toHaveBeenCalled();
    expect(kasowanie.eq).toHaveBeenCalledWith("id", SESJA);
  });

  it("sesja utworzona w międzyczasie oddaje swój stan, a po błędzie zostaje", async () => {
    const konflikt = () => fakeTable({ error: { code: "23505" }, single: null });
    const odczyt = () => fakeTable({ single: sesja });
    tables.sport_sessions = [brak(), konflikt(), odczyt(), odczyt(), fakeTable({ data: [{ id: SESJA }] })];
    expect(await moveSession(cel, "2026-11-20")).toEqual({
      ok: true,
      id: SESJA,
      before: { startLocal: "2026-11-16T18:00:00", endLocal: "2026-11-16T19:00:00", showInCalendar: false, skippedAt: null, skipReason: null },
    });
    const nieudany = fakeTable({ error: { message: "x" } });
    tables.sport_sessions = [brak(), konflikt(), odczyt(), odczyt(), nieudany];
    expect(await moveSession(cel, "2026-11-20")).toMatchObject({ ok: false });
    expect(nieudany.delete).not.toHaveBeenCalled();
  });
});

describe("planGymSession — zmiana treningu", () => {
  const plan = { sessionId: SESJA, date: "2026-11-20", start: "18:00", end: "19:00", showInCalendar: true };

  it("istniejący szkic tego dnia staje się planem i oddaje swój stan", async () => {
    const szkic = { id: SESJA, template_id: SZABLON, start_local: "2026-11-20T10:00:00", end_local: null, show_in_calendar: true, skipped_at: null, skip_reason: null, draft: true };
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.workout_templates = fakeTable({ single: { name: "Push" } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), fakeTable({ single: szkic }), fakeTable({ single: szkic }), zapis];
    expect(await planGymSession({ ...plan, sessionId: undefined, templateId: SZABLON })).toMatchObject({ ok: true, id: SESJA, before: { draft: true } });
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ draft: false, start_local: "2026-11-20T18:00:00" }));
    expect((tables.gym_sets as Fake).insert).not.toHaveBeenCalled();
  });

  it("wpisane serie blokują zmianę i niczego nie kasują", async () => {
    tables.sport_sessions = fakeTable({
      single: { template_id: SZABLON, template_date: "2026-11-19", started_at: null, completed: false },
    });
    tables.gym_sets = fakeTable({ data: [{ weight_kg: 60, reps: null, done: false }] });
    const w = await planGymSession({ ...plan, newTemplateId: null });
    expect(w.ok).toBe(false);
    expect((tables.gym_sets as Fake).delete).not.toHaveBeenCalled();
    expect((tables.sport_sessions as Fake).update).not.toHaveBeenCalled();
  });

  it("zmiana terminu zdejmuje pominięcie", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESJA }],
      single: { template_id: SZABLON, template_date: "2026-11-19", started_at: null, completed: false },
    });
    await planGymSession(plan);
    const t = tables.sport_sessions as Fake;
    expect(t.update).toHaveBeenCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null, draft: false }));
    // Dawno rozpoczęty i porzucony trening też można przenieść
    expect(t.is).not.toHaveBeenCalled();
  });

  it("na pusty: pomija dawne wystąpienie, kasuje puste serie i zapisuje nowy termin", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESJA }],
      single: { template_id: SZABLON, template_date: "2026-11-19", started_at: null, completed: false },
    });
    tables.gym_sets = fakeTable({ data: [{ weight_kg: null, reps: null, done: false }] });
    expect(await planGymSession({ ...plan, newTemplateId: null })).toMatchObject({ ok: true, id: SESJA });
    expect((tables.template_skips as Fake).upsert).toHaveBeenCalledWith(
      { template_id: SZABLON, user_id: "u1", date: "2026-11-19" },
      expect.anything(),
    );
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      title: "Trening siłowy",
      template_id: null,
      template_date: null,
    });
    expect((tables.gym_sets as Fake).delete).toHaveBeenCalled();
  });
});
