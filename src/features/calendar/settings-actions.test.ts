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

describe("saveCalendarSettings: potwierdzanie bloków", () => {
  const update = vi.fn();
  const eq = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    from.mockReturnValue({ update });
    update.mockReturnValue({ eq });
    eq.mockResolvedValue({ error: null });
  });

  it("zapisuje nowe pola w kolumnach profilu", async () => {
    const wynik = await saveCalendarSettings({
      showPages: false,
      confirmAsk: false,
      eveningSummary: false,
      eveningSummaryMin: 1200,
      autoRoutines: false,
    });
    expect(wynik).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({
      calendar_show_pages: false,
      confirm_ask: false,
      evening_summary: false,
      evening_summary_min: 1200,
      auto_routines: false,
    });
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    // Ustawienia wpływają na Dziś
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it.each([1110, 1150, 1400])("odrzuca godzinę podsumowania %i spoza siatki 19:00–23:00 co 30 min", async (min) => {
    const wynik = await saveCalendarSettings({ eveningSummaryMin: min });
    expect(wynik.ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
