import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { loadBlockHabits, loadHabitDetail, loadHabitsPage } from "./load-habits";

const NAWYK = "a1000000-0000-4000-8000-000000000001";

function klient(tables: Record<string, ReturnType<typeof fakeTable>>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  return { from: (nazwa: string) => tables[nazwa] } as any;
}

function tabele() {
  return {
    profiles: fakeTable({
      single: {
        timezone: "Europe/Warsaw",
        week_start: "sun",
        clock: "12",
        sleep_goal_min: 450,
      },
    }),
    habits: fakeTable({
      data: [
        {
          id: NAWYK,
          name: "Czytanie",
          remind_at: "07:30:00",
          show_on_today: true,
          icon: "book",
          color: "lupek",
          created_at: "2026-10-01T10:00:00Z",
        },
      ],
      single: {
        id: NAWYK,
        name: "Czytanie",
        remind_at: "07:30:00",
        show_on_today: true,
        created_at: "2026-10-01T10:00:00Z",
      },
    }),
    // celowo w złej kolejności
    habit_schedules: fakeTable({
      data: [
        {
          habit_id: NAWYK,
          valid_from: "2026-11-10",
          schedule_type: "weekdays",
          weekdays: [1, 3],
          times_per_week: null,
        },
        {
          habit_id: NAWYK,
          valid_from: "2026-10-01",
          schedule_type: "daily",
          weekdays: [],
          times_per_week: null,
        },
      ],
    }),
    habit_checks: fakeTable({
      data: [{ habit_id: NAWYK, date: "2026-11-17" }],
    }),
    habit_progress: fakeTable({ data: [] }),
    // celowo w złej kolejności
    habit_blocks: fakeTable({
      data: [
        { habit_id: NAWYK, block_id: "b2", valid_from: "2026-11-10", valid_to: null },
        { habit_id: NAWYK, block_id: "b1", valid_from: "2026-10-01", valid_to: "2026-11-09" },
        { habit_id: "inny", block_id: "b1", valid_from: "2026-10-01", valid_to: null },
      ],
    }),
    blocks: fakeTable({
      data: [
        { id: "b2", title: "Wieczór", start_local: "2026-11-02T21:00:00", duration_min: 60, category_id: "c1", recurrence: { freq: "daily" } },
      ],
    }),
    categories: fakeTable({ data: [{ id: "c1", name: "Dom", color: "#123456" }] }),
    notification_settings: fakeTable({ single: { habits_enabled: true } }),
    habit_notes: fakeTable({
      data: [{ id: "n1", date: "2026-11-17", text: "Dobrze poszło" }],
    }),
    sleep_logs: fakeTable({
      data: [
        {
          date: "2026-11-18",
          slept_at: "23:30:00",
          woke_at: "07:00:00",
          feeling: 4,
          tags: ["Stres"],
          note: null,
          wakeups: 2,
        },
      ],
    }),
  };
}

