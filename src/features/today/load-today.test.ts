import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { loadToday } from "./load-today";

type Wynik = Parameters<typeof fakeTable>[0] & { count?: number };

// Atrapa klienta: każde `from(tabela)` tworzy nowe zapytanie (kolejne wywołania tej samej
// tabeli dostają kolejne wyniki z listy), a wszystkie zapytania są zapamiętane do asercji.
function klient(tabele: Record<string, Wynik[]>) {
  const zapytania: { tabela: string; q: ReturnType<typeof fakeTable> }[] = [];
  const licznik: Record<string, number> = {};
  const supabase = {
    from: (tabela: string) => {
      const i = licznik[tabela] ?? 0;
      licznik[tabela] = i + 1;
      const lista = tabele[tabela] ?? [];
      const wynik = lista[Math.min(i, lista.length - 1)] ?? { data: [] };
      const q = fakeTable(wynik as never);
      zapytania.push({ tabela, q });
      return q;
    },
  } as never;
  return { supabase, zapytania };
}

const PROFIL = {
  single: {
    timezone: "Europe/Warsaw",
    week_start: "mon",
    clock: "24",
    currency: "EUR",
    display_name: "Mejson",
    avatar_path: null,
    sleep_goal_min: 450,
    km_goal_on: true,
    weekly_km_goal: 30,
    workouts_goal_on: true,
    weekly_workouts_goal: 3,
    created_at: "2026-10-01T10:00:00Z",
  },
};

// Czwartek 19.11.2026, 11:30 w Warszawie
const TERAZ = new Date("2026-11-19T10:30:00Z");

const zadanie = (o: Record<string, unknown>) => ({
  id: "t",
  user_id: "u1",
  title: "z",
  done: false,
  due_date: null,
  block_id: "bx",
  occurrence_date: "2026-11-19",
  position: 0,
  ...o,
});

const sesja = (o: Record<string, unknown>) => ({
  id: "s1",
  user_id: "u1",
  type: "gym",
  title: "Push",
  start_local: "2026-11-18T18:00:00",
  end_local: null,
  completed: true,
  show_in_calendar: true,
  template_id: null,
  template_date: null,
  note: null,
  difficulty: null,
  created_at: null,
  ...o,
});

