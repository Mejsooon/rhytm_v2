import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadTodayTrip } = vi.hoisted(() => ({ loadTodayTrip: vi.fn() }));
vi.mock("@/features/travel/load-travel", () => ({ loadTodayTrip }));

import type { Database } from "@/types/database";
import { isFutureDay } from "./away-clock";

const baza = {} as SupabaseClient<Database>;
const przyszly = (d: string) => isFutureDay(baza, "u1", d, "Europe/Warsaw");

beforeEach(() => {
  vi.resetAllMocks();
  // 22:30 w Warszawie, w Tokio już następny dzień
  vi.useFakeTimers({ now: new Date("2026-11-19T21:30:00Z") });
});
afterEach(() => void vi.useRealTimers());

describe("isFutureDay", () => {
  it("dzień z ekranu Dziś w strefie celu nie jest przyszły, kolejny już tak", async () => {
    loadTodayTrip.mockResolvedValue({ trip: { away: true, today: "2026-11-20", nowMin: 390 } });
    expect([await przyszly("2026-11-20"), await przyszly("2026-11-21")]).toEqual([false, true]);
  });

  it("bez wyjazdu, przed wylotem i przy błędzie odczytu rozstrzyga strefa profilu", async () => {
    loadTodayTrip.mockResolvedValueOnce(null).mockResolvedValueOnce({ trip: { away: false, today: "2026-11-20", nowMin: 0 } }).mockRejectedValueOnce(new Error("x"));
    expect([await przyszly("2026-11-20"), await przyszly("2026-11-20"), await przyszly("2026-11-20")]).toEqual([true, true, true]);
  });

  it("dzisiejszego dnia profilu nie sprawdza w wyjazdach", async () => {
    expect(await przyszly("2026-11-19")).toBe(false);
    expect(loadTodayTrip).not.toHaveBeenCalled();
  });
});
