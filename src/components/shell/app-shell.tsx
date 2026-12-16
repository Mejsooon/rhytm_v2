import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadPages } from "@/features/pages/load-pages";
import { getAvatarUrl } from "@/features/profile/avatar-url";
import { CommandMenu } from "@/features/search/command-menu";
import { VaultProvider } from "@/features/vault/vault-provider";
import { createClient } from "@/lib/supabase/server";
import { AppSidebar } from "./app-sidebar";
import { SECTIONS_COOKIE } from "./sidebar-section";
import { loadSidebar } from "./load-sidebar";
import { SidebarStateProvider } from "./sidebar-state";
import { NewPageHost } from "./new-page-host";
import { OfflineBar } from "./offline-bar";
import { QuickAddHost } from "./quick-add-host";
import { LimitDialog } from "@/features/plan/limit-dialog";
import { loadPlan } from "@/features/plan/load-plan";
import { loadModules } from "@/features/modules/load-modules";
import { ModuleGate } from "@/features/modules/module-menu";

// Czyta użytkownika i profil, a potem układa sidebar + <main> .
// Dane zależą od ciasteczek, więc (cacheComponents) komponent musi stać w Suspense.
async function Powloka({
  children,
  requireUser,
}: {
  children: React.ReactNode;
  requireUser: boolean;
}) {
  // Odczyt sesji Supabase używa Date.now() — czekamy na żądanie, żeby Next nie traktował go jako prerenderu
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    // Panel aplikacji bez sesji → logowanie; 404 pokazujemy też gościowi, ale bez powłoki
    if (requireUser) redirect("/logowanie");
    return <main className="flex min-w-0 flex-1 flex-col">{children}</main>;
  }

  const { data: zDataUsuniecia, error: bladProfilu } = await supabase
    .from("profiles")
    .select("display_name, avatar_path, deletion_requested_at")
    .eq("user_id", user.id)
    .maybeSingle();
  let profil: { display_name: string | null; avatar_path: string | null } | null =
    zDataUsuniecia;
  if (bladProfilu?.code === "42703") {
    // Stara baza bez kolumny deletion_requested_at: profil bez niej
    const { data: stary } = await supabase
      .from("profiles")
      .select("display_name, avatar_path")
      .eq("user_id", user.id)
      .maybeSingle();
    profil = stary;
  }
  // Konto oznaczone do usunięcia nie wchodzi do aplikacji. Proxy tego pilnuje przy zwykłych żądaniach,
  // ale przekierowanie z Server Action (np. po logowaniu albo nowym haśle) renderuje stronę z pominięciem proxy
  if (zDataUsuniecia?.deletion_requested_at) redirect("/konto-usuniete");

  const email = user.email ?? "";
  const displayName =
    profil?.display_name?.trim() || email.split("@")[0] || "Konto";

  // Wszystko naraz, żeby treść nie czekała na kaskadę odczytów paska
  const [avatarUrl, strony, plan, moduly, pasek] = await Promise.all([
    getAvatarUrl(supabase, profil?.avatar_path),
    // Lista stron do sidebara (przy okazji zakłada strony z onboardingu)
    loadPages(),
    loadPlan(supabase, user.id),
    loadModules(supabase, user.id),
    // Liczniki to dodatek: nieoczekiwany błąd nie może zatrzymać całej aplikacji
    loadSidebar(supabase, user.id).catch(() => ({ counts: {}, pinned: [], habits: null, today: undefined })),
  ]);
  // Stan paska bocznego z ciasteczka — czytany na serwerze, żeby schowany pasek nie mignął po odświeżeniu
  const ciasteczka = await cookies();
  const schowany = ciasteczka.get("rhytm_sidebar")?.value === "collapsed";
  const zwiniete = ciasteczka.get(SECTIONS_COOKIE)?.value.split(".") ?? [];

  return (
    <VaultProvider>
      <SidebarStateProvider initialCollapsed={schowany}>
        {/* WCAG 2.4.1: skok nad pasek boczny, widoczny tylko po fokusie z klawiatury */}
        <a
          href="#tresc"
          className="sr-only rounded-md bg-primary text-sm font-medium text-primary-foreground no-underline focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-3 focus:py-2"
        >
          Przejdź do treści
        </a>
        <AppSidebar
          user={{ displayName, email, avatarUrl }}
          pages={strony}
          plan={plan}
          modules={moduly}
          counts={pasek.counts}
          pinned={pasek.pinned}
          habits={pasek.habits}
          today={pasek.today}
          closedSections={zwiniete}
        />
        <main id="tresc" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none bg-[#fafafa]">
          <OfflineBar />
          <ModuleGate modules={moduly}>{children}</ModuleGate>
        </main>
        <CommandMenu modules={moduly} />
        <QuickAddHost />
        <NewPageHost />
        <LimitDialog />
      </SidebarStateProvider>
    </VaultProvider>
  );
}

export function AppShell({
  children,
  requireUser = true,
}: {
  children: React.ReactNode;
  requireUser?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-1 bg-white text-foreground">
      <React.Suspense
        fallback={
          // Szkielet sidebara (web), żeby układ nie skakał podczas ładowania
          // Gdy ciasteczko mówi „schowany” (data-sidebar ustawia skrypt w layoucie), szkielet ma szerokość szyny 56 px
          <div
            data-testid="sidebar-skeleton"
            className="w-[240px] flex-none border-r border-border-soft bg-white block [html[data-sidebar=collapsed]_&]:w-14 [html[data-sidebar=collapsed]_&]:bg-panel"
          />
        }
      >
        <Powloka requireUser={requireUser}>{children}</Powloka>
      </React.Suspense>
    </div>
  );
}
