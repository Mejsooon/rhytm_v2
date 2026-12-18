import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadTodayTrip } = vi.hoisted(() => ({ loadTodayTrip: vi.fn() }));
vi.mock("@/features/travel/load-travel", () => ({ loadTodayTrip }));

import type { Database } from "@/types/database";
import { isFutureDay } from "./away-clock";

const supabase = {} as SupabaseClient<Database>;
const isFuture = (d: string) => isFutureDay(supabase, "u1", d, "Europe/Warsaw");

beforeEach(() => {
  vi.resetAllMocks();
  // 22:30 in Warsaw is already the next day in Tokyo
  vi.useFakeTimers({ now: new Date("2026-11-19T21:30:00Z") });
});
afterEach(() => void vi.useRealTimers());

describe("isFutureDay", () => {
  it("a day from the Today screen in the destination time zone is not in the future, the next one is", async () => {
    loadTodayTrip.mockResolvedValue({ trip: { away: true, today: "2026-11-20", nowMin: 390 } });
    expect([await isFuture("2026-11-20"), await isFuture("2026-11-21")]).toEqual([false, true]);
  });

  it("without a trip, before departure and on a read error the profile time zone decides", async () => {
    loadTodayTrip.mockResolvedValueOnce(null).mockResolvedValueOnce({ trip: { away: false, today: "2026-11-20", nowMin: 0 } }).mockRejectedValueOnce(new Error("x"));
    expect([await isFuture("2026-11-20"), await isFuture("2026-11-20"), await isFuture("2026-11-20")]).toEqual([true, true, true]);
  });

  it("does not look into trips for the profile's current day", async () => {
    expect(await isFuture("2026-11-19")).toBe(false);
    expect(loadTodayTrip).not.toHaveBeenCalled();
  });
});
