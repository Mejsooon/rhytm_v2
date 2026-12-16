// Lista stron głównych użytkownika (pasek boczny); przy okazji
// zakłada strony z szablonów wybranych w onboardingu (profiles.pending_pages).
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
  // Pusta = „Nowa strona”
  title: string;
  // Zapis z icons.ts
  icon: string;
  // Kolor strony sprzed 16.12: tylko dla ikon zapisanych bez koloru
  color: string;
  favorite: boolean;
  templateKey: TemplateKey | null;
  position: number;
  // Wiersze główne (bez podwierszy) w niewykasowanych tabelach strony (0 bez tabel), do okna usuwania
  rowCount: number;
  // Wszystkie podstrony, także zagnieżdżone: na nich podświetlona jest ta strona
  children: string[];
};


// cache(): layout i strona /strony w jednym żądaniu dzielą jedno wywołanie
export const loadPages = cache(async (): Promise<PageSummary[]> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  // RPC atomowo zdejmuje nazwy z pending_pages, więc dwa równoległe rendery nie zdublują stron
  // Nauka i Projekty zakładają się przy pierwszym wejściu do aplikacji, żeby pasek i Ctrl K działały od razu (nie rzucają)
  const [{ data: zajete }] = await Promise.all([
    supabase.rpc("claim_pending_pages", {
      p_available: Object.keys(PENDING_TO_TEMPLATE),
    }),
    ensureLearn(),
    ensureProjects(),
  ]);
  for (const nazwa of zajete ?? []) {
    const klucz = PENDING_TO_TEMPLATE[nazwa];
    if (!klucz) continue;
    const szablon = TEMPLATES[klucz];
    // Subskrypcje to wbudowany moduł, nie zwykła strona
    const { error: bladTworzenia } =
      klucz === "subscriptions"
        ? await ensureSubscriptionsPage(supabase)
        : await supabase.rpc("create_page", {
            p_title: szablon.name,
            p_icon: szablon.icon,
            p_template_key: klucz,
            p_blocks: buildTemplateBlocks(klucz, () => crypto.randomUUID()) as unknown as Json,
            p_color: szablon.color ?? null,
          });
    // 23505: moduł tego rodzaju już jest (jeden żywy na konto), więc cel onboardingu osiągnięty
    if (bladTworzenia && bladTworzenia.code !== "23505") {
      // Nazwa jest już zdjęta z pending_pages, więc wracamy ją tam, żeby następny render spróbował ponownie
      console.error("Nie udało się utworzyć strony z onboardingu", nazwa, bladTworzenia);
      const { data: profil, error: bladProfilu } = await supabase
        .from("profiles")
        .select("pending_pages")
        .eq("user_id", user.id)
        .maybeSingle();
      // Bez odczytanej listy zapis nadpisałby ją samą nazwą (zginęłyby np. Subscriptions) — tylko log
      if (bladProfilu || !profil) {
        console.error("Nie udało się odczytać pending_pages, nazwa nie wraca", nazwa, bladProfilu);
        continue;
      }
      await supabase
        .from("profiles")
        .update({ pending_pages: [...(profil.pending_pages ?? []), nazwa] })
        .eq("user_id", user.id);
    }
  }

  // Jedno zapytanie: strony z licznikiem wierszy (filtry na osadzonych zasobach tną usunięte bloki i wiersze)
  const { data, error } = await supabase
    .from("pages")
    .select("id, title, icon, color, favorite, template_key, position, parent_id, page_blocks(page_rows(count))")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    // Strona systemowa (moduł Hasła) nie należy do listy stron
    .eq("is_system", false)
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.page_rows.deleted_at", null)
    .is("page_blocks.page_rows.parent_id", null)
    .order("position", { ascending: true });
  if (error || !data) return [];

  const potomkowie = (id: string): string[] => data.filter((s) => s.parent_id === id).flatMap((s) => [s.id, ...potomkowie(s.id)]);
  // Podstrona bez żywej strony nadrzędnej (np. przywrócona sama z Kosza) zostaje na liście, inaczej nie byłoby jak do niej wejść
  const glowna = (s: (typeof data)[number]) => !data.some((n) => n.id === s.parent_id);

  // Dawne strony Książek i Projektów mają własne moduły
  return data.filter((s) => !MOVED_PAGES[s.template_key ?? ""] && glowna(s)).map((s) => ({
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
      (suma, b) =>
        suma + (b.page_rows ?? []).reduce((n, r) => n + (r.count ?? 0), 0),
      0,
    ),
    children: potomkowie(s.id),
  }));
});