describe("loadToday", () => {
  it("składa profil, dziś, teraz i początek tygodnia wg week_start", async () => {
    // Drugie zapytanie profilu (potwierdzanie bloków) bez wiersza → domyślne
    const { supabase } = klient({ profiles: [PROFIL, { data: null }] });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.today).toBe("2026-11-19");
    expect(wynik.nowMin).toBe(11 * 60 + 30);
    expect(wynik.weekStartDate).toBe("2026-11-16");
    expect(wynik.profile).toEqual({
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      currency: "€",
      displayName: "Mejson",
      avatarPath: null,
      sleepGoalMin: 450,
      kmGoalOn: true,
      weeklyKmGoal: 30,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      weightKg: null,
      sleepBedtime: "23:00",
      confirmAsk: true,
      eveningSummary: true,
      eveningSummaryMin: 1260,
      autoRoutines: true,
    });
  });

  it("mapuje potwierdzanie bloków z profilu", async () => {
    const { supabase } = klient({
      profiles: [
        PROFIL,
        { single: { confirm_ask: false, evening_summary: false, evening_summary_min: 1200, auto_routines: false } },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.profile).toMatchObject({
      confirmAsk: false,
      eveningSummary: false,
      eveningSummaryMin: 1200,
      autoRoutines: false,
    });
  });

  it("brak kolumn potwierdzania (wdrożenie przed migracją) → domyślne, bez błędu ekranu", async () => {
    const { supabase } = klient({
      profiles: [PROFIL, { error: { message: "column profiles.confirm_ask does not exist" } }],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.profile).toMatchObject({
      confirmAsk: true,
      eveningSummary: true,
      eveningSummaryMin: 1260,
      autoRoutines: true,
    });
  });

  it("domyślny cel km to 25, gdy profil go nie ma", async () => {
    const { supabase } = klient({
      profiles: [{ single: { ...PROFIL.single, weekly_km_goal: null } }],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.profile.weeklyKmGoal).toBe(25);
  });

  it("tydzień od niedzieli, gdy week_start = sun", async () => {
    const { supabase } = klient({
      profiles: [{ single: { ...PROFIL.single, week_start: "sun" } }],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.weekStartDate).toBe("2026-11-15");
  });

  it("zakresy zapytań to poprzedni i bieżący miesiąc plus tydzień, a każde zapytanie jest filtrowane user_id", async () => {
    const { supabase, zapytania } = klient({ profiles: [PROFIL] });
    await loadToday(supabase, "u1", TERAZ);

    for (const { tabela, q } of zapytania) {
      expect(q.eq, `tabela ${tabela}`).toHaveBeenCalledWith("user_id", "u1");
    }

    const odhaczenia = zapytania.find((z) => z.tabela === "habit_checks")!.q;
    // Odhaczenia bez granic dat — seria nawyku potrzebuje całej historii
    expect(odhaczenia.gte).not.toHaveBeenCalled();
    expect(odhaczenia.lte).not.toHaveBeenCalled();
    const sen = zapytania.find((z) => z.tabela === "sleep_logs")!.q;
    expect(sen.gte).toHaveBeenCalledWith("date", "2026-09-20");
    expect(sen.lte).toHaveBeenCalledWith("date", "2026-11-22");
    const blokiTydzien = zapytania.filter((z) => z.tabela === "blocks")[0].q;
    // Okno: od początku poprzedniego miesiąca do końca bieżącego (podsumowanie „Miesiąc”)
    expect(blokiTydzien.lte).toHaveBeenCalledWith(
      "start_local",
      "2026-11-30T23:59:59",
    );
    expect(blokiTydzien.or).toHaveBeenCalledWith(
      "recurrence.not.is.null,start_local.gte.2026-10-01T00:00:00",
    );
  });

  it("hasStats: konto z samymi blokami też ma statystyki (web i telefon pokazują to samo)", async () => {
    const { supabase } = klient({ profiles: [PROFIL], blocks: [{ data: [] }, { count: 3 }] });
    expect((await loadToday(supabase, "u1", TERAZ)).hasStats).toBe(true);
    const { supabase: pusty } = klient({ profiles: [PROFIL] });
    expect((await loadToday(pusty, "u1", TERAZ)).hasStats).toBe(false);
  });

  it("hasStats: niezapisany wpis siłowni się nie liczy", async () => {
    const { supabase, zapytania } = klient({ profiles: [PROFIL] });
    await loadToday(supabase, "u1", TERAZ);
    const licznik = zapytania.find((z) => z.tabela === "sport_sessions" && z.q.select.mock.calls[0]?.[1]?.count === "exact");
    expect(licznik?.q.eq).toHaveBeenCalledWith("draft", false);
  });

  it("zwraca śledzone sporty z domyślnymi i z profilu", async () => {
    const { supabase } = klient({ profiles: [PROFIL] });
    const domyslne = await loadToday(supabase, "u1", TERAZ);
    expect(domyslne.tracked).toEqual({
      run: { on: true, goal: null },
      gym: { on: true, goal: null },
    });
    const { supabase: s2 } = klient({
      profiles: [{ single: { ...PROFIL.single, tracked_sports: { "pole dance": { on: true, goal: 2 }, run: { on: false, goal: null } } } }],
    });
    const wlasne = await loadToday(s2, "u1", TERAZ);
    expect(wlasne.tracked.run.on).toBe(false);
    expect(wlasne.tracked["pole dance"]).toEqual({ on: true, goal: 2 });
  });

  it("occurrences: wystąpienia bloków z całego okna danych", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      blocks: [
        {
          data: [
            {
              id: "b1",
              user_id: "u1",
              title: "Nauka",
              start_local: "2026-11-03T09:00:00",
              duration_min: 90,
              category_id: null,
              note: null,
              recurrence: null,
              remind: false,
              timezone: "Europe/Warsaw",
              created_at: null,
              updated_at: null,
            },
          ],
        },
      ],
      tasks: [
        {
          data: [
            zadanie({ id: "z1", block_id: "b1", occurrence_date: "2026-11-03", due_date: "2026-11-03", done: true }),
            zadanie({ id: "z2", block_id: "b1", occurrence_date: "2026-11-03", due_date: "2026-11-03", done: false }),
          ],
        },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.occurrences.map((o) => [o.blockId, o.date])).toEqual([["b1", "2026-11-03"]]);
  });

  it("zadania: jedno zapytanie, bez zaległych i bez daty", async () => {
    const { supabase, zapytania } = klient({
      profiles: [PROFIL],
      tasks: [
        {
          data: [
            zadanie({ id: "t-tydz", due_date: "2026-11-18" }),
            zadanie({ id: "t-czw", due_date: "2026-11-19" }),
          ],
        },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.tasks.map((t) => t.id).sort()).toEqual(["t-czw", "t-tydz"]);
    expect(zapytania.filter((z) => z.tabela === "tasks")).toHaveLength(1);
  });

  it("nawyki z odhaczeniami tygodnia zamienione na mapę, sen z tygodnia", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      habits: [
        {
          data: [
            {
              id: "h1",
              name: "Czytanie",
              remind_at: null,
              show_on_today: true,
              created_at: "2026-10-01T10:00:00Z",
            },
          ],
        },
      ],
      habit_schedules: [
        {
          data: [
            {
              habit_id: "h1",
              valid_from: "2026-10-01",
              schedule_type: "daily",
              weekdays: [],
              times_per_week: null,
            },
          ],
        },
      ],
      habit_checks: [
        {
          data: [
            { habit_id: "h1", date: "2026-10-05" },
            { habit_id: "h1", date: "2026-11-17" },
            { habit_id: "h1", date: "2026-11-18" },
          ],
        },
      ],
      sleep_logs: [
        {
          data: [
            {
              date: "2026-11-19",
              slept_at: "23:00:00",
              woke_at: "07:00:00",
              feeling: 4,
              tags: null,
              note: null,
            },
          ],
        },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.habits).toHaveLength(1);
    expect(wynik.habits[0].schedules[0].type).toBe("daily");
    expect([...(wynik.checks.get("h1") ?? [])]).toEqual([
      "2026-10-05",
      "2026-11-17",
      "2026-11-18",
    ]);
    expect(wynik.sleepLogs).toEqual([
      {
        date: "2026-11-19",
        sleptAt: "23:00",
        wokeAt: "07:00",
        feeling: 4,
        tags: [],
        note: null,
      },
    ]);
  });

  it("nawyki mają powiązania z blokami, a ilości daty (od wczoraj: wczorajszy blok bywa na Dziś)", async () => {
    const { supabase, zapytania } = klient({
      profiles: [PROFIL],
      habits: [{ data: [{ id: "h1", name: "Woda", remind_at: null, show_on_today: true, created_at: "", goal_qty: 2 }] }],
      habit_blocks: [{ data: [{ habit_id: "h1", block_id: "b1", valid_from: "2026-11-01", valid_to: null }] }],
      habit_progress: [{ data: [{ habit_id: "h1", date: "2026-11-18", qty: 1.5 }] }],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.habits[0].links).toEqual([{ blockId: "b1", from: "2026-11-01", to: null }]);
    expect(wynik.progress).toEqual([{ habitId: "h1", date: "2026-11-18", qty: 1.5 }]);
    const ilosci = zapytania.find((z) => z.tabela === "habit_progress")!.q;
    expect(ilosci.gte).toHaveBeenCalledWith("date", "2026-11-18");
    expect(ilosci.lte).toHaveBeenCalledWith("date", "2026-11-19");
  });

  it("sport: na Dziś liczymy też treningi ukryte w kalendarzu", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      sport_sessions: [
        {
          data: [
            sesja({ id: "widoczna" }),
            sesja({ id: "ukryta", show_in_calendar: false }),
          ],
        },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.sportItems.map((i) => i.key)).toEqual([
      "s:widoczna",
      "s:ukryta",
    ]);
  });

  it("wystąpienia bloków z dziś i kategorie", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      blocks: [
        {
          data: [
            {
              id: "b1",
              user_id: "u1",
              title: "Uczelnia",
              start_local: "2026-11-19T09:00:00",
              duration_min: 60,
              category_id: "c1",
              note: null,
              recurrence: null,
              remind: false,
              timezone: "Europe/Warsaw",
              created_at: null,
              updated_at: null,
            },
          ],
        },
      ],
      categories: [{ data: [{ id: "c1", name: "Studia", color: "#123456" }] }],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.occurrencesToday.map((o) => o.blockId)).toEqual(["b1"]);
    expect(wynik.categories.map((k) => k.id)).toEqual(["c1"]);
  });

  it("statusy wystąpień z okna danych, granica historii i pora snu z profilu", async () => {
    const { supabase, zapytania } = klient({
      profiles: [{ single: { ...PROFIL.single, block_status_since: "2026-11-10", sleep_bedtime: "23:30:00" } }],
      block_statuses: [
        {
          data: [
            {
              block_id: "b1",
              user_id: "u1",
              occurrence_date: "2026-11-18",
              status: "done",
              reason: null,
              moves: 0,
              moved_at: null,
              decided_at: "2026-11-18T20:00:00Z",
            },
          ],
        },
      ],
    });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik.statuses[0]).toEqual({
      blockId: "b1",
      date: "2026-11-18",
      status: "done",
      reason: null,
      moves: 0,
      movedAt: null,
      decidedAt: "2026-11-18T20:00:00Z",
    });
    expect(wynik.statusSince).toBe("2026-11-10");
    expect(wynik.profile.sleepBedtime).toBe("23:30");
    const statusy = zapytania.filter((z) => z.tabela === "block_statuses");
    expect(statusy).toHaveLength(1);
    expect(statusy[0].q.gte).toHaveBeenCalledWith("occurrence_date", "2026-10-01");
    expect(statusy[0].q.lte).toHaveBeenCalledWith("occurrence_date", "2026-11-30");
  });

  describe("kartka odnowienia", () => {
    const STRONA = {
      id: "s",
      hidden: false,
      page_blocks: [
        {
          id: "b",
          page_fields: [
            { id: "n", name: "Nazwa", type: "text", config: {}, position: 0, is_title: true },
            { id: "p", name: "Kwota", type: "recurring", config: { system: true }, position: 1, is_title: false },
            { id: "r", name: "Odnowienie", type: "renewal", config: { system: true, cycle_field_id: "p" }, position: 2, is_title: false },
          ],
        },
      ],
    };
    const wiersz = (id: string, r: string, remind = true) => ({
      id,
      values: { n: id, p: { amount: 43, cycle: "month" }, r },
      position: 0,
      deleted_at: null,
      created_at: "2026-10-01T00:00:00Z",
      remind,
      money_subscriptions: null,
    });
    // Pierwsze zapytanie o pages to strona systemowa, drugie to licznik stron
    const kartka = async (wiersze: unknown[], strona: object = {}, profil: object = {}) =>
      (
        await loadToday(
          klient({
            profiles: [{ single: { ...PROFIL.single, ...profil } }, { data: null }],
            pages: [{ single: { ...STRONA, ...strona } }, { data: [] }],
            page_rows: [{ data: wiersze }],
          }).supabase,
          "u1",
          TERAZ,
        )
      ).renewal?.name ?? null;

    it("dawne strony Książek i Projektów nie liczą się jako dodany moduł", async () => {
      const { supabase, zapytania } = klient({ profiles: [PROFIL, { data: null }] });
      await loadToday(supabase, "u1", TERAZ);
      expect(zapytania.filter((z) => z.tabela === "pages").at(-1)!.q.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)");
    });

    it("tylko dziś albo jutro, najbliższa z włączonym przypomnieniem", async () => {
      expect(await kartka([wiersz("Jutro", "2026-11-20"), wiersz("Dziś", "2026-11-19")])).toBe("Dziś");
      expect(await kartka([wiersz("Jutro", "2026-11-20"), wiersz("Dziś", "2026-11-19", false)])).toBe("Jutro");
      expect(await kartka([wiersz("Pojutrze", "2026-11-21")])).toBeNull();
    });

    it("bez kartki, gdy moduł ukryty, wyłączona w ustawieniach albo odczyt się nie udał", async () => {
      expect(await kartka([wiersz("Dziś", "2026-11-19")], { hidden: true })).toBeNull();
      expect(await kartka([wiersz("Dziś", "2026-11-19")], {}, { today_show_renewals: false })).toBeNull();
      const { supabase } = klient({ profiles: [PROFIL], pages: [{ error: { message: "x" } }, { data: [] }] });
      expect((await loadToday(supabase, "u1", TERAZ)).renewal).toBeNull();
    });
  });

  it("błąd zapytania o statusy rzuca wyjątek", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      block_statuses: [{ error: { message: "statusy" } }],
    });
    await expect(loadToday(supabase, "u1", TERAZ)).rejects.toThrow("statusy");
  });

  it("błąd zapytania rzuca wyjątek", async () => {
    const { supabase } = klient({
      profiles: [PROFIL],
      habits: [{ error: { message: "boom" } }],
    });
    await expect(loadToday(supabase, "u1", TERAZ)).rejects.toThrow("boom");
  });
});

