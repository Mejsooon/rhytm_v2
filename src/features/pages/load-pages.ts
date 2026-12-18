// The list of top-level pages (sidebar); also creates the pages chosen in onboarding from templates
// (profiles.pending_pages).
import { cache } from "react";
import type { Json } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import {
  buildTemplateBlocks,
  TEMPLATE_KEYS,
  PENDING_TO_TEMPLATE,
  TEMPLATES,
  type TemplateKey,
} from "./templates";
import { MOVED_PAGES } from "./catalog";
import { ensureLearn } from "@/features/learn/ensure-learn";
import { ensureSubscriptionsPage } from "@/features/money/subscriptions";
import { ensureProjects } from "@/features/projects/ensure-projects";

export type PageSummary = {
  id: string;
  // Empty = "Nowa strona"
  title: string;
  icon: string;
  // The page color from before 16.12.2026: only for icons stored without a color
  color: string;
  favorite: boolean;
  templateKey: TemplateKey | null;
  position: number;
  // Top-level rows in live tables of the page, for the delete dialog
  rowCount: number;
  // All subpages, also nested ones: this page is highlighted on them
  children: string[];
};


// cache(): the layout and the /strony page share one call per request
export const loadPages = cache(async (): Promise<PageSummary[]> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  // The RPC takes names off pending_pages atomically, so two parallel renders do not duplicate pages. Learn and
  // Projects are set up on the first entry to the app, so that the sidebar and Ctrl K work at once (they do not throw)
  const [{ data: claimed }] = await Promise.all([
    supabase.rpc("claim_pending_pages", {
      p_available: Object.keys(PENDING_TO_TEMPLATE),
    }),
    ensureLearn(),
    ensureProjects(),
  ]);
  for (const name of claimed ?? []) {
    const key = PENDING_TO_TEMPLATE[name];
    if (!key) continue;
    const template = TEMPLATES[key];
    // Subscriptions is a built-in module, not a regular page
    const { error: createError } =
      key === "subscriptions"
        ? await ensureSubscriptionsPage(supabase)
        : await supabase.rpc("create_page", {
            p_title: template.name,
            p_icon: template.icon,
            p_template_key: key,
            p_blocks: buildTemplateBlocks(key, () => crypto.randomUUID()) as unknown as Json,
            p_color: template.color ?? null,
          });
    // 23505: a module of this kind already exists (one live per account), so the onboarding goal is met
    if (createError && createError.code !== "23505") {
      // The name is already off pending_pages, so it goes back there for the next render to try again
      console.error("Nie udało się utworzyć strony z onboardingu", name, createError);
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("pending_pages")
        .eq("user_id", user.id)
        .maybeSingle();
      // Without the current list this save would overwrite it with the single name (losing Subscriptions, for example),
      // so only a log
      if (profileError || !profile) {
        console.error("Nie udało się odczytać pending_pages, nazwa nie wraca", name, profileError);
        continue;
      }
      await supabase
        .from("profiles")
        .update({ pending_pages: [...(profile.pending_pages ?? []), name] })
        .eq("user_id", user.id);
    }
  }

  // One query: pages with a row counter (filters on embedded resources cut deleted blocks and rows)
  const { data, error } = await supabase
    .from("pages")
    .select("id, title, icon, color, favorite, template_key, position, parent_id, page_blocks(page_rows(count))")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    // The system page (Passwords module) is not on the page list
    .eq("is_system", false)
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.page_rows.deleted_at", null)
    .is("page_blocks.page_rows.parent_id", null)
    .order("position", { ascending: true });
  if (error || !data) return [];

  const descendants = (id: string): string[] => data.filter((s) => s.parent_id === id).flatMap((s) => [s.id, ...descendants(s.id)]);
  // A subpage without a live parent (restored alone from the trash, for example) stays on the list, otherwise there
  // would be no way to open it
  const isTopLevel = (s: (typeof data)[number]) => !data.some((n) => n.id === s.parent_id);

  // The old Books and Projects pages have their own modules
  return data.filter((s) => !MOVED_PAGES[s.template_key ?? ""] && isTopLevel(s)).map((s) => ({
    id: s.id,
    title: s.title,
    icon: s.icon,
    color: s.color,
    favorite: s.favorite,
    templateKey: (TEMPLATE_KEYS as readonly string[]).includes(s.template_key ?? "")
      ? (s.template_key as TemplateKey)
      : null,
    position: s.position,
    rowCount: (s.page_blocks ?? []).reduce(
      (sum, b) =>
        sum + (b.page_rows ?? []).reduce((n, r) => n + (r.count ?? 0), 0),
      0,
    ),
    children: descendants(s.id),
  }));
});
