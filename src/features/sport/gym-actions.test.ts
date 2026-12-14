import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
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

import { cancelGymLog, openGymLog, saveGymLog, switchDraftTemplate } from "./gym-actions";

const SESJA = "b1000000-0000-4000-8000-000000000001";
const INNA = "b1000000-0000-4000-8000-000000000002";
const SZABLON = "c1000000-0000-4000-8000-000000000001";
const SZABLON2 = "c1000000-0000-4000-8000-000000000002";
const PRZYSIAD = "d1000000-0000-4000-8000-000000000001";
const LAWKA = "d1000000-0000-4000-8000-000000000003";
const S1 = "e1000000-0000-4000-8000-000000000001";
const S2 = "e1000000-0000-4000-8000-000000000002";
const S3 = "e1000000-0000-4000-8000-000000000003";
const S4 = "e1000000-0000-4000-8000-000000000004";

type Fake = ReturnType<typeof fakeTable>;
// Tabela może mieć kolejkę atrap: kolejne from(nazwa) dostają kolejne atrapy (ostatnia zostaje)
let tables: Record<string, Fake | Fake[]>;
const tabela = (nazwa: string) => tables[nazwa] as Fake;

// Szablon w poniedziałki i wtorki; środa 18.11.2026 to „dziś”
const szablon = { id: SZABLON, name: "Push", weekdays: [1, 2], start_time: "17:00:00", plan_since: "2026-11-01" };
const pozycja = (p: object = {}) => ({
  id: "f1000000-0000-4000-8000-000000000001",
  template_id: SZABLON,
  exercise_id: PRZYSIAD,
  position: 1,
  sets_count: 4,
  reps_text: "8–10",
  rest_s: 180,
  ...p,
});
const seria = (id: string, p: object = {}) => ({ id, exercise_id: PRZYSIAD, exercise_position: 1, set_no: 1, reps: 8, set_type: "N", ...p });
const wpis = { date: "2026-11-18", start: "09:30", durationMin: 60, difficulty: 7, note: "ok", updateTemplate: false };
const blad = () => fakeTable({ error: { message: "x" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // 11:00 w Warszawie
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", weight_kg: 70 } }),
    sport_sessions: fakeTable({ data: [], single: { id: SESJA } }),
    exercises: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    workout_templates: fakeTable({ single: szablon }),
    workout_template_items: fakeTable({ data: [pozycja()] }),
    template_skips: fakeTable({ data: [] }),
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
    ["openGymLog", () => openGymLog({ date: "2026-11-18" })],
    ["switchDraftTemplate", () => switchDraftTemplate(SESJA, null)],
    ["saveGymLog", () => saveGymLog(SESJA, wpis)],
    ["cancelGymLog", () => cancelGymLog(SESJA)],
  ])("%s przekierowuje na /logowanie", async (_n, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("openGymLog", () => {
  it("z wystąpienia: szkic z dniem planu, długością z szablonu i pustymi seriami, bez „ostatnio używany”", async () => {
    expect(await openGymLog({ date: "2026-11-17", start: "17:00", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESJA });
    expect(tabela("sport_sessions").insert).toHaveBeenCalledWith({
      user_id: "u1",
      type: "gym",
      title: "Push",
      draft: true,
      template_id: SZABLON,
      template_date: "2026-11-17",
      start_local: "2026-11-17T17:00:00",
      // 5 + 4 × (0,75 + 3) = 20 min
      end_local: "2026-11-17T17:20:00",
    });
    expect(vi.mocked(tabela("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
    expect(tabela("workout_templates").update).not.toHaveBeenCalled();
  });

  it("wystąpienie z sesją zwraca ją, bez nowych serii", async () => {
    const odczyt = fakeTable({ single: { id: INNA, template_id: SZABLON, skipped_at: null } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), odczyt];
    expect(await openGymLog({ date: "2026-11-17", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: INNA });
    expect(odczyt.eq).toHaveBeenCalledWith("template_date", "2026-11-17");
    expect(tabela("gym_sets").insert).not.toHaveBeenCalled();
  });

  it("wystąpienie z zrobionym treningiem: drugi trening tego dnia to osobny szkic bez dnia planu", async () => {
    const odczyt = fakeTable({ single: { id: INNA, template_id: SZABLON, skipped_at: null, draft: false, completed: true } });
    const drugi = fakeTable({ data: [], single: { id: SESJA } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), odczyt, drugi];
    expect(await openGymLog({ date: "2026-11-17", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESJA });
    expect(drugi.insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: SZABLON, template_date: null, draft: true }));
    expect(vi.mocked(tabela("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
  });

  it("wystąpienie z zrobionym treningiem i pustym szkicem szablonu: wraca ten szkic", async () => {
    const odczyt = fakeTable({ single: { id: INNA, template_id: SZABLON, skipped_at: null, draft: false, completed: true } });
    const szkic = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), odczyt, szkic];
    expect(await openGymLog({ date: "2026-11-17", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESJA });
    expect(szkic.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: null }));
    expect(szkic.insert).not.toHaveBeenCalled();
  });

  it("wystąpienie z otwartym szkicem albo niezrobionym zwraca istniejącą sesję", async () => {
    for (const istniejaca of [
      { id: INNA, template_id: SZABLON, skipped_at: null, draft: true, completed: false },
      { id: INNA, template_id: SZABLON, skipped_at: "2026-11-17T20:00:00Z", draft: false, completed: false },
    ]) {
      tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), fakeTable({ single: istniejaca })];
      expect(await openGymLog({ date: "2026-11-17", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: INNA });
    }
  });

  it("pusty wpis bez godziny kończy się teraz, także gdy zaczął się przed północą", async () => {
    await openGymLog({ date: "2026-11-18" });
    expect(tabela("sport_sessions").insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Trening siłowy", template_id: null, template_date: null, start_local: "2026-11-18T10:00:00", end_local: "2026-11-18T11:00:00" }),
    );
    vi.setSystemTime(new Date("2026-11-17T23:20:00Z")); // 00:20 w Warszawie
    await openGymLog({ date: "2026-11-18" });
    expect(tabela("sport_sessions").insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ start_local: "2026-11-17T23:20:00", end_local: "2026-11-18T00:20:00" }),
    );
  });

  it("z marszu bierze pusty szkic tego szablonu z nową datą, a szkicu z seriami nie rusza", async () => {
    const zmiana = fakeTable({ data: [{ id: INNA }] });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ data: [{ id: SESJA }, { id: INNA }] }), zmiana];
    tables.gym_sets = fakeTable({ data: [{ session_id: SESJA, done: true, weight_kg: null, reps: 8, duration_s: null, distance_km: null }] });
    expect(await openGymLog({ date: "2026-11-18", start: "09:00", templateId: SZABLON })).toEqual({ ok: true, id: INNA });
    expect(zmiana.update).toHaveBeenCalledWith({ title: "Push", start_local: "2026-11-18T09:00:00", end_local: "2026-11-18T09:20:00", template_date: null });
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
    expect(zmiana.eq).toHaveBeenCalledWith("id", INNA);
    expect(zmiana.eq).toHaveBeenCalledWith("draft", true);
    expect(zmiana.insert).not.toHaveBeenCalled();
  });

  it("pusty szkic po usuniętym szablonie wraca jako pusty trening, bez starych ćwiczeń", async () => {
    const zmiana = fakeTable({ data: [{ id: INNA }] });
    tables.sport_sessions = [fakeTable({ data: [{ id: INNA, title: "Push" }] }), zmiana];
    expect(await openGymLog({ date: "2026-11-18", start: "09:00" })).toEqual({ ok: true, id: INNA });
    expect(zmiana.update).toHaveBeenCalledWith(expect.objectContaining({ title: "Trening siłowy" }));
    expect(tabela("gym_sets").delete).toHaveBeenCalled();
    expect(tabela("gym_sets").eq).toHaveBeenCalledWith("session_id", INNA);
    // Seria wpisana w tej chwili w drugiej karcie zostaje
    expect(tabela("gym_sets").eq).toHaveBeenCalledWith("done", false);
  });

  it("ponownie otwarty „Pusty trening” zachowuje ćwiczenia dodane bez wartości", async () => {
    tables.sport_sessions = [fakeTable({ data: [{ id: INNA, title: "Trening siłowy" }] }), fakeTable({ data: [{ id: INNA }] })];
    expect(await openGymLog({ date: "2026-11-18", start: "09:00" })).toEqual({ ok: true, id: INNA });
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
  });

  describe("szablon bez wystąpienia („Dodaj trening”)", () => {
    const otworz = () => openGymLog({ date: "2026-11-17", templateId: SZABLON });

    const PRZENIESIONY = "b1000000-0000-4000-8000-000000000003";
    const sesja = (id: string, start_local: string, p: object = {}) => ({ id, template_id: SZABLON, start_local, skipped_at: null, draft: false, ...p });
    const DZIS = "2026-11-17T17:00:00";
    const bezNowego = () => {
      expect(tabela("sport_sessions").insert).not.toHaveBeenCalled();
      expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
      expect(tabela("gym_sets").insert).not.toHaveBeenCalled();
    };

    it.each([
      ["z tego dnia", "2026-11-17"],
      ["przeniesiony na ten dzień", "2026-11-16"],
      ["skopiowany", null],
    ])("plan %s wraca bez zmian zamiast drugiego treningu", async (_n, template_date) => {
      tables.sport_sessions = fakeTable({ data: [sesja(INNA, DZIS, { template_date })] });
      expect(await otworz()).toEqual({ ok: true, id: INNA });
      const t = tabela("sport_sessions");
      expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
      expect(t.eq).toHaveBeenCalledWith("template_id", SZABLON);
      expect(t.eq).toHaveBeenCalledWith("completed", false);
      expect(t.or).toHaveBeenCalledWith("template_date.eq.2026-11-17,and(start_local.gte.2026-11-17,start_local.lt.2026-11-18)");
      bezNowego();
    });

    it("plan tego dnia przeniesiony na inny dzień też wraca", async () => {
      tables.sport_sessions = fakeTable({ data: [sesja(INNA, "2026-11-20T17:00:00")] });
      expect(await otworz()).toEqual({ ok: true, id: INNA });
      bezNowego();
    });

    it("trening stojący tego dnia wygrywa z przeniesionym na inny dzień, a niepominięty z pominiętym", async () => {
      const stad = sesja(INNA, "2026-11-16T17:00:00");
      tables.sport_sessions = fakeTable({ data: [stad, sesja(PRZENIESIONY, DZIS)] });
      expect(await otworz()).toEqual({ ok: true, id: PRZENIESIONY });
      const pominiety = sesja(INNA, "2026-11-17T08:00:00", { skipped_at: "2026-11-17T09:00:00Z" });
      tables.sport_sessions = fakeTable({ data: [pominiety, sesja(PRZENIESIONY, DZIS), sesja(SESJA, "2026-11-17T19:00:00")] });
      expect(await otworz()).toEqual({ ok: true, id: PRZENIESIONY });
    });

    it("szkic z seriami wraca bez zmian, a pusty dostaje nowy termin i zachowuje dzień planu", async () => {
      tables.sport_sessions = fakeTable({ data: [sesja(INNA, DZIS, { draft: true })] });
      tables.gym_sets = fakeTable({ data: [{ session_id: INNA, done: false, weight_kg: 60, reps: null, duration_s: null, distance_km: null }] });
      expect(await otworz()).toEqual({ ok: true, id: INNA });
      bezNowego();
      tables.gym_sets = fakeTable({ data: [] });
      expect(await openGymLog({ date: "2026-11-17", start: "09:00", templateId: SZABLON })).toEqual({ ok: true, id: INNA });
      expect(tabela("sport_sessions").update).toHaveBeenCalledWith({ start_local: "2026-11-17T09:00:00", end_local: "2026-11-17T09:20:00" });
      expect(tabela("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
    });

    it("pusty szkic z rana ustępuje planowi, a szkic z seriami nie", async () => {
      const szkic = sesja(INNA, "2026-11-17T08:00:00", { draft: true });
      // Plan na wieczór i plan tego dnia przeniesiony na piątek
      for (const start of [DZIS, "2026-11-20T17:00:00"]) {
        tables.sport_sessions = fakeTable({ data: [szkic, sesja(PRZENIESIONY, start)] });
        expect(await otworz()).toEqual({ ok: true, id: PRZENIESIONY });
        bezNowego();
      }
      tables.gym_sets = fakeTable({ data: [{ session_id: INNA, done: false, weight_kg: 60, reps: null, duration_s: null, distance_km: null }] });
      expect(await otworz()).toEqual({ ok: true, id: INNA });
    });

    it("niezrobiony tego dnia wraca z seriami szablonu", async () => {
      tables.sport_sessions = fakeTable({ data: [sesja(INNA, DZIS, { skipped_at: "2026-11-17T20:00:00Z" })] });
      expect(await otworz()).toEqual({ ok: true, id: INNA });
      expect(vi.mocked(tabela("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
      expect(tabela("sport_sessions").insert).not.toHaveBeenCalled();
    });

    it("bez niezakończonego treningu tego dnia (zrobiony albo żaden) powstaje osobny szkic bez dnia planu", async () => {
      tables.sport_sessions = fakeTable({ data: [], single: { id: SESJA } });
      expect(await otworz()).toEqual({ ok: true, id: SESJA });
      expect(tabela("sport_sessions").insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: SZABLON, template_date: null, draft: true }));
    });

    it("błąd odczytu niczego nie tworzy", async () => {
      tables.sport_sessions = blad();
      expect(await otworz()).toMatchObject({ ok: false });
      expect(tabela("sport_sessions").insert).not.toHaveBeenCalled();
    });
  });

  it("gdy serie szablonu się nie zapiszą, szkic znika", async () => {
    tables.gym_sets = blad();
    expect(await openGymLog({ date: "2026-11-17", templateId: SZABLON, occurrenceDate: "2026-11-17" })).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").delete).toHaveBeenCalled();
  });

  it("wystąpienie bez szablonu jest odrzucone", async () => {
    expect(await openGymLog({ date: "2026-11-17", occurrenceDate: "2026-11-17" })).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").insert).not.toHaveBeenCalled();
  });
});

describe("switchDraftTemplate", () => {
  const szkic = (p: object = {}) => fakeTable({ data: [{ id: SESJA }], single: { template_id: SZABLON, draft: true, start_local: "2026-11-18T09:00:00", ...p } });

  it("zmienia szablon, tytuł i serie, a dzień planu zdejmuje", async () => {
    tables.sport_sessions = szkic();
    tables.workout_templates = fakeTable({ single: { name: "Pull" } });
    expect(await switchDraftTemplate(SESJA, SZABLON2)).toEqual({ ok: true, id: SESJA });
    expect(tabela("gym_sets").delete).toHaveBeenCalled();
    expect(tabela("gym_sets").insert).toHaveBeenCalled();
    // Czas trwania z nowego szablonu: 5 + 4 × (0,75 + 3) = 20 min
    expect(tabela("sport_sessions").update).toHaveBeenCalledWith({ title: "Pull", template_id: SZABLON2, template_date: null, end_local: "2026-11-18T09:20:00" });
    expect(tabela("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
  });

  it("na pusty kasuje serie i nie dokłada nowych", async () => {
    tables.sport_sessions = szkic();
    expect(await switchDraftTemplate(SESJA, null)).toEqual({ ok: true, id: SESJA });
    expect(tabela("gym_sets").insert).not.toHaveBeenCalled();
    expect(tabela("sport_sessions").update).toHaveBeenCalledWith({ title: "Trening siłowy", template_id: null, template_date: null, end_local: "2026-11-18T10:00:00" });
  });

  it("ten sam szablon niczego nie kasuje; plan, zrobiony trening i cudzy szablon też nie", async () => {
    tables.sport_sessions = szkic();
    tables.gym_sets = fakeTable({ data: [{ exercise_id: PRZYSIAD }] });
    expect(await switchDraftTemplate(SESJA, SZABLON)).toEqual({ ok: true, id: SESJA });
    tables.sport_sessions = szkic({ draft: false });
    expect(await switchDraftTemplate(SESJA, SZABLON2)).toMatchObject({ ok: false });
    tables.sport_sessions = szkic();
    tables.workout_templates = fakeTable({ single: null });
    expect(await switchDraftTemplate(SESJA, SZABLON2)).toMatchObject({ ok: false });
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
  });
});

describe("switchDraftTemplate — przerwana zmiana", () => {
  const PONOW = { ok: false, message: "Szablon nie zmienił się do końca. Wybierz go jeszcze raz." };
  const szkic = () => fakeTable({ data: [{ id: SESJA }], single: { template_id: SZABLON, draft: true, start_local: "2026-11-18T09:00:00" } });

  it("błąd ostatniego zapisu każe wybrać szablon jeszcze raz, a wybór starego odtwarza jego serie", async () => {
    tables.sport_sessions = [szkic(), blad()];
    expect(await switchDraftTemplate(SESJA, SZABLON2)).toEqual(PONOW);

    // Szkic ma stary szablon, ale serie już nowego
    tables.sport_sessions = szkic();
    tables.gym_sets = fakeTable({ data: [{ exercise_id: LAWKA }] });
    expect(await switchDraftTemplate(SESJA, SZABLON)).toEqual({ ok: true, id: SESJA });
    expect(tabela("gym_sets").delete).toHaveBeenCalled();
    expect(vi.mocked(tabela("gym_sets").insert).mock.calls[0][0][0]).toMatchObject({ exercise_id: PRZYSIAD });
    // Ten sam szablon zachowuje dzień planu
    expect(tabela("sport_sessions").update).toHaveBeenCalledWith({ title: "Push", template_id: SZABLON, end_local: "2026-11-18T09:20:00" });
  });

  it("błąd wstawiania serii też każe wybrać szablon jeszcze raz", async () => {
    tables.sport_sessions = szkic();
    tables.gym_sets = [fakeTable(), blad()];
    expect(await switchDraftTemplate(SESJA, SZABLON2)).toEqual(PONOW);
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
    // Serie w bazie są już inne niż na ekranie
    expect(revalidatePath).toHaveBeenCalledWith("/sport/trening/[id]", "page");
  });
});

describe("saveGymLog", () => {
  const sesja = (p: object = {}) => fakeTable({ single: { template_id: null, template_date: null, draft: true, completed: false, ...p } });
  const zapisana = () => fakeTable({ data: [{ id: SESJA }] });
  beforeEach(() => {
    tables.gym_sets = fakeTable({ data: [seria(S1)] });
  });

  it("zapis nie gubi serii z powtórzeniami, kasuje puste", async () => {
    const zapis = zapisana();
    tables.sport_sessions = [sesja(), zapis];
    const odczyt = fakeTable({ data: [seria(S1)] });
    const kasowanie = fakeTable();
    tables.gym_sets = [fakeTable(), odczyt, kasowanie];
    expect(await saveGymLog(SESJA, wpis)).toEqual({ ok: true, id: SESJA });
    expect(zapis.update).toHaveBeenCalledWith({
      completed: true,
      draft: false,
      start_local: "2026-11-18T09:30:00",
      end_local: "2026-11-18T10:30:00",
      difficulty: 7,
      // (5 MET − 1) × 70 kg × 1 h
      kcal: 280,
      note: "ok",
      skipped_at: null,
      skip_reason: null,
    });
    expect(kasowanie.delete).toHaveBeenCalledTimes(1);
    expect(kasowanie.eq).toHaveBeenCalledWith("session_id", SESJA);
    expect(kasowanie.eq).toHaveBeenCalledWith("done", false);
  });

  it("edycja zrobionego: kcal przelicza zmiana czasu albo trudności, sama notatka zostawia dawne", async () => {
    const dawna = { draft: false, completed: true, start_local: "2026-11-18T09:30:00", end_local: "2026-11-18T10:30:00", difficulty: 7, kcal: 320 };
    for (const [zmiana, kcal] of [
      [{ note: "inna" }, 320],
      [{ difficulty: 9 }, 350],
      [{ durationMin: 90 }, 420],
    ] as const) {
      const zapis = zapisana();
      tables.sport_sessions = [sesja(dawna), zapis];
      expect(await saveGymLog(SESJA, { ...wpis, ...zmiana })).toMatchObject({ ok: true });
      expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ kcal }));
    }
  });

  it("bez wagi w profilu trening zapisuje się bez kcal", async () => {
    const zapis = zapisana();
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", weight_kg: null } });
    tables.sport_sessions = [sesja(), zapis];
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: true });
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ kcal: null }));
  });

  it("seria z samym dystansem i bez done przeżywa zapis, pusta znika", async () => {
    let wiersze = [
      { ...seria(S1), reps: null, duration_s: null, distance_km: 2.5, done: false },
      { ...seria(S2), reps: 0, duration_s: null, distance_km: null, done: false },
    ];
    const kroki: string[] = [];
    tables.sport_sessions = [sesja(), zapisana()];
    const oznaczenie = fakeTable();
    oznaczenie.or = vi.fn((filtr: string) => {
      kroki.push("oznaczenie");
      const pola = filtr.split(",").map((w) => w.replace(/\.gt\.0$/, "")) as ("reps" | "duration_s" | "distance_km")[];
      wiersze = wiersze.map((w) => ({ ...w, done: w.done || pola.some((p) => Number(w[p]) > 0) }));
      return oznaczenie;
    });
    const odczyt = fakeTable();
    odczyt.then = (ok: (v: unknown) => unknown) => {
      kroki.push("odczyt");
      return Promise.resolve({ data: wiersze.filter((w) => w.done), error: null }).then(ok);
    };
    const kasowanie = fakeTable();
    kasowanie.delete = vi.fn(() => {
      kroki.push("kasowanie");
      wiersze = wiersze.filter((w) => w.done);
      return kasowanie;
    });
    tables.gym_sets = [oznaczenie, odczyt, kasowanie];
    expect(await saveGymLog(SESJA, wpis)).toEqual({ ok: true, id: SESJA });
    expect(oznaczenie.update).toHaveBeenCalledWith({ done: true });
    expect(oznaczenie.eq).toHaveBeenCalledWith("session_id", SESJA);
    expect(kroki.slice(0, 3)).toEqual(["oznaczenie", "odczyt", "kasowanie"]);
    expect(wiersze.map((w) => w.id)).toEqual([S1]);
  });

  it("błąd oznaczania serii z wartościami przerywa zapis, zanim ruszy sesję", async () => {
    tables.sport_sessions = fakeTable({ single: { template_id: null, template_date: null, draft: true, completed: false } });
    tables.gym_sets = blad();
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
  });

  it("nieudane kasowanie pustych serii mówi, że trening jest zapisany, a ponowny zapis kończy", async () => {
    tables.sport_sessions = [sesja(), zapisana()];
    tables.gym_sets = [fakeTable(), fakeTable({ data: [seria(S1)] }), blad()];
    expect(await saveGymLog(SESJA, wpis)).toEqual({ ok: false, saved: true, message: "Trening jest zapisany, ale zostały puste serie. Spróbuj ponownie." });
    await new Promise((r) => setTimeout(r, 0));

    const kasowanie = fakeTable();
    tables.sport_sessions = [sesja({ draft: false, completed: true }), zapisana()];
    tables.gym_sets = [fakeTable(), fakeTable({ data: [seria(S1)] }), kasowanie];
    expect(await saveGymLog(SESJA, wpis)).toEqual({ ok: true, id: SESJA });
    expect(kasowanie.delete).toHaveBeenCalled();
  });

  it("bez serii z wartością i przy błędzie zapisu sesji nic nie kasuje", async () => {
    tables.sport_sessions = [sesja(), zapisana()];
    tables.gym_sets = fakeTable({ data: [] });
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: false });
    tables.sport_sessions = [sesja(), blad()];
    tables.gym_sets = fakeTable({ data: [seria(S1)] });
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: false });
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
  });

  it("czas trwania 1–1440 min, trudność 1–10", async () => {
    for (const zle of [{ durationMin: 0 }, { durationMin: 1441 }, { difficulty: 11 }])
      expect(await saveGymLog(SESJA, { ...wpis, ...zle })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });

  it("data w przyszłości (w strefie profilu) jest odrzucona, zanim cokolwiek się zapisze", async () => {
    expect(await saveGymLog(SESJA, { ...wpis, date: "2026-11-19" })).toEqual({
      ok: false,
      field: "date",
      message: "Zrobiony trening nie może być w przyszłości.",
    });
    expect(tabela("gym_sets").update).not.toHaveBeenCalled();
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
    // 00:20 w Warszawie: w UTC jest jeszcze 18.11, ale w strefie profilu już 19.11
    vi.setSystemTime(new Date("2026-11-18T23:20:00Z"));
    tables.sport_sessions = [sesja(), zapisana()];
    expect(await saveGymLog(SESJA, { ...wpis, date: "2026-11-19" })).toMatchObject({ ok: true });
  });

  it("wpis z wtorkowego planu zapisany z datą poniedziałku, gdy szablon ma poniedziałek, zamyka poniedziałek", async () => {
    const zapis = zapisana();
    tables.sport_sessions = [sesja({ template_id: SZABLON, template_date: "2026-11-17" }), fakeTable({ data: [] }), zapis];
    expect(await saveGymLog(SESJA, { ...wpis, date: "2026-11-16" })).toMatchObject({ ok: true });
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: "2026-11-16" }));
    expect(tabela("workout_templates").update).toHaveBeenCalledWith({ last_used_at: "2026-11-18T10:00:00.000Z" });
  });

  it("wpis z czwartkowego planu zapisany w środę zamyka czwartek", async () => {
    const zapis = zapisana();
    tables.sport_sessions = [sesja({ template_id: SZABLON, template_date: "2026-11-19" }), fakeTable({ data: [] }), zapis];
    tables.workout_templates = fakeTable({ single: { ...szablon, weekdays: [4] } });
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: true });
    expect(vi.mocked(zapis.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("drugi wpis z szablonu tego samego dnia jest osobnym treningiem bez template_date", async () => {
    const zapis = zapisana();
    const inne = fakeTable({ data: [{ id: INNA, template_id: SZABLON, template_date: "2026-11-17", draft: false }] });
    tables.sport_sessions = [sesja({ template_id: SZABLON }), inne, zapis];
    expect(await saveGymLog(SESJA, { ...wpis, date: "2026-11-17" })).toMatchObject({ ok: true });
    expect(inne.neq).toHaveBeenCalledWith("id", SESJA);
    expect(vi.mocked(zapis.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("dzień usunięty z planu i dzień zajęty w ostatniej chwili nie zmieniają dnia planu", async () => {
    const zapis = zapisana();
    tables.sport_sessions = [sesja({ template_id: SZABLON }), fakeTable({ data: [] }), zapis];
    tables.template_skips = fakeTable({ data: [{ template_id: SZABLON, date: "2026-11-17" }] });
    await saveGymLog(SESJA, { ...wpis, date: "2026-11-17" });
    expect(vi.mocked(zapis.update).mock.calls[0][0]).not.toHaveProperty("template_date");
    // Praca w after() bierze atrapy z tej samej kolejki, więc czekamy, aż skończy
    await new Promise((r) => setTimeout(r, 0));

    const zajety = fakeTable({ error: { code: "23505" } });
    const drugi = zapisana();
    tables.template_skips = fakeTable({ data: [] });
    tables.sport_sessions = [sesja({ template_id: SZABLON }), fakeTable({ data: [] }), zajety, drugi];
    expect(await saveGymLog(SESJA, { ...wpis, date: "2026-11-17" })).toMatchObject({ ok: true });
    expect(zajety.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: "2026-11-17" }));
    expect(vi.mocked(drugi.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("trening zaplanowany wcześniej zachowuje swój dzień planu", async () => {
    const zapis = zapisana();
    tables.sport_sessions = [sesja({ template_id: SZABLON, template_date: "2026-11-17", draft: false }), zapis];
    await saveGymLog(SESJA, { ...wpis, date: "2026-11-16" });
    expect(vi.mocked(zapis.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("aktualizacja szablonu zachowuje zakres powtórzeń i przerwy", async () => {
    const usuwane = "f1000000-0000-4000-8000-000000000002";
    tables.sport_sessions = [sesja({ template_id: SZABLON, draft: false }), zapisana()];
    tables.workout_template_items = fakeTable({ data: [pozycja(), pozycja({ id: usuwane, exercise_id: INNA, position: 2 })] });
    tables.gym_sets = fakeTable({
      data: [
        seria(S1, { exercise_id: LAWKA, set_type: "W", reps: 12 }),
        seria(S2, { exercise_id: LAWKA, set_no: 2, reps: 6 }),
        seria(S3, { exercise_position: 2 }),
        seria(S4, { exercise_position: 2, set_no: 2 }),
      ],
    });
    expect(await saveGymLog(SESJA, { ...wpis, updateTemplate: true })).toMatchObject({ ok: true });
    const t = tabela("workout_template_items");
    expect(t.upsert).toHaveBeenCalledWith([
      // Nowe ćwiczenie: id z pierwszej serii, więc ponowny zapis nie doda go drugi raz
      { id: S1, user_id: "u1", template_id: SZABLON, exercise_id: LAWKA, position: 1, sets_count: 1, reps_text: "6", rest_s: 90 },
      { id: pozycja().id, user_id: "u1", template_id: SZABLON, exercise_id: PRZYSIAD, position: 2, sets_count: 2, reps_text: "8–10", rest_s: 180 },
    ]);
    // Najpierw nowe pozycje, potem kasowanie zbędnych: po błędzie szablon nie zostaje pusty
    expect(t.not).toHaveBeenCalledWith("id", "in", `(${S1},${pozycja().id})`);
    expect(vi.mocked(t.upsert).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(t.delete).mock.invocationCallOrder[0]);
  });

  it("bez szablonu updateTemplate nic nie robi; błąd szablonu nie cofa treningu i mówi, że jest zapisany", async () => {
    tables.sport_sessions = [sesja(), zapisana()];
    expect(await saveGymLog(SESJA, { ...wpis, updateTemplate: true })).toMatchObject({ ok: true });
    expect(tabela("workout_template_items").upsert).not.toHaveBeenCalled();
    // Praca w after() bierze atrapy z tej samej kolejki, więc czekamy, aż skończy
    await new Promise((r) => setTimeout(r, 0));

    tables.sport_sessions = [sesja({ template_id: SZABLON, draft: false }), zapisana()];
    tables.workout_template_items = [fakeTable({ data: [pozycja()] }), blad()];
    const w = await saveGymLog(SESJA, { ...wpis, updateTemplate: true });
    expect(w).toEqual({ ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." });
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
  });

  it("drugie kliknięcie i druga karta zapisują to samo bez drugiego powiadomienia i „ostatnio używany”", async () => {
    const rekord = [
      { ...seria(S2), session_id: INNA, weight_kg: 60, done: true },
      { ...seria(S1), session_id: SESJA, weight_kg: 80, done: true },
    ];
    const historia = fakeTable({
      data: [
        { id: INNA, start_local: "2026-11-10T17:00:00", title: "Push", completed: true },
        { id: SESJA, start_local: "2026-11-18T09:30:00", title: "Push", completed: true },
      ],
    });
    tables.exercises = fakeTable({ data: [{ id: PRZYSIAD, name: "Przysiad", kind: null, bodyweight: false }] });
    tables.gym_sets = fakeTable({ data: rekord });
    const plan = { template_id: SZABLON, template_date: "2026-11-18", draft: false };
    const poPracy = () => new Promise((r) => setTimeout(r, 0));

    tables.sport_sessions = [sesja(plan), zapisana(), historia];
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: true });
    await poPracy();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESJA}:${PRZYSIAD}` }));
    expect(tabela("workout_templates").update).toHaveBeenCalledTimes(1);

    // Druga próba po zapisie
    tables.sport_sessions = [sesja({ ...plan, completed: true }), zapisana(), historia];
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: true });
    // Równoległa: odczyt sprzed zapisu, a pierwszy zapis właśnie zakończył trening
    const spozniony = fakeTable({ data: [] });
    const ponowny = zapisana();
    tables.sport_sessions = [sesja(plan), spozniony, ponowny, historia];
    expect(await saveGymLog(SESJA, wpis)).toMatchObject({ ok: true });
    expect(spozniony.eq).toHaveBeenCalledWith("completed", false);
    expect(ponowny.eq).toHaveBeenCalledWith("completed", true);
    await poPracy();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(tabela("workout_templates").update).toHaveBeenCalledTimes(1);
  });

  it("cudzy albo usunięty trening zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    expect(await saveGymLog(SESJA, wpis)).toEqual({ ok: false, message: "Nie znaleziono treningu." });
  });
});

describe("saveGymLog — powiadomienie o rekordzie", () => {
  const seriaKg = (id: string, session_id: string, exercise_id: string, weight_kg: number, reps: number) => ({
    id, session_id, exercise_id, weight_kg, reps, set_no: 1, exercise_position: 0, done: true, set_type: "N",
    duration_s: null, distance_km: null,
  });
  // Praca w after() nie jest awaitowana przez akcję — czekamy, aż dokończy
  const zakoncz = async () => {
    const wynik = await saveGymLog(SESJA, wpis);
    await new Promise((r) => setTimeout(r, 0));
    return wynik;
  };
  const trening = (serie: unknown[]) => {
    tables.gym_sets = fakeTable({ data: serie });
    tables.sport_sessions = fakeTable({
      data: [
        { id: INNA, start_local: "2026-11-10T17:00:00", title: "Push", completed: true },
        { id: SESJA, start_local: "2026-11-18T09:30:00", title: "Push", completed: true },
      ],
      single: { id: SESJA, start_local: "2026-11-18T09:30:00", template_id: null, completed: false },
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
      seriaKg(S1, INNA, PRZYSIAD, 75, 5),
      seriaKg(S2, SESJA, PRZYSIAD, 80.5, 3),
      seriaKg(S3, INNA, LAWKA, 60, 5),
      seriaKg(S4, SESJA, LAWKA, 60, 8), // równy ciężar to nie rekord
    ]);
    expect(await zakoncz()).toMatchObject({ ok: true });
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
    trening([seriaKg(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toMatchObject({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd RPC (stara baza) → zakończenie i tak ok", async () => {
    const konsola = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    trening([seriaKg(S1, INNA, PRZYSIAD, 75, 5), seriaKg(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toMatchObject({ ok: true });
    expect(konsola).toHaveBeenCalled();
    konsola.mockRestore();
  });

  it("RPC rzuca wyjątek → zakończenie i tak ok", async () => {
    const konsola = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockRejectedValue(new Error("sieć"));
    trening([seriaKg(S1, INNA, PRZYSIAD, 75, 5), seriaKg(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toMatchObject({ ok: true });
    expect(konsola).toHaveBeenCalled();
    konsola.mockRestore();
  });

  it("RPC zwraca false → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    trening([seriaKg(S1, INNA, PRZYSIAD, 75, 5), seriaKg(S2, SESJA, PRZYSIAD, 80, 3)]);
    expect(await zakoncz()).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("cancelGymLog", () => {
  const sesja = (p: object = {}) => fakeTable({ data: [{ id: SESJA }], single: { template_id: SZABLON, draft: false, completed: false, ...p } });

  it("anulowanie szkicu usuwa go, anulowanie planu zostawia termin i puste serie", async () => {
    tables.sport_sessions = sesja({ draft: true });
    expect(await cancelGymLog(SESJA)).toEqual({ ok: true });
    expect(tabela("sport_sessions").delete).toHaveBeenCalled();
    expect(tabela("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
    expect(tabela("template_skips").upsert).not.toHaveBeenCalled();

    tables.sport_sessions = sesja();
    expect(await cancelGymLog(SESJA)).toEqual({ ok: true });
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
    expect(tabela("gym_sets").delete).toHaveBeenCalled();
    expect(vi.mocked(tabela("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
  });

  it("gdy puste serie planu się nie odtworzą, każe spróbować ponownie, a druga próba je wstawia", async () => {
    tables.sport_sessions = sesja();
    tables.gym_sets = [fakeTable(), blad()];
    expect(await cancelGymLog(SESJA)).toEqual({ ok: false, message: "Trening został w planie, ale bez serii. Spróbuj ponownie." });
    expect(revalidatePath).toHaveBeenCalledWith("/sport/trening/[id]", "page");
    tables.gym_sets = fakeTable();
    expect(await cancelGymLog(SESJA)).toEqual({ ok: true });
    expect(tabela("gym_sets").insert).toHaveBeenCalled();
  });

  it("plan bez szablonu (np. kopia treningu) zachowuje ćwiczenia, a traci wartości", async () => {
    tables.sport_sessions = sesja({ template_id: null });
    expect(await cancelGymLog(SESJA)).toEqual({ ok: true });
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
    expect(tabela("gym_sets").update).toHaveBeenCalledWith({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false });
  });

  it("anulowanie zakończonego treningu nic nie usuwa", async () => {
    tables.sport_sessions = sesja({ completed: true });
    expect(await cancelGymLog(SESJA)).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
    expect(tabela("gym_sets").delete).not.toHaveBeenCalled();
    expect(tabela("gym_sets").update).not.toHaveBeenCalled();
  });
});
