import type { PhoneModules } from "@/features/phone/contract";

const TUESDAY = "2026-11-17";

export const sampleModules = (changes: Partial<PhoneModules> = {}): PhoneModules => ({
  timezone: "Europe/Warsaw",
  clock: "24",
  plan: "free",
  modules: ["pieniadze", "nauka", "projekty"],
  order: ["sport", "nauka", "pieniadze", "projekty"],
  hasHealth: true,
  tiles: {
    sport: { isEmpty: false, from: "2026-11-16", items: [{ title: "Bieg 10 km", date: TUESDAY, startMin: 960, durationMin: 60, planned: true, skippedAt: null }] },
    pieniadze: { isEmpty: false, month: "2026-11", currency: "zł", left: 88313, income: 378000, spent: 289700, limits: { spent: 57000, sum: 100000 } },
    nauka: { isEmpty: false, date: TUESDAY, minutes: 200, goalHours: 5 },
    projekty: { isEmpty: false, active: [{ done: 6, total: 10, isAtRisk: true }] },
    podroze: null,
    odzywianie: null,
  },
  vault: { isSet: true, entries: 10 },
  pages: [],
  trash: 0,
  conversations: null,
  ...changes,
});
