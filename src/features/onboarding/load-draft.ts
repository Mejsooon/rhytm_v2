import { trackedWithDefaults } from "@/features/today/model";
import type { Database } from "@/types/database";
import { CATEGORY_NAMES, DAY_FROM, DAY_TO, GOAL_KEYS, QUARTER, SPORTS, type DraftBlock, type GoalKey, type OnboardingDraft } from "./model";

type ProfileRow = Pick<Database["public"]["Tables"]["profiles"]["Row"], "display_name" | "goals" | "tracked_sports">;
type BlockRow = { id: string; title: string; start_local: string; duration_min: number; categories: { name: string } | null };

// The wizard draft from the saved profile and the blocks of step 2 (after a tab refresh or a return on another day)
export function loadDraft(profile: ProfileRow, saved: BlockRow[]): OnboardingDraft {
  const raw = profile.tracked_sports;
  // An empty record = the user chose no sports; the default running and gym are not their choice
  const tracked = typeof raw === "object" && raw !== null && Object.keys(raw).length > 0 ? trackedWithDefaults(raw) : {};
  return {
    name: profile.display_name ?? "",
    // Values from old wizards are left out
    goals: (profile.goals ?? []).filter((g): g is GoalKey => (GOAL_KEYS as string[]).includes(g)),
    sports: SPORTS.filter((s) => tracked[s === "Bieganie" ? "run" : s === "Siłownia" ? "gym" : s.toLowerCase()]?.on),
    blocks: saved
      .map((b): DraftBlock => {
        const start = Number(b.start_local.slice(11, 13)) * 60 + Number(b.start_local.slice(14, 16));
        return { id: b.id, title: b.title, category: CATEGORY_NAMES.find((n) => n === b.categories?.name) ?? "Dom", start, end: start + b.duration_min };
      })
      // Blocks from an old wizard may not fit the axis (another hour or not on a quarter)
      .filter((b) => b.start >= DAY_FROM && b.end <= DAY_TO && b.start % QUARTER === 0 && b.end % QUARTER === 0),
    habit: "",
    when: null,
    frequency: "daily",
  };
}
