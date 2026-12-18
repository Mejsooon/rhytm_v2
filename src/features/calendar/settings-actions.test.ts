import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, from, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { saveCalendarSettings } from "./settings-actions";

describe("saveCalendarSettings: confirming blocks", () => {
  const update = vi.fn();
  const eq = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    from.mockReturnValue({ update });
    update.mockReturnValue({ eq });
    eq.mockResolvedValue({ error: null });
  });

  it("saves the new fields in the profile columns", async () => {
    const result = await saveCalendarSettings({
      showPages: false,
      confirmAsk: false,
      eveningSummary: false,
      eveningSummaryMin: 1200,
      autoRoutines: false,
    });
    expect(result).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({
      calendar_show_pages: false,
      confirm_ask: false,
      evening_summary: false,
      evening_summary_min: 1200,
      auto_routines: false,
    });
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it.each([1110, 1150, 1400])("rejects the summary time %i, not a half-hour between 19:00 and 23:00", async (min) => {
    const result = await saveCalendarSettings({ eveningSummaryMin: min });
    expect(result.ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
