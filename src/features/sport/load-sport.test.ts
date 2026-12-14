import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import {
  loadExercise,
  loadSport,
  loadTemplate,
  loadUsedExercises,
  loadWorkout,
} from "./load-sport";
import type { ExerciseRow } from "./model";

const BIEG = "b1000000-0000-4000-8000-000000000001";
const SILA = "b1000000-0000-4000-8000-000000000002";
const STARA = "b1000000-0000-4000-8000-000000000003";
const SZABLON = "c1000000-0000-4000-8000-000000000001";
const PRZYSIAD = "d1000000-0000-4000-8000-000000000001";
const MARTWY = "d1000000-0000-4000-8000-000000000002";

type Fake = ReturnType<typeof fakeTable>;

// Kolejne from(nazwa) dostają kolejne atrapy z listy (ostatnia zostaje)
function klient(tables: Record<string, Fake | Fake[]>) {
  return {
    from: (nazwa: string) => {
      const t = tables[nazwa] ?? fakeTable({ data: [] });
      if (!Array.isArray(t)) return t;
      return t.length > 1 ? t.shift() : t[0];
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  } as any;
}

const sesjaBiegu = {
  id: BIEG,
  user_id: "u1",
  type: "run",
  title: "Spokojny",
  start_local: "2026-11-16T07:00:00",
  end_local: null,
  note: null,
  completed: true,
  show_in_calendar: true,
  template_id: null,
  template_date: null,
  created_at: null,
};
const sesjaSilowa = {
  ...sesjaBiegu,
  id: SILA,
  type: "gym",
  title: "Trening siłowy",
  start_local: "2026-11-17T17:00:00",
  end_local: "2026-11-17T18:15:00",
};
// Szablon bez dni: nie daje wystąpień
const PLAN = { weekdays: [], start_time: "17:00:00", plan_since: "2026-01-01" };
const seria = (
  id: string,
  sessionId: string,
  exerciseId: string,
  pos: number,
  nr: number,
  kg: number | null,
) => ({
  id,
  user_id: "u1",
  session_id: sessionId,
  exercise_id: exerciseId,
  exercise_position: pos,
  set_no: nr,
  weight_kg: kg,
  reps: 8,
  done: true,
});

// Baza w pamięci: filtruje i sortuje jak PostgREST
type Wiersz = Record<string, unknown>;
function baza(dane: Record<string, Wiersz[]>, bledy: Record<string, string> = {}) {
  return {
    from: (nazwa: string) => {
      let wiersze = dane[nazwa] ?? [];
      const klucze: [string, number][] = [];
      let zakres: [number, number] = [0, Infinity];
      let jeden = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa zapytania
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          wiersze = wiersze.filter((w) => w[k] === v);
          return q;
        },
        in: (k: string, v: unknown[]) => {
          wiersze = wiersze.filter((w) => v.includes(w[k]));
          return q;
        },
        order: (k: string, o?: { ascending?: boolean }) => {
          klucze.push([k, o?.ascending === false ? -1 : 1]);
          return q;
        },
        range: (od: number, doo: number) => {
          zakres = [od, doo + 1];
          return q;
        },
        limit: (n: number) => {
          zakres = [0, n];
          return q;
        },
        maybeSingle: () => {
          jeden = true;
          return q;
        },
        then: (ok: (v: unknown) => unknown, zle: (e: unknown) => unknown) => {
          const lista = [...wiersze]
            .sort((x, y) => {
              for (const [k, znak] of klucze) {
                if (x[k] !== y[k]) return String(x[k]) < String(y[k]) ? -znak : znak;
              }
              return 0;
            })
            .slice(...zakres);
          const error = bledy[nazwa] ? { message: bledy[nazwa] } : null;
          return Promise.resolve({ data: jeden ? (lista[0] ?? null) : lista, error }).then(ok, zle);
        },
      };
      return q;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  } as any;
}