describe("loadToday: wyjazd", () => {
  const wyjazd = {
    id: "w1", title: "Tokio", country: "Japonia", route: "WAW → NRT", lat: 35.7, lon: 139.7, tz: "Asia/Tokyo", start_date: "2026-11-18", end_date: "2026-11-25", people: 1, budget: 5000,
    stay: "", stay_address: "", stay_lat: null, stay_lon: null, template: null, color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: [], packing_seen: false, created_at: "2026-11-01T10:00:00Z", deleted_at: null,
  };

  it("w trakcie liczy dzień, zegar i strefę ekranu u celu", async () => {
    const { supabase } = klient({ profiles: [PROFIL], trips: [{ data: [wyjazd] }] });
    // 22:30 w Warszawie to już 20.11, 06:30 w Tokio
    const wynik = await loadToday(supabase, "u1", new Date("2026-11-19T21:30:00Z"));
    expect(wynik).toMatchObject({ today: "2026-11-20", nowMin: 390, profile: { timezone: "Asia/Tokyo" }, trip: { shift: "+8 h" } });
  });

  it("błąd odczytu wyjazdu chowa tylko kartę", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = klient({ profiles: [PROFIL], trips: [{ error: { message: "brak tabeli" } }] });
    const wynik = await loadToday(supabase, "u1", TERAZ);
    expect(wynik).toMatchObject({ trip: null, today: "2026-11-19", profile: { timezone: "Europe/Warsaw" } });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
