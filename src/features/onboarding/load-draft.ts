import { trackedWithDefaults } from "@/features/today/model";
import type { Database } from "@/types/database";
import { CATEGORY_NAMES, DAY_FROM, DAY_TO, GOAL_KEYS, QUARTER, SPORTS, type DraftBlock, type GoalKey, type OnboardingDraft } from "./model";

type ProfileRow = Pick<Database["public"]["Tables"]["profiles"]["Row"], "display_name" | "goals" | "tracked_sports">;
type BlockRow = { id: string; title: string; start_local: string; duration_min: number; categories: { name: string } | null };

// Szkic kreatora z zapisanego profilu i bloków kroku 2 (po odświeżeniu karty albo powrocie innego dnia)
export function loadDraft(profile: ProfileRow, saved: BlockRow[]): OnboardingDraft {
  const surowe = profile.tracked_sports;
  // Pusty zapis = użytkownik nie wybrał sportów; domyślne bieganie i siłownia to nie jego wybór
  const sledzone = typeof surowe === "object" && surowe !== null && Object.keys(surowe).length > 0 ? trackedWithDefaults(surowe) : {};
  return {
    name: profile.display_name ?? "",
    // Wartości ze starych kreatorów odpadają
    goals: (profile.goals ?? []).filter((c): c is GoalKey => (GOAL_KEYS as string[]).includes(c)),
    sports: SPORTS.filter((s) => sledzone[s === "Bieganie" ? "run" : s === "Siłownia" ? "gym" : s.toLowerCase()]?.on),
    blocks: saved
      .map((b): DraftBlock => {
        const start = Number(b.start_local.slice(11, 13)) * 60 + Number(b.start_local.slice(14, 16));
        return { id: b.id, title: b.title, category: CATEGORY_NAMES.find((n) => n === b.categories?.name) ?? "Dom", start, end: start + b.duration_min };
      })
      // Bloki ze starego kreatora mogą nie pasować do osi (inna godzina albo nie co kwadrans)
      .filter((b) => b.start >= DAY_FROM && b.end <= DAY_TO && b.start % QUARTER === 0 && b.end % QUARTER === 0),
    habit: "",
    when: null,
    frequency: "daily",
  };
}