let tables: Record<string, Fake | Fake[]>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // środa
  tables = {
    profiles: fakeTable({
      single: {
        timezone: "Europe/Warsaw",
        week_start: "mon",
        clock: "24",
        weight_kg: 72.5,
        workouts_goal_on: true,
        weekly_workouts_goal: null,
        km_goal_on: false,
        weekly_km_goal: 30,
      },
    }),
    runs: fakeTable({
      data: [
        {
          session_id: BIEG,
          user_id: "u1",
          kind: "easy",
          distance_km: 8,
          duration_s: 2880,
          difficulty: 4,
          weight_kg_snapshot: 72.5,
          kcal: 600,
        },
      ],
    }),
    workout_templates: fakeTable({
      data: [
        {
          id: SZABLON,
          user_id: "u1",
          name: "Push",
          weekdays: [3, 5],
          start_time: "17:00:00",
          last_used_at: null,
          created_at: null,
        },
      ],
    }),
    workout_template_items: fakeTable({
      data: [
        {
          id: "p2",
          template_id: SZABLON,
          exercise_id: MARTWY,
          position: 2,
          sets_count: 3,
          reps_text: "5",
          rest_s: 180,
          user_id: "u1",
        },
        {
          id: "p1",
          template_id: SZABLON,
          exercise_id: PRZYSIAD,
          position: 1,
          sets_count: 4,
          reps_text: "8–10",
          rest_s: 120,
          user_id: "u1",
        },
      ],
    }),
    template_skips: fakeTable({
      data: [{ template_id: SZABLON, user_id: "u1", date: "2026-11-20" }],
    }),
    exercises: fakeTable({
      data: [
        {
          id: MARTWY,
          user_id: "u1",
          name: "Martwy ciąg",
          muscle_group: "plecy",
          created_at: null,
        },
        {
          id: PRZYSIAD,
          user_id: "u1",
          name: "Przysiad",
          muscle_group: "nogi",
          created_at: null,
        },
      ],
      single: {
        id: PRZYSIAD,
        user_id: "u1",
        name: "Przysiad",
        muscle_group: "nogi",
        created_at: null,
      },
    }),
    gym_sets: fakeTable({
      data: [
        seria("s3", SILA, PRZYSIAD, 1, 2, 65),
        seria("s2", SILA, PRZYSIAD, 1, 1, 62.5),
        seria("s1", STARA, PRZYSIAD, 1, 1, 60),
      ],
    }),
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("loadSport", () => {
  const szablonPush = {
    id: SZABLON,
    user_id: "u1",
    name: "Push",
    weekdays: [3, 5],
    start_time: "17:00:00",
    last_used_at: null,
    created_at: null,
    plan_since: "2026-11-13",
  };
  const sesja = { ...sesjaSilowa, draft: false, skipped_at: null, skip_reason: null, created_at: "2026-11-01T10:00:00Z" };
  const szkic = { ...sesja, completed: false, draft: true, title: "Push" };
  const cwiczenie = { user_id: "u1", muscle_group: "nogi", created_at: null };
  const pozycja = { template_id: SZABLON, user_id: "u1", sets_count: 3, reps_text: "5", rest_s: 120 };
  let dane: Record<string, Wiersz[]>;

  beforeEach(() => {
    dane = {
      profiles: [
        {
          user_id: "u1",
          timezone: "Europe/Warsaw",
          week_start: "mon",
          clock: "24",
          weight_kg: 72.5,
          workouts_goal_on: true,
          weekly_workouts_goal: null,
          km_goal_on: false,
          weekly_km_goal: 30,
        },
      ],
      sport_sessions: [{ ...sesjaBiegu, draft: false }, sesja],
      runs: [{ session_id: BIEG, user_id: "u1", kind: "easy", distance_km: 8, duration_s: 2880, difficulty: 4, kcal: 600, feeling: "good" }],
      workout_templates: [szablonPush],
      workout_template_items: [
        { ...pozycja, id: "p2", exercise_id: MARTWY, position: 2 },
        { ...pozycja, id: "p1", exercise_id: PRZYSIAD, position: 1 },
      ],
      template_skips: [{ template_id: SZABLON, user_id: "u1", date: "2026-11-20" }],
      exercises: [
        { ...cwiczenie, id: MARTWY, name: "Martwy ciąg" },
        { ...cwiczenie, id: PRZYSIAD, name: "Przysiad" },
      ],
      gym_sets: [seria("s3", SILA, PRZYSIAD, 1, 2, 65), seria("s2", SILA, PRZYSIAD, 1, 1, 62.5), seria("s1", STARA, PRZYSIAD, 1, 1, 60)],
    };
  });

  it("profil z wartościami domyślnymi celów, dzień i minuty w strefie profilu", async () => {
    const d = await loadSport(baza(dane), "u1", "2026-11");
    expect(d).toMatchObject({ today: "2026-11-18", nowMin: 660, month: "2026-11", draft: null, activityKinds: [] });
    expect(d.profile).toEqual({
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      weightKg: 72.5,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      kmGoalOn: false,
      weeklyKmGoal: 30,
      // Brak tracked_sports w profilu = bieg i siłownia włączone
      tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    });
  });

  it("zły miesiąc → bieżący", async () => {
    expect((await loadSport(baza(dane), "u1", "2026-13")).month).toBe("2026-11");
  });

  it("przyszłość do 24 miesięcy, przeszłość od 2000-01, reszta → bieżący", async () => {
    const miesiac = async (m: string) => (await loadSport(baza(dane), "u1", m)).month;
    expect(await miesiac("2028-11")).toBe("2028-11");
    expect(await miesiac("2028-12")).toBe("2026-11");
    expect(await miesiac("2000-01")).toBe("2000-01");
    expect(await miesiac("1999-12")).toBe("2026-11");
  });

  it("items: wszystkie sesje i wystąpienia od plan_since do końca siatki, bez pominiętych", async () => {
    dane.sport_sessions.push({ ...sesja, id: STARA, start_local: "2024-01-05T17:00:00" });
    const d = await loadSport(baza(dane), "u1", "2026-11");
    expect(d.items.map((i) => i.key)).toEqual([
      `s:${STARA}`,
      `t:${SZABLON}:2026-11-13`,
      `s:${BIEG}`,
      `s:${SILA}`,
      `t:${SZABLON}:2026-11-18`,
      // pt 20.11 jest w template_skips
      `t:${SZABLON}:2026-11-25`,
      `t:${SZABLON}:2026-11-27`,
      `t:${SZABLON}:2026-12-02`,
      `t:${SZABLON}:2026-12-04`,
    ]);
    expect(d.items.find((i) => i.key === `s:${BIEG}`)).toMatchObject({ planned: false, distanceKm: 8, kcal: 600, feeling: "good" });
  });

  it("miniony miesiąc: wystąpienia i tak sięgają 14 dni od dziś", async () => {
    const d = await loadSport(baza(dane), "u1", "2026-09");
    expect(d.items.at(-1)?.key).toBe(`t:${SZABLON}:2026-12-02`);
  });

  it("wystąpienie przeniesione na inny miesiąc nie pokazuje się w starym dniu", async () => {
    dane.sport_sessions.push({
      ...sesja,
      id: STARA,
      completed: false,
      start_local: "2027-01-08T17:00:00",
      template_id: SZABLON,
      template_date: "2026-11-13",
    });
    const klucze = (await loadSport(baza(dane), "u1", "2026-11")).items.map((i) => i.key);
    expect(klucze).not.toContain(`t:${SZABLON}:2026-11-13`);
    expect(klucze).toContain(`s:${STARA}`);
  });

  it("szkic nie trafia do items; draft tylko z wpisaną serią", async () => {
    const PUSTY = "b1000000-0000-4000-8000-000000000004";
    dane.sport_sessions.push(
      { ...szkic, id: STARA, template_id: SZABLON, template_date: "2026-11-18", start_local: "2026-11-18T09:00:00" },
      // Nowszy, ale bez wpisanej serii
      { ...szkic, id: PUSTY, created_at: "2026-11-18T09:00:00Z" },
    );
    dane.gym_sets.push({ ...seria("s4", PUSTY, PRZYSIAD, 1, 1, null), reps: null, done: false });
    const d = await loadSport(baza(dane), "u1", "2026-11");
    const klucze = d.items.map((i) => i.key);
    expect(klucze).not.toContain(`s:${STARA}`);
    expect(klucze).not.toContain(`s:${PUSTY}`);
    expect(klucze).toContain(`t:${SZABLON}:2026-11-18`);
    expect(d.draft).toEqual({ id: STARA, title: "Push", date: "2026-11-18" });
    // Serie szkicu nie są historią
    expect(d.setsHistory.map((h) => h.sessionId)).toEqual([SILA]);
  });

  it("szkic z samym ciężarem też jest niedokończonym wpisem", async () => {
    dane.sport_sessions = [{ ...szkic, id: STARA }];
    dane.gym_sets = [{ ...seria("s1", STARA, PRZYSIAD, 1, 1, 60), reps: null, done: false }];
    expect((await loadSport(baza(dane), "u1", "2026-11")).draft?.id).toBe(STARA);
  });

  it("bezSerii pomija historię serii siłowni, a treningi zostają", async () => {
    const klientBazy = baza(dane);
    const from = vi.spyOn(klientBazy, "from");
    const d = await loadSport(klientBazy, "u1", "", { bezSerii: true });
    expect(d.setsHistory).toEqual([]);
    expect(d.items.map((i) => i.key)).toContain(`s:${BIEG}`);
    expect(from).not.toHaveBeenCalledWith("gym_sets");
  });

  it("z kilku szkiców bierze najnowszy", async () => {
    dane.sport_sessions = [
      { ...szkic, id: STARA, created_at: "2026-11-10T09:00:00Z" },
      { ...szkic, id: SILA, created_at: "2026-11-12T09:00:00Z" },
    ];
    expect((await loadSport(baza(dane), "u1", "2026-11")).draft?.id).toBe(SILA);
  });

  it("szablony z pozycjami w kolejności i nazwami ćwiczeń", async () => {
    const d = await loadSport(baza(dane), "u1", "2026-11");
    expect(d.templates[0].items.map((i) => i.exerciseName)).toEqual(["Przysiad", "Martwy ciąg"]);
  });

  it("historia serii pogrupowana po sesji, rosnąco po starcie, przy remisie po id", async () => {
    dane.sport_sessions.push({ ...sesja, id: STARA, start_local: "2026-11-10T17:00:00" });
    const d = await loadSport(baza(dane), "u1", "2026-11");
    expect(d.setsHistory.map((h) => h.sessionId)).toEqual([STARA, SILA]);
    expect(d.setsHistory[1].sets.map((s) => s.id)).toEqual(["s2", "s3"]);

    dane.sport_sessions[2] = { ...sesja, id: STARA };
    const remis = await loadSport(baza(dane), "u1", "2026-11");
    expect(remis.setsHistory.map((h) => h.sessionId)).toEqual([SILA, STARA]);
  });

  it("więcej niż 1000 sesji czyta stronami", async () => {
    dane.sport_sessions = Array.from({ length: 1001 }, (_, i) => ({ ...sesja, id: `x${String(i).padStart(4, "0")}` }));
    dane.workout_templates = [];
    expect((await loadSport(baza(dane), "u1", "2026-11")).items).toHaveLength(1001);
  });

  it.each(["sport_sessions", "runs", "workout_templates", "template_skips", "activity_kinds"])("błąd zapytania %s trafia do granicy błędu", async (tabela) => {
    await expect(loadSport(baza(dane, { [tabela]: "x" }), "u1", "2026-11")).rejects.toThrow("x");
  });

  it("loadWorkout: otwarty szkic ma swoje serie w historii, inne szkice nie", async () => {
    dane.sport_sessions = [
      { ...sesja, id: STARA, start_local: "2026-11-10T17:00:00" },
      { ...szkic, id: SILA },
      { ...szkic, id: BIEG },
    ];
    dane.gym_sets.push(seria("s9", BIEG, PRZYSIAD, 1, 1, 90));
    const d = await loadWorkout(baza(dane), "u1", SILA);
    expect(d?.history.map((h) => h.sessionId)).toEqual([STARA, SILA]);
    expect(d?.history[1].sets.map((s) => s.id)).toEqual(["s2", "s3"]);
  });
});

describe("loadWorkout", () => {
  it("nie-uuid → null", async () => {
    expect(await loadWorkout(klient(tables), "u1", "abc")).toBeNull();
  });

  it("brak sesji → null", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    expect(await loadWorkout(klient(tables), "u1", SILA)).toBeNull();
  });

  it("sesja z seriami i historią ćwiczeń", async () => {
    tables.sport_sessions = [
      fakeTable({ single: sesjaSilowa }),
      fakeTable({
        data: [
          {
            id: SILA,
            start_local: "2026-11-17T17:00:00",
            title: "Trening siłowy",
            completed: true,
          },
          {
            id: STARA,
            start_local: "2026-11-10T17:00:00",
            title: "Push",
            completed: true,
          },
        ],
      }),
    ];
    const d = await loadWorkout(klient(tables), "u1", SILA);
    expect(d?.session.id).toBe(SILA);
    expect(d?.history.map((h) => h.sessionId)).toEqual([STARA, SILA]);
    expect(d?.exercises).toHaveLength(2);
    expect(d?.templateName).toBeNull();
  });

  it("trening z szablonu ma nazwę szablonu", async () => {
    tables.sport_sessions = [
      fakeTable({ single: { ...sesjaSilowa, template_id: SZABLON } }),
      fakeTable({ data: [] }),
    ];
    tables.workout_templates = fakeTable({ data: [{ id: STARA, name: "Pull", ...PLAN }, { id: SZABLON, name: "Push", ...PLAN }] });
    const d = await loadWorkout(klient(tables), "u1", SILA);
    expect(d?.templateName).toBe("Push");
  });

  it("szablon usunięty w międzyczasie → templateName null", async () => {
    tables.sport_sessions = [
      fakeTable({ single: { ...sesjaSilowa, template_id: SZABLON } }),
      fakeTable({ data: [] }),
    ];
    tables.workout_templates = fakeTable({ data: [] });
    const d = await loadWorkout(klient(tables), "u1", SILA);
    expect(d?.templateName).toBeNull();
  });

  describe("następny trening z szablonu", () => {
    const planowana = { ...sesjaSilowa, completed: false, draft: false, template_id: SZABLON, skipped_at: null, skip_reason: null };
    const zaladuj = (skips: unknown[]) => {
      tables.sport_sessions = [
        fakeTable({ single: { ...sesjaSilowa, template_id: SZABLON } }),
        fakeTable({ data: [] }),
        fakeTable({
          data: [
            // Środa 16.11 już minęła: niezrobiony, więc nie jest „następny”
            { ...planowana, id: STARA, start_local: "2026-11-16T17:00:00", template_date: "2026-11-16" },
            { ...planowana, id: BIEG, start_local: "2026-11-21T17:00:00", template_date: "2026-11-21" },
          ],
        }),
      ];
      tables.workout_templates = fakeTable({ data: [{ id: SZABLON, name: "Push", weekdays: [4], start_time: "17:00:00", plan_since: "2026-01-01" }] });
      tables.template_skips = fakeTable({ data: skips });
      return loadWorkout(klient(tables), "u1", SILA);
    };

    it("najbliższe wystąpienie szablonu, a niezrobionej sesji nie liczy", async () => {
      expect((await zaladuj([]))?.next?.key).toBe(`t:${SZABLON}:2026-11-19`);
    });

    it("pominięte wystąpienie ustępuje następnej zaplanowanej sesji", async () => {
      expect((await zaladuj([{ template_id: SZABLON, date: "2026-11-19" }]))?.next?.key).toBe(`s:${BIEG}`);
    });

    it("przeniesiona sesja nadal zajmuje swój dzień planu", async () => {
      const sesjeSzablonu = fakeTable({ data: [{ ...planowana, id: BIEG, start_local: "2026-11-21T17:00:00", template_date: "2026-11-19" }] });
      tables.sport_sessions = [fakeTable({ single: { ...sesjaSilowa, template_id: SZABLON } }), fakeTable({ data: [] }), sesjeSzablonu];
      tables.workout_templates = fakeTable({ data: [{ id: SZABLON, name: "Push", weekdays: [4], start_time: "17:00:00", plan_since: "2026-01-01" }] });
      tables.template_skips = fakeTable({ data: [] });
      const d = await loadWorkout(klient(tables), "u1", SILA);
      expect(d?.next?.key).toBe(`s:${BIEG}`);
      // Zapytanie jest zawężone do dat i bez szkiców
      expect(sesjeSzablonu.eq).toHaveBeenCalledWith("draft", false);
      expect(sesjeSzablonu.or).toHaveBeenCalledWith("template_date.gte.2026-11-18,start_local.gte.2026-11-18T00:00:00");
    });

    it("trening bez szablonu nie ma następnego", async () => {
      tables.sport_sessions = [fakeTable({ single: sesjaSilowa }), fakeTable({ data: [] })];
      expect((await loadWorkout(klient(tables), "u1", SILA))?.next).toBeNull();
    });
  });
});

