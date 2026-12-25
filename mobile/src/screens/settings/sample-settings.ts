// The account from the mockup, for tests and for comparing screenshots with it
import { KIND_GROUPS } from "@/features/notifications/kinds";
import type { PhoneAccountSettings, PhoneSettings } from "@/features/phone/contract";

const kinds = Object.fromEntries(KIND_GROUPS.flatMap((group) => group.kinds.map(({ key }) => [key, true])));
const CATEGORIES: [string, string, number, boolean?][] = [
  ["Projekty", "#7c3aed", 28],
  ["Studia", "#1d4ed8", 19],
  ["Sport", "#c2410c", 14, true],
  ["Dom", "#a16207", 9],
];

export const sampleSettings = (): PhoneSettings => ({
  hasHealth: true,
  clock: "24",
  currency: "PLN",
  avatarUrl: null,
  weightKg: 78,
  profile: { name: "Mikołaj", tz: "Europe/Warsaw", kg: "78", cm: "182" },
  goals: { sleep: 480, bed: "23:00", workoutsOn: true, workouts: 5, week: "mon", learn: 5 },
  food: { kcal: 2600, goal: "bulk", ownMacro: false, protein: 150, fat: 80 },
  sports: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
  run: { kmOn: true, km: 25 },
  sportKinds: [
    { name: "Rower", color: "#1d4ed8" },
    { name: "Pływanie", color: "#0e7490" },
    { name: "Joga", color: "#7c3aed" },
  ],
  timezones: [
    { value: "Europe/Warsaw", city: "Warszawa", offset: "UTC+1" },
    { value: "Europe/Lisbon", city: "Lizbona", offset: "UTC+0" },
  ],
  calendar: { view: "dzien", blockMin: 60, weekNumbers: false, showSport: true, showRenewals: true, showPages: true, confirmAsk: true, eveningSummary: true, eveningSummaryMin: 1260, autoRoutines: true } as PhoneSettings["calendar"],
  categories: CATEGORIES.map(([name, color, count, isSystem = false], position) => ({ id: name.toLowerCase(), name, color, position, is_system: isSystem, hidden: false, count })) as PhoneSettings["categories"],
  notifications: {
    settings: { ...kinds, quiet: true, quietFrom: "22:00", quietTo: "07:00" } as PhoneSettings["notifications"]["settings"],
    habits: [
      { id: "water", name: "Woda", icon: "water", color: "lupek", schedule: "codziennie", remindAt: "10:00" },
      { id: "reading", name: "Czytanie", icon: "book", color: "szalwia", schedule: "codziennie", remindAt: null },
    ] as PhoneSettings["notifications"]["habits"],
    devices: [{ id: "laptop", endpoint: "https://push.example/1", label: "Chrome, Windows", mobile: false, enabled: true, lastSeenAt: "2026-11-17T14:20:00Z", createdAt: "2026-11-01T10:00:00Z" }],
  },
  modules: ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"],
  plan: "free",
  fullLimits: ["Projekty", "Strony"],
  trash: 3,
  assistant: { hasConsent: false },
});

export const sampleAccount = (): PhoneAccountSettings => ({
  email: "mikolaj@example.com",
  newEmail: null,
  passwordChangedAt: "2026-09-02T10:00:00Z",
  hasPassword: true,
  hasGoogle: false,
  timeZone: "Europe/Warsaw",
  sessionsLoadError: false,
  sessions: [
    { id: "here", label: "rhytm, iPhone", mobile: true, lastActiveAt: "2026-11-17T15:20:00Z", current: true },
    { id: "laptop", label: "Chrome, Windows", mobile: false, lastActiveAt: "2026-11-17T07:02:00Z", current: false },
  ],
  health: { consent: true, decidedAt: "2026-10-01T10:00:00Z", isWaiting: false },
});