describe("loadHabitsPage", () => {
  it("składa wersje rosnąco i mapuje kolumny", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const t = tabele();
    const w = await loadHabitsPage(klient(t), "u1");
    vi.useRealTimers();

    expect(w.today).toBe("2026-11-18");
    expect(w.weekStart).toBe("sun");
    expect(w.clock).toBe("12");
    expect(w.sleepGoalMin).toBe(450);
    expect(w.habits).toHaveLength(1);
    expect(w.habits[0]).toMatchObject({
      id: NAWYK,
      name: "Czytanie",
      remindAt: "07:30",
      showOnToday: true,
      icon: "book",
      color: "lupek",
      links: [
        { blockId: "b1", from: "2026-10-01", to: "2026-11-09" },
        { blockId: "b2", from: "2026-11-10", to: null },
      ],
    });
    expect(w.series).toEqual([
      { id: "b2", title: "Wieczór", startMin: 1260, durationMin: 60, color: "#123456", weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    ]);
    expect(w.habitPushOn).toBe(true);
    expect(w.todayCount).toBe(1);
    expect(w.habits[0].schedules).toEqual([
      {
        validFrom: "2026-10-01",
        type: "daily",
        weekdays: [],
        timesPerWeek: null,
      },
      {
        validFrom: "2026-11-10",
        type: "weekdays",
        weekdays: [1, 3],
        timesPerWeek: null,
      },
    ]);
    expect(w.checks).toEqual([{ habitId: NAWYK, date: "2026-11-17" }]);
    expect(w.sleepLogs).toEqual([
      {
        date: "2026-11-18",
        sleptAt: "23:30",
        wokeAt: "07:00",
        feeling: 4,
        tags: ["Stres"],
        note: null,
        wakeups: 2,
      },
    ]);
  });

  it("okna dat: odhaczenia z całej historii (serie jak na stronie szczegółów), sen 60 dni", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const t = tabele();
    await loadHabitsPage(klient(t), "u1");
    vi.useRealTimers();
    expect(t.habit_checks.gte).not.toHaveBeenCalled();
    expect(t.habit_checks.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(t.sleep_logs.gte).toHaveBeenCalledWith("date", "2026-09-19");
  });

  it("scala odhaczenia z dwóch stron (po 1000 wierszy)", async () => {
    const t = tabele();
    const strona1 = Array.from({ length: 1000 }, (_, i) => ({
      habit_id: NAWYK,
      date: `d${i}`,
    }));
    t.habit_checks = fakeTable({
      pages: [strona1, [{ habit_id: NAWYK, date: "d1000" }]],
    });
    const w = await loadHabitsPage(klient(t), "u1");
    expect(w.checks).toHaveLength(1001);
    expect(t.habit_checks.range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(t.habit_checks.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(t.habit_checks.range).toHaveBeenCalledTimes(2);
  });

  it("minuty odhaczonego dnia wracają jako ilość, ale tylko przy celu w minutach", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const dni = [{ habit_id: NAWYK, date: "2026-11-17", minutes: 45 }, { habit_id: NAWYK, date: "2026-11-16", minutes: null }];
    for (const [unit, progress] of [["min", [{ habitId: NAWYK, date: "2026-11-17", qty: 45 }]], ["strony", []]] as const) {
      const t = tabele();
      const { data } = (await t.habits) as unknown as { data: object[] };
      t.habits = fakeTable({ data: [{ ...data[0], goal_qty: 20, goal_unit: unit }] });
      t.habit_checks = fakeTable({ data: dni });
      expect((await loadHabitsPage(klient(t), "u1")).progress).toEqual(progress);
    }
    vi.useRealTimers();
  });

  it("scala ilości z dwóch stron", async () => {
    const t = tabele();
    const strona1 = Array.from({ length: 1000 }, (_, i) => ({ habit_id: NAWYK, date: `d${i}`, qty: 1 }));
    t.habit_progress = fakeTable({ pages: [strona1, [{ habit_id: NAWYK, date: "d1000", qty: 2 }]] });
    const w = await loadHabitsPage(klient(t), "u1");
    expect(w.progress).toHaveLength(1001);
    expect(t.habit_progress.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("ilości z 7 dni mają daty", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const t = tabele();
    t.habit_progress = fakeTable({ data: [{ habit_id: NAWYK, date: "2026-11-16", qty: "1.5" }] });
    const w = await loadHabitsPage(klient(t), "u1");
    vi.useRealTimers();
    expect(w.progress).toEqual([{ habitId: NAWYK, date: "2026-11-16", qty: 1.5 }]);
    expect(t.habit_progress.gte).toHaveBeenCalledWith("date", "2026-11-12");
    expect(t.habit_progress.lte).toHaveBeenCalledWith("date", "2026-11-18");
  });

  it("todayCount liczy aktywne nawyki z ekranu Dziś; brak ustawień = powiadomienia wyłączone", async () => {
    const t = tabele();
    const wiersz = (id: string, show_on_today: boolean) => ({ id, name: id, remind_at: null, show_on_today, created_at: "" });
    t.habits = fakeTable({ data: [wiersz("a", true), wiersz("b", false), wiersz("c", true)] });
    t.habit_schedules = fakeTable({
      data: [
        { habit_id: "a", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
        { habit_id: "b", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
        { habit_id: "c", valid_from: "2026-10-01", schedule_type: "paused", weekdays: [], times_per_week: null },
      ],
    });
    t.notification_settings = fakeTable({ single: null });
    const w = await loadHabitsPage(klient(t), "u1");
    expect(w.todayCount).toBe(1);
    expect(w.habitPushOn).toBe(false);
  });

  it("strefa: 23:30 UTC w Warszawie to już następny dzień", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z"));
    const w = await loadHabitsPage(klient(tabele()), "u1");
    vi.useRealTimers();
    expect(w.today).toBe("2026-11-19");
  });

  it("domyślne wartości profilu i celu snu 480", async () => {
    const t = tabele();
    t.profiles = fakeTable({ single: null });
    const w = await loadHabitsPage(klient(t), "u1");
    expect(w.weekStart).toBe("mon");
    expect(w.clock).toBe("24");
    expect(w.sleepGoalMin).toBe(480);
  });

  it("błąd zapytania rzuca wyjątek", async () => {
    const t = tabele();
    t.habits = fakeTable({ error: { message: "boom" } });
    await expect(loadHabitsPage(klient(t), "u1")).rejects.toThrow("boom");
  });
});

describe("loadHabitDetail", () => {
  it("zwraca nawyk z notatkami", async () => {
    const w = await loadHabitDetail(klient(tabele()), "u1", NAWYK);
    expect(w?.habits).toHaveLength(1);
    expect(w?.notes).toEqual([
      { id: "n1", date: "2026-11-17", text: "Dobrze poszło" },
    ]);
  });

  it("odhaczenia szczegółów też są stronicowane", async () => {
    const t = tabele();
    const strona1 = Array.from({ length: 1000 }, (_, i) => ({
      habit_id: NAWYK,
      date: `d${i}`,
    }));
    t.habit_checks = fakeTable({ pages: [strona1, []] });
    const w = await loadHabitDetail(klient(t), "u1", NAWYK);
    expect(w?.checks).toHaveLength(1000);
    expect(t.habit_checks.range).toHaveBeenCalledTimes(2);
  });

  it("ma powiązania, serie do wyboru i todayCount wszystkich nawyków, nie tylko otwartego", async () => {
    const t = tabele();
    t.habits = fakeTable({
      single: { id: NAWYK, name: "Czytanie", remind_at: null, show_on_today: false, created_at: "" },
      data: [
        { id: "x", name: "X", remind_at: null, show_on_today: true, created_at: "" },
        { id: "y", name: "Y", remind_at: null, show_on_today: true, created_at: "" },
      ],
    });
    const w = await loadHabitDetail(klient(t), "u1", NAWYK);
    expect(w?.habits.map((h) => h.id)).toEqual([NAWYK]);
    expect(w?.habits[0].schedules).toHaveLength(2);
    expect(w?.habits[0].links.map((l) => l.blockId)).toEqual(["b1", "b2"]);
    expect(w?.series.map((s) => s.id)).toEqual(["b2"]);
    expect(w?.todayCount).toBe(2);
    // Wersje otwartego nawyku osobnym zapytaniem, żeby cudze wiersze nie zjadły limitu 1000
    expect(t.habit_schedules.eq).toHaveBeenCalledWith("habit_id", NAWYK);
  });

  it("todayCount pomija nawyk, którego dzisiejsza wersja to przerwa", async () => {
    const t = tabele();
    t.habits = fakeTable({ single: { id: NAWYK, name: "Czytanie", created_at: "" }, data: [{ id: "x" }, { id: "y" }] });
    // Od najnowszej, jak w zapytaniu
    t.habit_schedules = fakeTable({
      data: [
        { habit_id: "x", valid_from: "2026-11-01", schedule_type: "paused" },
        { habit_id: "y", valid_from: "2026-10-20", schedule_type: "daily" },
        { habit_id: "y", valid_from: "2026-10-10", schedule_type: "paused" },
        { habit_id: "x", valid_from: "2026-10-01", schedule_type: "daily" },
      ],
    });
    expect((await loadHabitDetail(klient(t), "u1", NAWYK))?.todayCount).toBe(1);
  });

  it("nawyk ilościowy: ilości z całej historii", async () => {
    const t = tabele();
    t.habits = fakeTable({
      single: { id: NAWYK, name: "Woda", remind_at: null, show_on_today: true, created_at: "2026-10-01T10:00:00Z", goal_qty: 3 },
    });
    t.habit_progress = fakeTable({
      data: [
        { habit_id: NAWYK, date: "2026-11-13", qty: 1.5 },
      ],
    });
    const w = await loadHabitDetail(klient(t), "u1", NAWYK);
    expect(w?.progress).toEqual([{ habitId: NAWYK, date: "2026-11-13", qty: 1.5 }]);
    expect(t.habit_progress.eq).toHaveBeenCalledWith("habit_id", NAWYK);
    expect(t.habit_progress.gte).not.toHaveBeenCalled();
  });

  it("nawyk bez celu ilościowego nie pyta o postęp", async () => {
    const t = tabele();
    const w = await loadHabitDetail(klient(t), "u1", NAWYK);
    expect(w?.progress).toEqual([]);
    expect(t.habit_progress.select).not.toHaveBeenCalled();
  });

  it("null, gdy nawyku nie ma albo id jest nieprawidłowe", async () => {
    const t = tabele();
    t.habits = fakeTable({ single: null });
    expect(await loadHabitDetail(klient(t), "u1", NAWYK)).toBeNull();
    expect(
      await loadHabitDetail(klient(tabele()), "u1", "nie-uuid"),
    ).toBeNull();
  });
});

describe("loadBlockHabits", () => {
  const ZAKRES = { from: "2026-11-16", to: "2026-11-22" };

  it("nawyki z powiązaniem, ilości z zakresu i odhaczenia z całych tygodni", async () => {
    const t = tabele();
    t.habit_progress = fakeTable({ data: [{ habit_id: NAWYK, date: "2026-11-18", qty: 1 }] });
    const w = await loadBlockHabits(klient(t), "u1", { from: "2026-11-18", to: "2026-11-18" });
    expect(w.habits.map((h) => h.id)).toEqual([NAWYK]);
    expect(w.habits[0].links).toHaveLength(2);
    expect([...(w.checks.get(NAWYK) ?? [])]).toEqual(["2026-11-17"]);
    expect(w.progress).toEqual([{ habitId: NAWYK, date: "2026-11-18", qty: 1 }]);
    // Tydzień od pn (16–22.11) i od nd (15–21.11)
    expect(t.habit_checks.gte).toHaveBeenCalledWith("date", "2026-11-12");
    expect(t.habit_checks.lte).toHaveBeenCalledWith("date", "2026-11-24");
    expect(t.habits.in).toHaveBeenCalledWith("id", [NAWYK, "inny"]);
  });

  it("loadBlockHabits bez powiązań nie pyta o odhaczenia", async () => {
    const t = tabele();
    t.habit_blocks = fakeTable({ data: [] });
    expect(await loadBlockHabits(klient(t), "u1", ZAKRES)).toEqual({ habits: [], checks: new Map(), progress: [] });
    expect(t.habit_checks.select).not.toHaveBeenCalled();
    expect(t.habits.select).not.toHaveBeenCalled();
  });

  it("błąd zapytania rzuca wyjątek", async () => {
    const t = tabele();
    t.habit_blocks = fakeTable({ error: { message: "boom" } });
    await expect(loadBlockHabits(klient(t), "u1", ZAKRES)).rejects.toThrow("boom");
  });
});