describe("loadTemplate i loadExercise", () => {
  it("loadTemplate: brak → null", async () => {
    tables.workout_templates = fakeTable({ single: null });
    expect(await loadTemplate(klient(tables), "u1", SZABLON)).toBeNull();
  });

  it("loadUsedExercises pyta tylko o własne ćwiczenia, a gotowe pomija", async () => {
    const serie = fakeTable({ data: [{ exercise_id: "moje" }, { exercise_id: "moje" }] });
    const cwiczenia = [{ id: "moje", name: "Wioślarz" }, { id: "gotowe", name: "deska", kind: "dur" }] as ExerciseRow[];
    expect(await loadUsedExercises(klient({ gym_sets: serie }), "u1", cwiczenia)).toEqual(["moje"]);
    expect(serie.in).toHaveBeenCalledWith("exercise_id", ["moje"]);
    expect(await loadUsedExercises(klient({}), "u1", cwiczenia.slice(1))).toEqual([]);
  });

  it("loadExercise: ćwiczenie z historią", async () => {
    tables.sport_sessions = fakeTable({
      data: [
        {
          id: SILA,
          start_local: "2026-11-17T17:00:00",
          title: "Trening siłowy",
          completed: true,
        },
      ],
    });
    const d = await loadExercise(klient(tables), "u1", PRZYSIAD);
    expect(d?.exercise.name).toBe("Przysiad");
    expect(d?.history).toHaveLength(1);
  });

  it("loadExercise: szablon z ćwiczeniem — przy kilku ostatnio używany, bez szablonu null", async () => {
    tables.workout_template_items = fakeTable({
      data: [
        { template_id: SZABLON },
        { template_id: "c1000000-0000-4000-8000-000000000002" },
      ],
    });
    tables.workout_templates = fakeTable({
      data: [
        { id: "a", name: "Stary", weekdays: [], start_time: "17:00:00", last_used_at: "2026-10-01T10:00:00Z" },
        { id: "b", name: "Nowy", weekdays: [], start_time: "17:00:00", last_used_at: "2026-11-10T10:00:00Z" },
        { id: "c", name: "Nieużywany", weekdays: [], start_time: "17:00:00", last_used_at: null },
      ],
    });
    tables.template_skips = fakeTable({ data: [] });
    const d = await loadExercise(klient(tables), "u1", PRZYSIAD);
    expect(d?.templateName).toBe("Nowy");

    tables.workout_template_items = fakeTable({ data: [] });
    const bez = await loadExercise(klient(tables), "u1", PRZYSIAD);
    expect(bez?.templateName).toBeNull();
  });

  it("loadExercise: następny trening to najbliższe wystąpienie szablonu, z zakresem powtórzeń", async () => {
    tables.workout_template_items = fakeTable({ data: [{ template_id: SZABLON, reps_text: "5–8" }] });
    tables.workout_templates = fakeTable({
      data: [{ id: SZABLON, name: "Push", weekdays: [1, 2, 3, 4, 5, 6, 7], start_time: "18:00:00", last_used_at: null }],
    });
    tables.template_skips = fakeTable({ data: [] });
    const d = await loadExercise(klient(tables), "u1", PRZYSIAD);
    expect(d?.repsText).toBe("5–8");
    expect(d?.next).toMatchObject({ templateId: SZABLON, title: "Push", date: d?.today, startMin: 1080, sessionId: null });
  });

  it("loadExercise: następny trening pomija niezrobione i pominięte, bierze najbliższy zaplanowany", async () => {
    const plan = { ...sesjaSilowa, completed: false, draft: false, template_id: null, skipped_at: null, skip_reason: null };
    const sesje = [
      // Dziś 09:00–10:30, a jest 11:00: do potwierdzenia, nie „następny”
      { ...plan, id: "e1000000-0000-4000-8000-000000000001", start_local: "2026-11-18T09:00:00", end_local: "2026-11-18T10:30:00" },
      // Jutro, ale niezrobiony
      { ...plan, id: "e1000000-0000-4000-8000-000000000002", start_local: "2026-11-19T17:00:00", skipped_at: "2026-11-18T08:00:00Z" },
      { ...plan, id: "e1000000-0000-4000-8000-000000000003", start_local: "2026-11-21T17:00:00" },
    ];
    tables.workout_template_items = fakeTable({ data: [] });
    tables.gym_sets = fakeTable({ data: sesje.map((s, i) => seria(`g${i}`, s.id, PRZYSIAD, 1, 1, 60)) });
    tables.sport_sessions = [fakeTable({ data: sesje }), fakeTable({ data: sesje })];
    const d = await loadExercise(klient(tables), "u1", PRZYSIAD);
    expect(d?.next?.sessionId).toBe("e1000000-0000-4000-8000-000000000003");
  });

  it("loadExercise: nie-uuid → null", async () => {
    expect(await loadExercise(klient(tables), "u1", "x")).toBeNull();
  });
});
