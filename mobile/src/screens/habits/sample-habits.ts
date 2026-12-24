// The habits from the mockup, for tests and for comparing screenshots with it
import { addDays } from "@/features/calendar/view-range";
import type { PhoneHabits, PhoneSleep } from "@/features/phone/contract";

import { TUESDAY } from "../today/sample-day";

type Habit = PhoneHabits["habits"][number];
type Version = Habit["schedules"][number];

const on = (n: number) => addDays(TUESDAY, n);
const daily = (from: number): Version => ({ validFrom: on(from), type: "daily", weekdays: [], timesPerWeek: null });
const habit = (id: string, name: string, icon: Habit["icon"], color: Habit["color"], remindAt: string | null, more: Partial<Habit> = {}): Habit => ({
  id,
  name,
  icon,
  color,
  remindAt,
  showOnToday: true,
  createdAt: `${on(-176)}T08:00:00Z`,
  schedules: [daily(-176)],
  countsReading: false,
  links: [],
  ...more,
});

// The same days every time, about `rate` of them done
function someDays(id: string, from: number, to: number, rate: number): number[] {
  const random = (i: number) => {
    const x = Math.sin((i + 1) * 12.9898 + id.length * 3.7 + id.charCodeAt(0)) * 43758.5453;
    return x - Math.floor(x);
  };
  return Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((n) => random(-n) < rate);
}
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const checksOf = (id: string, days: number[]): PhoneHabits["checks"][number] => [id, days.map(on)];

const STRETCHING_DAYS = [-1, -4, -6, -11, -13, -17, -18, -19, -21, -25, -26, -29, -33, -34, -38, -39, -43, -47];

export function sampleHabits(change: Partial<PhoneHabits> = {}): PhoneHabits {
  const archived = (from: number): Version => ({ validFrom: on(from), type: "paused", weekdays: [], timesPerWeek: null });
  return {
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24" },
    today: TUESDAY,
    habits: [
      habit("supplements", "Suplementy", "pill", "oliwka", "08:00"),
      habit("water", "Woda 2 l", "water", "lupek", "20:00"),
      habit("sweets", "Bez słodyczy", "cookie", "piasek", null),
      habit("reading", "Czytanie 20 min", "book", "szalwia", "21:30", { goalQty: 20, goalUnit: "min", countsReading: true, links: [{ blockId: "read", from: on(-60), to: null }] }),
      habit("phone", "Bez telefonu po 23:00", "phone", "grafit", "22:45"),
      habit("stretching", "Rozciąganie", "act", "szalwia", "07:25", {
        showOnToday: false,
        schedules: [
          { validFrom: on(-47), type: "times_per_week", weekdays: [], timesPerWeek: 3 },
          { validFrom: on(-16), type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null },
        ],
        links: [{ blockId: "morning", from: on(-16), to: null }],
      }),
      habit("meditation", "Medytacja 10 min", "leaf", "szalwia", "07:10", { schedules: [daily(-176), archived(-15)] }),
      habit("journal", "Dziennik wieczorny", "pen", "piasek", null, { schedules: [daily(-176), archived(-30)] }),
      habit("shower", "Zimny prysznic", "water", "lupek", null, { schedules: [daily(-176), archived(-77)] }),
    ],
    checks: [
      checksOf("supplements", [...someDays("supplements", -176, -22, 0.97), ...range(-20, 0)]),
      checksOf("water", [...someDays("water", -176, -13, 0.92), ...range(-11, 0)]),
      checksOf("sweets", [...someDays("sweets", -176, -7, 0.66), -6, -3, -1, 0]),
      checksOf("reading", [...someDays("reading", -176, -8, 0.86), ...range(-6, -1)]),
      checksOf("phone", [...someDays("phone", -176, -7, 0.6), -5, -1]),
      checksOf("stretching", STRETCHING_DAYS),
      checksOf("meditation", someDays("meditation", -100, -16, 0.9)),
      checksOf("journal", someDays("journal", -120, -31, 0.5)),
      checksOf("shower", someDays("shower", -170, -78, 0.65)),
    ],
    progress: [],
    notes: [
      { id: "n1", habitId: "stretching", date: on(-1), text: "Po bieganiu idzie dużo łatwiej." },
      { id: "n2", habitId: "stretching", date: on(-8), text: "Późno wróciłem z uczelni." },
    ],
    series: [
      { id: "morning", title: "Poranna rutyna", startMin: 420, durationMin: 30, color: null, weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
      { id: "study", title: "Nauka do kolokwium", startMin: 1110, durationMin: 90, color: null, weekdays: [2, 4], until: null },
      { id: "read", title: "Czytanie", startMin: 1290, durationMin: 30, color: null, weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    ],
    plan: "free",
    sleep: sampleSleep(),
    ...change,
  };
}

// How long and from when: the last one is the last night
const NIGHTS: [minutes: number, asleep: string][] = [
  [462, "23:38"], [505, "23:05"], [470, "23:40"], [488, "23:15"], [441, "00:10"], [497, "23:20"], [512, "22:55"], [476, "23:30"],
  [490, "23:10"], [455, "23:55"], [515, "22:50"], [482, "23:25"], [468, "23:35"], [500, "23:00"], [472, "23:45"], [493, "23:20"],
  [458, "23:42"], [436, "00:05"], [502, "23:10"], [509, "23:00"], [480, "23:25"], [428, "00:20"], [471, "23:40"], [442, "23:50"], [449, "23:35"], [445, "23:45"], [460, "23:30"], [433, "00:15"], [462, "23:20"], [460, "23:40"],
];
export function sampleSleep(count = NIGHTS.length, change: Partial<PhoneSleep> = {}): PhoneSleep {
  const logs = NIGHTS.slice(NIGHTS.length - count).map(([minutes, sleptAt], i, all) => {
    const end = (Number(sleptAt.slice(0, 2)) * 60 + Number(sleptAt.slice(3)) + minutes) % 1440;
    const isLast = i === all.length - 1;
    return { date: on(i - all.length + 1), sleptAt, wokeAt: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`, feeling: isLast ? 4 : 3, tags: isLast ? ["Ekran w łóżku"] : [], note: null, wakeups: isLast ? 1 : null };
  });
  return { hasHealth: true, logs, goalMin: 480, bedtime: "23:30", isPushOn: true, ...change };
}

// Ten active ones: as many as the Free plan holds
export const fullHabits = (): PhoneHabits => {
  const base = sampleHabits();
  return { ...base, habits: [...base.habits, ...["Spacer 20 min", "Angielskie słówka", "Owoce do śniadania", "Plan na jutro"].map((name, i) => habit(`more-${i}`, name, "sun", "piasek", null, { showOnToday: false }))] };
};
